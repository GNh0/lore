import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { hash } from '../src/core/files.js';
import { withStore } from '../src/core/lore.js';
import { builtinProfile, builtinProfiles } from '../src/core/profile.js';
import { SQLiteStore } from '../src/store/sqlite.js';
import { hashesOf, manifestsOf, pathsOf } from './source.js';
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
    const expected = ['docs_guide', 'docs_project_get', 'docs_resolve_key', 'docs_checklist', 'docs_ledger_get', 'docs_brief',
      'docs_get', 'docs_save', 'docs_list', 'docs_check', 'docs_asset_put', 'docs_asset_list', 'docs_history_add', 'docs_history_list', 'docs_libs_put',
      'docs_project_init', 'docs_project_set', 'docs_export', 'docs_schema_put', 'docs_codes_put'];
    assert.deepEqual(tools.map(tool => tool.name), expected);
    const resolveProperties = tools.find(tool => tool.name === 'docs_resolve_key')?.inputSchema.properties;
    assert.deepEqual(Object.keys(resolveProperties as object), ['project', 'marker', 'file', 'member', 'key', 'type', 'manifests', 'paths']);
    // One contract wherever the server runs: no tool takes a folder for the server to read.
    for (const tool of tools) {
      for (const name of ['cwd', 'folder', 'stale']) assert.ok(!Object.hasOwn(tool.inputSchema.properties ?? {}, name), `${tool.name}.${name}`);
    }
    assert.match(JSON.stringify(tools.find(tool => tool.name === 'docs_asset_put')?.inputSchema), /Canonical Base64 of the image bytes/u);
    const saveProperties = tools.find(tool => tool.name === 'docs_save')?.inputSchema.properties;
    assert.equal((saveProperties?.base_version as { type: string }).type, 'integer');
    assert.deepEqual(tools.find(tool => tool.name === 'docs_get')?.inputSchema.properties?.ledger, { type: 'boolean' });
    assert.match(JSON.stringify(saveProperties?.ledger), /"columns"/u);
    assert.match(JSON.stringify(saveProperties?.ledger_patch), /"columns"/u);
    assert.match(JSON.stringify(saveProperties?.ledger_patch), /"links"/u);
    assert.ok(tools.every(tool => tool.inputSchema.type === 'object'));
    assert.ok(tools.every(tool => typeof tool.description === 'string' && tool.description.length > 0 && !/[가-힣]/u.test(tool.description)),
      'MCP tool descriptions must be in English');
    console.log(`MCP tools/list: ${tools.map(tool => tool.name).join(', ')}`);
    assert.equal(existsSync(env.LORE_CLAUDE_HOME), false);
    // The skill served to a machine that has only the stub skill.
    const guide = await call('docs_guide', {});
    const skillText = readFileSync(new URL('../../.agents/skills/lore/SKILL.md', import.meta.url), 'utf8');
    assert.deepEqual([guide.stub, guide.content, guide.version], [1, skillText, /version: (\S+)/u.exec(skillText)?.[1]]);
    assert.ok(guide.files.includes('references/links.md') && guide.files.includes('scripts/pbl-source.mjs'));
    assert.match((await call('docs_guide', { path: 'references\\links.md' })).content, /^# /u);
    for (const path of ['../package.json', 'references/missing.md']) assert.match((await call('docs_guide', { path })).error, /path|상대 경로/u);
    // The stub triggers exactly like the full skill.
    const header = (text: string) => /^---\nname: (.*)\ndescription: (.*)\n/u.exec(text)?.slice(1);
    assert.deepEqual(header(readFileSync(new URL('../../stub/lore/SKILL.md', import.meta.url), 'utf8')), header(skillText));
    // Without project or marker: the registered ids, never a guess.
    assert.deepEqual(await call('docs_project_get', {}), { candidates: [project] });
    assert.match((await call('docs_resolve_key', { file: 'OrderForm.ts' })).error, /LORE 오류:.*project 또는 marker/u);
    // Named by an agent: nothing on the server is read.
    const info = await call('docs_project_get', { project: project.toUpperCase() });
    assert.deepEqual([info.project.id, info.source, info.profile.id], [project, 'project', 'generic']);
    assert.deepEqual(Object.keys(info.profile.doc_types).sort(), ['columns', 'component', 'connection', 'project', 'routine']);
    assert.ok(info.profile.routes.some((route: { target: string }) => route.target === 'no_source'));
    assert.ok(info.profile.history_target_types.includes('library'));
    assert.ok(info.profile.dependency_files.includes('**/package.json') && info.profile.dependency_files.includes('**/requirements.txt'));
    assert.deepEqual(await call('docs_project_get', { marker: '\uFEFF' + JSON.stringify({ project }) }).then(found => [found.project.id, found.source]),
      [project, '.lore.json']);
    assert.match((await call('docs_project_get', { marker: JSON.stringify({ project: 'unknown-app' }) })).error, /등록되지 않은 프로젝트 'unknown-app'/u);
    assert.match((await call('docs_project_get', { marker: '{' })).error, /marker.*JSON/u);
    assert.match((await call('docs_project_get', { marker: '{}', project })).error, /project와 marker 중 하나만/u);
    // Project setup without the CLI: the server returns the marker for the agent to write next to its source.
    const created = await call('docs_project_init', { project: 'remote-app' });
    assert.deepEqual(created, { project: 'remote-app', profile: 'generic', marker: '{\n  "project": "remote-app"\n}\n' });
    assert.ok((await call('docs_project_init', { project: 'remote-app' })).error);
    assert.equal((await call('docs_project_get', { marker: created.marker })).project.id, 'remote-app');
    assert.equal((await call('docs_project_set', { project: 'remote-app', tree: 'source' })).settings.tree, 'source');
    assert.match((await call('docs_project_set', { project: 'remote-app' })).error, /바꿀 항목/u);
    const unavailable = await call('docs_project_set', { project: 'remote-app', schema_unavailable: { db: 'Sales', reason: '읽기 권한 없음' } });
    assert.deepEqual(unavailable.settings.schema_unavailable, { Sales: '읽기 권한 없음' });
    assert.equal(unavailable.settings.tree, 'source');
    assert.match((await call('docs_project_set', { project: 'remote-app', schema_unavailable: { db: 'Sales', reason: 'password=synthetic_value' } })).error, /비밀값/u);
    const exported = await call('docs_export', { project: 'remote-app' });
    assert.deepEqual([exported.copies, exported.wiki.status, exported.wiki.projects?.[0]?.project ?? exported.wiki.error], [[], '완료', 'remote-app']);
    assert.equal((await call('docs_resolve_key', { project, file: 'OrderForm.ts', paths: [] })).key, 'OrderForm');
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
      ledger: { scope: {}, findings: [] }, initial: true };
    assert.match((await call('docs_save', { ...projectDoc, key: 'other' })).error, /프로젝트 개요.*key는 프로젝트 ID/u);
    assert.match((await call('docs_save', { ...projectDoc, module: 'OR' })).error, /프로젝트 개요.*module은 _/u);
    assert.match((await call('docs_save', { ...projectDoc, content: projectDoc.content + '\npassword=synthetic_credential\n' })).error, /비밀값/u);
    for (const title of ['구성', '모듈', '빌드·배포']) {
      assert.match((await call('docs_save', { ...projectDoc, content: projectDoc.content.replace('## ' + title, '## 다른 제목') })).error,
        new RegExp(title + '.*필수 섹션', 'u'));
    }
    const manifests = [{ path: 'requirements.txt', content: 'example-helper==1.4.0\n' }];
    assert.match((await call('docs_libs_put', { project, manifests, extra: true })).error, /지원하지 않는 필드.*extra/u);
    assert.match((await call('docs_libs_put', { project, folder: cwd })).error, /지원하지 않는 필드.*folder/u);
    const scan = await call('docs_libs_put', { project, manifests });
    assert.equal(scan.library_count, 1);
    assert.deepEqual(scan.manifests, ['requirements.txt']);
    assert.equal(scan.unknown_versions, 0);
    assert.equal(scan.history, undefined);
    // The CLI reads the same manifests from a folder on its own machine and gets the same snapshot, so nothing changes.
    writeFileSync(join(cwd, 'requirements.txt'), 'example-helper==1.4.0\n');
    const local = spawnSync(process.execPath, [bin, 'libs', 'scan', cwd, '--project', project], {
      cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(local.status, 0, local.stderr);
    assert.deepEqual([JSON.parse(local.stdout).library_count, JSON.parse(local.stdout).history], [1, undefined]);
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
      ledger: { scope: {}, findings: [], links: [wire] } };
    assert.match((await call('docs_save', { ...connectionDoc,
      ledger: { ...connectionDoc.ledger, links: [{ ...wire, evidence: [] }] } })).error, /ledger\.links\.0\.evidence.*근거/u);
    assert.match((await call('docs_save', { ...connectionDoc, key: 'api/../approval' })).error, /key:.*문서 키/u);
    const savedConnection = await call('docs_save', connectionDoc);
    assert.equal(savedConnection.export.status, '완료');
    assert.ok(!('module_registration' in savedConnection));
    assert.ok(!('ledger' in await call('docs_get', connectionKey)));
    assert.match((await call('docs_get', { ...connectionKey, ledger: 1 })).error, /ledger:.*boolean/u);
    const changedConnection = await call('docs_save', { ...connectionKey, content: connectionDoc.content, base_hash: savedConnection.hash,
      ledger_patch: { sections: [], links: [{ ...wire, via: 'Submit' }] } });
    assert.equal(changedConnection.version, 2);
    assert.equal(changedConnection.hash, savedConnection.hash);
    assert.deepEqual((await call('docs_ledger_get', connectionKey)).ledger.links, [{ ...wire, via: 'Submit' }]);
    const together = await call('docs_get', { ...connectionKey, ledger: true });
    assert.equal(together.version, 2);
    assert.equal(together.content, connectionDoc.content);
    assert.deepEqual(together.ledger, { scope: { files: [], inputs: [], not_read: [] }, findings: [], links: [{ ...wire, via: 'Submit' }] });
}));

test('MCP 프로젝트 설정: CLI와 같은 수의 개념·용어·키 규칙을 받음', () => withMcp(async (call, cwd, env) => {
  const concepts = Array.from({ length: 51 }, (_, i) => 'entry=start' + i);
  const terms = Array.from({ length: 201 }, (_, i) => 'word' + i + '=term' + i);
  const key_rules = Array.from({ length: 101 }, (_, i) => ({ type: 'component', file: i + '/{key}' }));
  writeFileSync(join(cwd, 'rules.json'), JSON.stringify(key_rules));
  const cli = spawnSync(process.execPath, [bin, 'project', 'set', project, '--key-rules', 'rules.json',
    ...concepts.flatMap(value => ['--concept', value]), ...terms.flatMap(value => ['--term', value])],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(cli.status, 0, cli.stderr);
  await call('docs_project_init', { project: 'order-catalog' });
  const result = await call('docs_project_set', { project: 'order-catalog', concepts, terms, key_rules });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.settings, JSON.parse(cli.stdout).settings);
}));

test('MCP 프로젝트 설정: 키 규칙의 필드와 오류 위치를 공개함', () => withMcp(async (call, _cwd, _env, listTools) => {
  const invalid = await call('docs_project_set', { project, key_rules: [{ type: 'component', file: 'missing' }] });
  assert.match(invalid.error, /key_rules\.0\.file:.*\{key\}/u);
  const schema = (await listTools()).tools.find(tool => tool.name === 'docs_project_set')!.inputSchema;
  assert.doesNotMatch(JSON.stringify(schema), /"\$(?:ref|defs)"|"anyOf"|"oneOf"/u);
  const { items } = schema.properties!.key_rules as { items: { properties: object; required: string[] } };
  assert.deepEqual(Object.keys(items.properties), ['type', 'file', 'extension']);
  assert.deepEqual(items.required, ['type', 'file']);
}));

test('MCP 초안: 두 번 편집한 본문·장부와 전체 전송 및 저장 장부 패치 결과가 일치', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm', module: 'drafts' };
  const full = { ...loc, module: 'full' };
  const finding = (id: string, section: string, claim: string) => ({ id, section, claim, kind: 'observed',
    evidence: [{ type: 'tool', ref: 'Order.txt', where: 'start' }] });
  const scope = { files: [{ path: 'Order.txt', hash: hash('v1') }], not_read: ['Other.txt'] };
  const ledger = { scope, findings: [finding('F1', '개요', '주문을 입력한다.'), finding('F2', '입력', '번호를 받는다.')] };
  const first = await call('docs_check', { ...loc, content: summary.replaceAll('\n', '\r\n'), ledger });
  assert.equal(first.ok, true, first.error);
  assert.equal(typeof first.draft, 'string');
  assert.equal((await call('docs_list', { project })).docs.length, 0);
  const edit = { old: '주문을 입력한다.', new: '주문을 접수합니다.' };
  const patch = { sections: ['개요'], findings: [finding('F3', '개요', edit.new)],
    scope: { files: [{ path: 'Order.txt', hash: hash('v2') }], resolved_not_read: ['Other.txt'] } };
  const second = await call('docs_check', { ...loc, draft: first.draft, edits: [edit], ledger_patch: patch });
  assert.equal(second.ok, true, second.error);
  assert.notEqual(second.draft, first.draft);
  const body = summary.replace(edit.old, edit.new);
  assert.equal(second.hash, hash(body));
  const edits = [{ old: '주문 번호', new: '접수 번호' }, { old: '접수 번호', new: '접수 $& 번호' }];
  const patch2 = { sections: ['입력'], findings: [finding('F4', '입력', '접수 번호를 받는다.')] };
  const third = await call('docs_check', { ...loc, draft: second.draft, edits, ledger_patch: patch2 });
  const content = body.replace('주문 번호', () => edits[1].new);
  assert.equal(third.ok, true, third.error);
  assert.notEqual(third.draft, second.draft);
  assert.equal(third.hash, hash(content));
  const saved = await call('docs_save', { ...loc, initial: true, draft: third.draft, title: '주문' });
  assert.equal(saved.hash, third.hash, saved.error);
  assert.equal(saved.title, '주문');
  const whole = await call('docs_save', { ...full, content: summary, ledger, initial: true });
  const next = await call('docs_save', { ...full, content: body, ledger_patch: patch, base_hash: whole.hash });
  const checked = await call('docs_check', { ...full, content, ledger_patch: patch2 });
  assert.equal(checked.ok, true, checked.error);
  const final = await call('docs_save', { ...full, content, ledger_patch: patch2, base_hash: next.hash, base_version: next.version });
  assert.equal(final.hash, third.hash, final.error);
  const expected = await call('docs_get', { ...full, ledger: true });
  assert.deepEqual(expected.ledger.scope.not_read, []);
  assert.deepEqual(expected.ledger.findings.map((f: { id: string }) => f.id), ['F3', 'F4']);
  assert.match((await call('docs_save', { ...full, draft: checked.draft, base_hash: whole.hash })).error, /base_hash/u);
  const fresh = await call('docs_check', { ...full, content, ledger_patch: patch2 });
  assert.equal((await call('docs_save', { ...full, draft: fresh.draft, base_hash: final.hash, base_version: final.version })).version, 4);
  const direct = { ...loc, module: 'direct' };
  assert.equal((await call('docs_save', { ...direct, content, ledger: expected.ledger, initial: true })).hash, third.hash);
  for (const target of [loc, full, direct]) {
    const doc = await call('docs_get', { ...target, ledger: true });
    assert.equal(doc.content, content);
    assert.equal(doc.hash, hash(content));
    assert.equal(JSON.stringify(doc.ledger), JSON.stringify(expected.ledger));
  }
  assert.equal((await call('docs_check', loc)).draft, undefined);
  assert.equal((await call('docs_check', { content })).draft, undefined);
  const replaced = await call('docs_check', { ...loc, draft: first.draft, ledger: { scope: {}, findings: [] } });
  assert.equal(replaced.hash, hash(summary));
  assert.equal((await call('docs_save', { ...loc, draft: replaced.draft, base_hash: saved.hash })).version, 2);
  assert.deepEqual((await call('docs_get', { ...loc, ledger: true })).ledger.findings, []);
}));

test('MCP 저장본 초안: 수정 결과가 전체 전송과 같고 읽은 뒤 바뀐 본문은 덮어쓰지 않음', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm', module: 'sales' };
  const edit = { old: '주문을 입력한다.', new: '주문을 접수합니다.' };
  const content = summary.replace(edit.old, edit.new);
  const finding = (id: string, section: string, claim: string) => ({ id, section, claim, kind: 'observed',
    evidence: [{ type: 'tool', ref: 'Order', where: 'start' }] });
  const retained = finding('F2', '입력', '주문 번호를 받습니다.');
  const ledger = { scope: {}, findings: [finding('F1', '개요', edit.old), retained] };
  const patch = { sections: ['개요'], findings: [finding('F3', '개요', edit.new)] };
  const changes = { ...loc, edits: [edit], ledger_patch: patch };
  assert.match((await call('docs_check', changes)).error, /문서를 찾을 수 없습니다/u);
  const saved = await call('docs_save', { ...loc, initial: true, content: summary, ledger });
  const read = await call('docs_get', { ...loc, ledger: true });
  const plain = await call('docs_check', loc);
  assert.equal(plain.version, 1);
  assert.equal(plain.hash, saved.hash);
  assert.equal(plain.completeness, saved.completeness);
  assert.equal(plain.open_count, saved.open_count);
  assert.ok(!('draft' in plain) && !('base_hash' in plain));
  for (const [old, reason] of [['없음', /edits\.0.*없/u], ['주문', /edits\.0.*여러/u]] as const) {
    assert.match((await call('docs_check', { ...loc, edits: [{ old, new: '' }] })).error, reason);
  }
  const secret = 'password=synthetic_stored';
  for (const extra of [{ edits: [{ ...edit, new: secret }] },
    { ledger_patch: { ...patch, findings: [{ ...patch.findings[0], claim: secret }] } }]) {
    const denied = await call('docs_check', { ...loc, ...extra });
    assert.match(denied.error, /(?:edits\.0\.new|ledger_patch\.findings\.0\.claim).*비밀값/u);
    assert.doesNotMatch(JSON.stringify(denied), /synthetic_stored/u);
    assert.equal(denied.draft, undefined);
  }
  const checked = await call('docs_check', changes);
  assert.equal(checked.ok, true, checked.error);
  assert.equal(typeof checked.draft, 'string');
  assert.equal(checked.version, read.version);
  assert.equal(checked.base_hash, read.hash);
  assert.equal(checked.hash, hash(content));
  assert.deepEqual(await call('docs_check', loc), plain);
  const replaced = await call('docs_check', { ...loc, ledger: { scope: {}, findings: [] } });
  assert.equal(replaced.hash, read.hash);
  assert.equal(replaced.base_hash, read.hash);
  const updated = await call('docs_save', { ...loc, draft: checked.draft, base_hash: read.hash });
  assert.equal(updated.version, 2, updated.error);
  assert.match((await call('docs_save', { ...loc, draft: replaced.draft, base_hash: read.hash })).error, /base_hash/u);
  const direct = { ...loc, module: 'full' };
  await call('docs_save', { ...direct, initial: true, content, ledger: { scope: {}, findings: [retained, ...patch.findings] } });
  const expected = await call('docs_get', { ...direct, ledger: true });
  const actual = await call('docs_get', { ...loc, ledger: true });
  assert.equal(actual.version, 2);
  assert.equal(actual.hash, expected.hash);
  assert.equal(actual.content, expected.content);
  assert.equal(JSON.stringify(actual.ledger), JSON.stringify(expected.ledger));
  const replacement = await call('docs_check', { ...loc, ledger: { scope: {}, findings: [] } });
  assert.equal(replacement.version, 2);
  assert.equal((await call('docs_save', { ...loc, draft: replacement.draft, base_hash: actual.hash, base_version: actual.version })).version, 3);
  assert.deepEqual((await call('docs_get', { ...loc, ledger: true })).ledger.findings, []);
}));

test('MCP 동시 편집: 본문 해시가 같아도 먼저 갱신한 근거를 덮어쓰지 않음', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm' };
  const finding = (where: string) => ({ id: 'F1', section: '개요', claim: '주문을 입력한다.', kind: 'observed',
    evidence: [{ type: 'tool', ref: 'Order.txt', where }] });
  const ledger = { scope: {}, findings: [finding('start')] };
  assert.match((await call('docs_save', { ...loc, initial: true, content: summary, ledger, base_version: 1 })).error, /최초.*base_version/u);
  await call('docs_save', { ...loc, initial: true, content: summary, ledger });
  const read = await call('docs_get', { ...loc, ledger: true });
  const draft = await call('docs_check', { ...loc, edits: [{ old: '주문 번호', new: '접수 번호' }] });
  assert.equal(draft.version, read.version);
  const update = { ...loc, content: read.content, base_hash: read.hash };
  assert.match((await call('docs_save', { ...update, ledger, base_version: 0 })).error, /base_version:/u);
  const changed = await call('docs_save', { ...update, base_version: read.version,
    ledger_patch: { sections: ['개요'], findings: [finding('submit')] } });
  assert.equal(changed.version, 2, changed.error);
  assert.equal(changed.hash, read.hash);
  const stale = await call('docs_save', { ...loc, draft: draft.draft, base_hash: read.hash });
  assert.match(stale.error, /base_version.*docs_get.*다시 읽/u);
  const rechecked = await call('docs_check', { ...loc, draft: draft.draft });
  assert.match((await call('docs_save', { ...loc, draft: rechecked.draft, base_hash: read.hash, base_version: changed.version })).error,
    /초안.*docs_get.*다시 읽/u);
  const patch = { sections: ['개요'], findings: [finding('review')] };
  for (const fields of [{ ledger: read.ledger }, { ledger_patch: patch }]) {
    for (const base_version of [undefined, read.version]) {
      assert.match((await call('docs_save', { ...update, ...fields, base_version })).error, /base_version.*docs_get.*다시 읽/u);
    }
  }
  const latest = await call('docs_get', { ...loc, ledger: true });
  assert.deepEqual(latest.ledger.findings, [finding('submit')]);
  assert.equal(latest.version, changed.version);
  const retry = await call('docs_save', { ...update, base_version: latest.version, ledger_patch: patch });
  assert.equal(retry.version, 3, retry.error);
  const bodyOnly = await call('docs_save', { ...update, content: read.content.replace('주문 번호', '접수 번호') });
  assert.equal(bodyOnly.version, 4, bodyOnly.error);
  assert.deepEqual((await call('docs_get', { ...loc, ledger: true })).ledger.findings, [finding('review')]);
  // A fresh draft carries its own base version: no base_version from the caller is needed.
  const fresh = await call('docs_check', { ...loc, ledger_patch: { sections: ['개요'], findings: [finding('confirm')] } });
  const current = await call('docs_get', { ...loc });
  assert.equal((await call('docs_save', { ...loc, draft: fresh.draft, base_hash: current.hash })).version, 5);
}));

test('MCP 저장본 초안: 장부 없이 가져온 문서는 본문만 고치거나 패치로 첫 장부를 만듦', () => withMcp(async (call, cwd, env) => {
  const loc = { project, type: 'component', key: 'OrderForm', module: '_' };
  writeFileSync(join(cwd, 'order.md'), summary);
  const imported = spawnSync(process.execPath, [bin, 'import', 'order.md', '--project', project, '--type', loc.type, '--key', loc.key],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true });
  assert.equal(imported.status, 0, imported.stderr);
  const body = await call('docs_check', { ...loc, edits: [{ old: '주문 번호', new: '접수 번호' }] });
  assert.equal(body.hash, hash(summary.replace('주문 번호', '접수 번호')), body.error);
  assert.equal((await call('docs_save', { ...loc, draft: body.draft, base_hash: body.base_hash })).version, 2);
  assert.equal((await call('docs_get', { ...loc, ledger: true })).ledger, null);
  const patch = { sections: ['입력'], findings: [] };
  const checked = await call('docs_check', { ...loc, ledger_patch: patch });
  assert.equal(checked.hash, body.hash, checked.error);
  assert.equal(checked.base_hash, body.hash);
  assert.equal(checked.version, 2);
  assert.equal((await call('docs_check', { ...loc, draft: body.draft, ledger_patch: patch })).ok, true);
  assert.equal((await call('docs_save', { ...loc, draft: checked.draft, base_hash: body.hash, base_version: checked.version })).version, 3);
  assert.deepEqual((await call('docs_get', { ...loc, ledger: true })).ledger, { scope: { files: [], inputs: [], not_read: [] }, findings: [] });
}));

test('MCP 초안: 편집 오류와 비밀값은 보관하지 않고 대상과 저장 가드를 확인하며 아홉 번째에 처음 것만 만료', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm', module: 'sales' };
  const initial = { ...loc, content: summary, ledger: { scope: {}, findings: [] } };
  const first = await call('docs_check', initial);
  const input = { ...loc, draft: first.draft };
  assert.equal(typeof first.draft, 'string');
  for (const name of ['docs_check', 'docs_save']) {
    assert.match((await call(name, { ...input, draft: 'missing' })).error, /draft.*content.*ledger/u);
    assert.match((await call(name, { ...input, content: summary })).error, /content/u);
    for (const field of ['type', 'module', 'key', 'project']) {
      assert.match((await call(name, { ...input, [field]: 'other' })).error, /draft.*대상/u);
    }
  }
  const patch = { sections: ['개요'] };
  for (const extra of [{ ledger: initial.ledger }, { ledger_patch: patch }]) {
    assert.match((await call('docs_save', { ...input, ...extra })).error, /ledger/u);
  }
  assert.match((await call('docs_check', { ...input, ledger: initial.ledger, ledger_patch: patch })).error, /ledger_patch/u);
  assert.match((await call('docs_check', { ...initial, edits: [] })).error, /edits/u);
  assert.match((await call('docs_check', { ...input, ledger_patch: { sections: ['없는 섹션'] } })).error, /프로필/u);
  const edit = { old: '주문 번호', new: '번호' };
  for (const [old, reason] of [['누락', /edits\.1.*없/u], ['주문', /edits\.1.*여러/u]] as const) {
    assert.match((await call('docs_check', { ...input, edits: [edit, { old, new: '' }] })).error, reason);
  }
  const secret = 'password=synthetic_draft';
  const denied = await call('docs_check', { ...input, edits: [{ ...edit, new: secret }] });
  assert.match(denied.error, /edits\.0\.new.*비밀값/u);
  assert.doesNotMatch(JSON.stringify(denied), /synthetic_draft/u);
  const rejected = await call('docs_check', { ...initial, content: summary + secret });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.draft, undefined);
  assert.doesNotMatch(JSON.stringify(rejected), /synthetic_draft/u);
  const invalid = await call('docs_check', { ...input, edits: [{ old: '## 개요', new: '' }] });
  assert.equal(invalid.ok, false);
  assert.equal(typeof invalid.draft, 'string');
  assert.match((await call('docs_save', { ...loc, draft: invalid.draft, initial: true })).error, /개요/u);
  for (let i = 0; i < 6; i++) assert.equal((await call('docs_check', input)).hash, hash(summary));
  assert.equal((await call('docs_check', input)).hash, hash(summary));
  assert.match((await call('docs_check', input)).error, /draft.*content.*ledger/u);
  assert.equal((await call('docs_check', { ...loc, draft: invalid.draft })).ok, false);
}));

test('MCP 검사: 실패한 규칙만 반환하고 누락된 테이블과 컬럼 이름을 경고', () => withMcp(async call => {
  const content = summary.replace('## 결과', '- **데이터:** 판매 `Sales/Orders`, `Items`.\n\n<!-- 데이터: `Hidden` -->\n\n## 결과');
  const evidence = [{ type: 'sample', ref: 'Submit', where: 'save' }];
  const columns = [{ table: 'Note', column: 'ID', label: '번호', evidence }];
  const links = [{ from: { kind: 'column', name: 'sales/orders.ID' }, to: { kind: 'column', name: 'Log.NO' }, evidence }];
  const ledger = { scope: {}, findings: [], columns, links };
  const draft = { content, ledger };
  const check = await call('docs_check', draft);
  const full = await call('docs_check', { ...draft, verbose: true });
  assert.equal(check.ok, true, check.error);
  assert.deepEqual(check.rules, full.rules.filter((rule: { pass: boolean }) => !rule.pass));
  assert.ok(check.passed > 0);
  assert.equal(check.passed, full.passed);
  assert.equal(check.passed + check.rules.length, full.rules.length);
  assert.match((await call('docs_check', { ...draft, verbose: 1 })).error, /verbose:.*boolean/u);
  const mappings = (result: typeof check) => result.rules.filter((r: { rule: string }) => ['table_label', 'column_label'].includes(r.rule));
  const [tables, labels] = mappings(check);
  assert.deepEqual([tables.rule, labels.rule], ['table_label', 'column_label']);
  assert.deepEqual([tables.severity, labels.severity], ['warning', 'warning']);
  // `Sales/Orders` has a label on its 데이터: line, which already describes the table.
  assert.equal(tables.issues.length, 3);
  for (const name of ['Note', 'Log', 'Items']) assert.ok(JSON.stringify(tables.issues).includes(name));
  assert.ok(!/sales\/orders'의 설명/iu.test(JSON.stringify(tables.issues)));
  assert.equal(labels.issues.length, 2);
  assert.match(JSON.stringify(labels.issues), /sales\/orders\.ID.*Log\.NO/u);
  const locator = { project, type: 'component', key: 'OrderForm' };
  assert.equal((await call('docs_save', { ...locator, ...draft, initial: true })).version, 1);
  assert.deepEqual(mappings(await call('docs_check', locator)), [tables, labels]);
  const clean = [...columns, ...['Note', 'Log', 'Items'].map(table => ({ table, column: '*', label: '목록', evidence })),
    { table: 'Log', column: 'NO', label: '번호', evidence },
    ...['*', 'id'].map(column => ({ db: 'Sales', table: 'Orders', column, label: '주문', evidence }))];
  for (const fields of [{ columns: clean, links }, {}, { links: [{ ...links[0], from: { kind: 'field', name: '번호' },
    to: { kind: 'param', name: 'Submit.id' } }] }]) {
    assert.deepEqual(mappings(await call('docs_check', { content, ledger: { scope: {}, findings: [], ...fields } })), []);
  }
  const plain = await call('docs_check', { content: content.replace('`Items`', 'Items, Archive'), ledger: { ...ledger, columns: clean } });
  assert.deepEqual(mappings(plain).map((r: { rule: string }) => r.rule), ['table_label']);
  assert.match(mappings(plain)[0].issues[0].reason, /Archive/u);
  const secret = await call('docs_check', { content, ledger: { ...ledger, columns: [{ ...columns[0], table: 'password=synthetic_value' }] } });
  assert.equal(secret.ok, false);
  assert.doesNotMatch(JSON.stringify(secret), /synthetic_value/u);
  for (const type of ['connection', 'columns', 'project']) {
    const plan = await call('docs_checklist', { project, type, key: type === 'connection' ? 'api/orders' : undefined });
    const body = plan.template.replace('{key}', plan.key).replace('{name}', '주문').replace('## 개요', '## 개요\n\n데이터: `Units`');
    const result = await call('docs_check', { type, content: body, ledger });
    assert.equal(result.ok, true, result.error);
    const [specialTables, specialColumns] = mappings(result);
    assert.equal(specialTables.issues.length, 3);
    assert.deepEqual(specialColumns, labels);
  }
}));

test('MCP 저장: 이름이 없는 모듈의 첫 문서에서만 등록 인수를 안내', () => withMcp(async (call, cwd, env) => {
  const save = (module: string, key: string) => call('docs_save', { project, module, key, type: 'component', initial: true,
    content: summary.replace('OrderForm', key), ledger: { scope: {}, findings: [] } });
  const first = await save('Sales', 'OrderForm');
  assert.deepEqual(first.module_registration, { project, module: 'Sales=<name>' });
  const updated = await call('docs_save', { project, module: 'Sales', type: 'component', key: 'OrderForm', content: summary, base_hash: first.hash });
  assert.equal(updated.version, 2, updated.error);
  assert.ok(!('module_registration' in updated));
  const second = await save('sales', 'Items');
  assert.equal(second.version, 1, second.error);
  assert.ok(!('module_registration' in second));
  const hint = first.module_registration;
  const registered = await call('docs_project_set', { ...hint, module: hint.module.replace('<name>', '판매') });
  assert.equal(registered.settings.modules.Sales, '판매');
  const third = await save('Sales', 'Log');
  assert.equal(third.version, 1, third.error);
  assert.ok(!('module_registration' in third));
  const routine = { project, type: 'routine', key: 'createOrder' };
  const content = (await call('docs_checklist', routine)).template.replace('{key}', routine.key).replace('{name}', '주문');
  const saved = await call('docs_save', { ...routine, content, initial: true, ledger: { scope: {}, findings: [] } });
  assert.deepEqual(saved.module_registration, { project, module: '_=<name>' });
  withStore(() => new SQLiteStore(env.LORE_HOME), store => store.setProjectSettings(project, { modules: { stock: '재고' } }));
  const named = await save('Stock', 'Balance');
  assert.equal(named.version, 1, named.error);
  assert.ok(!('module_registration' in named));
  assert.equal((await save('Été', 'Events')).version, 1);
  assert.equal((await call('docs_project_set', { project, module: 'été=계절' })).settings.modules['été'], '계절');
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
    ] },
  }));
  const got = await call('docs_get', key);
  assert.equal(got.content, legacy);
  assert.equal(got.key, legacyKey);
  assert.equal(got.hash, base_hash);
  assert.equal((await call('docs_get', { ...key, key: legacyKey })).id, got.id);
  assert.equal((await call('docs_checklist', key)).key, legacyKey);
  assert.equal((await call('docs_ledger_get', { ...key, scope_only: true })).key, legacyKey);
  assert.equal((await call('docs_list', { project, type: key.type })).docs[0].key, legacyKey);
  const checked = await call('docs_check', key);
  assert.equal(checked.ok, true);
  assert.equal(checked.sections.find((section: { section: string }) => section.section === '개요').status, 'answered');
  assert.equal((await call('docs_ledger_get', { ...key, sections: ['개요'] })).ledger.findings[0].id, 'F1');
  const exported = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'], {
    cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
  });
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const page = readFileSync(join(cwd, 'wiki', project, '_objects', 'connections', 'api', 'Orders-Service.yml', 'api-Orders-Service.yml.md'), 'utf8');
  assert.match(page, /^---\ntype: "connection"\nkey: "API\/Orders-Service\.yml"\nmodule: "_"\nproject: "[^"]+"\ntags: \["lore\/connection"\]\nnode_size: 60\n---\n\n# /u);
  assert.match(page, /## 개요[\s\S]*연결을 사용하는 목적[\s\S]*## 입력 및 결과[\s\S]*## 사용처[\s\S]*## 변경 이력/u);
  const rejected = await call('docs_save', { ...key, base_hash, content: legacy });
  assert.match(rejected.error, /\[개요\].*필수 섹션/u);
  const saved = await call('docs_save', { ...key, base_hash, content });
  assert.equal(saved.version, 2, saved.error);
  assert.equal(saved.id, got.id);
  assert.equal(saved.key, legacyKey);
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
    ['connection', 'API/Image_Endpoint', 'api/image-endpoint'],
    ['connection', 'api/render-service-url', 'api/render-service-url'],
    ['connection', 'FILE/cache_folder.ini', 'file/cache-folder'],
    ['connection', 'db/stateful-database.json', 'db/stateful-database'],
    ['connection', 'api/api-gateway', 'api/api-gateway'],
    ['columns', 'State_DB.sqlite3/common-columns', 'State_DB/common-columns'],
  ];
  for (const [type, alias, canonical] of cases) {
    const locator = { project, type, key: alias };
    const plan = await call('docs_checklist', locator);
    assert.equal(plan.key, canonical);
    const content = plan.template.replace('{key}', alias).replace('{name}', '업무 연결');
    const input = { ...locator, initial: true, content, ledger: { scope: {}, findings: [] } };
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

test('MCP 연결: 도메인 접미사·DB 밑줄·명시 제목을 저장, 체크리스트, 링크와 내보내기에 유지', { timeout: 20_000 }, () =>
  withMcp(async (call, cwd, env) => {
    const save = async (key: string, title: string) => {
      const locator = { project, key, type: 'connection' };
      const plan = await call('docs_checklist', locator);
      const content = plan.template.replace('{key}', key).replace('{name}', '본문 연결');
      const doc = await call('docs_save', { ...locator, initial: true, title, content, ledger: { scope: {}, findings: [] } });
      assert.equal(doc.version, 1, doc.error);
      return { locator, plan, doc, content };
    };
    const echo = await save('api/echo-bin', '이전 연결 제목');
    assert.equal(echo.doc.key, echo.locator.key);
    assert.equal(echo.plan.key, echo.locator.key);
    const db = await save('db/meterhub_db', '업무 카탈로그');
    assert.equal(db.doc.key, db.locator.key);
    assert.equal(db.plan.key, db.locator.key);
    const next = await call('docs_save', { ...echo.locator, base_hash: echo.doc.hash, content: echo.content, title: '바뀐 연결 제목' });
    assert.equal(next.title, '바뀐 연결 제목', next.error);
    assert.equal((await call('docs_get', echo.locator)).title, next.title);
    assert.match((await call('docs_get', { ...echo.locator, key: 'api/echo' })).error, /문서를 찾을 수 없습니다/u);
    assert.equal((await call('docs_checklist', echo.locator)).key, echo.doc.key);
    assert.equal(next.export.path.endsWith(join('api~', 'echo-bin.md')), true);
    const distinct = await save('api/echo', '별도 연결');
    assert.equal(distinct.plan.exists, false);
    assert.notEqual(distinct.doc.id, echo.doc.id);
    const snapshot = { format: 'lore-schema/1', source: '업무 구조', tables: [] };
    assert.equal((await call('docs_schema_put', { project, db: 'meterhub_db', content: snapshot })).db, 'meterhub_db');
    const order = await call('docs_save', { project, key: 'OrderForm', type: 'component', initial: true, content: summary,
      ledger: { scope: {}, findings: [], links: [echo, db].map(({ locator }) => ({ from: { kind: 'field', name: '주문' },
        to: { kind: 'operation', name: locator.key + '#read' }, evidence: [{ type: 'tool', ref: 'ReadOrder', where: 'call' }] })) } });
    assert.equal(order.version, 1, order.error);
    const exported = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'], {
      cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);
    const root = join(cwd, 'wiki', project);
    const page = (kind: string, name: string) => readFileSync(join(root, '_objects', 'connections', kind, name, kind + '-' + name + '.md'), 'utf8');
    assert.match(page('api', 'echo-bin'), /key: "api\/echo-bin"[\s\S]*^# 바뀐 연결 제목$/mu);
    assert.match(page('api', 'echo-bin'), /## 사용처[\s\S]*OrderForm\/OrderForm\.md/u);
    assert.doesNotMatch(page('api', 'echo'), /OrderForm\/OrderForm\.md/u);
    assert.match(page('db', 'meterhub_db'), /key: "db\/meterhub_db"[\s\S]*## 사용처[\s\S]*OrderForm\/OrderForm\.md/u);
    const orderPage = readFileSync(join(root, '_', 'OrderForm', 'OrderForm.md'), 'utf8');
    assert.match(orderPage, /echo-bin\/api-echo-bin\.md/u);
    assert.match(orderPage, /meterhub_db\/db-meterhub_db\.md/u);
  }));

test('MCP 장부: 빈 문자열 코드값을 보존하고 누락·공백 값 및 빈 의미는 거절', { timeout: 20_000 }, () =>
  withMcp(async (call, cwd, env) => {
    const locator = { project, key: 'OrderForm', type: 'component' };
    const column = { db: 'Orders', table: 'OrderHead', column: 'TAG', label: '표식',
      evidence: [{ type: 'tool', ref: 'ReadOrder', where: 'tag' }] };
    const input = (value: { value?: string; meaning?: string }) => ({ ...locator, content: summary, initial: true,
      ledger: { scope: {}, findings: [], columns: [{ ...column, values: [{ kind: 'observed', ...value }] }] } });
    for (const value of [{ meaning: '표식 없음' }, { value: ' ', meaning: '표식 없음' }]) {
      assert.match((await call('docs_save', input(value))).error, /ledger\.columns\.0\.values\.0\.value:/u);
    }
    assert.match((await call('docs_save', input({ value: '', meaning: '' }))).error, /ledger\.columns\.0\.values\.0\.meaning:/u);
    assert.match((await call('docs_save', input({ value: '' }))).error, /ledger\.columns\.0\.values\.0\.meaning:/u);
    const saved = await call('docs_save', input({ value: '', meaning: '표식 없음' }));
    assert.equal(saved.version, 1, saved.error);
    assert.equal((await call('docs_ledger_get', locator)).ledger.columns[0].values[0].value, '');
    await call('docs_schema_put', { project, db: column.db, content: { format: 'lore-schema/1', source: '주문 구조', tables: [
      { name: column.table, description: '', columns: [{ name: column.column, type: 'text', description: '', pk: false, nullable: false }] },
    ] } });
    const exported = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki'], {
      cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true,
    });
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);
    const page = readFileSync(join(cwd, 'wiki', project, '_objects', 'connections', 'db', 'Orders', 'tables', 'OrderHead.md'), 'utf8');
    assert.match(page, /^\| `""` \| 표식 없음 \|/mu);
  }));

test('MCP stdio: 프로젝트 키 규칙과 경로 모듈로 파일 멤버의 충돌을 구분', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
  const cli = (...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args],
      { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
  };
  // What the agent reads on its machine: the marker if the checkout has one, the manifests, and the file list.
  const at = (file: string) => {
    const marker = join(cwd, '.lore.json');
    return { ...(existsSync(marker) ? { marker: readFileSync(marker, 'utf8') } : { project }), file,
      manifests: manifestsOf(cwd), paths: pathsOf(cwd).filter(path => !/^(?:home|claude)\//u.test(path)) };
  };
  const first = () => at('packages/engine/a/src/main.rs');
  const second = () => at('packages/engine/b/src/main.rs');
  for (const path of ['packages/engine/a/src', 'packages/engine/b/src', 'tools/engine/a/src']) {
    mkdirSync(join(cwd, path), { recursive: true });
    writeFileSync(join(cwd, path, 'main.rs'), '');
  }
  writeFileSync(join(cwd, 'packages/engine/a/Cargo.toml'), '[package]\nname = "engine-alpha"\n');
  writeFileSync(join(cwd, 'packages/engine/b/Cargo.toml'), '[package]\nname = "engine-beta"\n');
  assert.deepEqual(await call('docs_resolve_key', { ...first(), key: 'PrepareOrder', type: 'routine' }),
    { project, type: 'routine', key: 'PrepareOrder', module: 'engine-alpha', module_source: 'manifest' });
  assert.equal((await call('docs_resolve_key', first())).module, 'engine-alpha');
  assert.equal((await call('docs_resolve_key', second())).module, 'engine-beta');
  // The same answer from what the agent read on its own machine: the manifests above the file and, for the duplicate check, the file list.
  const remote = { project, file: 'packages\\engine\\a\\src\\main.rs',
    manifests: [{ path: 'packages/engine/a/Cargo.toml', content: '[package]\nname = "engine-alpha"\n' }] };
  assert.deepEqual(await call('docs_resolve_key', remote),
    { project, type: 'component', key: 'main', module: 'engine-alpha', module_source: 'manifest', collisions: 'not_checked',
      collision_globs: builtinProfile('generic')!.body.key_rules
        .map((rule: { file: string }) => rule.file.replace('{key}', 'main').replace('{module}', '*')) });
  assert.deepEqual(await call('docs_resolve_key', { ...remote, paths: ['packages/engine/a/src/main.rs', 'packages/engine/b/src/main.rs'] }),
    { project, type: 'component', key: 'main', module: 'engine-alpha', module_source: 'manifest' });
  assert.match((await call('docs_resolve_key', { ...remote, paths: ['packages/engine/a/src/main.rs', 'packages/engine/a/lib/main.ts'] })).error,
    /a\/src\/main\.rs.*a\/lib\/main\.ts.*같은 문서 키/u);
  assert.equal((await call('docs_resolve_key', { project, file: 'packages/engine/a/src/main.rs' })).module_source, 'none');
  assert.match((await call('docs_resolve_key', { ...remote, file: '../engine/a/src/main.rs' })).error, /상대 경로/u);
  assert.match((await call('docs_resolve_key', { ...first(), type: 'routine' })).error, /member.*key/u);
  writeFileSync(join(cwd, '.lore.json'), JSON.stringify({ project, key_rules: [
    { type: 'component', file: '**/{key}.*' }, { type: 'component', file: 'packages/{module}/a/src/{key}.rs' },
  ] }));
  assert.deepEqual(await call('docs_resolve_key', first()),
    { project, type: 'component', key: 'main', module: 'engine', module_source: 'rule' });
  // Key rules in the repository's .lore.json reach the server as its contents.
  assert.deepEqual(await call('docs_resolve_key', { marker: readFileSync(join(cwd, '.lore.json'), 'utf8'), file: first().file, paths: [] }),
    { project, type: 'component', key: 'main', module: 'engine', module_source: 'rule' });
  for (const [key, module, path] of [['EngineDoc', 'Engine', 'packages/engine'], ['ToolDoc', 'Tools', 'tools/engine']]) {
    const saved = await call('docs_save', { project, type: 'component', key, module, content: summary.replace('OrderForm', key), initial: true,
      ledger: { scope: {}, findings: [] } });
    assert.equal(saved.version, 1, saved.error);
    cli('project', 'set', project, '--module', module + '=실행 모듈', '--module-path', path);
  }
  assert.match((await call('docs_resolve_key', first())).error, /file.*a\/src\/main\.rs.*b\/src\/main\.rs.*member 또는 key/u);
  assert.deepEqual(await call('docs_resolve_key', at('tools/engine/a/src/main.rs')),
    { project, type: 'component', key: 'main', module: 'Tools', module_source: 'settings' });
  const target = await call('docs_resolve_key', { ...first(), member: 'POST /orders' });
  assert.deepEqual(target, { project, type: 'component', key: 'POST-orders', module: 'Engine', module_source: 'settings' });
  assert.deepEqual(await call('docs_resolve_key', { ...first(), key: 'POST-orders' }), target);
  // The server keeps no memory between calls: an explicit key on another file resolves; the save reports a duplicate doc.
  assert.equal((await call('docs_resolve_key', { ...second(), key: 'POST-orders', type: 'routine' })).key, 'POST-orders');
  assert.deepEqual(await call('docs_resolve_key', { ...second(), key: 'ApplyOrder', type: 'routine' }),
    { project, type: 'routine', key: 'ApplyOrder', module: 'Engine', module_source: 'settings' });
  assert.match((await call('docs_resolve_key', { ...first(), member: 'start', key: 'Start' })).error, /member와 key 중 하나/u);
  assert.match((await call('docs_resolve_key', { ...first(), member: '?/' })).error, /member.*빈 값/u);
  assert.match((await call('docs_resolve_key', { ...first(), key: 'Start', type: 'connection' })).error, /type.*사용할 수 없는 문서 종류/u);
  const checklist = await call('docs_checklist', { project, type: target.type, key: target.key, module: target.module });
  assert.deepEqual({ key: checklist.key, module: checklist.module }, { key: 'POST-orders', module: 'Engine' });
  assert.equal((await call('docs_resolve_key', at('misc/readme.ts'))).module, '_');
  assert.equal((await call('docs_resolve_key', at('misc/engine/fallback.ts'))).module, '_');

  unlinkSync(join(cwd, '.lore.json'));
  const rulesFile = join(cwd, 'rules.json');
  writeFileSync(rulesFile, JSON.stringify([{ type: 'connection', file: '{key}.ts' }]));
  const rejected = spawnSync(process.execPath, [bin, 'project', 'set', project, '--key-rules', rulesFile],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /key_rules\.0\.type/u);
  writeFileSync(rulesFile, JSON.stringify([{ type: 'routine', file: '{key}.ts' }]));
  cli('project', 'set', project, '--key-rules', rulesFile);
  // Without a marker the project's own key rules apply.
  assert.deepEqual(await call('docs_resolve_key', { project, file: 'Publish.ts', paths: [] }),
    { project, type: 'routine', key: 'Publish', module: '_', module_source: 'none' });
  cli('project', 'set', project, '--concept', 'view=none');
  assert.equal((await call('docs_checklist', { project, type: 'component' })).views, false);
  assert.match((await call('docs_checklist', { project, type: 'component', view_names: ['입력'] })).error, /뷰를 지원하지 않습니다/u);
}));

test('이력 조회: 모듈을 지정하면 같은 키의 이력을 건수 제한 전에 구분', () => withMcp(async (call, cwd, env) => {
  const target = { project, target: 'Lib/OrderForm', type: 'component' };
  for (const module of ['Sales', 'Shipping']) {
    const row = await call('docs_history_add', { project, kind: '수정', what: '조회 변경', why: '범위 변경',
      targets: [{ type: target.type, key: target.target, module }] });
    assert.equal(row.targets[0].module, module);
  }
  const all = await call('docs_history_list', target);
  assert.equal(all.history.length, 2);
  const result = await call('docs_history_list', { ...target, module: 'sales', limit: 1 });
  assert.deepEqual(result, { project, history: [all.history[1]], truncated: false });
  assert.match((await call('docs_history_list', { ...target, module: '../Sales' })).error, /module/u);
  const cli = spawnSync(process.execPath, [bin, 'history', '--target', target.target, '--module', 'Sales', '--limit', '1'],
    { cwd, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true });
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), result);
}));

test('캡처: 두 부분 키의 검사·등록·재저장과 일반 사본 및 위키 이미지 링크', () => withMcp(async (call, cwd, env) => {
  const loc = { project, type: 'component', key: 'Lib/OrderForm', module: 'Sales' };
  const content = summary.replace('OrderForm', loc.key);
  const capture = { format: 'lore-capture/1', doc_key: loc.key, view: 'main', image: 'order.svg', size: [2, 2], regions: [] };
  const check = await call('docs_check', { ...loc, content, captures: [capture], ledger: { scope: {}, findings: [] } });
  assert.equal(check.ok, true, check.error);
  assert.match((await call('docs_check', { ...loc, content, captures: [{ ...capture, doc_key: '../OrderForm' }] })).error, /doc_key/u);
  const saved = await call('docs_save', { ...loc, initial: true, draft: check.draft });
  const put = await call('docs_asset_put', { ...loc, base_hash: saved.hash, view: capture.view, capture, image: Buffer.from(svg).toString('base64') });
  assert.equal(put.version, 2, put.error);
  const doc = await call('docs_get', loc);
  const updated = await call('docs_save', { ...loc, content: doc.content.replace('입력한다.', '입력합니다.'), base_hash: doc.hash });
  assert.equal(updated.version, 3, updated.error);
  const exported = await call('docs_export', { project });
  assert.equal(exported.wiki.status, '완료', exported.wiki.error);
  assert.equal(exported.copies[0].status, '완료');
  const link = 'OrderForm.assets/' + put.asset.filename;
  for (const dir of [join(env.LORE_HOME, 'export', project, loc.module, 'Lib~'),
    join(env.LORE_HOME, 'wiki', project, loc.module, 'Lib', 'OrderForm')]) {
    assert.ok(readFileSync(join(dir, 'OrderForm.md'), 'utf8').includes('](' + link + ')'));
    assert.equal(readFileSync(join(dir, link), 'utf8'), svg);
  }
}));

test('문서 목록: 부분 갱신 뒤 이전 근거 해시가 남으면 stale', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm' };
  const path = 'orders/form.ts';
  const hashes = [{ path, hash: hash('new') }];
  const finding = { id: 'A', section: '개요', kind: 'observed', claim: '주문 입력',
    evidence: [{ type: 'tool', ref: 'orders\\form.ts', where: 'order' }] };
  const saved = await call('docs_save', { ...loc, initial: true, content: summary,
    ledger: { scope: { files: [{ path, hash: hash('old') }] }, findings: [finding] } });
  const updated = await call('docs_save', { ...loc, content: summary, base_hash: saved.hash,
    ledger_patch: { sections: ['동작'], scope: { files: hashes }, findings: [{ ...finding, id: 'B', section: '동작' }] } });
  assert.equal(updated.version, 2, updated.error);
  const { ledger } = await call('docs_ledger_get', { ...loc, hashes });
  assert.deepEqual(ledger.findings.map((row: { reusable: boolean }) => row.reusable), [false, true]);
  assert.equal((await call('docs_list', { project, hashes })).docs[0].stale, true);
}));

test('뷰 체크리스트: 첫 뷰의 공통 도구 모음을 포함해 양식 제목과 섹션 순서가 일치', () => withMcp(async call => {
  const loc = { project, type: 'component', key: 'OrderForm' };
  const args = { ...loc, view_names: ['주문', '배송'], common_toolbar: true };
  const plan = await call('docs_checklist', args);
  const ids = plan.sections.map(({ id }: { id: string }) => id);
  assert.ok(ids.includes('주문 뷰 / 공통 도구 모음'));
  let view = '';
  const headings = [];
  for (const [, level, title] of plan.template.matchAll(/^(#{2,3}) (.+)$/gmu)) {
    if (level === '###') headings.push(view + ' / ' + title);
    else if (title.endsWith(' 뷰')) view = title;
    else headings.push(title);
  }
  assert.deepEqual(headings, ids);
  assert.equal((await call('docs_check', { ...loc, content: plan.template.replace('{key}', loc.key) })).ok, true);
  assert.doesNotMatch((await call('docs_checklist', { ...args, common_toolbar: false })).template, /공통 도구 모음/u);
}));

test('MCP docs_check: 번호 없는 도구 모음은 캡처가 없을 때만 허용', { timeout: 20_000 }, () =>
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
    const capture = { format: 'lore-capture/1', doc_key: key.key, view: 'tab:주문', image: 'capture.svg', size: [2, 2],
      regions: [{ id: 'save', kind: 'button', label: '저장', bounds: [0, 0, 1, 1] }] };
    const pictured = await call('docs_check', { ...key, content, captures: [capture] });
    assert.equal(pictured.ok, false);
    assert.deepEqual((await call('docs_check', { ...key, draft: pictured.draft })).rules, pictured.rules);
    assert.equal((await call('docs_check', { ...key, draft: pictured.draft, captures: [] })).ok, true);
    assert.match(JSON.stringify(pictured.rules.find((rule: { rule: string }) => rule.rule === 'capture_numbers').issues), /공통 도구 모음.*번호 열/u);
  }));

test('MCP stdio: 문서·장부·사본·이력', { timeout: 20_000 }, () => withMcp(async (call, cwd, env) => {
    const key = { project, type: 'component', key: 'OrderForm' };
    mkdirSync(join(cwd, 'orders'));
    writeFileSync(join(cwd, 'orders', 'OrderForm.ts'), 'export const order = 1;');
    const sourceBytes = 'export const order = 1;';
    const prepared = await call('docs_ledger_get', {
      ...key, scope_only: true, hashes: hashesOf(cwd, ['orders/OrderForm.ts']),
      inputs: [{ name: 'usp_ORDER_SAVE', content: 'SELECT 1; \t\r\n\rSELECT 2;\t' }],
    });
    assert.deepEqual(prepared.scope, {
      files: [{ path: 'orders/OrderForm.ts', hash: hash(sourceBytes) }],
      inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('SELECT 1;\n\nSELECT 2;') }], not_read: [],
    });
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, cwd, files: ['orders/OrderForm.ts'] })).error, /지원하지 않는 필드/u);
    const saved = await call('docs_save', {
      ...key, content: summary, initial: true, title: '주문 도움말',
      ledger: {
        scope: { files: [{ path: 'orders/OrderForm.ts', hash: hash('export const order = 1;') }], inputs: [], not_read: [] },
        findings: [{ id: 'F1', section: '동작', claim: '주문 내역', kind: 'observed',
          evidence: [{ type: 'data_flow', ref: 'orders/OrderForm.ts', where: 'order' }] }],
      },
    });
    assert.equal(saved.version, 1);
    const guardBook = { scope: {}, findings: [{ id: 'F1', section: '동작',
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
      ledger: { scope: {}, findings: [] },
    })).error, /\[제목\].*<id> <name>/u);
    const capture = { format: 'lore-capture/1', doc_key: key.key, view: 'main', image: 'capture.svg', size: [2, 2], regions: [] };
    const numbered = { ...capture, regions: [{ id: 'query', label: '조회', kind: 'button', bounds: [0, 0, 1, 1], no: 12 }] };
    const draft = summary.replace('## 입력', '### 화면 구성\n\n| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |\n| ⑫ | 조회 | 주문을 찾습니다. | |\n\n## 입력');
    const empty = { scope: {}, findings: [] };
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
    // Hashes computed where the source is (a remote server never opens the files); any hex case, project-relative paths.
    const currentHash = hash(sourceBytes);
    assert.equal((await call('docs_ledger_get', { ...key, hashes: [{ path: 'orders\\OrderForm.ts', hash: currentHash.toUpperCase() }] }))
      .ledger.findings[0].reusable, true);
    assert.equal((await call('docs_ledger_get', { ...key, hashes: [{ path: 'orders/OrderForm.ts', hash: hash('changed') }] }))
      .ledger.findings[0].reusable, false);
    assert.deepEqual((await call('docs_ledger_get', { ...key, scope_only: true, hashes: [{ path: 'orders/OrderForm.ts', hash: currentHash }] })).scope,
      { files: [{ path: 'orders/OrderForm.ts', hash: currentHash }], inputs: [], not_read: [] });
    for (const path of ['../foreign.ts', 'C:/work/OrderForm.ts', '/work/OrderForm.ts']) {
      assert.match((await call('docs_ledger_get', { ...key, hashes: [{ path, hash: currentHash }] })).error, /상대 경로/u);
    }
    const sectionLedger = await call('docs_ledger_get', { ...key, sections: ['동작'] });
    assert.equal(sectionLedger.reuse_checked, false);
    assert.deepEqual(sectionLedger.ledger.findings.map((item: { id: string }) => item.id), ['F1']);
    assert.equal(sectionLedger.ledger.findings[0].reusable, undefined);
    assert.deepEqual((await call('docs_ledger_get', { ...key, sections: ['개요'] })).ledger.findings, []);
    const inputs = [{ name: 'CheckOrder', content: 'first' }, { name: 'CheckOrder', content: 'second' }];
    assert.match((await call('docs_ledger_get', { ...key, inputs })).error, /inputs.*중복/u);
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, inputs })).error, /inputs.*중복/u);
    assert.match((await call('docs_ledger_get', { ...key, scope_only: true, sections: ['동작'] })).error, /sections/u);
    const tracked = { project, type: 'component', status: '부분', ref: 'ORDERS/ORDERFORM.TS' };
    const withHashes = () => ({ ...tracked, hashes: hashesOf(cwd, ['orders/OrderForm.ts']) });
    const fresh = await call('docs_list', withHashes());
    assert.equal((await call('docs_list', { ...tracked, hashes: [{ path: 'orders/OrderForm.ts', hash: hash('changed') }] })).docs[0].stale, true);
    assert.equal((await call('docs_list', tracked)).docs[0].stale, undefined);
    // Without a hash for a cited file the doc stays undecided, and the reply names the files to hash.
    const undecided = await call('docs_list', { ...tracked, hashes: [] });
    assert.deepEqual([undecided.docs[0].stale, undecided.unhashed], [null, ['orders/OrderForm.ts']]);
    assert.equal(fresh.docs.length, 1);
    assert.equal(fresh.docs[0].key, 'OrderForm');
    assert.equal(fresh.docs[0].status, '부분');
    assert.equal(fresh.docs[0].stale, false);
    assert.equal(fresh.docs[0].scope_files, undefined);
    const file = join(cwd, 'orders', 'OrderForm.ts');
    writeFileSync(file, 'export const order = 2;');
    assert.equal((await call('docs_list', withHashes())).docs[0].stale, true);
    // A deleted cited file makes the doc stale; the agent reports it instead of a hash.
    unlinkSync(file);
    const deleted = await call('docs_list', { ...tracked, hashes: [], missing: ['orders\\OrderForm.ts'] });
    assert.deepEqual([deleted.docs[0].stale, deleted.unhashed], [true, undefined]);
    writeFileSync(file, sourceBytes);
    assert.deepEqual((await call('docs_list', { ...withHashes(), status: '완료' })).docs, []);
    assert.match((await call('docs_list', { ...tracked, stale: cwd })).error, /지원하지 않는 필드.*stale/u);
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
    const saveColumns = { ...initial, ledger: { scope: prepared.scope, findings: [], columns: [column, other] } };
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
    const empty = { scope: {}, findings: [] };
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
      evidence: [{ type: 'common_code', ref: 'BaseForm.cs', where: 'Save' }] }] };
    const draftArgs = { ...screen, content, captures: [{ ...capture, view: 'form' }, second, first], ledger: evidence };
    const plan = await call('docs_check', { ...draftArgs, verbose: true });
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
    assert.equal(secret.draft, undefined);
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
    const ledgerOnly = await call('docs_save', { ...screen, base_hash: batchSaved.hash, base_version: batchSaved.version, content: bodyWithImages,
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

test('MCP docs_check: 확인 불가 설명만 있는 문장은 경고만 내고 구체적인 문장에는 경고하지 않음', { timeout: 20_000 }, () =>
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
    const checked = await call('docs_check', { content, verbose: true });
    assert.equal(checked.ok, true, checked.error);
    const rules = [
      ['meta_sentence', '동작', ['제공된 자료', '현재 확인할 수', '실제 화면은'], /확인할 동작이나 설정/u],
    ] as const;
    const lines = content.split('\n');
    for (const removed of ['cell_identifiers', 'required_spelling', 'sentence_parentheses', 'runtime_only_result', 'object_density']) {
      assert.equal(checked.rules.some((candidate: { rule: string }) => candidate.rule === removed), false, removed);
    }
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
      ledger: { scope: {}, findings } });
    assert.equal(saved.version, 1, saved.error);
    assert.equal(saved.open_count, 5);
  }));

test('MCP 소스 트리: 라이브러리 안의 객체는 라이브러리/객체 키로 나뉘고 위키는 모듈 → 라이브러리 → 문서로 이어짐', { timeout: 30_000 }, () =>
  withMcp(async (call, cwd, env) => {
    mkdirSync(join(cwd, 'approval'));
    writeFileSync(join(cwd, 'approval', 'lib_one.pbl'), 'library');
    writeFileSync(join(cwd, 'approval', 'form_two.ts'), 'export {}');
    const resolve = (file: string, member?: string) => call('docs_resolve_key', { project, file, member, type: 'component', paths: [] });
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
      ledger: { scope: {}, findings: [], columns, links: [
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
    assert.match(readFileSync(join(root, 'approval.md'), 'utf8'), /^---\ntags: \["lore\/module"\]\nnode_size: 60\n---[\s\S]*\| <a class="internal-link" data-href="lib_one\/lib_one\.md" href="lib_one\/lib_one\.md">lib_one<\/a> \| 1 \|/u);
    assert.match(readFileSync(join(root, 'lib_one', 'lib_one.md'), 'utf8'), /<a class="internal-link" data-href="w_request\/w_request\.md" href="w_request\/w_request\.md">lib_one\/w_request<\/a>/u);
    assert.equal(existsSync(join(root, 'lib_one', 'w_request', '_w_request-history.md')), false);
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
        ledger: { scope: {}, findings } });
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

test('MCP 검사: 실제 응답 셀과 코드 안 표기를 오탐하지 않고 반복 설명·문장 표기는 검사', { timeout: 20_000 }, () =>
  withMcp(async call => {
    const sharedProse = '구성요소마다 별도로 작성해야 하는데 그대로 반복되는 설명입니다.';
    const sharedResponse = '인증 정보를 제공하지 않으면 공통 응답 본문을 돌려줍니다: `AUTH_REQUIRED`';
    const response = (name: string) => '다른 경로로 안내하는 응답 본문은 다음과 같습니다: `' + name + '_NOT_FOUND`';
    const label = '코드 값 A(확인)과 `B(확인 필요)`를 받습니다.';
    const body = (name: string) => summary.replace('# OrderForm 주문', '# ' + name + ' 주문')
      .replace('주문 번호를 받습니다.', label).replace('주문 내역을 보여준다.', sharedProse)
      .replace('| --- | --- |', '| --- | --- |\n| 인증 누락 | ' + sharedResponse + ' |\n| 주문 없음 | ' + response(name) + ' |');
    const findings = ['인증 누락', '주문 없음'].map((row, index) => ({ id: 'E' + index, section: '제한 및 오류', kind: 'observed',
      row, claim: row, evidence: [{ type: 'error', ref: 'OrderRoutes.ts', where: row }] }));
    for (const key of ['OrderA', 'OrderB', 'OrderC']) {
      const saved = await call('docs_save', { project, key, type: 'component', initial: true,
        content: body(key).replace(label, '주문 번호를 받습니다.'), ledger: { scope: {}, findings } });
      assert.equal(saved.version, 1, saved.error);
    }
    const content = body('OrderD');
    const draft = { project, key: 'OrderD', type: 'component', content, ledger: { scope: {}, findings } };
    const checked = await call('docs_check', draft);
    const issues = checked.rules.find((rule: { rule: string }) => rule.rule === 'shared_sentences').issues;
    const warningLines = issues.map(({ line }: { line: number }) => content.split('\n')[line - 1]);
    assert.ok(warningLines.includes(sharedProse));
    assert.ok(!warningLines.some((line: string) => line.includes(sharedResponse) || line.includes(response('OrderD'))));
    assert.equal(checked.ok, true, JSON.stringify(checked.rules.filter((rule: { pass: boolean }) => !rule.pass)));
    const bad = await call('docs_check', { ...draft, content: content.replace(label, label + ' (확인)') });
    assert.equal(bad.rules.find((rule: { rule: string }) => rule.rule === 'markers').pass, false);
    const missing = await call('docs_check', { ...draft, content: content.replace(label, label + ' (확인 필요)') });
    assert.equal(missing.rules.find((rule: { rule: string }) => rule.rule === 'ledger').pass, false);
    const estimate = await call('docs_check', { ...draft, content: content.replace(label, '최대 30(추정)개를 받습니다.') });
    assert.equal(estimate.rules.find((rule: { rule: string }) => rule.rule === 'ledger').pass, false);
  }));

test('MCP HTTP: 같은 도구를 토큰 확인 뒤에 열고, 토큰 없이 외부 주소로는 열지 않음', { timeout: 30_000 }, async () => {
  using temp = testTempDir(join(tmpdir(), 'lore-mcp-http-'));
  const env = { ...process.env, LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const refused = spawnSync(process.execPath, [bin, 'mcp', '--http', '--host', '0.0.0.0', '--port', '0'],
    { env: { ...env, LORE_MCP_TOKEN: '' }, encoding: 'utf8', timeout: 20000, windowsHide: true });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /토큰이 필요합니다/u);

  const loc = { project, type: 'component', key: 'OrderForm' };
  let draft: string | undefined;
  for (const restart of [false, true]) {
    const child = spawn(process.execPath, [bin, 'mcp', '--http', '--port', '0'],
      { env: { ...env, LORE_MCP_TOKEN: 'test-token' }, windowsHide: true });
    try {
      const url = await new Promise<string>((resolve, reject) => {
        let text = '';
        child.stderr.on('data', chunk => {
          text += String(chunk);
          const found = /http:\/\/\S+\/mcp/u.exec(text);
          if (found) resolve(found[0]);
        });
        child.once('exit', code => reject(new Error(`server exited ${code}: ${text}`)));
      });
      const connect = async (token?: string) => {
        const client = new Client({ name: 'lore-test', version: '0.1.0' });
        await client.connect(new StreamableHTTPClientTransport(new URL(url),
          token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : {}));
        return client;
      };
      await assert.rejects(connect(), /401|Unauthorized/u);
      await assert.rejects(connect('wrong-token'), /401|Unauthorized/u);
      const client = await connect('test-token');
      const tools = await client.listTools();
      assert.ok(tools.tools.some(tool => tool.name === 'docs_save'));
      const result = await client.callTool({ name: 'docs_check',
        arguments: { profile: 'generic', type: 'component', content: summary } }) as { content: { text: string }[] };
      assert.equal(typeof JSON.parse(result.content[0].text).ok, 'boolean');
      if (!restart) {
        await client.callTool({ name: 'docs_project_init', arguments: { project } });
        const first = await client.callTool({ name: 'docs_check', arguments: { ...loc, content: summary } });
        draft = JSON.parse((first.content as { text: string }[])[0].text).draft;
        assert.equal(typeof draft, 'string');
      }
      const checked = await client.callTool({ name: 'docs_check', arguments: { ...loc, draft } });
      const text = (checked.content as { text: string }[])[0].text;
      if (restart) {
        assert.equal(checked.isError, true);
        assert.match(text, /draft.*content.*ledger/u);
      } else assert.equal(JSON.parse(text).hash, hash(summary));
      await client.close();
    } finally {
      const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
      child.kill();
      if (child.exitCode === null && child.signalCode === null) await exited;
    }
  }
});
