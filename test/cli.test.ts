import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hash } from '../src/core/files.js';
import { testTempDir } from './temp-dir.js';

const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
const summary = '# OrderForm 주문\n\n## 개요\n주문을 입력한다.\n\n## 입력\n주문 번호를 받습니다.\n\n## 동작\n주문 내역을 보여준다.\n'
  + '\n## 결과\n주문 내역을 반환합니다.\n\n## 제한 및 오류\n별도 제한을 두지 않습니다.\n\n| 상황 | 결과 |\n| --- | --- |\n'
  + '\n## 변경 이력\n아직 기록된 변경은 없다.\n';
const project = 'shop-web@acme';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="1" height="1"/></svg>';

test('버전 검사: 마켓플레이스의 패키지 버전이 다르면 거부', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-versions-'));
  for (const dir of ['scripts', '.claude-plugin', '.codex-plugin']) mkdirSync(join(temp.path, dir));
  for (const file of ['scripts/check-versions.mjs', 'package.json', '.claude-plugin/plugin.json', '.codex-plugin/plugin.json', 'server.json']) {
    writeFileSync(join(temp.path, file), readFileSync(new URL('../../' + file, import.meta.url)));
  }
  const market = '.claude-plugin/marketplace.json';
  const manifest = JSON.parse(readFileSync(new URL('../../' + market, import.meta.url), 'utf8'));
  manifest.plugins[0].source.version = '0.0.0-test';
  writeFileSync(join(temp.path, market), JSON.stringify(manifest));
  const result = spawnSync(process.execPath, ['scripts/check-versions.mjs'], { cwd: temp.path, encoding: 'utf8',
    env: { ...process.env, LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /marketplace\.json:.*version/u);
});

test('CLI 스모크: init / import / brief / history / export', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-cli-'));
  const cwd = join(temp.path, 'workspace');
  const home = join(temp.path, 'data');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  mkdirSync(cwd);
  writeFileSync(join(cwd, 'order.md'), summary);
  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, 0, `${args[0]}: ${result.stderr || result.error?.message}`);
    return result.stdout.trim();
  };
  const denied = spawnSync(process.execPath, [bin, 'init', project], { cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /--folder.*--here/u);
  assert.equal(existsSync(join(cwd, '.lore.json')), false);
  assert.equal(existsSync(home), false);
  const version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
  assert.equal(run('--version'), version);
  const projectHelp = run('project', 'set', '--help');
  assert.match(projectHelp, /--concept.*반복/u);
  assert.match(projectHelp, /--module-path.*--key-rules/u);
  assert.equal(run('project', 'set', project, '-h'), projectHelp);
  assert.equal(existsSync(home), false);
  const deniedCustomer = spawnSync(process.execPath, [bin, 'init', project, '--here', '--customer', 'pwd=sample-only'], {
    cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true,
  });
  assert.equal(deniedCustomer.status, 1);
  assert.match(deniedCustomer.stderr, /customer.*비밀값/u);
  assert.doesNotMatch(deniedCustomer.stderr, /sample-only/u);
  assert.equal(existsSync(home), false);
  const initialized = JSON.parse(run('init', project, '--folder', cwd, '--profile', 'generic'));
  assert.equal(initialized.project, project);
  assert.equal(JSON.parse(readFileSync(join(cwd, '.lore.json'), 'utf8')).project, project);
  const concepts = { entry: '라우터 선언의 등록 함수', view: 'none' };
  assert.deepEqual(JSON.parse(run('project', 'set', project, '--concept', 'entry=' + concepts.entry,
    '--concept', 'view=' + concepts.view)).settings.concept_map, concepts);
  for (const [value, error] of [['entry', /개념.*<키>=<값>/u], ['screen=legacy', /key.*허용 값/u],
    ['entry=pwd=synthetic-sample', /concept_map\.entry.*비밀값/u]] as const) {
    const rejected = spawnSync(process.execPath, [bin, 'project', 'set', project, '--concept', 'action=임시 값', '--concept', value], {
      cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, error);
    assert.doesNotMatch(rejected.stderr, /synthetic-sample/u);
  }
  assert.deepEqual(JSON.parse(run('project', 'set', project, '--term', 'task=후속 작업', '--term', 'Deal=거래')).settings.terms,
    { task: '후속 작업', Deal: '거래' });
  assert.deepEqual(JSON.parse(run('project', 'set', project, '--term', 'TASK=할 일', '--term', 'deal=null')).settings.terms,
    { TASK: '할 일' });
  console.log(`스모크 init: ${initialized.project} / ${initialized.profile}`);
  const imported = JSON.parse(run('import', 'order.md', '--project', project, '--type', 'component', '--key', 'OrderForm'));
  assert.equal(imported.hash, hash(summary));
  assert.equal(imported.export.status, '완료');
  console.log(`스모크 import: ${imported.key} v${imported.version} / ${imported.completeness} / 사본 ${imported.export.status}`);
  const listed = JSON.parse(run('list', '--status', '근거없음'));
  assert.equal(listed.docs[0].key, imported.key);
  assert.equal(listed.docs[0].status, '근거없음');
  assert.equal(listed.docs[0].version, 1);
  assert.equal(typeof listed.docs[0].updated, 'string');
  assert.equal(listed.docs[0].open_count, 0);
  assert.equal(listed.docs[0].stale, undefined);
  assert.deepEqual(JSON.parse(run('list', '--ref', 'OrderTable')).docs, []);
  const brief = run('brief', 'OrderForm');
  assert.match(brief, /\[lore component\/OrderForm v1 · 근거없음 · 확인 필요 0\]/u);
  console.log(`스모크 brief: ${brief.split('\n').slice(0, 2).join(' / ')}`);
  const history = run('history', '--target', 'OrderForm');
  assert.deepEqual(JSON.parse(history), { project, history: [] });
  console.log(`스모크 history: ${JSON.stringify(JSON.parse(history))}`);
  const [copy] = JSON.parse(run('export'));
  assert.equal(copy.path, join(home, 'export', project, '_', 'OrderForm.md'));
  assert.equal(copy.hash, hash(readFileSync(copy.path)));
  console.log(`스모크 export: ${copy.project}/_/OrderForm.md ${copy.status} / SHA-256 ${copy.hash}`);
  assert.equal(run('get', 'OrderForm'), summary.trim());
  assert.equal(JSON.parse(run('projects'))[0].id, project);
  assert.deepEqual(JSON.parse(run('projects'))[0].settings.concept_map, concepts);
  assert.ok(JSON.parse(run('profile', 'list')).some((item: { id: string }) => item.id === 'web-app'));
  assert.equal(JSON.parse(run('profile', 'show', 'web-app')).body.doc_types.routine.role, 'routine');
  const profile = JSON.parse(run('profile', 'show', 'winforms-erp'));
  assert.match(profile.files['example.md'], /^# OrderForm 출고 요청 등록/u);
  assert.equal(JSON.parse(run('profile', 'add', fileURLToPath(new URL('../../profiles/winforms-erp/', import.meta.url)))).version,
    profile.body.version);
  assert.match(run('setup'), /미리보기/u);
  assert.equal(existsSync(join(home, 'install-manifest.json')), false);
  assert.equal(existsSync(env.LORE_CLAUDE_HOME), false);
});

test('CLI 품질 검사와 이미지 등록·버전별 조회', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-asset-cli-'));
  const env = { ...process.env, LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  writeFileSync(join(temp.path, 'order.md'), summary.replace('## 입력',
    '### 화면 구성\n\n| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |\n| ① | 저장 | 주문을 저장합니다. | |\n\n## 입력'));
  writeFileSync(join(temp.path, 'bad.md'), summary.replace('주문을 입력한다.', '첫 문장이다. 두 문장이다. 세 문장이다.'));
  writeFileSync(join(temp.path, 'capture.svg'), svg);
  writeFileSync(join(temp.path, 'capture.json'), JSON.stringify({
    format: 'lore-capture/1', doc_key: 'OrderForm', view: 'main', image: 'capture.svg', size: [2, 2],
    regions: [{ id: 'save', label: '저장', kind: 'button', bounds: [0, 0, 1, 1] }],
  }));
  const capture = JSON.parse(readFileSync(join(temp.path, 'capture.json'), 'utf8'));
  writeFileSync(join(temp.path, 'captures.json'), JSON.stringify([capture]));
  writeFileSync(join(temp.path, 'ledger.json'), JSON.stringify({ scope: {}, findings: [] }));
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, status, result.stderr || result.stdout || result.error?.message);
    return JSON.parse(result.stdout);
  };
  const checked = run(0, 'check', 'order.md');
  assert.equal(checked.ok, true);
  assert.equal(checked.rules.find((item: { rule: string }) => item.rule === 'title').pass, true);
  assert.ok(!('passed' in checked));
  assert.equal(run(0, 'check', 'order.md', '--captures', 'captures.json', '--ledger', 'ledger.json').ok, true);
  assert.equal(run(1, 'check', 'bad.md', '--captures', 'captures.json').ok, false);
  assert.equal(existsSync(env.LORE_HOME), false);
  const failed = run(0, 'check', 'bad.md');
  assert.equal(failed.rules.find((item: { rule: string }) => item.rule === 'paragraph_sentences').pass, false);
  writeFileSync(join(temp.path, 'errors.md'), summary.replace('| --- | --- |', '| --- | --- |\n| `saveOrder`에 `null` 전달 | 요청을 멈춥니다. |'));
  const missingRow = run(1, 'check', 'errors.md', '--ledger', 'ledger.json').rules
    .find((item: { rule: string }) => item.rule === 'ledger');
  assert.match(missingRow.issues[0].reason, /row='saveOrder에 null 전달'/u);
  writeFileSync(join(temp.path, 'ledger.json'), JSON.stringify({ scope: {}, findings: [
    { id: 'F1', section: '제한 및 오류', row: 'saveOrder에 null 전달', claim: '요청을 멈춥니다.', kind: 'observed',
      evidence: [{ type: 'error', ref: 'OrderForm.ts', where: 'saveOrder' }] },
  ] }));
  assert.equal(run(0, 'check', 'errors.md', '--ledger', 'ledger.json').ok, true);
  run(0, 'init', project, '--here');
  const doc = run(0, 'import', 'order.md', '--project', project, '--type', 'component', '--key', 'OrderForm');
  const attached = run(0, 'asset', 'put', 'capture.svg', 'capture.json', '--key', 'OrderForm', '--view', 'main', '--base-hash', doc.hash);
  assert.equal(attached.asset.region_count, 1);
  assert.equal(run(0, 'asset', 'list', '--key', 'OrderForm', '--version', '1').assets.length, 0);
  const [listed] = run(0, 'asset', 'list', '--key', 'OrderForm').assets;
  assert.equal(listed.capture.regions[0].no, 1);
  assert.equal(listed.filename, attached.asset.filename);
  assert.equal(hash(readFileSync(join(env.LORE_HOME, 'export', project, '_', 'OrderForm.assets', attached.asset.filename))), hash(svg));
});

test('CLI pending: 설정 손상으로 보관하고 복구 실패 시 원본을 유지합니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-cli-pending-'));
  const home = join(temp.path, 'home');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], {
      cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return status ? result.stderr : result.stdout;
  };
  run(0, 'init', project, '--here');
  const config = join(home, 'config.json');
  writeFileSync(config, '{broken]');
  writeFileSync(join(temp.path, 'order.md'), summary);
  const denied = run(1, 'import', 'order.md', '--project', project, '--type', 'component', '--key', 'OrderForm');
  assert.match(denied, /임시 보관했습니다.*lore pending retry/su);
  const [entry] = JSON.parse(run(0, 'pending', 'list'));
  assert.match(entry.file, /^[0-9a-f-]{36}\.json$/u);
  assert.match(run(1, 'pending', 'retry', entry.file), /보관 파일을 유지했습니다/u);
  assert.deepEqual(JSON.parse(run(0, 'pending', 'list')), [entry]);
  assert.match(run(1, 'pending', 'retry', '../' + entry.file), /JSON 파일 이름/u);
  writeFileSync(config, '{}');
  const saved = JSON.parse(run(0, 'pending', 'retry', entry.file));
  assert.equal(saved.version, 1);
  assert.equal(saved.export.status, '완료');
  assert.equal(saved.content, undefined);
  assert.deepEqual(JSON.parse(run(0, 'pending', 'list')), []);
  assert.equal(run(0, 'get', 'OrderForm'), summary);
});
