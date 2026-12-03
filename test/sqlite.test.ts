import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { readConfig, type Config } from '../src/core/config.js';
import { assetPutSchema } from '../src/core/capture.js';
import { hash } from '../src/core/files.js';
import { listDocs } from '../src/core/list.js';
import { Lore, saveWithPending, withStore } from '../src/core/lore.js';
import { builtinProfile } from '../src/core/profile.js';
import { parse, type HistoryInput, type SaveInput } from '../src/core/model.js';
import { SQLiteStore } from '../src/store/sqlite.js';
import type { DocHead, Store } from '../src/store/store.js';
import { testTempDir } from './temp-dir.js';

const project = 'shop-web@acme';
const config: Config = { store: 'sqlite', worker: '기록 작업자', folders: [] };
const target = { type: 'component', key: 'OrderForm' };
const doc: SaveInput = { project, ...target, module: 'orders', initial: true,
  content: '# OrderForm 주문\r\n\r\n## 개요\r\n새 주문을 입력한다. \r\n## 입력\r\n주문 번호를 받습니다.\r\n## 동작\r\n주문 내역을 반환한다.\r\n'
    + '## 결과\r\n주문 내역을 표시합니다.\r\n## 제한 및 오류\r\n별도 제한을 두지 않습니다.\r\n\r\n| 상황 | 결과 |\r\n| --- | --- |\r\n'
    + '## 변경 이력\r\n아직 기록된 변경은 없다.\r\n' };
const event: HistoryInput = {
  project, kind: '수정', what: '주문 내역 반환을 수정했다', why: '정상 주문을 표시한다',
  requester: '요청자', targets: [target], files: ['orders/OrderForm.ts'],
};

test('SQLite 왕복: 등록 → import → 이력 → 부분 장부로 v2 → brief → 사본', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-db-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => {
    lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    lore.store.addProject({ id: 'shop-test', name: '주문 시험', profile: 'generic', settings: {} });
  });
  const first = saveWithPending(open, temp.path, config, doc, true);
  assert.equal(first.version, 1);
  assert.equal(first.completeness, '근거없음');
  assert.equal(first.export.status, '완료');

  const now = new Date();
  const added = run(lore => lore.addHistory(event, now));
  assert.equal(added.hist_no, 1);
  assert.equal(added.targets[0].doc_id, first.id);
  const duplicate = run(lore => lore.addHistory(event, new Date(now.getTime() + 9 * 60_000)));
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.history_id, added.history_id);
  assert.equal(run(lore => lore.addHistory({ ...event, project: 'shop-test' }, now)).hist_no, 1);

  const next = saveWithPending(open, temp.path, config, {
    ...doc, initial: false, base_hash: first.hash, history_id: added.history_id,
    content: first.content + '(2026-11-30 변경, 이력 #1)\n',
    ledger_patch: {
      sections: ['동작'], scope: { files: [], inputs: [], not_read: [] },
      findings: [{ id: 'F1', section: '동작', claim: '주문 내역을 반환한다', kind: 'observed',
        evidence: [{ type: 'data_flow', ref: 'orders/OrderForm.ts', where: '주문 내역 반환' }] }],
      checklist: [{ section: '동작', status: 'answered', open: [] }],
    },
  });
  assert.equal(next.version, 2);
  assert.equal(next.completeness, '부분');
  assert.equal(next.ledger?.findings[0].id, 'F1');
  assert.equal(next.history_id, added.history_id);
  const late = run(lore => lore.addHistory(event, new Date(now.getTime() + 11 * 60_000)));
  assert.equal(late.duplicate, false);
  assert.equal(late.hist_no, 2);
  const brief = run(lore => lore.brief({ project, key: doc.key }));
  assert.match(brief.summary, /^\[lore component\/OrderForm v2 · 부분 · 확인 필요 0\]/u);
  assert.equal(brief.history_since_update, 1);
  assert.ok(brief.summary.split('\n').length <= 40);
  const copy = run(lore => lore.exportDoc(next));
  const path = join(temp.path, 'export', project, 'orders', 'OrderForm.md');
  assert.equal(copy.path, path);
  assert.equal(hash(readFileSync(path)), next.hash);
  assert.equal(readFileSync(path, 'utf8'), next.content);

  const unrecorded = { ...event, targets: [{ type: 'component', key: 'CartForm' }] };
  for (let number = 1; number <= 4; number++) {
    const row = run(lore => lore.addHistory({ ...unrecorded, what: `작업 ${number}` }));
    assert.equal(row.hist_no, 2 + number);
    assert.deepEqual(row.suggestions, number === 3 ? [{ type: 'component', key: 'CartForm' }] : []);
  }
  const db = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    for (const [table, key] of [['DOC_VERSION', 'DOC_ID'], ['DOC_LEDGER', 'DOC_ID'], ['HISTORY', 'HISTORY_ID']]) {
      assert.throws(() => db.exec(`UPDATE ${table} SET ${key} = ${key}`), /수정할 수 없습니다/u);
      assert.throws(() => db.exec(`DELETE FROM ${table}`), /삭제할 수 없습니다/u);
      assert.throws(() => db.exec(`INSERT OR REPLACE INTO ${table} SELECT * FROM ${table} LIMIT 1`), /교체할 수 없습니다/u);
    }
    const tables = db.prepare("SELECT NAME FROM SQLITE_SCHEMA WHERE TYPE = 'table' ORDER BY NAME").all().map(row => row.name ?? row.NAME);
    assert.deepEqual(tables, ['CODE_SNAPSHOT', 'DB_SCHEMA_SNAPSHOT', 'DEPENDENCY', 'DEPENDENCY_SNAPSHOT', 'DOC', 'DOC_ASSET', 'DOC_EVIDENCE_REF', 'DOC_LEDGER',
      'DOC_SECTION_STATUS', 'DOC_VERSION', 'EXPORT_OUTBOX', 'HISTORY', 'HISTORY_TARGET', 'PLATFORM', 'PROFILE',
      'PROJECT', 'SCHEMA_INFO', 'WORKER']);
  } finally { db.close(); }
});

test('SQLite: 이전 프로필로 저장한 문서는 당시 필수 섹션으로 검사', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-profile-history-'));
  withStore(() => new SQLiteStore(temp.path), store => {
    const bundle = builtinProfile('generic')!;
    const component = bundle.body.doc_types.component;
    const previousVersion = bundle.body.version - 1;
    store.addProfile({ ...bundle, body: { ...bundle.body, version: previousVersion, doc_types: {
      ...bundle.body.doc_types, component: { ...component, sections: component.sections
        .filter(section => ['개요', '동작', '변경 이력'].includes(section.title))
        .map(section => section.title === '변경 이력' ? { ...section, title: '수정 이력' } : section) },
    } } });
    store.addProject({ id: project, name: '주문', profile: bundle.body.id, settings: {} });
    const content = '# OrderForm 주문\n\n## 개요\n\n주문을 받습니다.\n\n## 동작\n\n입력값을 확인합니다.\n\n## 수정 이력\n\n없습니다.\n';
    const loc = { project, ...target, module: '_' };
    store.writeDocument({ ...loc, current: undefined, pc: 'test', title: 'OrderForm 주문', content, hash: hash(content),
      ledger: null, sections: [], profile_version: previousVersion, version: 1, history_id: null,
      created_at: '2026-01-01T00:00:00Z', worker: 'test', completeness: '근거없음', open_count: 0 });

    const lore = new Lore(store, temp.path, config);
    assert.equal(lore.checklist(project, loc.type).profile_version, bundle.body.version);
    const saved = lore.check(loc);
    assert.equal(saved.profile_version, previousVersion);
    assert.equal(saved.ok, true);
    assert.equal(lore.get(loc).content, content);
    assert.equal(lore.check({ ...loc, content }).ok, false);
  });
});

test('사본 실패는 outbox에 대기하고 DB 원본에서 재생성한다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-outbox-'));
  const export_file = join(temp.path, 'file');
  writeFileSync(export_file, '사본을 막을 파일');
  const open = () => new SQLiteStore(temp.path);
  withStore(open, store => store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  const saved = saveWithPending(open, temp.path, { ...config, export_root: export_file }, doc, true);
  assert.equal(saved.export.status, '대기');
  const query = () => {
    const db = new DatabaseSync(join(temp.path, 'store.db'), { readOnly: true });
    try { return db.prepare('SELECT STATE, TRY_COUNT FROM EXPORT_OUTBOX').get(); }
    finally { db.close(); }
  };
  assert.equal(query()?.STATE, 'pending');
  const copy = withStore(open, store => new Lore(store, temp.path, config).exportDoc(saved));
  assert.equal(copy.status, '완료');
  assert.equal(query()?.TRY_COUNT, 2);
  assert.equal(query()?.STATE, 'done');
  assert.equal(hash(readFileSync(copy.path)), saved.hash);
});

test('저장소 실패 시 pending 보관, 가드 거부는 보관하지 않는다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-pending-'));
  mkdirSync(join(temp.path, 'store.db'));
  const open = () => new SQLiteStore(temp.path);
  assert.throws(() => saveWithPending(open, temp.path, config, doc, true), /임시 보관/u);
  const pending = join(temp.path, 'pending');
  const [name] = readdirSync(pending);
  assert.equal(JSON.parse(readFileSync(join(pending, name), 'utf8')).content, doc.content);
  assert.throws(() => saveWithPending(open, temp.path, config, { ...doc, content: 'Password=example-value;' }, true), /비밀값/u);
  assert.deepEqual(readdirSync(pending), [name]);
});

test('다른 SCHEMA_INFO 버전은 열거나 고치지 않는다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-schema-'));
  const path = join(temp.path, 'store.db');
  const db = new DatabaseSync(path);
  try { db.exec('CREATE TABLE SCHEMA_INFO (VERSION INTEGER); INSERT INTO SCHEMA_INFO (VERSION) VALUES (5);'); }
  finally { db.close(); }
  assert.throws(() => new SQLiteStore(temp.path), /schema version|스키마 버전/iu);
  const reopened = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(reopened.prepare('SELECT VERSION FROM SCHEMA_INFO').get()?.VERSION, 5);
    assert.equal(reopened.prepare('SELECT COUNT(1) AS N FROM SQLITE_SCHEMA').get()?.N, 1);
  } finally { reopened.close(); }
});

test('자산: 스키마 1 이관, 단일 뷰 위치·이력 없는 버전·append-only와 사본 복구', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-asset-store-'));
  const path = join(temp.path, 'store.db');
  const legacy = new DatabaseSync(path);
  const content = '# OrderForm 약도\n\n## 개요\n주문 화면을 설명합니다.\n\n### 화면 구성\n\n## 입력\n주문 번호를 받습니다.\n'
    + '\n## 동작\n주문 내역을 표시합니다.\n\n## 결과\n주문을 표시합니다.\n\n## 제한 및 오류\n별도 제한을 두지 않습니다.\n'
    + '\n| 상황 | 결과 |\n| --- | --- |\n\n## 변경 이력\n기록된 작업이 없습니다.\n';
  try {
    legacy.exec(readFileSync(new URL('../../sql/sqlite/001_schema.sql', import.meta.url), 'utf8'));
    legacy.prepare('INSERT INTO PROJECT (PROJECT_ID, DISPLAY_NAME, PROFILE_ID, SETTINGS) VALUES (?, ?, ?, ?)').run(project, '주문', 'generic', '{}');
    legacy.prepare('INSERT INTO DOC (DOC_ID, PROJECT_ID, DOC_TYPE, MODULE, DOC_KEY, TITLE, HEAD_VERSION, HEAD_HASH, COMPLETENESS, OPEN_COUNT) VALUES (1, ?, ?, ?, ?, ?, 1, ?, ?, 0)')
      .run(project, 'component', '_', 'OrderForm', '약도', hash(content), '근거없음');
    legacy.prepare('INSERT INTO DOC_VERSION (DOC_ID, VERSION_NO, CONTENT, CONTENT_HASH, PROFILE_VERSION, WORKER, CREATED_AT) VALUES (1, 1, ?, ?, 1, ?, ?)')
      .run(content, hash(content), '작업자', '2026-11-30T00:00:00Z');
  } finally { legacy.close(); }
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T, settings = config) => withStore(open, store => work(new Lore(store, temp.path, settings)));
  const loc = { project, ...target };
  assert.equal(run(lore => lore.get(loc)).content, content);
  assert.deepEqual(run(lore => lore.assetList(loc)).assets, []);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+b4i0AAAAASUVORK5CYII=';
  const capture = { format: 'lore-capture/1', doc_key: loc.key, view: 'main', image: 'main.png', size: [1, 1], regions: [] };
  const first = run(lore => lore.putAndExport(parse(assetPutSchema, { ...loc, base_hash: hash(content), view: 'main', image: png, capture })));
  assert.equal(first.version, 2);
  assert.equal(first.asset.sha256, hash(Buffer.from(png, 'base64')));
  const md = readFileSync(join(temp.path, 'export', project, '_', 'OrderForm.md'), 'utf8');
  assert.ok(md.includes('![화면 이미지](OrderForm.assets/' + first.asset.filename + ')'));
  assert.ok(md.indexOf('### 화면 구성') < md.indexOf('![화면 이미지]'));
  assert.ok(md.indexOf('![화면 이미지]') < md.indexOf('## 동작'));
  assert.doesNotMatch(md, /범례|이력 #/u);
  const exportFile = join(temp.path, 'export', project, '_', 'OrderForm.assets', first.asset.filename);
  assert.deepEqual(readFileSync(exportFile), Buffer.from(png, 'base64'));
  const svg = '<svg><rect width="1" height="1"/></svg>';
  const next = parse(assetPutSchema, {
    ...loc, base_hash: first.hash, view: 'main', image: Buffer.from(svg).toString('base64'), capture: { ...capture, image: 'main.svg' },
  });
  const blocked = join(temp.path, 'blocked');
  writeFileSync(blocked, '내보내기 경로를 막는 파일');
  const second = run(lore => lore.putAndExport(next), { ...config, export_root: blocked });
  assert.equal(second.version, 3);
  assert.equal(second.export.status, '대기');
  assert.equal(run(lore => lore.assetList({ ...loc, version: 2 })).assets[0].sha256, first.asset.sha256);
  assert.equal(run(lore => lore.assetList(loc)).assets[0].sha256, hash(svg));
  const history = run(lore => lore.store.listHistory(project));
  assert.deepEqual(history, []);
  assert.equal(second.history_id, null);
  assert.equal(run(lore => lore.putAndExport({ ...next, base_hash: second.hash })).duplicate, true);
  const metadata = { ...next, base_hash: second.hash, capture: { ...next.capture,
    regions: [{ id: 'help', label: '도움말', kind: 'other' as const, bounds: null }] } };
  const third = run(lore => lore.putAndExport(metadata));
  assert.equal(third.version, 4);
  assert.equal(third.asset.sha256, second.asset.sha256);
  assert.notEqual(third.hash, second.hash);
  assert.throws(() => run(lore => lore.putAndExport(metadata)), /base_hash/u);
  assert.equal(run(lore => lore.store.listHistory(project)).length, 0);
  assert.equal(run(lore => lore.exportDoc(lore.get(loc))).status, '완료');
  assert.equal(readFileSync(join(temp.path, 'export', project, '_', 'OrderForm.assets', second.asset.filename), 'utf8'), svg);
  const db = new DatabaseSync(path);
  try {
    assert.equal(db.prepare('SELECT VERSION FROM SCHEMA_INFO').get()?.VERSION, 5);
    assert.equal(db.prepare('SELECT COUNT(DOC_ID) AS N FROM DOC_ASSET').get()?.N, 3);
    assert.throws(() => db.exec('UPDATE DOC_ASSET SET SHA256 = SHA256'), /수정할 수 없습니다/u);
    assert.throws(() => db.exec('DELETE FROM DOC_ASSET'), /삭제할 수 없습니다/u);
    assert.throws(() => db.exec('INSERT OR REPLACE INTO DOC_ASSET SELECT * FROM DOC_ASSET LIMIT 1'), /교체할 수 없습니다/u);
  } finally { db.close(); }
});

test('뷰: 이미지 바로 아래 번호 표와 첫 뷰 공통 도구 모음, 뷰별 장부', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-asset-views-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => {
    const base = builtinProfile('generic')!;
    const bundle = { ...base, body: { ...base.body, id: 'order-tabs', doc_types: { ...base.body.doc_types,
      screen: { role: 'screen', views: true, template: 'component.md', sections: [
        { title: '개요', question: 'What is the component for?', needs: [], per_view: false },
        { title: '동작', question: 'What can the user do?', needs: [] },
        { title: '목록', question: 'What is listed?', needs: ['binding'] },
      ] },
    }, history_target_types: [...base.body.history_target_types, 'screen'] } };
    lore.store.addProfile(bundle);
    lore.store.addProject({ id: project, name: '주문', profile: bundle.body.id, settings: {} });
  });
  const loc = { project, type: 'screen', key: 'OrderForm' };
  const checklist = run(lore => lore.checklist(project, loc.type, loc.key, undefined, ['주문', 'tab:배송']));
  assert.equal(checklist.exists, false);
  assert.deepEqual(checklist.sections.map(section => section.id),
    ['개요', '주문 탭 / 동작', '주문 탭 / 목록', '배송 탭 / 동작', '배송 탭 / 목록']);
  const header = '| 번호 | 이름 | 하는 일 | 관련 |\n| --- | --- | --- | --- |\n';
  const common = '### 공통 도구 모음\n\n| 번호 | 이름 | 하는 일 | 관련 | 주문 | 배송 |\n| --- | --- | --- | --- | --- | --- |\n'
    + '| ⑩ | 저장 | 선택 내용을 저장합니다. | | 주문 수량을 저장합니다. | 배송지를 저장합니다. |\n\n';
  const content = '# OrderForm 주문\n\n## 개요\n두 뷰를 표시합니다.\n\n'
    + '## 주문 탭\n\n' + common + '### 동작\n\n' + header + '| ① | 선택 | 주문을 선택합니다. | |\n\n'
    + '### 목록\n\n' + header + '| ② | 목록 | 주문을 표시합니다. | |\n\n'
    + '## 배송 탭\n\n![예정 이미지](placeholder.svg)\n\n### 동작\n\n' + header + '\n### 목록\n\n' + header + '| ⑥ | 목록 | 배송을 표시합니다. | |\n';
  const ledger = { scope: { files: [], inputs: [], not_read: [] }, findings: [], checklist: [] };
  const saved = run(lore => lore.save({ ...loc, initial: true, content, ledger }));
  assert.deepEqual(saved.sections.map(section => section.section), [...checklist.sections.map(section => section.id), '주문 탭 / 공통 도구 모음']);
  const image = Buffer.from('<svg><rect width="10" height="10"/></svg>').toString('base64');
  const shared = { id: 'save', label: '저장', kind: 'button', shared: true, bounds: [0, 0, 1, 1] } as const;
  const region = { id: 'list', label: '목록', kind: 'grid', bounds: [1, 2, 3, 4] } as const;
  const noBounds = { id: 'notice', label: '알림', kind: 'other', bounds: null } as const;
  const firstRegions = [region, { ...region, id: 'first', bounds: [0, 2, 3, 4] }, { ...shared, no: 10 }, noBounds];
  const secondRegions = [{ ...region, no: 6 }, shared];
  const capture = (view: string, regions: unknown[]) => ({ format: 'lore-capture/1', doc_key: loc.key, view, image: 'main.svg', size: [10, 10], regions });
  const args = (view: string, base_hash: string, regions: unknown[]) => parse(assetPutSchema, {
    ...loc, view, base_hash, image, capture: capture(view, regions),
  });
  const firstInput = args('tab:주문', saved.hash, firstRegions);
  const pending = [firstInput.capture, args('tab:배송', saved.hash, secondRegions).capture];
  assert.equal(run(lore => lore.check({ ...loc, content, captures: pending, ledger })).ok, true);
  assert.equal(run(lore => lore.check({ ...loc, content, captures: [pending[0], pending[0]] })).ok, false);
  const first = run(lore => lore.putAndExport(firstInput));
  assert.deepEqual(run(lore => lore.assetList(loc)).assets[0].capture.regions.map(item => item.no), [2, 1, 10, undefined]);
  const attach = (view: string, base_hash: string, regions: unknown[]) => run(lore => lore.putAndExport(args(view, base_hash, regions)));
  const second = attach('tab:배송', first.hash, secondRegions);
  assert.deepEqual(run(lore => lore.assetList(loc)).assets.find(item => item.view === 'tab:배송')?.capture.regions.map(item => item.no), [6, 10]);
  assert.equal(second.history_id, null);
  assert.equal(attach('TAB:배송', second.hash, secondRegions).duplicate, true);
  assert.throws(() => attach('tab:배송', second.hash, [{ ...shared, no: 2 }]), /공통 영역 번호/u);
  const updated = run(lore => lore.get(loc)).content;
  assert.match(updated, /## 주문 탭\n\n<!-- lore:screen [^\n]+\n!\[주문 화면\]\([^\n]+\)\n<!-- \/lore:screen -->\n\n### 공통 도구 모음/u);
  assert.doesNotMatch(updated, /범례|이력 #|placeholder\.svg/u);
  assert.ok(updated.includes('| ② | 목록 | 주문을 표시합니다. | |'));
  assert.equal(run(lore => lore.check({ ...loc, content: updated })).ok, true);
  const plain = run(lore => lore.check({ ...loc, content: updated.replace('두 뷰를 표시합니다.', '10번을 누르면 저장합니다.') }));
  assert.ok(plain.rules.find(rule => rule.rule === 'capture_numbers')!.issues.some(issue => /원형 번호로 적으세요/u.test(issue.reason)));
  assert.equal(run(lore => lore.check({ ...loc, content: updated.replace('두 뷰를 표시합니다.', '조회 조건을 2번 점검합니다.') })).ok, true);
  const failed = run(lore => lore.check({ ...loc, content: updated.replace('| ② | 목록', '| ⑥ | 목록') }));
  const violations = failed.rules.find(rule => rule.rule === 'capture_numbers')!;
  assert.ok(violations.issues.some(issue => issue.section === '주문 탭' && /캡처에 없는 번호: ⑥/u.test(issue.reason)));
  assert.ok(violations.issues.some(issue => /번호 표에 캡처 번호가 빠졌습니다: ②/u.test(issue.reason)));
  const legendOnly = updated.replace('| ② | 목록', '### 범례\n\n' + header + '| ② | 목록');
  const bypass = run(lore => lore.check({ ...loc, content: legendOnly }));
  assert.equal(bypass.ok, false);
  assert.equal(bypass.rules.find(rule => rule.rule === 'view_content')!.severity, 'warning');
  assert.ok(bypass.rules.find(rule => rule.rule === 'capture_numbers')!.issues.some(issue => /번호 표에 캡처 번호가 빠졌습니다: ②/u.test(issue.reason)));
  const misplaced = run(lore => lore.check({ ...loc, content: updated.replace(common, '').replace('### 동작', common + '### 동작').replace('## 배송 탭', '## 배송 탭\n\n' + common) }));
  assert.ok(misplaced.rules.find(rule => rule.rule === 'views')!.issues.some(issue => issue.section === '공통 도구 모음'));
  const typo = run(lore => lore.check({ ...loc, content: updated.replace('| 주문 | 배송 |', '| 주문1 | 배송1 |') }));
  assert.ok(typo.rules.find(rule => rule.rule === 'views')!.issues.some(issue => issue.section === '공통 도구 모음'));
  const absent = run(lore => lore.check({ ...loc, content: updated.replace('### 동작', '### 다른 제목') }));
  assert.ok(absent.rules.find(rule => rule.rule === 'views')!.issues.some(issue => issue.section === '주문 탭 / 동작'));
  const changed = run(lore => lore.addHistory({
    project, kind: '수정', what: '주문 상태를 목록에 표시합니다.', why: '출고할 요청을 찾을 수 있게 합니다.',
    files: ['OrderForm.layout'], targets: [loc],
  }));
  assert.equal(changed.hist_no, 1);
  const update = { ...loc, base_hash: second.hash, history_id: changed.history_id, ledger_patch: {
    sections: ['주문 탭 / 목록'], findings: [{
      id: 'F1', section: '주문 탭 / 목록', claim: '조회 결과를 표시합니다.', kind: 'observed' as const,
      evidence: [{ type: 'binding', ref: 'OrderForm.layout', where: 'OrderList' }],
    }], checklist: [],
  } };
  assert.throws(() => run(lore => lore.save({ ...update, content: updated.replace('| ② | 목록', '| 2번 | 목록') })), /원형 번호/u);
  const next = run(lore => lore.save({ ...update, content: updated + '\n## 수정 이력\n출고할 주문의 상태를 표시합니다. (이력 #1)\n' }));
  assert.equal(next.ledger?.findings[0].section, '주문 탭 / 목록');
  assert.equal(next.sections.find(item => item.section === '배송 탭 / 목록')?.status, 'unresolved');
  assert.deepEqual(run(lore => lore.assetList({ ...loc, version: next.version })).assets.map(asset => asset.version).sort(), [2, 3]);
});

test('리뷰 #3: addHistory 비밀값 가드가 append-only HISTORY 저장 전에 차단', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-hist-secret-'));
  const open = () => new SQLiteStore(temp.path);
  withStore(open, store => store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  assert.throws(() => run(lore => lore.addHistory({ ...event, what: 'db_password=real_secret_value 설정' })), /비밀값/u);
  assert.throws(() => run(lore => lore.addHistory({ ...event, what: 'clientSecret=my_real_secret 설정' })), /비밀값/u);
  assert.throws(() => run(lore => lore.addHistory({ ...event, after: 'Uid=sa;Database=ERP;Server=10.0.0.5' })), /비밀값/u);
  assert.equal(run(lore => lore.store.listHistory(project)).length, 0);
  // SQL 파라미터(@P_PWD) 인용은 이력 저장을 허용한다
  const sqlParamHist = run(lore => lore.addHistory({ ...event, what: '로그인 검사 WHERE USER_PWD = @P_PWD 수정' }));
  assert.equal(sqlParamHist.hist_no, 1);
});

test('리뷰 #7: HISTORY_TARGET·DOC_SECTION_STATUS 불변 트리거, WAL 모드, 중첩 SAVEPOINT 및 BEGIN IMMEDIATE 연번 경쟁', async () => {
  using temp = testTempDir(join(tmpdir(), 'lore-sqlite-immut-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  saveWithPending(open, temp.path, config, doc, true);
  run(lore => lore.addHistory(event));

  // WAL 모드 확인 및 자식 테이블 불변 트리거 확인
  const db = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    const mode = db.prepare('PRAGMA JOURNAL_MODE').get() as { journal_mode?: string };
    assert.equal(mode.journal_mode?.toLowerCase(), 'wal');
    for (const [table, key] of [['HISTORY_TARGET', 'HISTORY_ID'], ['DOC_SECTION_STATUS', 'DOC_ID']]) {
      assert.throws(() => db.exec(`UPDATE ${table} SET ${key} = ${key}`), /수정할 수 없습니다/u);
      assert.throws(() => db.exec(`DELETE FROM ${table}`), /삭제할 수 없습니다/u);
      assert.throws(() => db.exec(`INSERT OR REPLACE INTO ${table} SELECT * FROM ${table} LIMIT 1`), /교체할 수 없습니다/u);
    }
  } finally { db.close(); }

  // 중첩 transaction() SAVEPOINT 롤백/커밋 확인
  withStore(open, store => {
    store.transaction(() => {
      store.addWorker('외부작업자');
      assert.throws(() => store.transaction(() => {
        store.addWorker('내부롤백작업자');
        throw new Error('inner fail');
      }), /inner fail/u);
    });
  });
  const checkDb = new DatabaseSync(join(temp.path, 'store.db'), { readOnly: true });
  try {
    const workers = checkDb.prepare('SELECT WORKER_NAME FROM WORKER ORDER BY WORKER_NAME').all().map(r => r.WORKER_NAME);
    assert.deepEqual(workers, ['외부작업자']);
  } finally { checkDb.close(); }

  // 리뷰 #14: 한 연결이 BEGIN IMMEDIATE 잠금을 잡은 상태에서 다른 연결(Worker)이 addHistory를 시도해 실제 경쟁·직렬화 검증
  const lockDb = new DatabaseSync(join(temp.path, 'store.db'));
  lockDb.exec('BEGIN IMMEDIATE');
  let workerResult: { hist_no: number } | undefined;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const nowIso = new Date().toISOString();
    lockDb.prepare(`INSERT INTO HISTORY (PROJECT_ID, HIST_NO, WORKER, REQUESTER, WORKED_AT, KIND, WHAT, WHY,
      BEFORE_TXT, AFTER_TXT, FILES, CORRECTS_HISTORY_ID, RECORDED_AT, FINGERPRINT)
      VALUES (?, 2, '작업자', NULL, ?, '수정', '잠금 중 삽입', '이유', NULL, NULL, '[]', NULL, ?, 'fp-lock-2')`).run(project, nowIso, nowIso);
    const sqliteUrl = new URL('../src/store/sqlite.js', import.meta.url).href;
    const loreUrl = new URL('../src/core/lore.js', import.meta.url).href;
    const workerCode = `
      const { parentPort, workerData } = require('node:worker_threads');
      (async () => {
        const { SQLiteStore } = await import(workerData.sqliteUrl);
        const { Lore } = await import(workerData.loreUrl);
        const store = new SQLiteStore(workerData.home);
        try {
          const lore = new Lore(store, workerData.home, workerData.config);
          parentPort.postMessage({ type: 'ready' });
          const row = lore.addHistory(workerData.event);
          parentPort.postMessage({ type: 'done', hist_no: row.hist_no });
        } finally {
          store.close();
        }
      })().catch(error => {
        parentPort.postMessage({ type: 'error', message: error.message });
      });
    `;
    worker = new Worker(workerCode, {
      eval: true,
      workerData: {
        sqliteUrl, loreUrl, home: temp.path, config,
        event: { ...event, what: '경쟁 연결 작업' },
      },
    });
    workerResult = await new Promise<{ hist_no: number }>((resolvePromise, rejectPromise) => {
      worker!.on('message', (msg: { type: string; hist_no?: number; message?: string }) => {
        if (msg.type === 'ready') {
          timer = setTimeout(() => {
            try { lockDb.exec('COMMIT'); }
            catch (error) { rejectPromise(error); }
          }, 150);
        } else if (msg.type === 'done') {
          resolvePromise({ hist_no: msg.hist_no! });
        } else if (msg.type === 'error') {
          rejectPromise(new Error(msg.message));
        }
      });
      worker!.on('error', rejectPromise);
      worker!.on('exit', code => rejectPromise(new Error('이력 테스트 작업자가 응답 없이 종료했습니다: ' + code)));
    });
  } finally {
    if (timer) clearTimeout(timer);
    await worker?.terminate();
    try { lockDb.exec('ROLLBACK'); } catch { /* already committed */ }
    lockDb.close();
  }
  assert.equal(workerResult?.hist_no, 3);
});

test('현재 SQLite 저장소를 열 때 누락된 불변 트리거를 복구합니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-v1-upgrade-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  saveWithPending(open, temp.path, config, doc, true);
  run(lore => lore.addHistory(event));

  // 기존 v1 저장소 상태 재현: SCHEMA_INFO=1 이지만 새 6개 트리거가 없는 상태
  const legacyDb = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    for (const name of [
      'HISTORY_TARGET_NO_UPDATE', 'HISTORY_TARGET_NO_DELETE', 'HISTORY_TARGET_NO_REPLACE',
      'DOC_SECTION_STATUS_NO_UPDATE', 'DOC_SECTION_STATUS_NO_DELETE', 'DOC_SECTION_STATUS_NO_REPLACE',
    ]) {
      legacyDb.exec(`DROP TRIGGER IF EXISTS ${name}`);
    }
  } finally { legacyDb.close(); }

  // SQLiteStore로 기존 v1 저장소를 다시 열면 누락된 트리거가 적용되어야 한다
  withStore(open, () => {});
  const verifyDb = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    for (const [table, key] of [['HISTORY_TARGET', 'HISTORY_ID'], ['DOC_SECTION_STATUS', 'DOC_ID']]) {
      assert.throws(() => verifyDb.exec(`UPDATE ${table} SET ${key} = ${key}`), /수정할 수 없습니다/u);
      assert.throws(() => verifyDb.exec(`DELETE FROM ${table}`), /삭제할 수 없습니다/u);
      assert.throws(() => verifyDb.exec(`INSERT OR REPLACE INTO ${table} SELECT * FROM ${table} LIMIT 1`), /교체할 수 없습니다/u);
    }
  } finally { verifyDb.close(); }
});

test('리뷰 #7 재검토: exportDoc 사본 쓰기 중 머리 버전이 바뀌면 markExport에서 pending으로 남긴다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-export-race-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  const v1 = saveWithPending(open, temp.path, config, doc, true);
  const hist = run(lore => lore.addHistory(event));

  // v1 사본을 쓰는 도중(디스크 쓰기 직후 ~ markExport 트랜잭션 진입 직전) 다른 프로세스가 v2를 저장·내보내기 완료한 상황 재현
  let raced = false;
  const baseStore = open();
  try {
    const racingStore: Store = Object.create(baseStore, {
      transaction: {
        value<T>(work: () => T): T {
          if (!raced) {
            raced = true;
            const v2 = saveWithPending(open, temp.path, config, {
              ...doc, initial: false, base_hash: v1.hash, history_id: hist.history_id,
              content: v1.content + '\n(2026-12-01 변경, 이력 #1)\n',
              ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [], checklist: [] },
            });
            assert.equal(v2.version, 2);
            assert.equal(v2.export.status, '완료');
          }
          return baseStore.transaction(work);
        },
      },
    });
    const staleResult = new Lore(racingStore, temp.path, config).exportDoc(v1 as DocHead);
    assert.equal(staleResult.status, '대기');
  } finally {
    baseStore.close();
  }

  const outboxDb = new DatabaseSync(join(temp.path, 'store.db'), { readOnly: true });
  try {
    const rows = outboxDb.prepare('SELECT VERSION_NO, STATE FROM EXPORT_OUTBOX ORDER BY VERSION_NO').all() as { VERSION_NO: number; STATE: string }[];
    assert.equal(rows.find(row => row.VERSION_NO === 1)?.STATE, 'pending');
    assert.equal(rows.find(row => row.VERSION_NO === 2)?.STATE, 'pending');
  } finally { outboxDb.close(); }
});

test('리뷰 #8: 소문자 이력 대상이 대소문자 다른 문서의 brief·save와 매칭', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-case-hist-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  const t0 = new Date('2026-11-30T00:00:00.000Z');
  const h1 = run(lore => lore.addHistory({ ...event, targets: [{ type: 'component', key: 'orderform', module: 'orders' }] }, t0));
  assert.equal(h1.targets[0].doc_id, undefined);
  const first = saveWithPending(open, temp.path, config, doc, true);
  // 문서 생성 이후 소문자 대상 이력이 추가되면 brief에 집계되고 save에서 history_id로 허용된다
  const h2 = run(lore => lore.addHistory({ ...event, what: '소문자 이력 수정', targets: [{ type: 'component', key: 'orderform' }] }, new Date(Date.now() + 60_000)));
  const brief = run(lore => lore.brief({ project, key: 'OrderForm' }));
  assert.equal(brief.history_since_update, 1);
  // h1(doc_id 없는 과거 소문자 이력)도 대소문자 무시로 save에서 허용된다
  const updated = saveWithPending(open, temp.path, config, {
    ...doc, initial: false, base_hash: first.hash, history_id: h1.history_id,
    content: first.content + '(변경, 이력 #1)\n',
    ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [], checklist: [] },
  });
  assert.equal(updated.version, 2);
  assert.ok(h2.hist_no === 2);
});

test('리뷰 #10: config.json 손상 시 saveWithPending이 pending에 보관', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-bad-cfg-'));
  writeFileSync(join(temp.path, 'config.json'), '{ bad json');
  const open = () => new SQLiteStore(temp.path);
  assert.throws(() => saveWithPending(open, temp.path, () => readConfig(temp.path), doc, true), /임시 보관/u);
  const pending = join(temp.path, 'pending');
  const files = readdirSync(pending);
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(readFileSync(join(pending, files[0]), 'utf8')).content, doc.content);
});

test('리뷰 #13/#14: 오염된 DB 행 및 심볼릭/정션 사본 폴더에 대한 exportDoc 경로 방어선과 하위 폴더 ledger 조회', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-export-sec-'));
  const open = () => new SQLiteStore(temp.path);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, temp.path, config)));
  run(lore => lore.store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} }));
  const saved = saveWithPending(open, temp.path, config, doc, true);

  // 오염된 DOC 행(경로 이탈 .. / 예약명 CON)에 대해 exportDoc이 export_root 밖으로 쓰지 않고 대기로 거부
  const db = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    db.prepare('UPDATE DOC SET DOC_KEY = ? WHERE DOC_ID = ?').run('../escape', saved.id);
  } finally { db.close(); }
  const escaped = run(lore => lore.exportDoc(saved));
  assert.equal(escaped.status, '대기');
  assert.equal(existsSync(join(temp.path, 'export', project, 'escape.md')), false);

  const db2 = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    db2.prepare('UPDATE DOC SET DOC_KEY = ? WHERE DOC_ID = ?').run('CON', saved.id);
  } finally { db2.close(); }
  const reserved = run(lore => lore.exportDoc(saved));
  assert.equal(reserved.status, '대기');

  // 정상 DOC_KEY로 복원 후 사본 모듈 폴더를 외부 폴더 정션(심볼릭 링크)으로 바꾸면 거부
  const db3 = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    db3.prepare('UPDATE DOC SET DOC_KEY = ? WHERE DOC_ID = ?').run('OrderForm', saved.id);
  } finally { db3.close(); }
  const outside = join(temp.path, 'outside');
  const exportRoot = join(temp.path, 'export-link');
  mkdirSync(outside, { recursive: true });
  mkdirSync(join(exportRoot, project), { recursive: true });
  symlinkSync(outside, join(exportRoot, project, 'orders'), process.platform === 'win32' ? 'junction' : 'dir');
  const linkResult = withStore(open, store => new Lore(store, temp.path, { ...config, export_root: exportRoot }).exportDoc(saved));
  assert.equal(linkResult.status, '대기');
  assert.equal(existsSync(join(outside, 'OrderForm.md')), false);

  // 하위 폴더 cwd에서 상대 경로로 lore.ledger 호출 시 프로젝트 루트 기준 정규화되어 reusable: true 반환
  const ws = join(temp.path, 'ws');
  mkdirSync(join(ws, 'orders'), { recursive: true });
  writeFileSync(join(ws, '.lore.json'), JSON.stringify({ project }));
  writeFileSync(join(ws, 'orders', 'OrderForm.ts'), 'export const order = 1;');
  const v2 = saveWithPending(open, temp.path, config, {
    ...doc, initial: false, base_hash: saved.hash,
    history_id: run(lore => lore.addHistory(event)).history_id,
    content: saved.content + '\n이력 #1\n',
    ledger: {
      scope: { files: [{ path: 'orders/OrderForm.ts', hash: hash('export const order = 1;') }], inputs: [], not_read: [] },
      findings: [{ id: 'F1', section: '동작', claim: '주문 처리', kind: 'observed',
        evidence: [{ type: 'data_flow', ref: 'orders/OrderForm.ts', where: 'order' }] }],
      checklist: [],
    },
  });
  const reusedFromSubdir = run(lore => lore.ledger({ project, type: 'component', key: 'OrderForm' }, join(ws, 'orders'), ['OrderForm.ts'], []));
  assert.equal(reusedFromSubdir.ledger?.findings[0].reusable, true);
  assert.ok(v2.version === 2);
});

test('문서 생성 전 같은 키의 이력은 모듈별로 저장하고 서로 연결하지 않습니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-history-module-'));
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, config);
    const a = { ...target, module: 'orders' };
    const b = { ...target, module: 'archive' };
    const beforeDocs = lore.addHistory({ ...event, targets: [a, b] });
    assert.deepEqual(store.getHistory(project, beforeDocs.history_id)?.targets.map(item => [item.module, item.doc_id]),
      [['orders', undefined], ['archive', undefined]]);
    const open = lore.addHistory({ ...event, what: '주문 조회를 변경합니다.', targets: [a] }, new Date(Date.now() + 60_000));
    const first = lore.save({ ...doc, ...a }, true);
    const second = lore.save({ ...doc, ...b }, true);
    assert.equal(lore.brief({ project, ...a }).history_since_update, 1);
    assert.equal(lore.brief({ project, ...b }).history_since_update, 0);
    const ledger = { scope: { files: [], inputs: [], not_read: [] }, findings: [], checklist: [] };
    const update = { ...doc, ...b, initial: false, ledger, base_hash: second.hash, history_id: open.history_id,
      content: second.content + '\n이력 #2\n' };
    assert.throws(() => lore.save(update), /이 문서.*없습니다/u);
    assert.equal(lore.save({ ...update, ...a, base_hash: first.hash }).version, 2);
  });
});

test('SQLite 4 이관: 기존 근거 인덱스를 보완하고 모듈이 없는 이력을 추측하지 않습니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-v4-history-'));
  const legacy = new DatabaseSync(join(temp.path, 'store.db'));
  try {
    for (const file of ['001_schema.sql', '002_assets.sql', '003_schema_snapshots.sql', '004_connections_and_codes.sql']) {
      legacy.exec(readFileSync(new URL('../../sql/sqlite/' + file, import.meta.url), 'utf8'));
    }
    const time = new Date(Date.now() + 60_000).toISOString();
    legacy.prepare("INSERT INTO PROJECT (PROJECT_ID, DISPLAY_NAME, PROFILE_ID, SETTINGS) VALUES (?, 'Order', 'generic', '{}')").run(project);
    legacy.prepare("INSERT INTO DOC (DOC_ID, PROJECT_ID, DOC_TYPE, MODULE, DOC_KEY, TITLE, HEAD_VERSION, HEAD_HASH, COMPLETENESS, OPEN_COUNT)"
      + " VALUES (1, ?, 'component', 'orders', 'OrderForm', 'Order', 1, ?, '부분', 0)").run(project, hash(doc.content));
    legacy.prepare("INSERT INTO DOC_VERSION (DOC_ID, VERSION_NO, CONTENT, CONTENT_HASH, PROFILE_VERSION, CREATED_AT, WORKER)"
      + " VALUES (1, 1, ?, ?, 1, '2026-11-01T00:00:00.000Z', 'worker')").run(doc.content, hash(doc.content));
    const evidence = [{ type: 'source', ref: 'OrderHead', where: '조회 분기' }];
    legacy.prepare("INSERT INTO DOC_LEDGER (DOC_ID, VERSION_NO, LEDGER, FINDING_COUNT) VALUES (1, 1, ?, 0)").run(JSON.stringify({
      scope: { files: [], inputs: [], not_read: [] }, findings: [], checklist: [],
      columns: [{ table: 'OrderHead', column: 'QTY', label: '수량', evidence }],
    }));
    legacy.prepare("INSERT INTO HISTORY (HISTORY_ID, PROJECT_ID, HIST_NO, WORKER, WORKED_AT, KIND, WHAT, WHY, FILES, RECORDED_AT, FINGERPRINT)"
      + " VALUES (1, ?, 1, 'worker', ?, '수정', '조회 변경', '사용자 요청', '[]', ?, 'test')").run(project, time, time);
    legacy.exec("INSERT INTO HISTORY_TARGET (HISTORY_ID, SEQ, TARGET_TYPE, TARGET_KEY) VALUES (1, 1, 'component', 'OrderForm')");
  } finally { legacy.close(); }
  withStore(() => new SQLiteStore(temp.path), store => {
    assert.deepEqual(listDocs(store, { project, ref: 'orderhead' }).docs.map(item => item.key), ['OrderForm']);
    assert.equal(store.getHistory(project, 1)?.targets[0].module, undefined);
    assert.equal(new Lore(store, temp.path, config).brief({ project, key: 'OrderForm' }).history_since_update, 0);
  });
});
