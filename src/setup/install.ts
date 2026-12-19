import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configPath, readConfig, writeConfig, type Config } from '../core/config.js';
import { hash, missing, readJson, writeAtomic } from '../core/files.js';
import { LoreError, parse } from '../core/model.js';

import { inspectPurge, manifestSchema, purgeHome, refreshSkill, removeOwnedFile, removeSkill, samePath, type Manifest } from './ownership.js';

const entry = fileURLToPath(new URL('../../../bin/lore.mjs', import.meta.url));
const marker = 'LORE_SETUP_OWNER';
type ClaudeRunner = (args: string[], env: NodeJS.ProcessEnv) => { available: boolean; ok: boolean; output?: string };
export type InstallOptions = {
  updates?: { worker?: string; export_root?: string };
  purge?: boolean;
};

// The registration must name this entry as a whole argument, not as part of a longer path.
// The client's output layout differs between versions, so only the argument boundary is checked.
function launchesEntry(output: string, path: string): boolean {
  const normalize = (value: string) => {
    const slashed = value.replace(/\\+/gu, '/');
    return process.platform === 'win32' ? slashed.toLowerCase() : slashed;
  };
  const text = normalize(output);
  const entry = normalize(path);
  const edge = /[\s"'`=,[\]]/u;
  for (let at = text.indexOf(entry); at >= 0; at = text.indexOf(entry, at + 1)) {
    const before = at === 0 || edge.test(text[at - 1]);
    const end = at + entry.length;
    if (before && (end === text.length || edge.test(text[end]))) return true;
  }
  return false;
}

function runClaude(args: string[], env: NodeJS.ProcessEnv): ReturnType<ClaudeRunner> {
  let command = 'claude';
  let commandArgs = args;
  const windows = process.platform === 'win32';
  let verbatim = false;
  if (windows) {
    const windowsEnv = (name: string) => Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1];
    const found = (windowsEnv('PATH') ?? '').split(delimiter).filter(Boolean).flatMap(part =>
      ['claude.exe', 'claude.com', 'claude.cmd', 'claude.bat'].map(name => resolve(part.replace(/^"|"$/gu, ''), name)))
      .find(path => existsSync(path));
    if (!found) return { available: false, ok: false };
    command = found;
    if (/\.(cmd|bat)$/iu.test(found)) {
      if ([found, ...args].some(arg => /["%\r\n]/u.test(arg))) {
        throw new LoreError('Claude 실행 경로를 명령 파일에 안전하게 전달할 수 없습니다. MCP 등록은 수동으로 진행하세요.');
      }
      command = join(windowsEnv('SYSTEMROOT') || 'C:\\Windows', 'System32', 'cmd.exe');
      commandArgs = ['/d', '/v:off', '/s', '/c', '"' + [found, ...args].map(arg => `"${arg}"`).join(' ') + '"'];
      verbatim = true;
    }
  }
  const result = spawnSync(command, commandArgs, { env, encoding: 'utf8', windowsHide: true,
    windowsVerbatimArguments: verbatim, timeout: 30_000 });
  if (result.error && missing(result.error)) return { available: false, ok: false };
  if (result.error) throw new LoreError(`Claude 명령 실행 실패: ${result.error.message}`);
  return { available: true, ok: result.status === 0, output: [result.stdout, result.stderr].filter(Boolean).join('\n').trim() };
}

export function install(home: string, apply: boolean, remove: boolean, config: Config,
  env = process.env, claude: ClaudeRunner = runClaude, options: InstallOptions = {}) {
  for (const name of ['LORE_CLAUDE_HOME', 'CLAUDE_CONFIG_DIR']) {
    if (env[name] !== undefined && !env[name].trim()) {
      throw new LoreError(`${name} 환경 변수가 비어 있습니다. 경로를 지정하거나 변수를 해제하세요.`);
    }
  }
  const { LORE_CLAUDE_HOME, CLAUDE_CONFIG_DIR } = env;
  const claudeHome = resolve(LORE_CLAUDE_HOME ?? CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'));
  const isolated = {
    CLAUDE_CONFIG_DIR: claudeHome, HOME: claudeHome, USERPROFILE: claudeHome,
    APPDATA: claudeHome, LOCALAPPDATA: claudeHome, XDG_CONFIG_HOME: claudeHome,
    XDG_DATA_HOME: claudeHome, XDG_CACHE_HOME: claudeHome, XDG_STATE_HOME: claudeHome,
  };
  const childEnv = LORE_CLAUDE_HOME !== undefined
    ? { ...Object.fromEntries(Object.entries(env).filter(([key]) => !Object.hasOwn(isolated, key.toUpperCase()))), ...isolated }
    : CLAUDE_CONFIG_DIR !== undefined
      ? { ...env, CLAUDE_CONFIG_DIR: claudeHome }
      : env;

  const resolvedHome = resolve(home);
  const defaultHome = resolve(join(homedir(), '.lore'));
  const customHome = !samePath(resolvedHome, defaultHome);
  const path = join(resolvedHome, 'install-manifest.json');
  const skill = join(claudeHome, 'skills', 'lore');
  const owner = randomUUID();
  const add = [
    'mcp', 'add', '--scope', 'user',
    ...(customHome ? ['-e', `LORE_HOME=${resolvedHome}`] : []),
    '-e', marker + '=' + owner,
    'lore', '--', 'node', entry, 'mcp',
  ];
  const removeArgs = ['mcp', 'remove', '--scope', 'user', 'lore'];
  const result: string[] = [];
  const purge = !!options.purge;
  const purgeNote = '데이터 폴더를 삭제합니다(--purge): ' + resolvedHome
    + '. LORE 사용을 중지한 뒤 복구에 필요한 저장소와 임시 보관 파일을 삭제 대상 밖에 백업하세요. Markdown 사본으로는 장부와 이력을 복구할 수 없습니다.';
  const { worker, export_root } = options.updates ?? {};
  const updates = { ...(worker !== undefined && { worker }), ...(export_root !== undefined && { export_root }) };
  const hasUpdates = Object.keys(updates).length > 0;

  let manifest: Manifest;
  try {
    const stat = lstatSync(path);
    if (!stat.isFile()) throw new LoreError('설치 기록은 일반 파일이어야 합니다: ' + path);
    manifest = parse(manifestSchema, readJson(path));
  }
  catch (error) {
    if (!missing(error)) throw error;
    if (remove) {
      if (!purge) return ['제거할 설치 기록이 없습니다.'];
      const plan = inspectPurge(resolvedHome, false);
      if (!apply) return ['미리보기: 적용하려면 --yes를 지정하세요.', ...(plan ? [purgeNote] : ['삭제할 데이터 폴더가 없습니다.'])];
      const purged = purgeHome(resolvedHome, plan);
      return purged.length ? purged : ['제거할 설치 기록 및 데이터 폴더가 없습니다.'];
    }
    manifest = { version: 1, claude_home: claudeHome, entry, mcp: false, skill: false, files: [] };
  }
  if (!samePath(manifest.claude_home, claudeHome)) throw new LoreError('설치 기록의 Claude 홈과 현재 Claude 홈이 다릅니다.');
  const purgePlan = remove && purge ? inspectPurge(resolvedHome, true) : null;
  const record = () => writeAtomic(path, JSON.stringify(manifest, null, 2) + '\n');
  const quoteArg = (arg: string) => process.platform === 'win32'
    ? `'${arg.replace(/'/gu, "''")}'`
    : `'${arg.replace(/'/gu, "'\\''")}'`;
  const command = (args: string[]) => `claude ${args.map(arg =>
    arg === entry || (arg.startsWith('LORE_HOME=') || arg.startsWith(marker + '=')) || /\s/u.test(arg) ? quoteArg(arg) : arg).join(' ')}`;
  const file = configPath(resolvedHome);
  if (!apply) {
    return ['미리보기: 적용하려면 --yes를 지정하세요.',
      ...(remove ? [
        ...(manifest.mcp && manifest.mcp_owner ? [command(removeArgs)] : []),
        ...manifest.files.map(item => `스킬 파일 제거: ${join(skill, item.path)}`),
        ...(manifest.config ? [`생성한 설정 제거(변경되지 않은 경우): ${file}`] : []),
        ...(purge
          ? ['설치 기록 제거', purgeNote]
          : ['설치 기록 제거 (SQLite 저장소·사본 유지)']),
      ] : [
        ...(!manifest.mcp ? [command(add)] : []),
        ...(manifest.skill ? ['관리하는 스킬 파일 갱신(사용자가 변경한 파일 유지): ' + skill] : [`스킬 복사(기존 폴더는 유지): ${skill}`]),
        ...(!existsSync(file) ? [`설정 생성: ${file}`] : hasUpdates ? [`설정 갱신: ${file}`] : []),
        `설치 기록: ${path}`,
      ])];
  }

  if (remove) {
    if (manifest.mcp && manifest.mcp_owner) {
      const check = claude(['mcp', 'get', 'lore'], childEnv);
      const registered = check.output ?? '';
      const ownerMatch = new RegExp('(?:^|[^a-z0-9_])' + marker.toLowerCase() + '\\s*[:=]\\s*'
        + manifest.mcp_owner.toLowerCase() + '(?![a-z0-9-])', 'iu');
      if (!check.available || !check.ok || !ownerMatch.test(registered) || !launchesEntry(registered, manifest.entry)) {
        throw new LoreError('설치 기록과 MCP 등록이 일치하지 않아 제거하지 않았습니다. 필요하면 직접 제거하세요.');
      }
      const response = claude(removeArgs, childEnv);
      if (!response.ok) throw new LoreError('Claude MCP를 제거하지 못했습니다. 설치 기록을 유지했습니다.');
      manifest.mcp = false;
      delete manifest.mcp_owner;
      record();
      result.push('Claude MCP 등록 제거');
    } else if (manifest.mcp) {
      result.push('소유 표식이 없는 기존 Claude MCP 등록을 유지했습니다.');
    }
    removeSkill(claudeHome, skill, manifest, record, result);
    if (manifest.config) removeOwnedFile(file, manifest.config, result);
    unlinkSync(path);
    if (purge) return [...result, '설치 기록 제거', ...purgeHome(resolvedHome, purgePlan)];
    return [...result, '설치 기록 제거 (SQLite 저장소·사본 유지)'];
  }

  if (!samePath(manifest.entry, entry) && manifest.mcp) {
    throw new LoreError('기록된 MCP 실행 경로가 다릅니다. 기존 설치를 먼저 제거하세요.');
  }
  let existingMcp: ReturnType<ClaudeRunner> | undefined;
  let preserveExistingMcp = false;
  if (!manifest.mcp) {
    existingMcp = claude(['mcp', 'get', 'lore'], childEnv);
    if (existingMcp.available && existingMcp.ok && existingMcp.output?.trim()) {
      if (launchesEntry(existingMcp.output, entry)) {
        preserveExistingMcp = true;
      } else {
        throw new LoreError('기존 lore MCP 등록이 이미 있어 덮어쓰지 않았습니다. 기존 등록을 확인한 뒤 필요하면 수동으로 변경하세요.');
      }
    }
  }
  manifest.entry = entry;
  if (!existsSync(file)) {
    const contents = JSON.stringify(config, null, 2) + '\n';
    mkdirSync(resolvedHome, { recursive: true });
    writeFileSync(file, contents, { flag: 'wx', mode: 0o600 });
    manifest.config = hash(contents);
    record();
    result.push(`설정 생성: ${file}`);
  } else {
    const existing = readConfig(resolvedHome);
    if (hasUpdates) {
      writeConfig(resolvedHome, { ...existing, ...updates });
      result.push(`설정 갱신: ${file}`);
    }
  }
  refreshSkill(claudeHome, skill, manifest, record, result);
  if (!manifest.mcp) {
    if (preserveExistingMcp) {
      result.push('기존 Claude MCP 등록은 변경하거나 인수하지 않았습니다.');
    } else {
      const response = existingMcp?.available ? claude(add, childEnv) : existingMcp;
      if (!response?.available) result.push(`Claude CLI를 찾지 못했습니다. 설치 후 직접 등록하세요: ${command(add)}`);
      else if (!response.ok) throw new LoreError('Claude MCP를 등록하지 못했습니다. 기존 등록을 확인하세요.');
      else { manifest.mcp = true; manifest.mcp_owner = owner; record(); result.push('Claude MCP 등록'); }
    }
  }
  return result.length ? result : ['이미 적용되어 변경할 내용이 없습니다.'];
}
