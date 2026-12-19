import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hash } from '../src/core/files.js';
import { Lore, withStore } from '../src/core/lore.js';
import { builtinProfile } from '../src/core/profile.js';
import { SQLiteStore } from '../src/store/sqlite.js';
import { testTempDir } from './temp-dir.js';

const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
const summary = '# OrderForm 주문\n\n## 개요\n주문을 입력한다.\n\n## 입력\n주문 번호를 받습니다.\n\n## 동작\n주문 내역을 보여준다.\n'
  + '\n## 결과\n주문 내역을 반환합니다.\n\n## 제한 및 오류\n별도 제한을 두지 않습니다.\n\n| 상황 | 결과 |\n| --- | --- |\n'
  + '\n## 변경 이력\n아직 기록된 변경은 없다.\n';
const project = 'shop-web@acme';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="1" height="1"/></svg>';

test('CLI 위키: 홈·모듈·화면·공유 객체·이력·이미지 상대 링크, 스키마 없는 테이블 제외', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-cli-'));
  const home = join(temp.path, 'home');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const open = () => new SQLiteStore(home);
  const order = { project, type: 'component', key: 'OrderForm', module: 'orders' };
  const shipping = { project, type: 'component', key: 'ShippingForm', module: '출고 준비' };
  const config = { store: 'sqlite' as const };
  const codeColumn = { table: 'tbl_Order', column: 'ORDER_STATUS', label: '주문 상태',
    evidence: [{ type: 'source', ref: 'OrderForm.ts', where: 'FilterOrder', quote: 'orderStatus === value' }] };
  const asset = withStore(open, store => {
    const base = builtinProfile('generic')!;
    const { component } = base.body.doc_types;
    store.addProfile({ ...base, body: { ...base.body, id: 'order-wiki',
      doc_types: { ...base.body.doc_types, component: { ...component, sections: component.sections.map(section =>
        section.title === '동작' ? { ...section, optional_needs: ['popup'] } : section) } },
    } });
    store.addProject({ id: project, name: '주문 업무', profile: 'order-wiki',
      settings: { overview: '주문과 출고 요청을 관리합니다.', libraries: [{ name: 'ExampleWidgets', version: '2.1' }] } });
    const lore = new Lore(store, home, config);
    const scope = { files: [], inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('save definition') }], not_read: [] };
    lore.save({ ...order, key: 'ReadOrder', initial: true, content: summary.replace('OrderForm', 'ReadOrder') }, true);
    const doc = lore.save({
      ...order, initial: true, content: summary.replace('주문 내역을 보여준다.',
        '주문 내역을 보여줍니다.\n\n데이터: `tbl_Order`, `tbl_Legacy`, `ItemLookupPopup`.'),
      ledger: { scope, findings: [{
        id: 'F1', section: '동작', kind: 'observed', claim: '주문 요청을 보관합니다.',
        evidence: [{ type: 'data_flow', ref: 'usp_ORDER_SAVE', where: '저장 분기' },
          { type: 'data_flow', ref: 'ReadOrder', where: '조회 분기' }, { type: 'popup', ref: 'ItemLookupPopup', where: '조회 분기' }],
      }], columns: [
        { ...codeColumn, values: [{ value: 'A', meaning: '접수', kind: 'observed' },
          { value: 'W', meaning: '대기', kind: 'observed' }, { value: 'P', meaning: '준비', kind: 'observed' }] },
        { table: 'tbl_Order', column: 'ORDER_NO', label: '주문 번호', evidence: codeColumn.evidence },
        { table: 'tbl_Order', column: '*', label: '주문 기본 정보', evidence: codeColumn.evidence },
        { table: 'OrderNote', column: 'NOTE', label: '전달 메모', evidence: codeColumn.evidence },
      ] },
    });
    lore.save({ ...shipping, initial: true,
      content: summary.replace('# OrderForm 주문', '# ShippingForm 출고')
        .replace('주문을 입력한다.', '출고 마감 조건은 확인되지 않았습니다 (확인 필요).').replace('주문 내역을 보여준다.',
        '출고 요청을 보여줍니다.\n\n데이터: `usp_ORDER_SAVE`, `tbl_Order`, `tbl_Legacy`, `ItemLookupPopup`, `tbl_ShipOnly`.'),
      ledger: { scope, findings: [{ id: 'F1', section: '동작',
        kind: 'observed', claim: '출고 요청을 표시합니다.', evidence: [
          { type: 'data_flow', ref: 'usp_ORDER_SAVE', where: '저장 분기' }, { type: 'popup', ref: 'ItemLookupPopup', where: '조회 분기' },
        ] }, { id: 'F2', section: '개요', kind: 'unknown', claim: '출고 마감 조건을 확인합니다.', evidence: [],
          open: '마감 분기를 확인하세요.' }], columns: [
        { ...codeColumn, table: 'tbl_order', column: 'order_status',
          evidence: [{ type: 'source', ref: 'ShippingForm.ts', where: 'FilterShipping' }],
          values: [{ value: 'A', meaning: '출고', kind: 'inferred' }, { value: 'W', meaning: '대기', kind: 'observed' },
            { value: 'P', meaning: '준비', kind: 'inferred' }, { value: 'S', meaning: '검수', kind: 'inferred' }] },
      ] },
    });
    lore.addHistory({ project, kind: '수정', what: '출고 수량을 화면에 표시합니다.', why: '작업 요청을 찾습니다.',
      files: ['ShippingForm.ts'], targets: [shipping] });
    return lore.assetPut({ ...order, base_hash: doc.hash, view: 'form', image: Buffer.from(svg).toString('base64'),
      capture: { format: 'lore-capture/1', doc_key: order.key, view: 'form', image: 'capture.svg', size: [2, 2], regions: [] } }).asset;
  });
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, status, result.stderr || result.stdout || result.error?.message);
    return JSON.parse(result.stdout);
  };
  const exported = run(0, 'export', '--project', project, '--wiki', 'wiki');
  assert.equal(exported.wiki.status, '완료');
  const root = join(temp.path, 'wiki', project);
  assert.equal(exported.wiki.projects[0].path, join(root, project + '.md'));
  assert.equal(existsSync(join(home, 'export')), false);
  assert.equal(existsSync(join(root, 'tables.md')), false);
  assert.equal(existsSync(join(root, '.lore-wiki.json')), false);
  assert.equal(readdirSync(join(home, 'wiki')).length, 1);
  const paths = [project + '.md', '_' + project + '-history.md', '_' + project + '-unknowns.md', 'orders/orders.md', 'orders/OrderForm/OrderForm.md',
    '출고 준비/출고 준비.md', '출고 준비/ShippingForm/ShippingForm.md', 'orders/ReadOrder/ReadOrder.md'];
  // No sidebar, per-doc history or routine pages: the home, the module pages and each doc's 관련 carry navigation.
  for (const gone of ['_sidebar.md', 'orders/OrderForm/_OrderForm-history.md', '_objects/routine']) assert.equal(existsSync(join(root, gone)), false, gone);
  const content = new Map(paths.map(name => [name, readFileSync(join(root, name), 'utf8')]));
  const homePage = content.get(project + '.md')!;
  assert.ok(homePage.includes('주문 업무 / 프로젝트 개요\n\n<!-- lore:glance -->\n> [!NOTE]\n'
    + '> 문서 **3** · 🟡 부분 2 · ⚪ 근거없음 1 · 확인 필요 **1건**\n<!-- /lore:glance -->'));
  assert.doesNotMatch(homePage, /lore:relations/u);
  assert.match(homePage, />ShippingForm<\/a> \| 🟡 부분 \| 1 \|/u);
  assert.match(content.get('orders/orders.md')!, /> 문서 \*\*2\*\* · 🟡 부분 1 · ⚪ 근거없음 1 · 확인 필요 \*\*0건\*\*/u);
  assert.match(content.get('orders/orders.md')!, />ReadOrder<\/a> \| ⚪ 근거없음 \| 0 \|/u);
  assert.match(content.get('출고 준비/ShippingForm/ShippingForm.md')!,
    /확인 필요 \*\*1건\*\* · v1 · \d{4}-\d\d-\d\d\n>\n> \*\*확인 필요\*\*\n> - 개요: 마감 분기를 확인하세요\.\n<!-- \/lore:glance -->/u);
  assert.match(content.get('orders/OrderForm/OrderForm.md')!, /관련 문서[\s\S]*r1\["ReadOrder"\][\s\S]*u --- r1/u);
  assert.match(content.get('orders/ReadOrder/ReadOrder.md')!, /관련 문서[\s\S]*r1\["OrderForm"\][\s\S]*u --- r1/u);
  assert.match(content.get(project + '.md')!, /프로젝트 개요가 아직 작성되지 않았습니다\.[\s\S]*docs_checklist[\s\S]*"project"/u);
  assert.doesNotMatch(content.get(project + '.md')!, /ExampleWidgets|주문과 출고 요청을 관리합니다/u);
  assert.match(content.get(project + '.md')!, /^---\ntags: \["lore\/home"\]\nnode_size: 100\n---\n\n# 주문 업무_Wiki\n/u);
  assert.match(content.get('orders/OrderForm/OrderForm.md')!, /^---\ntype: "[^"]+"\nkey: "OrderForm"\nmodule: "orders"\nproject: "[^"]+"\n(?:aliases: \[[^\]\n]+\]\n)?tags: \["lore\/[^"]+", "module\/orders"\]\nnode_size: 25\n---\n\n/u);
  assert.equal(run(0, 'project', 'set', project, '--customer', '가나상사').settings.customer, '가나상사');
  run(0, 'export', '--project', project, '--wiki', 'wiki');
  assert.match(readFileSync(join(root, project + '.md'), 'utf8'), /^---\ntags: \["lore\/home"\]\nnode_size: 100\n---\n\n# 주문 업무_가나상사_Wiki/u);
  const missing = spawnSync(process.execPath, [bin, 'project', 'set', project], { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /--customer/u);
  assert.match(content.get('orders/orders.md')!, /주문을 입력한다/u);
  assert.match(content.get(project + '.md')!, /\| 문서 \| 상태 \| 확인 필요 \|/u);
  assert.match(content.get('_' + project + '-unknowns.md')!, /ShippingForm\/ShippingForm\.md.*마감 조건.*\(확인 필요\).*마감 분기/u);
  assert.equal(existsSync(join(temp.path, 'wiki', 'index.md')), false);
  // Two screens that only share a routine are not linked to each other.
  assert.doesNotMatch(content.get('orders/OrderForm/OrderForm.md')!.split('## 관련')[1], /ShippingForm\/ShippingForm\.md/u);
  assert.match(content.get('orders/OrderForm/OrderForm.md')!, /## 관련[\s\S]*ReadOrder\/ReadOrder\.md/u);
  assert.equal(existsSync(join(root, '_objects', 'popup')), false);
  assert.doesNotMatch(content.get('orders/OrderForm/OrderForm.md')!, /\[테이블 · /u);
  assert.equal(existsSync(join(root, '_objects', 'table')), false);
  assert.equal(existsSync(join(root, '_objects', 'connections')), false);
  assert.match(content.get('_' + project + '-history.md')!, /이력 #1[\s\S]*출고 수량/u);
  for (const [name, md] of content) {
    for (const match of md.matchAll(/\[[^\]]*\]\(([^)\s]+)\)|data-href="([^"]+)"/gu)) {
      match[1] ??= match[2].replace(/&amp;/gu, '&');
      if (match[1].startsWith('#')) assert.ok(md.includes(`id="${match[1].slice(1)}"`), name + ': ' + match[1]);
      else assert.ok(existsSync(resolve(dirname(join(root, name)), decodeURIComponent(match[1]))), name + ': ' + match[1]);
    }
  }
  assert.equal(hash(readFileSync(join(root, 'orders', order.key, order.key + '.assets', asset.filename))), hash(svg));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ wiki_root: 'configured' }));
  const automatic = run(0, 'export');
  assert.equal(automatic.copies.length, 3);
  assert.equal(automatic.wiki.status, '완료');
  assert.ok(existsSync(join(home, 'configured', project, project + '.md')));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ wiki_root: 'export' }));
  const pending = run(1, 'export');
  assert.equal(pending.wiki.status, '대기');
  assert.match(pending.wiki.error, /서로 다르게/u);
  assert.ok(pending.copies.every((copy: { status: string }) => copy.status === '완료'));
});

test('위키 경로: 같은 이름의 문서와 라이브러리를 별도 페이지로 연결', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-library-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    for (const key of ['Lib', 'Lib/Name']) {
      lore.save({ project, module: 'Sales', type: 'component', key, initial: true, content: summary.replace('OrderForm', key) }, true);
    }
    assert.equal(lore.exportAll(project, root).wiki?.status, '완료');
  });
  const dir = join(root, project, 'Sales');
  const page = readFileSync(join(dir, 'Sales.md'), 'utf8');
  const paths = [...page.matchAll(/data-href="([^"]+)" href="[^"]+">Lib<\/a>/gu)].map(match => match[1]);
  assert.equal(new Set(paths).size, 2);
  const [library, doc] = paths.map(path => readFileSync(join(dir, path), 'utf8'));
  assert.match(doc, /^# Lib 주문$/mu);
  assert.match(library, /data-href="Name\/Name.md"/u);
  const member = readFileSync(join(dir, 'Lib', 'Name', 'Name.md'), 'utf8');
  assert.ok(member.includes('[Lib](../' + paths[0].split('/').at(-1) + ')'));
});

test('위키 요약: 완료 문서에서도 추정 결론 수를 확인 필요와 구분', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-inferred-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const facts = ['개요', '입력', '동작', '결과', '제한 및 오류'].map((section, i) => ({
      section, id: 'F' + i, claim: '주문 처리', kind: 'observed' as const,
      evidence: [{ type: ['entry', 'input', 'data_flow', 'output', 'error'][i], ref: 'form.ts', where: section }],
    }));
    const inferred = ['A', 'B'].map(id => ({ ...facts[0], id, kind: 'inferred' as const, reason: '이름에 따른 추정' }));
    const doc = lore.save({ project, key: 'OrderForm', type: 'component', initial: true,
      content: summary.replace('입력한다.', '입력한다. 주문용입니다 (추정).'),
      ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [...facts, ...inferred] } });
    assert.equal(doc.completeness, '완료');
    assert.equal(lore.exportAll(project, root).wiki?.status, '완료');
  });
  assert.match(readFileSync(join(root, project, '_/OrderForm/OrderForm.md'), 'utf8'),
    /완료\*\* · 확인 필요 없음 · 추정 \*\*2건\*\* · v1/u);
});

test('위키 한눈에 보기: 본문과 일반 사본을 보존하고 관계와 확인할 점만 정해진 수만큼 반복 출력', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-glance-'));
  const root = join(temp.path, 'wiki');
  const page = (path: string) => readFileSync(join(root, project, path), 'utf8');
  const diagram = (body: string) => {
    const map = /<!-- lore:relations -->\n```mermaid\n(flowchart LR\n[\s\S]*?)\n```\n<!-- \/lore:relations -->/u.exec(body)?.[1];
    assert.ok(map);
    assert.doesNotMatch(map, /\]\(|<a\b|data-href|`|[|<]/u);
    return map;
  };
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: { modules: { orders: '주문 관리' } } });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const scope = { files: [], inputs: [], not_read: [] };
    const evidence = [{ type: 'tool', ref: 'order-notes', where: '입력' }];
    const connection = 'api/approval';
    lore.save({ project, key: connection, type: 'connection', initial: true, ledger: { scope, findings: [] },
      content: lore.checklist(project, 'connection', connection).template!.replace('{key}', connection).replace('{name}', '승인') });
    const locator = { project, type: 'component', module: 'orders', initial: true };
    const field = { kind: 'field' as const, name: '주문 번호' };
    const column = { kind: 'column' as const, name: 'Orders/OrderHead.ID' };
    const operation = (name: string) => ({ from: field, to: { kind: 'operation' as const, name: connection + name }, evidence });
    const links = [{ from: field, to: column, evidence }, { from: column, to: field, evidence },
      { from: field, to: { ...column, name: 'Orders/OrderDraft.ID' }, evidence },
      { from: { ...column, name: 'Orders/OrderState.ID' }, to: field, evidence },
      operation(''), operation('#승인"]|`<[요청](대상)>\n검토'), operation('#' + '가'.repeat(45)),
      ...Array.from({ length: 11 }, (_, i) => operation('#요청' + i))];
    const findings = Array.from({ length: 7 }, (_, i) => ({ id: 'F' + i, kind: 'unknown' as const, section: '개요',
      claim: '승인 조건을 확인합니다.', evidence: [], open: '조건 ' + i + ' 확인.' }));
    const doc = lore.save({ ...locator, key: 'OrderForm', content: summary.replace('주문을 입력한다.',
      '주문을 입력한다.\n<!-- lore:glance -->\n승인 여부 (확인 필요).'), ledger: { scope, findings, links,
        columns: [{ db: 'Orders', table: 'OrderCode', column: '*', label: '주문 분류', evidence }] } });
    const saved = lore.save({ ...locator, key: 'OrderList', content: summary.replace('OrderForm', 'OrderList'),
      ledger: { scope, findings: [], links: links.slice(0, 2) } });
    lore.save({ ...locator, key: 'forms/Empty', content: summary.replace('OrderForm', 'forms/Empty') }, true);
    lore.putSchema({ project, db: 'Orders', content: { format: 'lore-schema/1', source: '주문 구조', tables: [
      { name: 'OrderHead', description: '', columns: [{ name: 'ID', type: 'text', nullable: false, pk: true, description: '' }] },
      { name: 'OrderCode', description: '', columns: [{ name: 'ID', type: 'text', nullable: false, pk: true, description: '' }] },
    ] } });
    assert.equal(lore.exportDoc(doc).status, '완료');
    const run = () => {
      assert.equal(lore.exportAll(project, root).wiki?.status, '완료');
      return readdirSync(join(root, project), { recursive: true, encoding: 'utf8' })
        .filter(name => name.endsWith('.md')).map(name => [name, readFileSync(join(root, project, name))]);
    };
    assert.deepEqual(run(), run());
    assert.equal(readFileSync(join(temp.path, 'export', project, 'orders', 'OrderForm.md'), 'utf8'), doc.content);
    assert.deepEqual(store.getDocument(doc.id).ledger, doc.ledger);
    const order = page('orders/OrderForm/OrderForm.md');
    assert.equal(order.split('<!-- lore:glance -->').length - 1, 1);
    assert.match(order, /<!-- lore:glance:auto -->\n> \[!NOTE\]\n> 🟡 \*\*부분\*\* · 확인 필요 \*\*7건\*\*/u);
    assert.ok(order.includes(doc.content.slice(doc.content.indexOf('## 개요')).trimEnd()));
    assert.deepEqual(order.match(/^> - 개요: .*$/gmu), findings.slice(0, 5).map(item => '> - 개요: ' + item.open));
    assert.match(order, /^> - <a class="internal-link" data-href="\.\.\/\.\.\/_shop-web@acme-unknowns\.md" [^>]+>외 2건<\/a>$/mu);
    assert.doesNotMatch(order, /조건 [56] 확인/u);
    const map = diagram(order);
    assert.match(map, /u\(\["OrderForm"\]\)[\s\S]*db · Orders[\s\S]*api · approval/u);
    assert.deepEqual(map.match(/t\d+\[\(".+"\)\]/gu),
      ['t1[("OrderCode")]', 't2[("OrderHead")]', 't3[("OrderDraft")]', 't4[("OrderState")]']);
    assert.deepEqual(map.match(/^  (?:u .* t\d+|t\d+ .* u)$/gmu),
      ['  u --- t1', '  u -- 쓰기 --> t2', '  t2 -- 읽기 --> u', '  u -- 쓰기 --> t3', '  t4 -- 읽기 --> u']);
    assert.match(map, /o1\["approval"\][\s\S]*o2\["승인＂］｜｀＜［요청］\(대상\)＞ 검토"\][\s\S]*o3\["가{39}…"\]/u);
    assert.equal(map.match(/^\s+o\d+\[/gmu)?.length, 12);
    assert.match(map, /o12\["외 3"\]/u);
    const list = page('orders/OrderList/OrderList.md');
    assert.ok(list.includes('# OrderList 주문\n\n<!-- lore:glance -->\n> [!NOTE]\n> 🟡 **부분** · 확인 필요 없음 · v1 · '
      + saved.created_at.slice(0, 10) + '\n<!-- /lore:glance -->\n\n<!-- lore:relations -->'), list);
    for (const body of [order, list]) {
      assert.ok(body.includes('<!-- /lore:relations -->\n\n## 개요'));
      assert.match(body, /<!-- lore:mappings -->\n## 저장 매핑[\s\S]*## 조회 매핑[\s\S]*<!-- \/lore:mappings -->/u);
    }
    assert.doesNotMatch(diagram(list), /approval/u);
    assert.doesNotMatch(page('orders/forms/Empty/Empty.md'), /lore:relations/u);
    assert.match(page('orders/forms/forms.md'), />forms\/Empty<\/a> \| ⚪ 근거없음 \|/u);
    assert.match(page('orders/orders.md'), /> 문서 \*\*3\*\* · 🟡 부분 2 · ⚪ 근거없음 1 · 확인 필요 \*\*7건\*\*/u);
    const home = diagram(page(project + '.md'));
    assert.match(home, /주문 관리 \(orders\) · 3[\s\S]*\["api · approval"\][\s\S]*\[\("db · Orders"\)\]/u);
    assert.equal(home.match(/ --> /gu)?.length, 2);
    assert.doesNotMatch(page('_objects/connections/db/Orders/db-Orders.md'), /lore:(glance|map)/u);
    assert.doesNotMatch(page('_objects/connections/db/Orders/tables/OrderHead.md'), /lore:(glance|map)/u);
  });
});

test('CLI 스키마: 참조 테이블만 설명·전체 컬럼·인덱스와 함께 내보내고 변경을 이력에 보존', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-schema-cli-'));
  const home = join(temp.path, 'home');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, status, result.stderr || result.stdout || result.error?.message);
    return status === 0 ? JSON.parse(result.stdout) : result.stderr;
  };
  run(0, 'init', project, '--here');
  const other = join(temp.path, 'other-project');
  mkdirSync(other);
  run(0, 'init', 'other-project', '--folder', other);
  const order = { project, key: 'OrderForm', type: 'component', module: 'orders' };
  const shipping = { ...order, key: 'ShippingForm', module: 'dispatch' };
  const orderBody = summary.replace('주문 내역을 보여준다.',
    '주문 내역을 보여줍니다.\n\n`Warehouse` 버튼을 표시합니다.\n\n- **데이터:** 주문 문서 라벨 `TBL_ORDER`, 주문 설정 `ordersettings`.\n\n| 테이블 | 역할 |\n| --- | --- |\n| [sales].[OrderLog] | 주문 동작 기록 |');
  const evidence = [{ type: 'source', ref: 'OrderForm.ts', where: 'FilterOrder' }];
  const ledgerColumn = { table: 'tbl_order', column: 'status', label: '주문 상태', evidence };
  withStore(() => new SQLiteStore(home), store => {
    const lore = new Lore(store, home, { store: 'sqlite' });
    const template = readFileSync(new URL('../../profiles/generic/templates/project.md', import.meta.url), 'utf8');
    const projectLedger = { scope: { files: [], inputs: [], not_read: [] }, findings: [] };
    lore.save({ project, key: project, type: 'project', initial: true, content: template
      .replace('{key}', project).replace('{name}', '주문 관리')
      .replace('## 모듈', '## 공통 컬럼\n\n이전 개요의 공통 컬럼입니다.\n\n| 컬럼 | 설명 |\n| --- | --- |\n| CREATED_BY | 옛 설명 |\n\n## 모듈'),
      ledger: { ...projectLedger, findings: [
        { id: 'P1', section: '공통 컬럼', kind: 'unknown', claim: 'CREATED_BY는 등록자입니다.',
          evidence: [], open: '저장 분기에서 확인합니다.' },
      ] } });
    const columns = lore.checklist(project, 'columns', 'common-columns');
    lore.save({ project, key: 'common-columns', type: 'columns', initial: true,
      content: columns.template!.replace('{key}', 'common-columns').trimEnd() + '\n| order_id | 공통 식별값 |\n| `status` | 공통 상태 |'
        + '\n| `created_by` | 등록자 |\n| created_on | 등록일시 (확인 필요) |',
      ledger: { ...projectLedger, findings: [
        { id: 'C1', section: '공통 컬럼', kind: 'unknown', claim: 'CREATED_ON은 등록일시입니다.',
          evidence: [], open: '저장 분기에서 기록 시점을 확인합니다.' },
      ] } });
    lore.save({ ...order, initial: true, content: orderBody,
      ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [{ id: 'F1', section: '동작', kind: 'observed',
        claim: '주문 요청을 보관합니다.', evidence: [{ type: 'data_flow', ref: 'OrderAudit', where: '저장 분기' }],
      }], columns: [
        { ...ledgerColumn, values: [{ value: 'A', meaning: '접수', kind: 'observed' }] },
        { ...ledgerColumn, column: 'ORDER_ID', label: '화면 식별값' },
        { ...ledgerColumn, column: '*', label: '주문 장부 라벨' },
        { ...ledgerColumn, column: 'RETIRED_STATUS', values: [{ value: 'X', meaning: '예전 상태', kind: 'observed' }] },
      ] } });
  });
  const col = (name: string, type: string, nullable = false, pk = false, description = '') => ({ name, type, nullable, pk, description });
  const orderTable = { name: 'tbl_Order', description: '주문 기본 | 항목', columns: [
    col('ORDER_ID', 'integer', false, true, 'DB 식별값'), col('STATUS', 'varchar(1)'),
    col('UNSEEN', 'numeric(10, 2)', true), col('CREATED_BY', 'text'),
  ], indexes: [
    { name: 'PK_Order', columns: ['ORDER_ID'], unique: true, primary: true, clustered: true },
    { name: 'IX_Order', columns: ['STATUS', 'ORDER_ID'], unique: true, primary: false, clustered: false },
    { name: 'IX_Old', columns: ['CREATED_BY'], unique: false, primary: false, clustered: false },
  ] };
  const settings = { name: 'OrderSettings', description: ' ', columns: [col('MODE', 'text'), col('CREATED_BY', 'text')] };
  const log = { name: 'sales.OrderLog', description: '', columns: [col('MESSAGE', 'text')] };
  const audit = { name: 'OrderAudit', description: '', columns: [col('NOTE', 'text')] };
  const warehouse = { name: 'Warehouse', description: '창고', columns: [col('ZONE', 'text')] };
  const snapshot = { format: 'lore-schema/1', source: '주문 DB 스키마', tables: [orderTable, settings, warehouse, log, audit] };
  const schemaFile = join(temp.path, 'schema.json');
  const schemaArgs = ['schema', 'import', schemaFile, '--project', project];
  const deposit = (data: unknown) => writeFileSync(schemaFile, JSON.stringify(data));
  deposit({ ...snapshot, tables: [...snapshot.tables, { ...settings, name: 'ordersettings' }] });
  assert.match(run(1, ...schemaArgs), /스키마.*tables\.5\.name.*중복/u);
  deposit({ ...snapshot, tables: [{ ...settings, columns: [...settings.columns, col('mode', 'text')] }] });
  assert.match(run(1, ...schemaArgs), /스키마.*tables\.0\.columns\.2\.name.*중복/u);
  deposit({ ...snapshot, tables: [{ ...settings, columns: [col('MODE', 'text', false, false, 'token=none; password=synthetic_secret')] }] });
  const rejection = run(1, ...schemaArgs);
  assert.match(rejection, /스키마.*tables\.0\.columns\.0\.description.*비밀값/u);
  assert.doesNotMatch(rejection, /synthetic_secret/u);
  const [pk, ix] = orderTable.indexes;
  deposit({ ...snapshot, tables: [{ ...orderTable, indexes: [pk, { ...pk, name: 'pk_order' }] }] });
  assert.match(run(1, ...schemaArgs), /스키마.*tables\.0\.indexes\.1\.name.*중복/u);
  deposit({ ...snapshot, tables: [{ ...orderTable, indexes: [{ ...ix, columns: ['password=synthetic_secret'] }] }] });
  const rejectedIndex = run(1, ...schemaArgs);
  assert.match(rejectedIndex, /스키마.*tables\.0\.indexes\.0\.columns\.0.*비밀값/u);
  assert.doesNotMatch(rejectedIndex, /synthetic_secret/u);
  deposit(snapshot);
  assert.deepEqual(run(0, ...schemaArgs), { project, db: project, snapshot_id: 1, table_count: 5, column_count: 9, changed_tables: 0 });
  assert.deepEqual(run(0, 'history', '--project', project).history, []);
  assert.equal(run(0, 'export', '--wiki', 'wiki').wiki.status, '완료');
  const root = join(temp.path, 'wiki', project);
  const dbDir = `_objects/connections/db/${project}`;
  const dbHref = `_objects/connections/db/${encodeURIComponent(project)}`;
  const readWiki = (base: string, path: string) => readFileSync(join(base, path), 'utf8').replace(/<a id="column-[^"]+"><\/a>/gu, '');
  const wiki = (path: string) => readWiki(root, path);
  assert.match(wiki(project + '.md'), /## 외부 연결/u);
  assert.doesNotMatch(wiki(project + '.md'), /공통 컬럼|옛 설명/u);
  const dbPage = `${dbDir}/db-${project}.md`;
  assert.equal(existsSync(join(root, dbDir, `_db-${project}-tables.md`)), false);
  assert.match(wiki(dbPage), /## 공통 컬럼[\s\S]*created_by.*등록자/u);
  assert.match(wiki(dbPage), /\| 테이블 \| 설명 \| 컬럼 수 \|/u);
  assert.match(wiki(dbPage), /^\| <a class="internal-link" data-href="tables\/tbl_Order\.md" href="tables\/tbl_Order\.md">tbl_Order<\/a> \| 주문 기본 &#124; 항목 \| 4 \|$/mu);
  assert.match(wiki(dbPage), /^\| <a class="internal-link" data-href="tables\/OrderSettings\.md" href="tables\/OrderSettings\.md">OrderSettings<\/a> \| 주문 설정 \| 2 \|$/mu);
  assert.match(wiki(dbPage), /^\| <a [^>]+>sales\.OrderLog<\/a> \|  \| 1 \|/mu);
  assert.doesNotMatch(wiki(dbPage), /Warehouse/u);
  assert.equal(existsSync(join(root, `${dbDir}/tables/Warehouse.md`)), false);
  const orderPage = wiki(`${dbDir}/tables/tbl_Order.md`);
  assert.match(orderPage, /\n\n주문 기본 &#124; 항목\n\n## 컬럼/u);
  assert.doesNotMatch(orderPage, /주문 (장부|문서) 라벨|공통 (상태|식별값)/u);
  assert.match(orderPage, /## 컬럼\n\n\| 컬럼 \| 형식 \| 키 \| NULL \| 설명 \| 비고 \|/u);
  assert.match(orderPage, /^\| ORDER_ID \| integer \| PK \| 아니요 \| DB 식별값 \|  \|$/mu);
  assert.match(orderPage, /^\| STATUS \| varchar\(1\) \|  \| 아니요 \| 주문 상태 \| \[코드값\]\(#code-status\) \|$/mu);
  assert.match(orderPage, /^\| UNSEEN \| numeric\(10, 2\) \|  \| 예 \|  \|  \|$/mu);
  assert.match(orderPage, /\| CREATED_BY \| text \|  \| 아니요 \| 등록자 \|  \|\n\n## 인덱스\n\n\| 인덱스 \| 컬럼 \| 종류 \|/u);
  assert.match(orderPage, /^\| PK_Order \| ORDER_ID \| 기본키, 클러스터드 \|$/mu);
  assert.match(orderPage, /^\| IX_Order \| STATUS, ORDER_ID \| 고유 \|$/mu);
  assert.match(orderPage, /^\| IX_Old \| CREATED_BY \| 일반 \|$/mu);
  assert.match(orderPage, /## 코드값\n\n<a id="code-status"><\/a>[\s\S]*\| 값 \| 의미 \| 사용처 \|[\s\S]*접수.*OrderForm\/OrderForm\.md/u);
  assert.match(orderPage, /## 연결[\s\S]*OrderForm\/OrderForm\.md/u);
  assert.doesNotMatch(orderPage, /ShippingForm/u);
  assert.doesNotMatch(orderPage, /RETIRED_STATUS|FilterOrder|화면 식별값/u);
  assert.match(wiki(`${dbDir}/tables/OrderSettings.md`), /## 연결[\s\S]*OrderForm\/OrderForm\.md/u);
  assert.match(wiki(`${dbDir}/tables/OrderSettings.md`), /\n\n주문 설정\n\n## 컬럼/u);
  assert.match(wiki(`${dbDir}/tables/OrderSettings.md`), /^\| CREATED_BY \| text \|  \| 아니요 \| 등록자 \|  \|$/mu);
  assert.doesNotMatch(wiki(`${dbDir}/tables/OrderSettings.md`), /## 인덱스/u);
  assert.ok(wiki('orders/OrderForm/OrderForm.md').includes(`[테이블 · OrderSettings](../../${dbHref}/tables/OrderSettings.md)`));
  assert.ok(wiki('orders/OrderForm/OrderForm.md').includes(`[테이블 · tbl_Order](../../${dbHref}/tables/tbl_Order.md)`));
  for (const name of ['OrderAudit', 'sales.OrderLog']) {
    assert.ok(wiki(dbPage).includes(`>${name}</a> |`));
    assert.ok(wiki('orders/OrderForm/OrderForm.md').includes(`../../${dbHref}/tables/${name}.md`));
    assert.match(wiki(`${dbDir}/tables/${name}.md`), /## 연결[\s\S]*OrderForm\/OrderForm\.md/u);
  }
  assert.equal(run(0, 'history', '--project', 'other-project').history.length, 0);
  assert.equal(existsSync(join(temp.path, 'wiki', 'other-project', 'tables.md')), false);

  withStore(() => new SQLiteStore(home), store => {
    const lore = new Lore(store, home, { store: 'sqlite' });
    lore.save({ ...shipping, initial: true, content: summary.replace('# OrderForm 주문', '# ShippingForm 출고')
      .replace('주문 내역을 보여준다.', '출고 내역을 보여줍니다.\n\n데이터: Warehouse.'),
      ledger: { scope: { files: [], inputs: [], not_read: [] }, findings: [], columns: [
        { ...ledgerColumn, label: '출고 상태', values: [{ value: 'A', meaning: '출고', kind: 'inferred' }] },
        { ...ledgerColumn, column: 'UNSEEN', label: '출고 수량' },
        { ...ledgerColumn, table: 'OrderSettings', column: '*', label: '주문 환경 설정' },
      ] } });
  });
  assert.equal(run(0, 'export', '--wiki', 'wiki').wiki.status, '완료');
  assert.match(wiki(dbPage), /^\| <a class="internal-link" data-href="tables\/Warehouse\.md" href="tables\/Warehouse\.md">Warehouse<\/a> \| 창고 \| 1 \|$/mu);
  // Two docs name the table differently: the page lists both and never picks one doc's name for all.
  assert.match(wiki(dbPage), /^\| <a class="internal-link" data-href="tables\/OrderSettings\.md" href="tables\/OrderSettings\.md">OrderSettings<\/a> \| 주문 환경 설정 · 주문 설정 \| 2 \|$/mu);
  assert.match(wiki(`${dbDir}/tables/OrderSettings.md`), /\n\n주문 환경 설정 · 주문 설정\n\n## 컬럼/u);
  assert.match(wiki(`${dbDir}/tables/OrderSettings.md`), /ShippingForm\/ShippingForm\.md">ShippingForm 출고<\/a> · 주문 환경 설정$/mu);
  assert.match(wiki(`${dbDir}/tables/Warehouse.md`), /## 연결[\s\S]*ShippingForm\/ShippingForm\.md/u);
  const refreshed = wiki(`${dbDir}/tables/tbl_Order.md`);
  assert.match(refreshed, /^\| UNSEEN \| numeric\(10, 2\) \|  \| 예 \| 출고 수량 \|  \|$/mu);
  // The docs now label STATUS differently, so the common-columns label speaks for the column instead of one doc's.
  assert.match(refreshed, /^\| STATUS \| varchar\(1\) \|  \| 아니요 \| 공통 상태 \| /mu);
  assert.match(refreshed, /## 코드값[\s\S]*출고 \(추정\) \| .*ShippingForm\/ShippingForm\.md[\s\S]*접수 \| .*OrderForm\/OrderForm\.md/u);
  assert.match(refreshed, /## 연결[\s\S]*ShippingForm\/ShippingForm\.md[\s\S]*OrderForm\/OrderForm\.md/u);

  const next = { ...snapshot, tables: [
    { ...orderTable, columns: [col('STATUS', 'varchar(4)'), orderTable.columns[0], orderTable.columns[2], col('CREATED_ON', 'date')],
      indexes: [pk, { ...ix, columns: ['ORDER_ID', 'STATUS'] }, { ...ix, name: 'IX_New', columns: ['CREATED_ON'] }] },
    { ...settings, indexes: [{ ...ix, name: 'IX_Mode', columns: ['MODE'] }] }, log, audit,
    { name: 'OrderArchive', description: '', columns: [col('NOTE', 'text')] },
  ] };
  deposit(next);
  assert.deepEqual(run(0, ...schemaArgs), { project, db: project, snapshot_id: 2, table_count: 5, column_count: 9, changed_tables: 4 });
  const { history } = run(0, 'history', '--project', project, '--type', 'table');
  const entries = new Map<string, string>(history.map((row: { kind: string; what: string; targets: { key: string; type: string }[] }) => {
    assert.equal(row.kind, '수정');
    assert.equal(row.targets.length, 1);
    assert.equal(row.targets[0].type, 'table');
    return [row.targets[0].key, row.what];
  }));
  assert.equal(history.length, 4);
  assert.equal(entries.get('테이블 tbl_Order'), '추가 컬럼: CREATED_ON / 삭제 컬럼: CREATED_BY / 변경 컬럼: STATUS'
    + ' / 추가 인덱스: IX_New / 삭제 인덱스: IX_Old / 변경 인덱스: IX_Order');
  assert.equal(entries.get('테이블 OrderSettings'), '추가 인덱스: IX_Mode');
  assert.equal(entries.get('테이블 Warehouse'), '테이블 삭제 / 삭제 컬럼: ZONE');
  assert.equal(entries.get('테이블 OrderArchive'), '테이블 추가 / 추가 컬럼: NOTE');
  deposit({ ...next, source: '스키마 재확인', tables: [...next.tables].reverse()
    .map(table => ({ ...table, columns: [...table.columns].reverse(), indexes: 'indexes' in table ? [...table.indexes].reverse() : [] })) });
  assert.equal(run(0, ...schemaArgs).changed_tables, 0);
  assert.deepEqual(run(0, 'history', '--project', project, '--type', 'table').history, history);
  assert.equal(run(0, 'export', '--wiki', 'wiki').wiki.status, '완료');
  assert.doesNotMatch(wiki(dbPage), /Warehouse/u);
  assert.doesNotMatch(wiki('dispatch/ShippingForm/ShippingForm.md'), /tables\/Warehouse\.md/u);
  assert.equal(run(0, 'export', '--wiki', 'latest').wiki.status, '완료');
  const latest = join(temp.path, 'latest', project);
  assert.doesNotMatch(readWiki(latest, dbPage), /Warehouse/u);
  assert.equal(existsSync(join(latest, `${dbDir}/tables/Warehouse.md`)), false);
  assert.match(readWiki(latest, `${dbDir}/tables/tbl_Order.md`), /STATUS \| varchar\(4\)/u);
  assert.match(readWiki(latest, `${dbDir}/tables/tbl_Order.md`), /CREATED_ON \| date \|  \| 아니요 \| 등록일시 \(확인 필요\) \|  \|/u);

  const db = new DatabaseSync(join(home, 'store.db'));
  try {
    const rows = db.prepare('SELECT BODY FROM DB_SCHEMA_SNAPSHOT ORDER BY SNAPSHOT_ID').all();
    assert.equal(rows.length, 3);
    assert.deepEqual(JSON.parse(String(rows[0].BODY)), snapshot);
    assert.deepEqual(JSON.parse(String(rows[1].BODY)), next);
    assert.throws(() => db.exec('UPDATE DB_SCHEMA_SNAPSHOT SET BODY = BODY'), /수정할 수 없습니다/u);
    assert.throws(() => db.exec('DELETE FROM DB_SCHEMA_SNAPSHOT'), /삭제할 수 없습니다/u);
    assert.throws(() => db.exec('INSERT OR REPLACE INTO DB_SCHEMA_SNAPSHOT SELECT * FROM DB_SCHEMA_SNAPSHOT LIMIT 1'), /교체할 수 없습니다/u);
  } finally { db.close(); }
});
