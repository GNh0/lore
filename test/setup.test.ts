import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hash } from '../src/core/files.js';
import { install } from '../src/setup/install.js';
import { testTempDir } from './temp-dir.js';

const config = { store: 'sqlite' as const, worker: '기록 작업자' };

test('설치·제거: 임시 홈, 미리보기, 적용, manifest, 모의 Claude', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-install-'));
  const home = join(temp.path, 'home');
  const claudeHome = join(temp.path, 'claude-home');
  const env = { LORE_HOME: home, LORE_CLAUDE_HOME: claudeHome };
  const steps: string[][] = [];
  let entry = '';
  const fake = (args: string[], runEnv: NodeJS.ProcessEnv) => {
    assert.equal(runEnv.CLAUDE_CONFIG_DIR, claudeHome);
    assert.equal(runEnv.USERPROFILE, claudeHome);
    assert.equal(runEnv.HOME, claudeHome);
    steps.push(args);
    if (args[1] === 'get') return entry ? { available: true, ok: true, output: entry } : { available: true, ok: false, output: '' };
    if (args[1] === 'add') entry = 'Command: ' + args[10] + '\nArgs: ' + args.slice(11).join(' ') + '\n' + args[7];
    if (args[1] === 'remove') entry = '';
    return { available: true, ok: true, output: entry };
  };
  const apply = (yes: boolean, remove: boolean) => install(home, yes, remove, config, env, fake);
  const plan = apply(false, false);
  assert.match(plan.join('\n'), /미리보기/u);
  assert.match(plan.join('\n'), /claude mcp add --scope user -e 'LORE_HOME=.*' lore -- node/u);
  assert.equal(existsSync(home), false);
  assert.equal(existsSync(claudeHome), false);
  assert.equal(steps.length, 0);
  apply(true, false);
  assert.deepEqual(steps[0], ['mcp', 'get', 'lore']);
  assert.deepEqual([...steps[1].slice(0, 6), ...steps[1].slice(8, 11)], ['mcp', 'add', '--scope', 'user', '-e', `LORE_HOME=${home}`, 'lore', '--', 'node']);
  assert.match(steps[1][7], /^LORE_SETUP_OWNER=[0-9a-f-]{36}$/u);
  assert.equal(steps[1][12], 'mcp');
  const file = join(home, 'install-manifest.json');
  const configuration = join(home, 'config.json');
  const installed = join(claudeHome, 'skills', 'lore');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).mcp, true);
  assert.match(readFileSync(join(installed, 'SKILL.md'), 'utf8'), /docs_history_add/u);
  assert.match(readFileSync(join(installed, 'references', 'ledger.md'), 'utf8'), /ledger_patch/u);
  assert.equal(JSON.parse(readFileSync(configuration, 'utf8')).worker, config.worker);
  assert.match(apply(false, true).join('\n'), /미리보기/u);
  assert.equal(steps.length, 2);
  assert.ok(existsSync(file));
  writeFileSync(join(home, 'store.db'), '유지할 사용자 데이터');
  writeFileSync(join(claudeHome, 'other.json'), '유지할 설정');
  apply(true, true);
  assert.deepEqual(steps.slice(2), [['mcp', 'get', 'lore'], ['mcp', 'remove', '--scope', 'user', 'lore']]);
  for (const path of [file, configuration, installed]) assert.equal(existsSync(path), false);
  assert.equal(readFileSync(join(home, 'store.db'), 'utf8'), '유지할 사용자 데이터');
  assert.equal(readFileSync(join(claudeHome, 'other.json'), 'utf8'), '유지할 설정');
});

test('Claude CLI를 못 찾으면 안내하고 기존 스킬·변경한 설정을 유지한다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-install-existing-'));
  const home = join(temp.path, 'home');
  const claudeHome = join(temp.path, 'claude-home');
  const old = join(claudeHome, 'skills', 'lore');
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, 'SKILL.md'), '기존 내용');
  const env = { LORE_CLAUDE_HOME: claudeHome };
  const fake = () => ({ available: false, ok: false });
  assert.match(install(home, true, false, config, env, fake).join('\n'), /직접 등록/u);
  assert.equal(JSON.parse(readFileSync(join(home, 'install-manifest.json'), 'utf8')).mcp, false);
  const path = join(home, 'config.json');
  writeFileSync(path, '{"worker":"변경"}\n');
  install(home, true, true, config, env, fake);
  assert.equal(readFileSync(path, 'utf8'), '{"worker":"변경"}\n');
  assert.equal(readFileSync(join(old, 'SKILL.md'), 'utf8'), '기존 내용');
});

test('CLI 설치·제거: PATH의 모의 실행 파일만 호출', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-setup-cli-'));
  const root = join(temp.path, 'mock cli & tools');
  const home = join(temp.path, 'home');
  const claudeHome = join(temp.path, 'claude');
  const windows = process.platform === 'win32';
  const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
  const capture = join(claudeHome, 'mock-entry.txt');
  mkdirSync(root);
  const script = windows ? [
    '@echo off',
    // echo writes in the console code page; UTF-8 keeps a non-ASCII checkout path intact.
    '"%SystemRoot%\\System32\\chcp.com" 65001 >nul',
    'if "%~2"=="get" (',
    '  if not exist "%LORE_CLAUDE_HOME%\\mock-entry.txt" exit /b 1',
    '  type "%LORE_CLAUDE_HOME%\\mock-entry.txt"',
    '  exit /b 0',
    ')',
    'if "%~2"=="add" echo %*> "%LORE_CLAUDE_HOME%\\mock-entry.txt"',
    'if "%~2"=="remove" echo removed> "%LORE_CLAUDE_HOME%\\mock-entry.txt"',
    'exit /b 0',
  ].join('\r\n') : [
    '#!/bin/sh',
    'case "$2" in',
    'add) printf "%s\\n" "$*" > "$LORE_CLAUDE_HOME/mock-entry.txt" ;;',
    'get) [ -f "$LORE_CLAUDE_HOME/mock-entry.txt" ] || exit 1; IFS= read -r entry < "$LORE_CLAUDE_HOME/mock-entry.txt"; printf "%s\\n" "$entry" ;;',
    'remove) printf "removed\\n" > "$LORE_CLAUDE_HOME/mock-entry.txt" ;;',
    'esac',
  ].join('\n');
  writeFileSync(join(root, windows ? 'claude.cmd' : 'claude'), script, { mode: 0o700 });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd: temp.path, encoding: 'utf8', timeout: 60000,
      env: { ...env, [windows ? 'Path' : 'PATH']: root, LORE_HOME: home, LORE_CLAUDE_HOME: claudeHome } });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return result.stdout;
  };
  assert.match(run('setup'), /미리보기/u);
  assert.equal(existsSync(capture), false);
  assert.match(run('setup', '--yes'), /Claude MCP 등록/u);
  const added = readFileSync(capture, 'utf8');
  assert.ok(added.includes(bin));
  const owner = /LORE_SETUP_OWNER=[0-9a-f-]{36}/u.exec(added)?.[0];
  assert.ok(owner);
  writeFileSync(capture, 'Command: node\nArgs: "' + bin + '" mcp\n' + owner + '\n');
  writeFileSync(join(home, 'config.json'), '사용자 변경 내용');
  assert.match(run('uninstall', '--yes'), /Claude MCP 등록 제거/u);
  assert.equal(readFileSync(capture, 'utf8').trim(), 'removed');
  assert.equal(readFileSync(join(home, 'config.json'), 'utf8'), '사용자 변경 내용');
  assert.equal(existsSync(join(home, 'install-manifest.json')), false);
});

test('CLAUDE_CONFIG_DIR 격리, 빈 환경변수 거부, 커스텀 LORE_HOME에 -e 전달', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-install-env-'));
  const home = join(temp.path, 'custom-home');
  const claudeDir = join(temp.path, 'custom-claude');
  const steps: string[][] = [];
  const fake = (args: string[], runEnv: NodeJS.ProcessEnv) => {
    assert.equal(runEnv.CLAUDE_CONFIG_DIR, claudeDir);
    steps.push(args);
    if (args[1] === 'get') return { available: true, ok: false, output: '' };
    return { available: true, ok: true, output: '' };
  };
  // 빈 LORE_CLAUDE_HOME / CLAUDE_CONFIG_DIR 거부
  assert.throws(() => install(home, false, false, config, { LORE_CLAUDE_HOME: '' }, fake), /LORE_CLAUDE_HOME/u);
  assert.throws(() => install(home, false, false, config, { CLAUDE_CONFIG_DIR: '   ' }, fake), /CLAUDE_CONFIG_DIR/u);
  // CLAUDE_CONFIG_DIR만 설정해도 스킬이 claudeDir 아래에 설치되고, 커스텀 home이면 -e LORE_HOME=... 전달
  install(home, true, false, config, { CLAUDE_CONFIG_DIR: claudeDir }, fake);
  assert.equal(existsSync(join(claudeDir, 'skills', 'lore', 'SKILL.md')), true);
  const addArgs = steps.find(args => args[1] === 'add');
  assert.ok(addArgs, 'mcp add가 호출되어야 한다');
  assert.ok(addArgs.includes('-e') && addArgs.includes(`LORE_HOME=${home}`), `addArgs: ${addArgs.join(' ')}`);
});

test('기존 config.json에 --worker/--export-root 병합, 기존 MCP 덮어쓰기 차단, 대소문자/슬래시 제거 허용, --purge', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-setup-r11-'));
  const home = join(temp.path, 'home');
  const claudeHome = join(temp.path, 'claude');
  const exportDir = join(temp.path, 'custom-export');
  const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    store: 'sqlite', worker: '이전작업자', folders: [{ folder: temp.path, project: 'shop' }],
  }, null, 2) + '\n');

  // 1) CLI로 기존 config.json에 --worker, --export-root 적용 후 uninstall 시 사용자 config.json 보존
  const root = join(temp.path, 'mock-bin');
  mkdirSync(root);
  const windows = process.platform === 'win32';
  const marker = join(claudeHome, 'mock-mcp.txt');
  const script = windows ? [
    '@echo off',
    'if "%~2"=="get" (',
    '  if not exist "%LORE_CLAUDE_HOME%\\mock-mcp.txt" exit /b 1',
    '  type "%LORE_CLAUDE_HOME%\\mock-mcp.txt"',
    '  exit /b 0',
    ')',
    'if "%~2"=="add" (',
    '  echo %* > "%LORE_CLAUDE_HOME%\\mock-mcp.txt"',
    '  exit /b 0',
    ')',
    'if "%~2"=="remove" (',
    '  del /q "%LORE_CLAUDE_HOME%\\mock-mcp.txt" 2>nul',
    '  exit /b 0',
    ')',
    'exit /b 0',
  ].join('\r\n') : [
    '#!/bin/sh',
    'case "$2" in',
    'get) [ -f "$LORE_CLAUDE_HOME/mock-mcp.txt" ] || exit 1; while IFS= read -r line || [ -n "$line" ]; do printf "%s\\n" "$line"; done < "$LORE_CLAUDE_HOME/mock-mcp.txt" ;;',
    'add) printf "%s\\n" "$*" > "$LORE_CLAUDE_HOME/mock-mcp.txt" ;;',
    'remove) printf "" > "$LORE_CLAUDE_HOME/mock-mcp.txt" ;;',
    'esac',
  ].join('\n');
  writeFileSync(join(root, windows ? 'claude.cmd' : 'claude'), script, { mode: 0o700 });
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  const runCli = (...args: string[]) => spawnSync(process.execPath, [bin, ...args], {
    cwd: temp.path, encoding: 'utf8', timeout: 60000,
    env: { ...baseEnv, [windows ? 'Path' : 'PATH']: root, LORE_HOME: home, LORE_CLAUDE_HOME: claudeHome },
  });

  const setupRes = runCli('setup', '--yes', '--worker', '홍길동', '--export-root', exportDir);
  assert.equal(setupRes.status, 0, setupRes.stderr || setupRes.stdout);
  const updatedCfg = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(updatedCfg.worker, '홍길동');
  assert.equal(updatedCfg.export_root, exportDir);
  // The folder links of the removed `lore map` load and are dropped on the next write.
  assert.equal(updatedCfg.folders, undefined);

  // 2) claude mcp get 출력이 슬래시/대소문자 변형되어도 uninstall 정상 통과
  const owner = JSON.parse(readFileSync(join(home, 'install-manifest.json'), 'utf8')).mcp_owner;
  // Only Windows compares these paths without case; elsewhere the case must match.
  writeFileSync(marker, 'LORE_SETUP_OWNER=' + owner + '\nCommand: node\nArgs: '
    + (windows ? bin.replace(/\\/gu, '/').toLowerCase() : bin) + ' mcp\n');
  const uninstPreview = runCli('uninstall', '--purge');
  assert.equal(uninstPreview.status, 0, uninstPreview.stderr);
  assert.match(uninstPreview.stdout, /미리보기/u);
  assert.match(uninstPreview.stdout, /purge/u);
  assert.equal(existsSync(home), true);

  const uninstKeep = runCli('uninstall', '--yes');
  assert.equal(uninstKeep.status, 0, uninstKeep.stderr || uninstKeep.stdout);
  // 기존 config.json에 병합한 경우 manifest.config를 건드리지 않아 uninstall 시 보존된다
  assert.equal(existsSync(join(home, 'config.json')), true);

  // 3) 기존 미관리 lore MCP 등록이 있으면 setup이 덮어쓰지 않고 거부
  const conflictSteps: string[][] = [];
  const conflictFake = (args: string[]) => {
    conflictSteps.push(args);
    if (args[1] === 'get') return { available: true, ok: true, output: 'node /other/custom/lore.mjs mcp' };
    return { available: true, ok: true, output: '' };
  };
  assert.throws(() => install(home, true, false, config, { LORE_HOME: home, LORE_CLAUDE_HOME: claudeHome }, conflictFake), /기존.*MCP/u);
  assert.equal(conflictSteps.some(args => args[1] === 'add'), false);

  // 4) --yes --purge는 LORE_HOME까지 삭제
  writeFileSync(join(home, 'store.db'), '임시 데이터');
  const purgeRes = runCli('uninstall', '--yes', '--purge');
  assert.equal(purgeRes.status, 0, purgeRes.stderr || purgeRes.stdout);
  assert.equal(existsSync(home), false);
});

test('--purge는 LORE 폴더 확인과 알려진 항목만 삭제하며 모르는 파일이 있으면 거부한다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-purge-safe-'));
  const claudeHome = join(temp.path, 'claude');
  const fake = () => ({ available: true, ok: false, output: '' });

  // 1) LORE 표식(store.db/config.json/manifest)이 없는 무관한 폴더 거부
  const unrelated = join(temp.path, 'unrelated');
  mkdirSync(unrelated);
  writeFileSync(join(unrelated, 'notes.txt'), '중요 메모');
  assert.throws(() => install(unrelated, true, true, config, { LORE_HOME: unrelated, LORE_CLAUDE_HOME: claudeHome }, fake, { purge: true }),
    /LORE 데이터 폴더|확인할 수 없어/u);
  assert.equal(readFileSync(join(unrelated, 'notes.txt'), 'utf8'), '중요 메모');

  // 2) LORE 폴더여도 알 수 없는 파일이 섞여 있으면 거부하고 기존 데이터 유지
  const mixed = join(temp.path, 'mixed-home');
  mkdirSync(mixed);
  writeFileSync(join(mixed, 'store.db'), '데이터');
  writeFileSync(join(mixed, 'config.json'), JSON.stringify(config, null, 2) + '\n');
  writeFileSync(join(mixed, 'user-extra.txt'), '사용자 파일');
  assert.throws(() => install(mixed, true, true, config, { LORE_HOME: mixed, LORE_CLAUDE_HOME: claudeHome }, fake, { purge: true }),
    /알 수 없는|user-extra\.txt/u);
  assert.equal(readFileSync(join(mixed, 'user-extra.txt'), 'utf8'), '사용자 파일');
  assert.equal(existsSync(join(mixed, 'store.db')), true);

  // 3) 알려진 항목(store.db, store.db-wal, config.json, export/)만 있으면 정상 삭제
  const clean = join(temp.path, 'clean-home');
  mkdirSync(join(clean, 'export'), { recursive: true });
  writeFileSync(join(clean, 'store.db'), '데이터');
  writeFileSync(join(clean, 'store.db-wal'), 'wal');
  writeFileSync(join(clean, 'config.json'), JSON.stringify(config, null, 2) + '\n');
  writeFileSync(join(clean, 'export', 'doc.md'), '# 문서');
  install(clean, true, true, config, { LORE_HOME: clean, LORE_CLAUDE_HOME: claudeHome }, fake, { purge: true });
  assert.equal(existsSync(clean), false);
});

test('purge는 위키 기록과 원본 그대로인 생성 파일만 지움', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-purge-wiki-'));
  const home = join(temp.path, 'home');
  const wiki = join(home, 'wiki');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'client') };
  const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [bin, ...args],
    { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify(config));
  for (const project of ['orders', 'shop']) {
    mkdirSync(join(temp.path, project));
    assert.equal(run('init', project, '--folder', project).status, 0);
  }
  const external = join(temp.path, 'external');
  for (const root of [external, wiki]) assert.equal(run('export', '--wiki', root).status, 0);
  const purge = (...args: string[]) => run('uninstall', '--purge', ...args);
  assert.equal(purge().status, 0);
  const page = join(wiki, 'shop', 'shop.md');
  for (const path of [join(wiki, 'notes.md'), join(wiki, 'shop', 'notes.md'), join(wiki, 'a'.repeat(64) + '.json'),
    page, join(wiki, 'index.md')]) {
    const previous = existsSync(path) ? readFileSync(path) : undefined;
    const contents = path.endsWith('.json') ? JSON.stringify({ version: 1, files: { 'note.md': hash('보존') } }, null, 2) + '\n' : '보존';
    writeFileSync(path, contents);
    for (const args of [[], ['--yes']]) {
      const result = purge(...args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /알 수 없는/u);
      assert.equal(readFileSync(path, 'utf8'), contents);
      assert.ok(existsSync(join(home, 'store.db')));
    }
    if (previous) writeFileSync(path, previous);
    else unlinkSync(path);
  }
  const removed = purge('--yes');
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal(existsSync(home), false);
  assert.ok(existsSync(join(external, 'shop', 'shop.md')));
});

test('설치·제거: MCP 등록의 실행 경로는 인수 전체가 같아야 함', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-mcp-match-'));
  const home = join(temp.path, 'home');
  const env = { LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'client') };
  const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
  let output = '';
  const fake = (args: string[]) => {
    assert.notEqual(args[1], 'remove');
    return { available: true, ok: args[1] !== 'get' || !!output, output };
  };
  const mismatches = [
    'Command: node\nArgs: ' + bin + '.other mcp',
    'Command: node\nArgs: ' + bin + '-old mcp',
    'Command: node\nArgs: copy' + bin + ' mcp',
  ];
  for (output of mismatches) {
    assert.throws(() => install(home, true, false, config, env, fake), /기존.*MCP/u);
    assert.equal(existsSync(home), false);
  }
  output = '';
  install(home, true, false, config, env, fake);
  const manifest = join(home, 'install-manifest.json');
  const owner = JSON.parse(readFileSync(manifest, 'utf8')).mcp_owner;
  for (const mismatch of mismatches) {
    output = mismatch + '\nLORE_SETUP_OWNER=' + owner;
    assert.throws(() => install(home, true, true, config, env, fake), /일치하지 않아/u);
    assert.ok(existsSync(manifest));
  }
});

test('setup은 기존 MCP를 먼저 확인하고 수동 등록은 제거하지 않습니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-setup-mcp-order-'));
  const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));

  // 1) 충돌하는 기존 MCP가 있으면 config·스킬·manifest를 쓰기 전에 거부해야 한다
  const conflictHome = join(temp.path, 'conflict-home');
  const conflictClaude = join(temp.path, 'conflict-claude');
  const conflictFake = (args: string[]) => {
    if (args[1] === 'get') return { available: true, ok: true, output: 'node /other/path/lore.mjs mcp' };
    return { available: true, ok: true, output: '' };
  };
  assert.throws(() => install(conflictHome, true, false, config,
    { LORE_HOME: conflictHome, LORE_CLAUDE_HOME: conflictClaude }, conflictFake), /기존.*MCP/u);
  assert.equal(existsSync(conflictHome), false, '충돌 시 LORE_HOME에 설정·manifest를 쓰면 안 된다');
  assert.equal(existsSync(conflictClaude), false, '충돌 시 스킬 폴더를 만들면 안 된다');

  // A manual registration remains outside the install manifest even if it uses the same entry.
  const adoptHome = join(temp.path, 'adopt-home');
  const adoptClaude = join(temp.path, 'adopt-claude');
  const steps: string[][] = [];
  let registered = `node "${bin}" mcp`;
  const adoptFake = (args: string[]) => {
    steps.push(args);
    if (args[1] === 'get') return registered ? { available: true, ok: true, output: registered } : { available: true, ok: false, output: '' };
    if (args[1] === 'remove') { registered = ''; return { available: true, ok: true, output: '' }; }
    return { available: true, ok: true, output: '' };
  };
  const installOut = install(adoptHome, true, false, config, { LORE_HOME: adoptHome, LORE_CLAUDE_HOME: adoptClaude }, adoptFake);
  assert.equal(steps.some(args => args[1] === 'add'), false, '동일 entry가 이미 있으면 mcp add를 호출하지 않아야 한다');
  assert.equal(JSON.parse(readFileSync(join(adoptHome, 'install-manifest.json'), 'utf8')).mcp, false);
  assert.match(installOut.join('\n'), /인수하지 않았습니다/u);

  const removeOut = install(adoptHome, true, true, config, { LORE_HOME: adoptHome, LORE_CLAUDE_HOME: adoptClaude }, adoptFake);
  assert.equal(steps.some(args => args[1] === 'remove'), false, '수동 등록은 제거하지 않아야 합니다.');
  assert.ok(registered.includes(bin));
  assert.doesNotMatch(removeOut.join('\n'), /Claude MCP 등록 제거/u);
});

test('setup은 배포 파일을 모두 등록하고 변경되지 않은 스킬만 갱신합니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-refresh-'));
  const home = join(temp.path, 'home');
  const client = join(temp.path, 'client');
  const env = { LORE_HOME: home, LORE_CLAUDE_HOME: client };
  const fake = () => ({ available: false, ok: false });
  const run = (apply: boolean) => install(home, apply, false, config, env, fake);
  run(true);
  const skill = join(client, 'skills', 'lore');
  const manifestPath = join(home, 'install-manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const shipped = fileURLToPath(new URL('../../.agents/skills/lore/', import.meta.url));
  assert.deepEqual(manifest.files.map((item: { path: string }) => item.path).sort(),
    readdirSync(shipped, { recursive: true, withFileTypes: true }).filter(item => item.isFile())
      .map(item => relative(shipped, join(item.parentPath, item.name)).split(sep).join('/')).sort());
  const editable = join(skill, 'SKILL.md');
  const refresh = join(skill, 'references', 'ledger.md');
  writeFileSync(editable, '편집한 안내');
  writeFileSync(refresh, '이전 배포 안내');
  const owned = manifest.files.find((item: { path: string }) => item.path === 'references/ledger.md');
  owned.hash = hash(readFileSync(refresh));
  writeFileSync(manifestPath, JSON.stringify(manifest));
  assert.match(run(false).join('\n'), /미리보기.*[\s\S]*갱신/u);
  assert.equal(readFileSync(refresh, 'utf8'), '이전 배포 안내');
  const output = run(true).join('\n');
  assert.match(output, /스킬 파일 갱신: .*ledger\.md/u);
  assert.match(output, /사용자가 변경한 스킬 파일을 유지했습니다: .*SKILL\.md/u);
  assert.deepEqual(readFileSync(refresh), readFileSync(join(shipped, 'references', 'ledger.md')));
  assert.equal(readFileSync(editable, 'utf8'), '편집한 안내');
});

test('purge 미리보기와 적용은 파일명만 같은 다른 저장소를 보호합니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-purge-foreign-'));
  const home = join(temp.path, 'home');
  const client = join(temp.path, 'client');
  mkdirSync(home);
  const other = join(home, 'store.db');
  writeFileSync(other, '사용하는 다른 저장소');
  for (const apply of [false, true]) {
    assert.throws(() => install(home, apply, true, config, { LORE_HOME: home, LORE_CLAUDE_HOME: client },
      () => { throw new Error('No client call expected'); }, { purge: true }), /LORE 데이터 폴더로 확인할 수 없어/u);
  }
  assert.equal(readFileSync(other, 'utf8'), '사용하는 다른 저장소');
});
