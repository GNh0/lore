import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { hash } from '../src/core/files.js';
import { withStore } from '../src/core/lore.js';
import { builtinProfile, builtinProfiles } from '../src/core/profile.js';
import { SQLiteStore } from '../src/store/sqlite.js';
import { testTempDir } from './temp-dir.js';

const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
const summary = '# OrderForm 주문\n\n## 개요\n주문을 입력한다.\n\n## 입력\n주문 번호를 받습니다.\n\n## 동작\n주문 내역을 보여준다.\n'
  + '\n## 결과\n주문 내역을 반환합니다.\n\n## 제한 및 오류\n별도 제한을 두지 않습니다.\n\n| 상황 | 결과 |\n| --- | --- |\n'
  + '\n## 변경 이력\n아직 기록된 변경은 없다.\n';
const project = 'shop-web@acme';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="1" height="1"/></svg>';

type Call = (name: string, args: Record<string, unknown>) => Promise<any>;
async function withMcp(exercise: (call: Call, cwd: string, env: Record<string, string>, listTools: () => ReturnType<Client['listTools']>) => Promise<void>) {
  using temp = testTempDir(join(tmpdir(), 'lore-mcp-'));
  const env = { LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const result = spawnSync(process.execPath, [bin, 'init', project, '--here'], {
    cwd: temp.path, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /SQLite is an experimental feature/u);
  const transport = new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env, cwd: temp.path, stderr: 'pipe' });
  let warnings = '';
  transport.stderr?.on('data', chunk => { warnings += String(chunk); });
  const client = new Client({ name: 'lore-test', version: '0.1.0' });
  const options = { timeout: 3000 };
  let pid: number | null = null;
  try {
    await client.connect(transport, options);
    pid = transport.pid;
    const server = client.getServerVersion();
    const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    assert.deepEqual(server, { name: 'lore', version });
    console.log(`MCP initialize: ${JSON.stringify(server)}`);
    const call = async (name: string, args: Record<string, unknown>) => {
      const response = await client.callTool({ name, arguments: args }, undefined, options);
      const item = (response.content as { type: string; text: string }[])[0];
      assert.equal(item.type, 'text');
      if (response.isError) return { error: item.text };
      return JSON.parse(item.text);
    };
    await exercise(call, temp.path, env, () => client.listTools({}, options));
  } finally {
    await client.close();
    await transport.close();
  }
  assert.ok(pid);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  assert.doesNotMatch(warnings, /SQLite is an experimental feature/u);
}

test('MCP stdio: 도구 계약, 개요·연결·스키마·코드 내역', { timeout: 20_000 }, () => withMcp(async (call, cwd, env, listTools) => {
    const { tools } = await listTools();
    const expected = ['docs_resolve_project', 'docs_resolve_key', 'docs_checklist', 'docs_ledger_get', 'docs_brief',
      'docs_get', 'docs_save', 'docs_list', 'docs_check', 'docs_asset_put', 'docs_asset_list', 'docs_history_add', 'docs_history_list', 'docs_libs_scan',
      'docs_schema_put', 'docs_codes_put'];
    assert.deepEqual(tools.map(tool => tool.name), expected);
    const resolveProperties = tools.find(tool => tool.name === 'docs_resolve_key')?.inputSchema.properties;
    assert.deepEqual(Object.keys(resolveProperties as object), ['cwd', 'file', 'member', 'key', 'type']);
    assert.match(JSON.stringify(tools.find(tool => tool.name === 'docs_asset_put')?.inputSchema), /Canonical Base64 of the image bytes/u);
    const saveProperties = tools.find(tool => tool.name === 'docs_save')?.inputSchema.properties;
    assert.match(JSON.stringify(saveProperties?.ledger), /"columns"/u);
    assert.match(JSON.stringify(saveProperties?.ledger_patch), /"columns"/u);
    assert.match(JSON.stringify(saveProperties?.ledger_patch), /"links"/u);
    assert.ok(tools.every(tool => tool.inputSchema.type === 'object'));
    assert.ok(tools.every(tool => typeof tool.description === 'string' && tool.description.length > 0 && !/[가-힣]/u.test(tool.description)),
      'MCP tool descriptions must be in English');
    console.log(`MCP tools/list: ${tools.map(tool => tool.name).join(', ')}`);
    assert.equal(existsSync(env.LORE_CLAUDE_HOME), false);
    // cwd 생략 시 추측하지 않고 오류 반환
    assert.match((await call('docs_resolve_project', {})).error, /LORE 오류:.*cwd/u);
    assert.match((await call('docs_resolve_key', { file: 'OrderForm.ts' })).error, /LORE 오류:.*cwd/u);
    assert.equal((await call('docs_resolve_project', { cwd: cwd })).project.id, project);
    assert.equal((await call('docs_resolve_key', { cwd: cwd, file: 'OrderForm.ts' })).key, 'OrderForm');
    // 오타 필드, enum, 비밀값 오류를 구체적인 한국어 메시지로 보여 줍니다.
    assert.match((await call('docs_save', { key: 'OrderForm' })).error, /LORE 오류:.*project:/u);
    assert.match((await call('docs_history_add', {
      project, kind: '수정', what: '변경', why: '이유', targets: [{ type: 'component', key: 'OrderForm' }], extraKey: 1,
    })).error, /LORE 오류:.*extraKey/u);
    assert.match((await call('docs_history_add', {
      project, kind: '잘못', what: '변경', why: '이유', targets: [{ type: 'component', key: 'OrderForm' }],
    })).error, /LORE 오류:.*추가.*수정.*버그.*삭제/u);
    assert.match((await call('docs_history_add', {
      project, kind: '수정', what: 'db_password=real_secret_value', why: '이유', targets: [{ type: 'component', key: 'OrderForm' }],
    })).error, /LORE 오류:.*비밀값/u);
    const key = { project, type: 'component', key: 'OrderForm' };
    const plan = await call('docs_checklist', key);
    assert.deepEqual({ exists: plan.exists, key: plan.key, module: plan.module },
      { exists: false, key: 'OrderForm', module: '_' });
    const example = await call('docs_checklist', { ...key, include: ['example'] });
    assert.match(example.example, /^# /u);
    assert.ok(example.example_ledger.findings.length);
    assert.equal(example.template, undefined);
    assert.match((await call('docs_checklist', { project, type: 'columns', include: ['example'] })).example_warning, /예시가 없습니다/u);
    assert.match((await call('docs_checklist', { ...key, key: 'db_password=fixture_value' })).error, /\[key\].*비밀값/u);
    const overview = await call('docs_checklist', { project, type: 'project', include: ['guide', 'template'] });
    assert.deepEqual({ key: overview.key, module: overview.module, exists: overview.exists }, { key: project, module: '_', exists: false });
    for (const id of ['공통 구성요소', '설정 방식', '코드 규칙']) {
      assert.equal(overview.sections.find((section: { id: string }) => section.id === id).optional, true);
    }
    assert.ok(!overview.sections.some((section: { id: string }) => section.id === '공통 컬럼'));
    const common = await call('docs_checklist', { project, type: 'columns' });
    assert.equal(common.key, 'shop-web-acme/common-columns');
    assert.deepEqual(common.sections.map((section: { id: string }) => section.id), ['개요', '공통 컬럼']);
    assert.match(overview.guide, /docs_checklist.*common-columns/u);
    assert.match(overview.guide, /code_group.*docs_codes_put/u);
    const projectDoc = { project, key: project, type: 'project', content: overview.template.replace('{key}', project).replace('{name}', '주문 업무'),
      ledger: { scope: {}, findings: [], checklist: [] }, initial: true };
    assert.match((await call('docs_save', { ...projectDoc, key: 'other' })).error, /프로젝트 개요.*key는 프로젝트 ID/u);
    assert.match((await call('docs_save', { ...projectDoc, module: 'OR' })).error, /프로젝트 개요.*module은 _/u);
    assert.match((await call('docs_save', { ...projectDoc, content: projectDoc.content + '\npassword=synthetic_credential\n' })).error, /비밀값/u);
    for (const title of ['구성', '모듈', '빌드·배포']) {
      assert.match((await call('docs_save', { ...projectDoc, content: projectDoc.content.replace('## ' + title, '## 다른 제목') })).error,
        new RegExp(title + '.*필수 섹션', 'u'));
    }
    assert.match((await call('docs_libs_scan', { project, folder: cwd, extra: true })).error, /지원하지 않는 필드.*extra/u);
    writeFileSync(join(cwd, 'requirements.txt'), 'example-helper==1.4.0\n');
    const scan = await call('docs_libs_scan', { project, folder: cwd });
    assert.equal(scan.library_count, 1);
    assert.deepEqual(scan.manifests, ['requirements.txt']);
    assert.equal(scan.unknown_versions, 0);
    assert.equal(scan.history, undefined);
    const schema = { format: 'lore-schema/1', source: '업무 스키마', tables: [{ name: 'OrderNote', description: '', columns: [
      { name: 'NOTE', type: 'text', nullable: true, pk: false, description: '' },
    ] }] };
    assert.match((await call('docs_schema_put', { project, content: { ...schema, format: 'lore-schema/2' } })).error,
      /content\.format:.*lore-schema\/1/u);
    const rejected = await call('docs_schema_put', { project, content: { ...schema,
      tables: [{ ...schema.tables[0], description: 'password=synthetic_credential' }] } });
    assert.match(rejected.error, /스키마.*tables\.0\.description.*비밀값/u);
    assert.doesNotMatch(rejected.error, /synthetic_credential/u);
    const noteIndex = { name: 'IX_Note', columns: ['NOTE'], unique: false, primary: false };
    const withIndex = (index: unknown) => ({ ...schema, tables: [{ ...schema.tables[0], indexes: [index] }] });
    assert.match((await call('docs_schema_put', { project, content: withIndex({ ...noteIndex, unique: 'false' }) })).error,
      /content\.tables\.0\.indexes\.0\.unique:/u);
    assert.match((await call('docs_schema_put', { project, content: withIndex({ ...noteIndex, clustered: 'false' }) })).error,
      /content\.tables\.0\.indexes\.0\.clustered:/u);
    assert.deepEqual(await call('docs_schema_put', { project, db: 'Orders', content: withIndex(noteIndex) }),
      { project, db: 'Orders', snapshot_id: 1, table_count: 1, column_count: 1, changed_tables: 0 });
    const codes = { format: 'lore-codes/1', source: '업무 코드', groups: [
      { id: 'STATE', name: '주문 상태', codes: [{ value: 'A', name: '접수' }] },
    ] };
    assert.match((await call('docs_codes_put', { project, content: { ...codes, format: 'lore-codes/2' } })).error,
      /content\.format:.*lore-codes\/1/u);
    assert.match((await call('docs_codes_put', { project, content: { ...codes, groups: [codes.groups[0], codes.groups[0]] } })).error,
      /코드 마스터.*groups\.1\.id.*중복/u);
    const codeSecret = await call('docs_codes_put', { project, content: { ...codes, groups: [
      { ...codes.groups[0], codes: [{ value: 'A', name: 'password=synthetic_credential' }] },
    ] } });
    assert.match(codeSecret.error, /코드 마스터.*groups\.0\.codes\.0\.name.*비밀값/u);
    assert.doesNotMatch(codeSecret.error, /synthetic_credential/u);
    assert.deepEqual(await call('docs_codes_put', { project, content: codes }),
      { project, snapshot_id: 1, group_count: 1, code_count: 1, changed_groups: 0 });
    const savedOverview = await call('docs_save', projectDoc);
    assert.equal(savedOverview.completeness, '부분');
    assert.equal(savedOverview.section_issues.length, 8);
    assert.ok(savedOverview.section_issues.some((issue: { section: string }) => issue.section === '코드 규칙'));
    const storedOverview = await call('docs_get', { project, key: project, type: 'project' });
    assert.match(storedOverview.content, /\| example-helper \| 1\.4\.0 \| 패키지 목록 \|/u);
    assert.equal(storedOverview.hash, hash(storedOverview.content));
    assert.equal((await call('docs_checklist', { project, type: 'project' })).exists, true);
    assert.match((await call('docs_save', projectDoc)).error, /이미 문서가 있습니다/u);
    const connectionKey = { project, type: 'connection', key: 'api/approval' };
    const connection = await call('docs_checklist', connectionKey);
    const wire = { from: { kind: 'operation', name: 'api/approval#submit' },
      to: { kind: 'column', name: 'Orders/OrderNote.NOTE' },
      evidence: [{ type: 'tool', ref: 'ApprovalClient', where: 'Submit' }] };
    const connectionDoc = { ...connectionKey, initial: true,
      content: connection.template.replace('{key}', connectionKey.key).replace('{name}', '승인'),
      ledger: { scope: {}, findings: [], checklist: [], links: [wire] } };
    assert.match((await call('docs_save', { ...connectionDoc,
      ledger: { ...connectionDoc.ledger, links: [{ ...wire, evidence: [] }] } })).error, /ledger\.links\.0\.evidence.*근거/u);
    assert.match((await call('docs_save', { ...connectionDoc, key: 'api/../approval' })).error, /key:.*문서 키/u);
    const savedConnection = await call('docs_save', connectionDoc);
    assert.equal(savedConnection.export.status, '완료');
    const changedConnection = await call('docs_save', { ...connectionKey, content: connectionDoc.content, base_hash: savedConnection.hash,
      ledger_patch: { sections: [], links: [{ ...wire, via: 'Submit' }] } });
    assert.equal(changedConnection.version, 2);
    assert.equal(changedConnection.hash, savedConnection.hash);
    assert.deepEqual((await call('docs_ledger_get', connectionKey)).ledger.links, [{ ...wire, via: 'Submit' }]);
}));

test('MCP stdio: 기존 연결 키·제목·장부를 읽고 같은 문서에 다음 버전을 저장', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
  const key = { project, type: 'connection', key: 'api/orders', module: '_' };
  const legacyKey = 'API/Orders-Service.yml';
  const plan = await call('docs_checklist', key);
  const content = (plan.template as string).replace('{key}', key.key).replace('{name}', '주문 연결');
  const legacyNames = new Map([['개요', '이 연결은'], ['입력 및 결과', '송수신 항목'], ['사용처', '쓰는 곳'], ['변경 이력', '수정 이력']]);
  const legacy = content.replace(key.key, legacyKey)
    .replace(/^## (.+)$/gmu, (line, title: string) => legacyNames.has(title) ? '## ' + legacyNames.get(title) : line);
  const base_hash = hash(legacy);
  withStore(() => new SQLiteStore(env.LORE_HOME), store => store.writeDocument({
    ...key, key: legacyKey, current: undefined, pc: 'test', title: legacyKey + ' 주문 연결', content: legacy, hash: base_hash,
    profile_version: plan.profile_version, version: 1, history_id: null, created_at: '2026-01-01T00:00:00Z', worker: 'test',
    completeness: '부분', open_count: 0, sections: [{ section: '이 연결은', status: 'answered', open_count: 0 }],
    ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [
      { id: 'F1', section: '이 연결은', kind: 'observed', claim: '주문을 조회합니다.',
        evidence: [{ type: 'source', ref: 'ReadOrders', where: '등록 함수' }] },
    ], checklist: [{ section: '이 연결은', status: 'answered', open: [] }] },
  }));
  const got = await call('docs_get', key);
  assert.equal(got.content, legacy);
  assert.equal(got.key, key.key);
  assert.equal(got.hash, base_hash);
  assert.equal((await call('docs_get', { ...key, key: legacyKey })).id, got.id);
  assert.equal((await call('docs_checklist', key)).key, key.key);
  assert.equal((await call('docs_list', { project, type: key.type })).docs[0].key, key.key);
  const checked = await call('docs_check', key);
  assert.equal(checked.ok, true);
  assert.equal(checked.sections.find((section: { section: string }) => section.section === '개요').status, 'answered');
  assert.equal((await call('docs_ledger_get', { ...key, sections: ['개요'] })).ledger.findings[0].id, 'F1');
  const exported = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'], {
    cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
  });
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const page = readFileSync(join(cwd, 'wiki', project, '_objects', 'connections', 'api', 'orders', 'api-orders.md'), 'utf8');
  assert.match(page, /^---\ntype: "connection"\nkey: "api\/orders"\nmodule: "_"\nproject: "[^"]+"\ntags: \["lore\/connection"\]\n---\n\n# /u);
  assert.match(page, /## 개요[\s\S]*연결을 사용하는 목적[\s\S]*## 입력 및 결과[\s\S]*## 사용처[\s\S]*## 변경 이력/u);
  const rejected = await call('docs_save', { ...key, base_hash, content: legacy });
  assert.match(rejected.error, /\[개요\].*필수 섹션/u);
  const saved = await call('docs_save', { ...key, base_hash, content });
  assert.equal(saved.version, 2, saved.error);
  assert.equal(saved.id, got.id);
  assert.equal((await call('docs_get', { project, key: legacyKey })).hash, saved.hash);
  const history = await call('docs_history_add', { project, kind: '수정', what: '응답 변경', why: '반환 값을 추가했습니다.',
    targets: [{ type: key.type, key: 'api/orders-endpoint' }] });
  assert.equal(history.targets[0].doc_id, got.id);
  assert.equal((await call('docs_history_list', { project, target: key.key, type: key.type })).history[0].history_id, history.history_id);
  assert.equal((await call('docs_ledger_get', key)).ledger.findings[0].section, '개요');
}));

test('MCP stdio: 연결과 공통 컬럼의 새 키를 정규화하고 별칭으로 조회', { timeout: 20_000 }, () => withMcp(async call => {
  const cases = [
    ['connection', 'db/state.sqlite', 'db/state'],
    ['connection', 'db/Sales_Main', 'db/Sales_Main'],
    ['connection', 'API/Image_Endpoint', 'api/image'],
    ['connection', 'api/imagegen-service-url', 'api/imagegen'],
    ['connection', 'FILE/cache_folder.ini', 'file/cache'],
    ['connection', 'db/stateful-database.json', 'db/stateful'],
    ['connection', 'api/api-gateway', 'api/api'],
    ['columns', 'State_DB.sqlite3/common-columns', 'State/common-columns'],
  ];
  for (const [type, alias, canonical] of cases) {
    const locator = { project, type, key: alias };
    const plan = await call('docs_checklist', locator);
    assert.equal(plan.key, canonical);
    const content = plan.template.replace('{key}', alias).replace('{name}', '업무 연결');
    const input = { ...locator, initial: true, content, ledger: { scope: {}, findings: [], checklist: [] } };
    const saved = await call('docs_save', input);
    assert.equal(saved.key, canonical, saved.error);
    const stored = await call('docs_get', { project, key: canonical });
    assert.equal(stored.id, saved.id);
    assert.equal((await call('docs_get', locator)).id, saved.id);
    assert.equal((await call('docs_check', locator)).ok, true);
    assert.match((await call('docs_save', { ...input, key: canonical })).error, /이미 문서가 있습니다/u);
  }
  assert.match((await call('docs_checklist', { project, type: 'connection', key: 'api/---' })).error, /key:.*문서 키/u);
}));

test('MCP stdio: 프로젝트 키 규칙과 경로 모듈로 파일 멤버의 충돌을 구분', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
  const cli = (...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
  };
  const first = { cwd, file: 'packages/engine/a/src/main.rs' };
  const second = { cwd, file: 'packages/engine/b/src/main.rs' };
  for (const path of ['packages/engine/a/src', 'packages/engine/b/src', 'tools/engine/a/src']) {
    mkdirSync(join(cwd, path), { recursive: true });
    writeFileSync(join(cwd, path, 'main.rs'), '');
  }
  writeFileSync(join(cwd, 'packages/engine/a/Cargo.toml'), '[package]\nname = "engine-alpha"\n');
  writeFileSync(join(cwd, 'packages/engine/b/Cargo.toml'), '[package]\nname = "engine-beta"\n');
  assert.deepEqual(await call('docs_resolve_key', { ...first, key: 'PrepareOrder', type: 'routine' }),
    { project, type: 'routine', key: 'PrepareOrder', module: 'engine-alpha', module_source: 'manifest' });
  assert.equal((await call('docs_resolve_key', first)).module, 'engine-alpha');
  assert.equal((await call('docs_resolve_key', second)).module, 'engine-beta');
  assert.match((await call('docs_resolve_key', { ...first, type: 'routine' })).error, /member.*key/u);
  writeFileSync(join(cwd, '.lore.json'), JSON.stringify({ project, key_rules: [
    { type: 'component', file: '**/{key}.*' }, { type: 'component', file: 'packages/{module}/a/src/{key}.rs' },
  ] }));
  assert.deepEqual(await call('docs_resolve_key', first),
    { project, type: 'component', key: 'main', module: 'engine', module_source: 'rule' });
  for (const [key, module, path] of [['EngineDoc', 'Engine', 'packages/engine'], ['ToolDoc', 'Tools', 'tools/engine']]) {
    const saved = await call('docs_save', { project, type: 'component', key, module, content: summary.replace('OrderForm', key), initial: true,
      ledger: { scope: {}, findings: [], checklist: [] } });
    assert.equal(saved.version, 1, saved.error);
    cli('project', 'set', project, '--module', module + '=실행 모듈', '--module-path', path);
  }
  assert.match((await call('docs_resolve_key', first)).error, /file.*a\/src\/main\.rs.*b\/src\/main\.rs.*member 또는 key/u);
  assert.deepEqual(await call('docs_resolve_key', { cwd, file: 'tools/engine/a/src/main.rs' }),
    { project, type: 'component', key: 'main', module: 'Tools', module_source: 'settings' });
  const target = await call('docs_resolve_key', { ...first, member: 'POST /orders' });
  assert.deepEqual(target, { project, type: 'component', key: 'POST-orders', module: 'Engine', module_source: 'settings' });
  assert.deepEqual(await call('docs_resolve_key', { ...first, key: 'POST-orders' }), target);
  assert.match((await call('docs_resolve_key', { ...second, key: 'POST-orders', type: 'routine' })).error, /같은 문서 키/u);
  assert.deepEqual(await call('docs_resolve_key', { ...second, key: 'ApplyOrder', type: 'routine' }),
    { project, type: 'routine', key: 'ApplyOrder', module: 'Engine', module_source: 'settings' });
  assert.match((await call('docs_resolve_key', { ...first, member: 'start', key: 'Start' })).error, /member와 key 중 하나/u);
  assert.match((await call('docs_resolve_key', { ...first, member: '?/' })).error, /member.*빈 값/u);
  assert.match((await call('docs_resolve_key', { ...first, key: 'Start', type: 'connection' })).error, /type.*사용할 수 없는 문서 종류/u);
  const checklist = await call('docs_checklist', { project, type: target.type, key: target.key, module: target.module });
  assert.deepEqual({ key: checklist.key, module: checklist.module }, { key: 'POST-orders', module: 'Engine' });
  assert.equal((await call('docs_resolve_key', { cwd, file: 'misc/readme.ts' })).module, '_');
  assert.equal((await call('docs_resolve_key', { cwd, file: 'misc/engine/fallback.ts' })).module, '_');

  const mapped = join(cwd, 'mapped-source');
  mkdirSync(mapped);
  writeFileSync(join(mapped, 'Publish.ts'), '');
  unlinkSync(join(cwd, '.lore.json'));
  cli('map', mapped, project);
  const rulesFile = join(cwd, 'rules.json');
  writeFileSync(rulesFile, JSON.stringify([{ type: 'connection', file: '{key}.ts' }]));
  const rejected = spawnSync(process.execPath, [bin, 'project', 'set', project, '--key-rules', rulesFile],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /key_rules\.0\.type/u);
  writeFileSync(rulesFile, JSON.stringify([{ type: 'routine', file: '{key}.ts' }]));
  cli('project', 'set', project, '--key-rules', rulesFile);
  assert.deepEqual(await call('docs_resolve_key', { cwd: mapped, file: 'Publish.ts' }),
    { project, type: 'routine', key: 'Publish', module: '_', module_source: 'none' });
  assert.equal(existsSync(join(mapped, '.lore.json')), false);
  cli('project', 'set', project, '--concept', 'view=none');
  assert.equal((await call('docs_checklist', { project, type: 'component' })).views, false);
  assert.match((await call('docs_checklist', { project, type: 'component', view_names: ['입력'] })).error, /뷰를 지원하지 않습니다/u);
}));

test('MCP docs_check: 번호 없는 도구 모음은 캡처가 없을 때만 허용하고 문장 밀집은 뷰 경로로 표시', { timeout: 20_000 }, () =>
  withMcp(async call => {
    const key = { project, type: 'component', key: 'OrderForm' };
    const plan = await call('docs_checklist', { ...key, view_names: ['주문'], common_toolbar: true });
    const heading = '### 동작';
    const dense = '가'.repeat(130) + ' `order` `amount` `notice`를 확인합니다.';
    const body = (plan.template as string).replace('{key} {name}', 'OrderForm 주문')
      .replace(heading, heading + '\n\n' + dense)
      .replace('## 개요', '## 개요\n\n데이터: ' + dense);
    const table = '### 공통 도구 모음\n\n| 이름 | 하는 일 |\n| --- | --- |\n| 저장 | 주문을 저장합니다. |';
    const toolbar = /### 공통 도구 모음[\s\S]*?(?=\n### 입력)/u;
    const content = toolbar.test(body) ? body.replace(toolbar, table + '\n') : body.replace('### 입력', table + '\n\n### 입력');
    const sourceOnly = await call('docs_check', { ...key, content });
    assert.equal(sourceOnly.ok, true);
    const density = sourceOnly.rules.find((rule: { rule: string }) => rule.rule === 'object_density');
    assert.equal(density.severity, 'warning');
    assert.deepEqual(density.issues.map((issue: { section: string }) => issue.section), [plan.sections
      .find((section: { id: string }) => section.id.endsWith('/ 동작')).id]);
    assert.match(density.issues[0].reason, /관련 사실을 함께/u);
    const capture = { format: 'lore-capture/1', doc_key: key.key, view: 'tab:주문', image: 'capture.svg', size: [2, 2],
      regions: [{ id: 'save', kind: 'button', label: '저장', bounds: [0, 0, 1, 1] }] };
    const pictured = await call('docs_check', { ...key, content, captures: [capture] });
    assert.equal(pictured.ok, false);
    assert.match(JSON.stringify(pictured.rules.find((rule: { rule: string }) => rule.rule === 'capture_numbers').issues), /공통 도구 모음.*번호 열/u);
    const conn = { project, type: 'connection', key: 'api/orders' };
    const connection = await call('docs_checklist', conn);
    const checked = await call('docs_check', { ...conn, content: (connection.template as string).replace('{key} {name}', 'api/orders 주문 연결')
      .replace('## 확인 방법', '## 확인 방법\n\n' + dense) });
    assert.equal(checked.rules.find((rule: { rule: string }) => rule.rule === 'object_density').pass, true);
  }));

test('MCP stdio: 문서·장부·사본·이력', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
    const key = { project, type: 'component', key: 'OrderForm' };
    mkdirSync(join(cwd, 'orders'));
    writeFileSync(join(cwd, 'orders', 'OrderForm.ts'), 'export const order = 1;');
    const sourceBytes = 'export const order = 1;';
    const prepared = await call('docs_ledger_get', {
      ...key, scope_only: true, cwd: cwd, files: ['orders/OrderForm.ts', 'missing.ts'],
      inputs: [{ name: 'usp_ORDER_SAVE', content: 'SELECT 1; \t\r\n\rSELECT 2;\t' }],
    });
    assert.deepEqual(prepared.scope, {
      files: [{ path: 'orders/OrderForm.ts', hash: hash(sourceBytes) }],
      inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('SELECT 1;\n\nSELECT 2;') }], not_read: ['missing.ts'],
    });
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, cwd: cwd, files: ['../foreign.ts'] })).error, /프로젝트/u);
    const saved = await call('docs_save', {
      ...key, content: summary, initial: true, title: '주문 도움말',
      ledger: {
        scope: { files: [{ path: 'orders/OrderForm.ts', hash: hash('export const order = 1;') }], inputs: [], not_read: [] },
        findings: [{ id: 'F1', section: '동작', claim: '주문 내역', kind: 'observed',
          evidence: [{ type: 'data_flow', ref: 'orders/OrderForm.ts', where: 'order' }] }],
        checklist: [],
      },
    });
    assert.equal(saved.version, 1);
    const guardBook = { scope: {}, checklist: [], findings: [{ id: 'F1', section: '동작',
      claim: '관찰했습니다.', kind: 'observed', evidence: [{ type: 'data_flow', ref: 'ReadOrder', where: '입력' }] }] };
    const secretField = await call('docs_save', { ...key, base_hash: saved.hash, content: summary, ledger: {
      ...guardBook, findings: [{ ...guardBook.findings[0], evidence: [{ ...guardBook.findings[0].evidence[0], quote: 'pwd=sample-only' }] }],
    } });
    assert.match(secretField.error, /ledger\.findings\.0\.evidence\.0\.quote.*비밀값/u);
    assert.doesNotMatch(secretField.error, /sample-only/u);
    const union = await call('docs_save', { ...key, base_hash: saved.hash, content: summary, ledger: {
      ...guardBook, findings: [{ ...guardBook.findings[0], evidence: [{ ...guardBook.findings[0].evidence[0], hash: true }] }],
    } });
    assert.match(union.error, /ledger\.findings\.0\.evidence\.0\.hash.*SHA-256 해시 또는 null/u);
    const secretLine = await call('docs_save', { ...key, base_hash: saved.hash, content: '# OrderForm 주문\npwd=sample-only\n' });
    assert.match(secretLine.error, /content.*2행.*비밀값/u);
    assert.doesNotMatch(secretLine.error, /sample-only/u);
    assert.equal(saved.title, '주문 도움말');
    const checklist = await call('docs_checklist', key);
    assert.equal(checklist.exists, true);
    assert.equal(checklist.template, undefined);
    assert.equal(checklist.guide, undefined);
    const guideOnly = await call('docs_checklist', { ...key, include: ['guide'] });
    assert.equal(typeof guideOnly.guide, 'string');
    assert.equal(guideOnly.template, undefined);
    assert.equal(checklist.current.completeness, '부분');
    assert.equal(checklist.thresholds.bullet_sentences, 2);
    assert.deepEqual(checklist.terms, {});
    assert.deepEqual(checklist.markers, { inferred: '(추정)', unknown: '(확인 필요)', needs_runtime: '(실행 확인 필요)' });
    assert.deepEqual(checklist.sections.map((section: { id: string }) => section.id), ['개요', '입력', '동작', '결과', '제한 및 오류', '개발 참고', '변경 이력']);
    assert.deepEqual((await call('docs_checklist', key)).concept_map,
      { entry: null, action: null, input: null, output: null, collection: null, persistence: null, view: null, error: null });
    assert.equal((await call('docs_get', key)).content, summary);
    const savedCheck = await call('docs_check', key);
    assert.equal(savedCheck.ok, true);
    assert.equal(savedCheck.version, saved.version);
    assert.equal(savedCheck.hash, saved.hash);
    assert.deepEqual(savedCheck.sections, saved.sections);
    const failedCheck = await call('docs_check', { ...key, content: summary.replace('주문을 입력한다.', '- 주문을 입력한다.') });
    assert.equal(failedCheck.ok, true);
    assert.equal(failedCheck.version, undefined);
    assert.equal(failedCheck.hash, undefined);
    assert.equal(failedCheck.rules.find((item: { rule: string }) => item.rule === 'section_intro').severity, 'warning');
    assert.match(failedCheck.rules.find((item: { rule: string }) => item.rule === 'section_intro').issues[0].reason, /먼저 설명 문장/u);
    assert.match((await call('docs_save', {
      ...key, key: 'Rejected', initial: true, content: summary,
      ledger: { scope: {}, findings: [], checklist: [] },
    })).error, /\[제목\].*<id> <name>/u);
    const capture = { format: 'lore-capture/1', doc_key: key.key, view: 'main', image: 'capture.svg', size: [2, 2], regions: [] };
    const numbered = { ...capture, regions: [{ id: 'query', label: '조회', kind: 'button', bounds: [0, 0, 1, 1], no: 12 }] };
    const draft = summary.replace('## 입력', '### 화면 구성\n\n| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |\n| ⑫ | 조회 | 주문을 찾습니다. | |\n\n## 입력');
    const empty = { scope: {}, findings: [], checklist: [] };
    assert.equal((await call('docs_check', { ...key, content: draft, captures: [numbered], ledger: empty })).ok, true);
    const beforeSave = await call('docs_check', { ...key, content: draft.replace('⑫', '12번'), captures: [numbered],
      ledger: { ...empty, findings: [{ id: 'F1', section: '동작', kind: 'observed', claim: '찾습니다.' }] } });
    assert.equal(beforeSave.ok, false);
    assert.ok(beforeSave.rules.find((rule: { rule: string }) => rule.rule === 'capture_numbers').issues.some((issue: { reason: string }) => /원형 번호/u.test(issue.reason)));
    assert.deepEqual(beforeSave.rules.find((rule: { rule: string }) => rule.rule === 'ledger').issues.map((issue: { section: string }) => issue.section), ['동작']);
    assert.equal((await call('docs_get', key)).version, 1);
    const put = { ...key, base_hash: saved.hash, view: 'main', capture, image: Buffer.from(svg).toString('base64') };
    assert.match((await call('docs_asset_put', { ...put, view: 'other' })).error, /뷰 이름/u);
    assert.match((await call('docs_asset_put', { ...put, capture: { ...capture,
      regions: [{ ...numbered.regions[0], bounds: [1, 1, 2, 1] }] } })).error, /capture\.regions\.0\.bounds.*이미지 안/u);
    assert.match((await call('docs_asset_put', { ...put, capture: { ...capture,
      regions: [{ id: 'hint', label: 'password=synthetic-only', kind: 'other', bounds: null }] } })).error, /비밀값/u);
    const attached = await call('docs_asset_put', put);
    assert.equal(attached.version, 2);
    assert.equal(attached.export.status, '완료');
    assert.equal(attached.history_id, null);
    assert.deepEqual((await call('docs_history_list', { project })).history, []);
    const list = await call('docs_asset_list', key);
    assert.equal(list.assets[0].sha256, hash(svg));
    assert.equal(list.assets[0].content, undefined);
    assert.match((await call('docs_asset_put', put)).error, /base_hash/u);
    assert.equal((await call('docs_ledger_get', key)).ledger.findings.length, 1);
    // files 전달 시 cwd 필수, 하위 폴더 cwd 및 Windows 역슬래시 경로 정규화
    assert.match((await call('docs_ledger_get', { ...key, files: ['orders/OrderForm.ts'] })).error, /LORE 오류:.*cwd/u);
    assert.equal((await call('docs_ledger_get', { ...key, cwd: join(cwd, 'orders'), files: ['OrderForm.ts'] })).ledger.findings[0].reusable, true);
    assert.equal((await call('docs_ledger_get', { ...key, cwd: cwd, files: ['orders\\OrderForm.ts'] })).ledger.findings[0].reusable, true);
    const sectionLedger = await call('docs_ledger_get', { ...key, sections: ['동작'] });
    assert.equal(sectionLedger.reuse_checked, false);
    assert.deepEqual(sectionLedger.ledger.findings.map((item: { id: string }) => item.id), ['F1']);
    assert.equal(sectionLedger.ledger.findings[0].reusable, undefined);
    assert.deepEqual((await call('docs_ledger_get', { ...key, sections: ['개요'] })).ledger.findings, []);
    const inputs = [{ name: 'CheckOrder', content: 'first' }, { name: 'CheckOrder', content: 'second' }];
    assert.match((await call('docs_ledger_get', { ...key, inputs })).error, /inputs.*중복/u);
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, inputs })).error, /inputs.*중복/u);
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, sections: ['동작'] })).error, /sections/u);
    const tracked = { project, type: 'component', status: '부분', ref: 'ORDERS/ORDERFORM.TS', stale: cwd };
    const fresh = await call('docs_list', tracked);
    assert.equal(fresh.docs.length, 1);
    assert.equal(fresh.docs[0].key, 'OrderForm');
    assert.equal(fresh.docs[0].status, '부분');
    assert.equal(fresh.docs[0].stale, false);
    assert.equal(fresh.docs[0].scope_files, undefined);
    const file = join(cwd, 'orders', 'OrderForm.ts');
    writeFileSync(file, 'export const order = 2;');
    assert.equal((await call('docs_list', tracked)).docs[0].stale, true);
    const stale = spawnSync(process.execPath, [bin, 'stale', cwd, '--project', project], {
      cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(stale.status, 0, stale.stderr);
    assert.deepEqual(JSON.parse(stale.stdout).docs.map((item: { key: string }) => item.key), ['OrderForm']);
    unlinkSync(file);
    assert.equal((await call('docs_list', tracked)).docs[0].stale, true);
    writeFileSync(file, sourceBytes);
    assert.deepEqual((await call('docs_list', { ...tracked, status: '완료' })).docs, []);
    assert.match((await call('docs_list', { ...tracked, stale: true })).error, /stale.*string/u);
    const brief = await call('docs_brief', key);
    assert.equal(brief.version, 2);
    assert.doesNotMatch(brief.summary, /<!--|이력 #/u);
    const current = await call('docs_get', key);
    const corrected = await call('docs_save', { ...key, base_hash: current.hash,
      content: current.content.replace('주문을 입력한다.', '- 주문을 입력합니다.\n\n' + '- 요약 내용입니다.\n'.repeat(40)) });
    assert.equal(corrected.version, 3);
    assert.equal(corrected.history_id, null);
    assert.equal((await call('docs_ledger_get', key)).ledger.findings.length, 1);
    const shortened = await call('docs_brief', key);
    assert.equal(shortened.truncated, true);
    assert.equal(shortened.summary.split('\n').length, 40);
    assert.match(shortened.summary, /생략.*docs_get/u);
    const history = await call('docs_history_add', {
      project, kind: '수정', what: '주문 내역을 변경했다', why: '조건을 더 명확하게 했다',
      targets: [{ type: key.type, key: key.key }],
    });
    assert.equal(history.hist_no, 1);
    assert.equal((await call('docs_history_list', { project })).history[0].history_id, history.history_id);
    const secondHistory = await call('docs_history_add', {
      project, kind: '수정', what: '입력 순서를 바꿨습니다.', why: '필수 항목부터 입력합니다.',
      targets: [{ type: key.type, key: key.key }],
    });
    const latest = await call('docs_history_list', { project, limit: 1 });
    assert.deepEqual(latest.history.map((item: { history_id: number }) => item.history_id), [secondHistory.history_id]);
    assert.equal(latest.truncated, true);
    assert.match((await call('docs_history_list', { project, limit: 0 })).error, /limit/u);

    const columnEvidence = { type: 'source', ref: 'orders/OrderForm.ts', where: 'order' };
    const column = { table: 'OrderData', column: 'STATUS', label: '상태', evidence: [columnEvidence],
      values: [{ value: 'P ', meaning: '대기', kind: 'observed' }] };
    const other = { table: column.table, column: 'QUANTITY', label: '수량', evidence: [columnEvidence] };
    const initial = { ...key, key: 'OrderDataView', content: summary.replace('OrderForm', 'OrderDataView'), initial: true };
    const saveColumns = { ...initial, ledger: { scope: prepared.scope, findings: [], checklist: [], columns: [column, other] } };
    assert.match((await call('docs_save', { ...saveColumns, ledger: { ...saveColumns.ledger, columns: [{ ...column, label: ' ' }] } })).error,
      /ledger\.columns\.0\.label.*빈 값/u);
    assert.match((await call('docs_save', { ...saveColumns, ledger: { ...saveColumns.ledger, columns: [{ ...column, evidence: [
      { ...columnEvidence, quote: 'password=synthetic_credential' },
    ] }] } })).error, /비밀값/u);
    assert.equal((await call('docs_checklist', { ...key, key: initial.key })).exists, false);
    const savedColumns = await call('docs_save', saveColumns);
    assert.equal(savedColumns.version, 1);
    assert.equal(savedColumns.completeness, '부분');
    assert.deepEqual((await call('docs_ledger_get', { ...key, key: initial.key })).ledger.columns, [column, other]);
    const updated = { ...column, column: 'status', values: [{ value: 'P ', meaning: '준비', kind: 'inferred' }] };
    const patch = { ...key, key: initial.key, content: initial.content, base_hash: savedColumns.hash,
      ledger_patch: { sections: [], columns: [updated] } };
    assert.match((await call('docs_save', { ...patch, ledger_patch: { ...patch.ledger_patch, columns: [{
      ...updated, values: [{ value: 'P ', meaning: '준비', kind: 'unknown' }],
    }] } })).error, /ledger_patch\.columns\.0\.values\.0\.kind.*observed.*inferred/u);
    assert.match((await call('docs_save', { ...patch, ledger_patch: { sections: [], columns: [] } })).error,
      /ledger_patch\.sections.*섹션 또는 컬럼/u);
    assert.match((await call('docs_save', { ...patch, ledger_patch: { sections: [], columns: [
      { ...updated, values: [{ value: 'P ', meaning: 'password=synthetic_credential', kind: 'inferred' }] },
    ] } })).error, /비밀값/u);
    const patched = await call('docs_save', patch);
    assert.equal(patched.version, 2);
    assert.equal(patched.hash, savedColumns.hash);
    assert.deepEqual((await call('docs_ledger_get', { ...key, key: initial.key })).ledger.columns, [
      other, { ...updated, evidence: [{ ...columnEvidence, hash: hash(sourceBytes) }] },
    ]);

}));

test('MCP stdio: 탭별 캡처·공통 도구 모음 검증', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
    const empty = { scope: {}, findings: [], checklist: [] };
    const capture = { format: 'lore-capture/1', doc_key: 'OrderForm', view: 'main', image: 'capture.svg', size: [2, 2], regions: [] };
    const screenProject = 'shipping-demo';
    const screenRoot = join(cwd, 'shipping');
    mkdirSync(screenRoot);
    const initScreen = spawnSync(process.execPath,
      [bin, 'init', screenProject, '--folder', screenRoot, '--profile', 'winforms-erp'], {
        cwd: cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
      });
    assert.equal(initScreen.status, 0, initScreen.stderr);
    const screen = { project: screenProject, type: 'screen', key: 'OrderForm' };
    withStore(() => new SQLiteStore(env.LORE_HOME), store => store.setProjectSettings(screenProject,
      { concept_map: { screen: '창 등록 함수', list: '조회 목록', save_path: '저장 호출', entry: '메뉴 선언' } }));
    const concept = spawnSync(process.execPath, [bin, 'project', 'set', screenProject, '--concept', 'collection=null'], {
      cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(concept.status, 0, concept.stderr);
    assert.deepEqual(JSON.parse(concept.stdout).settings.concept_map,
      { entry: '메뉴 선언', collection: null, persistence: '저장 호출' });
    const single = await call('docs_checklist', screen);
    assert.equal(single.concept_map.entry, '메뉴 선언');
    assert.equal(single.concept_map.collection, null);
    assert.equal(single.concept_map.persistence, '저장 호출');
    assert.equal(single.concept_map.action, 'control event handler');
    assert.equal(single.template_scope, 'single');
    assert.ok(single.sections.some((section: { id: string }) => section.id === '입력 규칙'));
    assert.match((await call('docs_checklist', { ...screen, common_toolbar: true })).error, /view_names/u);
    const view_names = ['주문', 'tab:출고'];
    const views = await call('docs_checklist', { ...screen, view_names, common_toolbar: true });
    assert.equal(views.template_scope, 'views');
    assert.ok(views.sections.some((section: { id: string }) => section.id === '주문 탭 / 공통 도구 모음'));
    assert.deepEqual(views.sections.filter((section: { id: string }) => section.id.endsWith('/ 입력 규칙'))
      .map((section: { id: string }) => section.id), ['주문 탭 / 입력 규칙', '출고 탭 / 입력 규칙']);
    const devNotes = views.sections.find((section: { id: string }) => section.id === '개발 참고');
    assert.deepEqual(devNotes.needs, ['common_code']);
    assert.deepEqual(devNotes.optional_needs, ['config', 'resource']);
    assert.equal((await call('docs_checklist', { ...screen, view_names })).template.includes('공통 도구 모음'), false);
    assert.match(views.template, /## 주문 탭[\s\S]*## 출고 탭/u);
    const numberTable = '| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |';
    const panelRow = '| ⑫ ⑬ | 요청 정보 | 날짜를 확인합니다. | |';
    const toolbarNote = '권한이 있어야 저장할 수 있습니다.';
    const content = (views.template as string).replace('{key} {name}', 'OrderForm 주문 등록')
      .replace(/(### 공통 도구 모음\n\n)<!--[^\n]+-->\n\n/u, '$1')
      .replace('### 공통 도구 모음\n\n' + numberTable,
        '### 공통 도구 모음\n\n' + numberTable + '\n| ① | 저장 | 요청을 저장합니다. | |\n\n' + toolbarNote)
      .replace('#### 입력 항목: {입력 패널 이름}\n\n' + numberTable,
        '#### 입력 항목: 요청 정보\n\n' + numberTable + '\n' + panelRow + '\n| | 메모 | 설명을 적습니다. | |')
      .replace('### 입력 규칙\n\n', '### 입력 규칙\n\n- 수량을 고치면 합계를 다시 계산합니다.\n\n');
    const shared = { id: 'panel', kind: 'input', label: '요청 정보', bounds: [0, 0, 1, 1], shared: true };
    const caption = { ...shared, id: 'caption', kind: 'group' };
    const saveRegion = { ...shared, id: 'save', kind: 'button', no: 1, shared: false };
    const first = { ...capture, view: 'tab:주문', regions: [saveRegion, { ...shared, no: 12 }, { ...caption, no: 13 },
      { id: 'memo', label: '메모', kind: 'input', bounds: null }] };
    const unnumbered = { id: 'extra', label: '2번 메모 | <미리 보기>', kind: 'other', bounds: null, hidden_at_runtime: true };
    const second = { ...capture, view: 'tab:출고', regions: [saveRegion, { ...shared, hidden_at_runtime: true }, caption, unnumbered] };
    const badAlias = { ...second, view: 'tab:다른 탭' };
    const toolbarId = '주문 탭 / 공통 도구 모음';
    const evidence = { ...empty, findings: [{ id: 'F1', section: '개요', claim: '주문을 입력합니다.',
      kind: 'observed', evidence: [{ type: 'designer', ref: 'OrderForm.Designer.cs', where: 'InitializeComponent' }] },
    { id: 'F2', section: '개발 참고', claim: '공통 저장 경로를 사용합니다.', kind: 'observed',
      evidence: [{ type: 'common_code', ref: 'BaseForm.cs', where: 'Save' }] }],
    checklist: [{ section: '개요', status: 'answered' }] };
    const draftArgs = { ...screen, content, captures: [{ ...capture, view: 'form' }, second, first], ledger: evidence };
    const plan = await call('docs_check', draftArgs);
    assert.equal(plan.ok, true, JSON.stringify(plan.rules.filter((rule: { severity: string; pass: boolean }) => rule.severity === 'error' && !rule.pass)));
    assert.equal(plan.rules.find((rule: { rule: string }) => rule.rule === 'view_content').pass, true);
    assert.equal(plan.sections.find((section: { section: string }) => section.section === toolbarId).status, 'unresolved');
    assert.equal(plan.sections.find((section: { section: string }) => section.section === '변경 이력').status, 'answered');
    assert.equal(plan.sections.find((section: { section: string }) => section.section === '개발 참고').status, 'answered');
    const optionalEvidence = await call('docs_check', { ...draftArgs, ledger: { ...evidence, findings: [...evidence.findings,
      { id: 'F3', section: '개발 참고', claim: '표시 설정과 문구 리소스를 사용합니다.', kind: 'observed',
        evidence: ['config', 'resource'].map(type => ({ type, ref: 'OrderForm.settings', where: '표시' })) },
      { id: 'F5', section: '개발 참고', claim: '외부 문구를 참조하지 않습니다.', kind: 'observed',
        evidence: [{ type: 'designer', ref: 'OrderForm.Designer.cs', where: 'InitializeComponent' }],
        negative: true, searched: 'OrderForm / InitializeComponent', satisfies: ['resource'] },
    ] } });
    assert.equal(optionalEvidence.ok, true);
    const oldBody = content.replace(/^### 입력 규칙\n\n(?:- 수량을 고치면 합계를 다시 계산합니다\.\n\n)?/gmu, '');
    assert.equal((await call('docs_check', { ...draftArgs, content: oldBody })).ok, true);
    const cells = await call('docs_check', { ...draftArgs, content: content.replace('날짜를 확인합니다.', '날짜를 확인합니다. 메모를 표시합니다.') });
    assert.equal(cells.ok, true);
    assert.equal(cells.rules.find((item: { rule: string }) => item.rule === 'cell_sentences').pass, false);
    assert.equal(cells.rules.find((item: { rule: string }) => item.rule === 'cell_sentences').severity, 'warning');
    const mismatch = await call('docs_check', { ...draftArgs,
      content: content.replace('## 개발 참고\n', '## 개발 참고\n\n표시 방식은 미확인입니다 (확인 필요).\n'),
      ledger: { ...evidence, findings: [...evidence.findings, { id: 'F4', section: '데이터 흐름',
        claim: '다음 단계는 미확인입니다.', kind: 'unknown', open: '호출 경로를 추적합니다.' }] },
    });
    const differences = mismatch.rules.find((item: { rule: string }) => item.rule === 'ledger').issues;
    assert.equal(mismatch.ok, false);
    assert.deepEqual(differences.map((issue: { section: string }) => issue.section), ['데이터 흐름', '개발 참고']);
    assert.match(differences[0].reason, /본문에 .*표기 없음.*F4/u);
    assert.match(differences[1].reason, /장부에 .*결론 없음/u);
    assert.equal(typeof differences[1].line, 'number');
    assert.ok(plan.rules.find((rule: { rule: string }) => rule.rule === 'ledger_status').issues.some(
      (issue: { section: string; reason: string }) => issue.section === '개요' && issue.reason.includes('call_site')));
    const rule = (result: { rules: { rule: string; issues: { reason: string }[] }[] }) =>
      result.rules.find(rule => rule.rule === 'capture_numbers')!.issues.map(issue => issue.reason).join('; ');
    const extra = await call('docs_check', { ...draftArgs, content: content.replace('⑫ ⑬', '⑫ ⑭') });
    assert.equal(extra.ok, false);
    assert.match(rule(extra), /없는 번호: ⑭.*빠졌습니다: ⑬/u);
    assert.match(rule(await call('docs_check', { ...draftArgs, content: content.replace('⑫ ⑬', '⑫ ⑫ ⑬') })), /중복된 번호: ⑫/u);
    assert.match(rule(await call('docs_check', { ...draftArgs,
      captures: [{ ...second, regions: [saveRegion, { ...shared, no: 12, shared: false }, { ...caption, no: 13 }] }, first] })),
    /빠졌습니다: ⑫/u);
    assert.match(rule(await call('docs_check', { ...draftArgs, captures: [{ ...capture, view: 'form' }] })), /전체 form 캡처를 빼고/u);
    const typoToolbar = content.replace('| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |\n| ① | 저장',
      '| 번호 | 이름 | 하는 일 | 관련 | 오타1 | 오타2 |\n| --- | --- | --- | --- | --- | --- |\n| ① | 저장');
    assert.equal((await call('docs_check', { ...draftArgs, content: typoToolbar })).ok, false);
    const longNote = await call('docs_check', { ...draftArgs, content: content.replace(toolbarNote, toolbarNote + '\n\n두 번째 문장입니다.') });
    assert.equal(longNote.ok, true);
    assert.equal(longNote.rules.find((item: { rule: string }) => item.rule === 'view_content').pass, false);
    const schemaError = await call('docs_check', {
      ...draftArgs, ledger: { ...empty, scope: { inputs: [{ name: 'usp_ORDER_SAVE', sha256: hash('test') }] } },
    });
    assert.match(schemaError.error, /ledger\.scope\.inputs\.0\.hash[\s\S]*sha256/u);
    const secret = await call('docs_check', { ...draftArgs, ledger: { ...evidence, findings: [{
      ...evidence.findings[0], evidence: [{ ...evidence.findings[0].evidence[0], quote: 'password=synthetic-sample' }],
    }] } });
    assert.equal(secret.ok, false);
    assert.doesNotMatch(JSON.stringify(secret), /synthetic-sample/u);
    const screenDoc = await call('docs_save', { ...screen, content, ledger: evidence, initial: true });
    assert.equal(screenDoc.title, 'OrderForm 주문 등록');
    assert.equal(screenDoc.version, 1);
    assert.deepEqual(screenDoc.section_issues, plan.rules.find((item: { rule: string }) => item.rule === 'ledger_status').issues);
    assert.equal(screenDoc.sections.find((item: { section: string }) => item.section === '변경 이력').status, 'answered');
    const image = Buffer.from(svg).toString('base64');
    const batch = { ...screen, base_hash: screenDoc.hash,
      assets: [{ view: '출고', image, capture: second }, { view: 'tab:주문', image, capture: first }] };
    assert.match((await call('docs_asset_put', { ...batch, assets: [{ ...batch.assets[0],
      capture: { ...second, regions: [{ ...unnumbered, hidden_at_runtime: 'true' }] } }, batch.assets[1]] })).error, /hidden_at_runtime/u);
    assert.match((await call('docs_asset_put', { ...batch, assets: [
      { ...batch.assets[0], capture: badAlias }, batch.assets[1],
    ] })).error, /view.*capture\.view/u);
    assert.match((await call('docs_asset_put', { ...batch, assets: [
      batch.assets[1], { ...batch.assets[0], capture: { ...second, regions: [saveRegion, { ...shared, no: 15 }, caption] } },
    ] })).error, /공통 영역 번호/u);
    assert.equal((await call('docs_get', screen)).version, 1);
    assert.equal((await call('docs_asset_list', screen)).assets.length, 0);
    const batchSaved = await call('docs_asset_put', batch);
    assert.equal(batchSaved.version, 2, batchSaved.error);
    assert.equal(batchSaved.history_id, null);
    assert.equal(batchSaved.export.status, '완료');
    assert.equal(batchSaved.assets.length, 2);
    assert.deepEqual(Object.keys(batchSaved.assets[0]), ['view', 'filename', 'sha256', 'region_count']);
    assert.equal(batchSaved.assets[0].region_count, 4);
    const bodyWithImages = readFileSync(batchSaved.export.path, 'utf8');
    assert.match(bodyWithImages, /!\[주문 화면\].*\n<!-- \/lore:screen -->\n\n### 공통 도구 모음/u);
    assert.match(bodyWithImages, /!\[출고 화면\].*\n\n\| 영역 \| 실행 상태 \|\n\| --- \| --- \|\n\| ⑫ \| 실행 중 숨김 \|/u);
    assert.equal((bodyWithImages.match(/실행 중 숨김/gu) ?? []).length, 2);
    assert.match(bodyWithImages, /\| &#50;번 메모 &#124; &#60;미리 보기&#62; \| 실행 중 숨김 \|/u);
    const storedAssets = await call('docs_asset_list', screen);
    assert.equal(storedAssets.assets.find((asset: { view: string }) => asset.view === 'tab:출고').capture.regions[1].hidden_at_runtime, true);
    assert.equal((await call('docs_check', screen)).ok, true);
    for (const asset of batchSaved.assets) {
      assert.ok(bodyWithImages.includes(`OrderForm.assets/${asset.filename}`));
      assert.equal(hash(readFileSync(join(dirname(batchSaved.export.path), 'OrderForm.assets', asset.filename))), asset.sha256);
    }
    assert.equal((await call('docs_asset_put', { ...batch, base_hash: batchSaved.hash })).duplicate, true);
    assert.equal((await call('docs_asset_list', { ...screen, version: 1 })).assets.length, 0);
    const ledgerOnly = await call('docs_save', { ...screen, base_hash: batchSaved.hash, content: bodyWithImages,
      ledger: { ...evidence, findings: [] } });
    assert.equal(ledgerOnly.version, 3);
    assert.equal(ledgerOnly.hash, batchSaved.hash);
    assert.equal((await call('docs_get', screen)).title, 'OrderForm 주문 등록');
    const visible = await call('docs_asset_put', { ...screen, ...batch.assets[0], base_hash: ledgerOnly.hash,
      capture: { ...second, regions: [saveRegion, shared, caption] } });
    assert.equal(visible.version, 4);
    assert.doesNotMatch(readFileSync(visible.export.path, 'utf8'), /실행 중 숨김/u);
}));

test('MCP docs_check: 내장 프로필의 문서 양식을 같은 프로필로 검사합니다.', { timeout: 20_000 }, () =>
  withMcp(async call => {
    for (const profile of builtinProfiles) {
      const bundle = builtinProfile(profile)!;
      for (const [type, definition] of Object.entries(bundle.body.doc_types)) {
        const key = type === 'connection' ? 'api/approval' : type === 'columns' ? 'Orders/common-columns' : 'OrderForm';
        const content = bundle.files['templates/' + definition.template].replace('{key}', key).replace('{name}', '주문 처리');
        const result = await call('docs_check', { profile, type, content });
        assert.equal(result.ok, true, profile + '/' + type + ': ' + (result.error
          ?? JSON.stringify(result.rules?.filter((rule: { severity: string; pass: boolean }) => rule.severity === 'error' && !rule.pass))));
      }
    }
  }));

test('MCP docs_check: 문체 다섯 가지는 경고만 내고 구체적인 문장과 행에는 경고하지 않음', { timeout: 20_000 }, () =>
  withMcp(async call => {
    const content = summary
      .replace('주문 번호를 받습니다.', '주문 번호를 받습니다.\n\n| 항목 | 필수 | 설명 |\n| --- | --- | --- |\n'
        + '| 주문 번호 | 아니오 | `first`, `second`, `third`를 묶습니다. |\n'
        + '| 상태 | 아니요 | `first`, `second`를 묶습니다. |')
      .replace('주문 내역을 보여준다.', '주문 내역(당일분)을 표시(요약형)합니다.\n\n'
        + '제공된 자료만으로는 결과를 확인할 수 없습니다 (확인 필요).\n\n'
        + '현재 확인할 수 없습니다. (확인 필요)\n\n'
        + '실제 화면은 실행 환경에서 확인합니다 (실행 확인 필요).\n\n'
        + '`fetchOrder`의 응답 상태는 확인되지 않았다 (확인 필요).\n\n'
        + '주문을 가져옵니다(기본값). 이어서 표시합니다(요약형).\n\n'
        + '`resolve(a)`와 `render(b)`를 호출합니다.')
      .replace('| 상황 | 결과 |\n| --- | --- |', '| 상황 | 결과 | 조치 |\n| --- | --- | --- |\n'
        + '| 입력 없음 | 실행으로 확인 | 응답을 확인합니다 (실행 확인 필요). |\n'
        + '| 형식 불일치 | (실행 확인 필요) | 응답을 확인합니다. |\n'
        + '| 연결 끊김 | 재시도 횟수를 확인합니다 (실행 확인 필요). | 화면을 확인합니다. |');
    const checked = await call('docs_check', { content });
    assert.equal(checked.ok, true, checked.error);
    const rules = [
      ['cell_identifiers', '입력', ['| 주문 번호'], /식별자 세 개/u],
      ['required_spelling', '입력', ['| 주문 번호'], /아니요/u],
      ['sentence_parentheses', '동작', ['주문 내역(당일분)'], /괄호가 두 쌍/u],
      ['meta_sentence', '동작', ['제공된 자료', '현재 확인할 수', '실제 화면은'], /확인할 동작이나 설정/u],
      ['runtime_only_result', '제한 및 오류', ['| 입력 없음', '| 형식 불일치'], /어떤 결과/u],
    ] as const;
    const lines = content.split('\n');
    for (const [name, section, prefixes, reason] of rules) {
      const rule = checked.rules.find((candidate: { rule: string }) => candidate.rule === name);
      assert.equal(rule.severity, 'warning', name);
      assert.equal(rule.pass, false, name);
      assert.deepEqual(rule.issues.map((issue: { section: string; line: number }) => [issue.section, issue.line]),
        prefixes.map(prefix => [section, lines.findIndex(line => line.startsWith(prefix)) + 1]), name);
      assert.match(rule.issues[0].reason, reason);
    }
    const findings = [{ id: 'F1', section: '동작', kind: 'unknown', claim: '응답 상태가 확인되지 않았습니다.',
      open: '호출 응답을 읽습니다.', evidence: [] },
    { id: 'F9', section: '동작', kind: 'needs_runtime', claim: '실제 화면을 확인합니다.', open: '화면을 띄워 확인합니다.', evidence: [] },
    ...['입력 없음', '형식 불일치', '연결 끊김'].map((row, at) => ({
      id: 'F' + (at + 2), section: '제한 및 오류', kind: 'needs_runtime', row, claim: row,
      open: '해당 조건에서 응답을 확인합니다.', evidence: [],
    }))];
    const saved = await call('docs_save', { project, type: 'component', key: 'OrderForm', initial: true, content,
      ledger: { scope: {}, findings, checklist: [] } });
    assert.equal(saved.version, 1, saved.error);
    assert.equal(saved.open_count, 5);
  }));

test('MCP 소스 트리: 라이브러리 안의 객체는 라이브러리/객체 키로 나뉘고 위키는 모듈 → 라이브러리 → 문서로 이어짐', { timeout: 30_000 }, () =>
  withMcp(async (call, cwd, env) => {
    mkdirSync(join(cwd, 'approval'));
    writeFileSync(join(cwd, 'approval', 'lib_one.pbl'), 'library');
    writeFileSync(join(cwd, 'approval', 'form_two.ts'), 'export {}');
    const resolve = (file: string, member?: string) => call('docs_resolve_key', { cwd, file, member, type: 'component' });
    assert.equal((await resolve('approval/lib_one.pbl', 'w_request')).key, 'w_request');
    const set = spawnSync(process.execPath, [bin, 'project', 'set', project, '--tree', 'source'],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(set.status, 0, set.stderr);
    const grouped = await resolve('approval/lib_one.pbl', 'w_request');
    assert.equal(grouped.key, 'lib_one/w_request');
    assert.equal((await resolve('approval/form_two.ts')).key, 'form_two');
    assert.equal((await resolve('approval/form_two.ts', 'form_two')).key, 'form_two');
    const content = summary.replace('# OrderForm 주문', '# lib_one/w_request 결재 요청');
    const columns = [{ db: 'Approvals', table: 'APPROVAL_HEAD', column: 'REQ_NO', label: '요청 번호',
      evidence: [{ type: 'source', ref: 'd_request.srd', where: 'column req_no', quote: 'dbname="APPROVAL_HEAD.REQ_NO"' }] }];
    const saved = await call('docs_save', { project, type: 'component', key: grouped.key, module: 'approval', initial: true, content,
      ledger: { scope: {}, findings: [], checklist: [], columns, links: [
        { from: { kind: 'field', name: '요청 번호', control: 'dw_head', binding: 'req_no' }, to: { kind: 'param', name: 'lib_one/w_request.req_no' }, evidence: [{ type: 'source', ref: 'lib_one.pbl', where: 'w_request.ue_save' }] },
        { from: { kind: 'param', name: 'lib_one/w_request.req_no' }, to: { kind: 'column', name: 'Approvals/APPROVAL_HEAD.REQ_NO' }, evidence: [{ type: 'source', ref: 'lib_one.pbl', where: 'w_request.ue_save' }] }] } });
    assert.equal(saved.key, 'lib_one/w_request', saved.error);
    const exported = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);
    assert.deepEqual(JSON.parse(exported.stdout).wiki.projects[0].schema_pending,
      [{ db: 'approvals', table: 'APPROVAL_HEAD', reason: 'not_checked', docs: ['lib_one/w_request'] }]);
    const failed = spawnSync(process.execPath, [bin, 'schema', 'unavailable', '--project', project, '--db', 'Approvals', '--reason', '읽기 전용 계정 권한 없음'],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(failed.status, 0, failed.stderr);
    const again = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.deepEqual(JSON.parse(again.stdout).wiki.projects[0].schema_pending,
      [{ db: 'approvals', table: 'APPROVAL_HEAD', reason: 'unavailable', detail: '읽기 전용 계정 권한 없음', docs: ['lib_one/w_request'] }]);
    const root = join(cwd, 'wiki', project, 'approval');
    const doc = readFileSync(join(root, 'lib_one', 'w_request', 'w_request.md'), 'utf8');
    assert.match(doc, /data-href="\.\.\/\.\.\/approval\.md" href="\.\.\/\.\.\/approval\.md">approval<\/a> \/ \[lib_one\]\(\.\.\/lib_one\.md\)/u);
    assert.match(readFileSync(join(root, 'approval.md'), 'utf8'), /^---\ntags: \["lore\/module"\]\n---[\s\S]*\| \[lib_one\]\(lib_one\/lib_one\.md\) \| 1 \|/u);
    assert.match(readFileSync(join(root, 'lib_one', 'lib_one.md'), 'utf8'), /\[lib_one\/w_request\]\(w_request\/w_request\.md\)/u);
    assert.equal(existsSync(join(root, 'lib_one', 'w_request', '_w_request-history.md')), true);
    // Without an imported schema the save mapping still lists the column, as plain text.
    assert.match(doc, /\| 요청 번호 \| req_no \| Approvals\/APPROVAL_HEAD\.REQ_NO \|/u);
  }));

test('MCP docs_check: 코드식 상황, 반복 조치, 다른 문서와 같은 문장은 경고만 냄', { timeout: 30_000 }, () =>
  withMcp(async call => {
    const errors = '| 상황 | 결과 | 조치 |\n| --- | --- | --- |\n'
      + '| onSave · rows = 0 | 선택하라는 메시지를 표시합니다. | 이벤트를 다시 확인합니다. |\n'
      + '| submit.clicked 처리 중 실패 | 다시 시도하라는 메시지를 표시합니다. | 잠시 뒤 다시 저장합니다. |\n'
      + '| 합계 = 수량 × 단가가 맞지 않음 | 금액을 확인하라는 메시지를 표시합니다. | 수량과 단가를 고칩니다. |\n'
      + '| 저장할 행이 없음 | 저장할 자료가 없다는 메시지를 표시합니다. | 이벤트를 다시 확인합니다. |\n'
      + '| 결재선이 비어 있음 | 결재선을 지정하라는 메시지를 표시합니다. | 이벤트를 다시 확인합니다. |';
    const shared = '결재 조건이나 입력 검증에 걸리면 해당 메시지를 표시합니다.';
    const body = (name: string) => summary.replace('# OrderForm 주문', '# ' + name + ' 주문')
      .replace('주문 내역을 보여준다.', shared).replace('| 상황 | 결과 |\n| --- | --- |', errors);
    for (const name of ['FormA', 'FormB', 'FormC']) {
      const findings = ['onSave · rows = 0', 'submit.clicked 처리 중 실패', '합계 = 수량 × 단가가 맞지 않음', '저장할 행이 없음', '결재선이 비어 있음']
        .map((row, at) => ({ id: 'E' + at, section: '제한 및 오류', kind: 'observed', row, claim: row,
          evidence: [{ type: 'error', ref: name + '.ts', where: 'onSave' }] }));
      const saved = await call('docs_save', { project, type: 'component', key: name, initial: true, content: body(name),
        ledger: { scope: {}, findings, checklist: [] } });
      assert.equal(saved.version, 1, saved.error);
    }
    const checked = await call('docs_check', { project, type: 'component', key: 'FormD', content: body('FormD') });
    assert.equal(checked.ok, true, checked.error);
    const rule = (name: string) => checked.rules.find((item: { rule: string }) => item.rule === name);
    assert.equal(rule('code_condition').severity, 'warning');
    assert.deepEqual(rule('code_condition').issues.map((issue: { line: number }) => body('FormD').split('\n')[issue.line - 1].split(' | ')[0]),
      ['| onSave · rows = 0', '| submit.clicked 처리 중 실패']);
    assert.equal(rule('repeated_action').issues.length, 3);
    assert.equal(rule('shared_sentences').severity, 'warning');
    assert.ok(rule('shared_sentences').issues.some((issue: { reason: string }) => issue.reason.includes('다른 문서 3건')));
  }));
