import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { readConfig } from '../core/config.js';
import { hash, missing, readJson, writeAtomic } from '../core/files.js';
import { LoreError, segment, sha256 } from '../core/model.js';
import { wikiHomeFiles } from '../core/wiki.js';

const skillSource = fileURLToPath(new URL('../../../.agents/skills/lore/', import.meta.url));
function skillFiles(folder = skillSource, prefix = ''): string[] {
  return readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(item => {
    const path = prefix + item.name;
    if (item.isDirectory()) return skillFiles(join(folder, item.name), path + '/');
    if (item.isFile()) return [path];
    throw new LoreError('배포 스킬에는 일반 파일과 폴더만 사용할 수 있습니다: ' + path);
  });
}
const skillPath = z.string().refine(path => path.split('/').every(part => !!part && part.trim() === part && segment.safeParse(part).success),
  '설치 기록의 스킬 경로가 올바르지 않습니다.');
const knownHomeFiles = new Set(['store.db', 'store.db-wal', 'store.db-shm', 'store.db-journal', 'config.json', 'install-manifest.json']);
const knownHomeDirs = new Set(['export', 'pending', 'cache', 'state']);
export const manifestSchema = z.strictObject({
  version: z.literal(1),
  claude_home: z.string(),
  entry: z.string(),
  mcp: z.boolean(),
  mcp_owner: z.uuid().optional(),
  skill: z.boolean(),
  files: z.array(z.strictObject({ path: skillPath, hash: sha256 })),
  config: sha256.optional(),
});
export type Manifest = z.infer<typeof manifestSchema>;

export function samePath(a: string, b: string) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

type PurgeItem = { full: string; kind: 'file' | 'emptyDir' | 'tree' };

function inspectWiki(home: string, root: string, planned: PurgeItem[]) {
  const files = wikiHomeFiles(home, root);
  const dirs = new Set<string>();
  for (const file of files.keys()) {
    for (let dir = dirname(file); dir !== root; dir = dirname(dir)) dirs.add(dir);
  }
  const visit = (folder: string) => {
    for (const name of readdirSync(folder)) {
      const full = join(folder, name);
      const stat = lstatSync(full);
      if (stat.isDirectory() && dirs.has(full)) visit(full);
      else if (stat.isFile() && files.has(full) && hash(readFileSync(full)) === files.get(full)) {
        planned.push({ full, kind: 'file' });
      } else throw new LoreError('알 수 없는 위키 파일 또는 폴더입니다.');
    }
    planned.push({ full: folder, kind: 'emptyDir' });
  };
  visit(root);
}

export function inspectPurge(resolvedHome: string, hadManifest: boolean): PurgeItem[] | null {
  const normEntry = (name: string) => process.platform === 'win32' ? name.toLowerCase() : name;
  if (!existsSync(resolvedHome)) return null;
  if (dirname(resolvedHome) === resolvedHome || samePath(resolvedHome, resolve(homedir()))) {
    throw new LoreError(`안전하지 않은 경로이므로 삭제하지 않았습니다: ${resolvedHome}`);
  }
  if (!lstatSync(resolvedHome).isDirectory() || !samePath(realpathSync(resolvedHome), resolvedHome)) {
    throw new LoreError(`데이터 폴더가 실제 디렉터리가 아니므로 삭제하지 않았습니다: ${resolvedHome}`);
  }
  const entries = readdirSync(resolvedHome);
  let hasLoreMarker = hadManifest;
  const planned: PurgeItem[] = [];
  const unknown: string[] = [];
  for (const name of entries) {
    const full = join(resolvedHome, name);
    const stat = lstatSync(full);
    const key = normEntry(name);
    if (knownHomeFiles.has(key) && stat.isFile()) {
      if (key === 'config.json') {
        try {
          const raw = readJson(full);
          if (raw && typeof raw === 'object' && Object.hasOwn(raw, 'store')) {
            readConfig(resolvedHome);
            hasLoreMarker = true;
          }
        } catch { /* An invalid config does not prove ownership. */ }
      }
      planned.push({ full, kind: 'file' });
    } else if (key === 'wiki' && stat.isDirectory()) {
      try { inspectWiki(resolvedHome, full, planned); }
      catch { unknown.push(name); }
    } else if (knownHomeDirs.has(key) && stat.isDirectory()) {
      planned.push({ full, kind: 'tree' });
    } else {
      unknown.push(name);
    }
  }
  if (!hasLoreMarker) {
    throw new LoreError(`LORE 데이터 폴더로 확인할 수 없어 삭제하지 않았습니다(설치 기록 또는 유효한 저장소 설정 필요): ${resolvedHome}`);
  }
  if (unknown.length) {
    throw new LoreError(`알 수 없는 파일 또는 폴더가 있어 삭제하지 않았습니다: ${unknown.join(', ')}`);
  }
  return planned;
}

export function purgeHome(resolvedHome: string, planned: ReturnType<typeof inspectPurge>) {
  if (!planned) return [];
  for (const item of planned) {
    if (item.kind === 'tree') rmSync(item.full, { recursive: true, force: false });
    else if (item.kind === 'emptyDir') rmdirSync(item.full);
    else if (lstatSync(item.full, { throwIfNoEntry: false })) unlinkSync(item.full);
  }
  rmdirSync(resolvedHome);
  return ['데이터 폴더 삭제(--purge): ' + resolvedHome];
}

function directory(path: string, create: boolean): boolean {
  const state = lstatSync(path, { throwIfNoEntry: false });
  if (state?.isDirectory()) return true;
  if (state) throw new LoreError('스킬 경로는 실제 폴더여야 합니다: ' + path);
  if (!create) return false;
  mkdirSync(path);
  return true;
}

function skillParents(claudeHome: string, skill: string, path: string, create: boolean) {
  const parents = [claudeHome, join(claudeHome, 'skills'), skill];
  let folder = skill;
  for (const part of path.split('/').slice(0, -1)) {
    folder = join(folder, part);
    parents.push(folder);
  }
  return parents.every(parent => directory(parent, create));
}

export function refreshSkill(claudeHome: string, skill: string, manifest: Manifest, record: () => void, result: string[]) {
  if (!manifest.skill) {
    if (lstatSync(skill, { throwIfNoEntry: false })) {
      result.push('기존 스킬은 변경하지 않았습니다: ' + skill);
      return;
    }
    if (!existsSync(claudeHome)) mkdirSync(claudeHome, { recursive: true });
    skillParents(claudeHome, skill, '', true);
    manifest.skill = true;
    record();
  }
  for (const source of skillFiles()) {
    skillParents(claudeHome, skill, source, true);
    const destination = join(skill, source);
    const owned = manifest.files.find(item => item.path === source);
    const old = lstatSync(destination, { throwIfNoEntry: false });
    if ((owned && !old) || (old && (!owned || !old.isFile() || hash(readFileSync(destination)) !== owned.hash))) {
      result.push('사용자가 변경한 스킬 파일을 유지했습니다: ' + destination);
      continue;
    }
    const contents = readFileSync(join(skillSource, source));
    const checksum = hash(contents);
    if (old && owned?.hash === checksum) continue;
    if (old) writeAtomic(destination, contents);
    else writeFileSync(destination, contents, { flag: 'wx' });
    if (owned) owned.hash = checksum;
    else manifest.files.push({ path: source, hash: checksum });
    record();
    result.push((old ? '스킬 파일 갱신: ' : '스킬 파일 복사: ') + destination);
  }
}

export function removeOwnedFile(destination: string, checksum: string, result: string[]) {
  const state = lstatSync(destination, { throwIfNoEntry: false });
  if (!state) return;
  if (!state.isFile() || hash(readFileSync(destination)) !== checksum) {
    result.push('변경한 파일 유지: ' + destination);
    return;
  }
  unlinkSync(destination);
  result.push('제거: ' + destination);
}

export function removeSkill(claudeHome: string, skill: string, manifest: Manifest, record: () => void, result: string[]) {
  const parents = new Set([skill]);
  for (const item of [...manifest.files]) {
    const destination = join(skill, item.path);
    if (skillParents(claudeHome, skill, item.path, false)) {
      removeOwnedFile(destination, item.hash, result);
      for (let folder = dirname(destination); !samePath(folder, skill); folder = dirname(folder)) parents.add(folder);
    }
    manifest.files = manifest.files.filter(file => file.path !== item.path);
    record();
  }
  if (!manifest.skill || !skillParents(claudeHome, skill, '', false)) return;
  for (const folder of [...parents].sort((a, b) => b.length - a.length)) {
    try { rmdirSync(folder); }
    catch (error) {
      if (!missing(error) && !['ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    }
  }
}
