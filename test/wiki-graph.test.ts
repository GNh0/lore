import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Lore, withStore } from '../src/core/lore.js';
import { parse, saveSchema, type Ledger } from '../src/core/model.js';
import { builtinProfile } from '../src/core/profile.js';
import { exportWiki } from '../src/core/wiki.js';
import type { SchemaSnapshot } from '../src/core/schema.js';
import { SQLiteStore } from '../src/store/sqlite.js';
import { testTempDir } from './temp-dir.js';

const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));
const project = 'order-notes';
const away = 'approval-notes';
const scope = { files: [], inputs: [], not_read: [] };
const empty = { scope, findings: [] } satisfies Ledger;
const evidence = [{ type: 'tool', ref: 'order-mapping', where: 'SaveOrder' }];
type Link = NonNullable<Ledger['links']>[number];
const node = (kind: Link['from']['kind'], name: string) => ({ kind, name });
const edge = (from: Link['from'], to: Link['to'], via?: string): Link => ({ from, to, via, evidence });
const col = (name: string, description = '') => ({ name, type: 'text', nullable: false, pk: false, description });
const componentDoc = (title: string, intro: string, action: string) =>
  '# ' + title + '\n\n## 개요\n\n' + intro + '\n\n## 입력\n\n주문 값을 받습니다.\n\n## 동작\n\n' + action
  + '\n\n## 결과\n\n처리한 값을 반환합니다.\n\n## 제한 및 오류\n\n별도 제한을 두지 않습니다.\n'
  + '\n| 상황 | 결과 |\n| --- | --- |\n\n## 변경 이력\n\n없습니다.\n';

test('위키 사용처: 같은 작업에 명시한 단위와 그 멤버는 단위 한 건으로 표시', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-users-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const key = 'db/Orders';
    const operation = node('operation', key + '#read');
    const links = ['OrderForm.qty', 'ReadOrder/id', 'OrderForm', 'ReadOrder', 'Panel.Status']
      .map(name => edge(node('param', name), operation));
    lore.save({ project, key, type: 'connection', initial: true, ledger: { ...empty, links },
      content: lore.checklist(project, 'connection', key).template!.replace('{key}', key).replace('{name}', '주문 연결') });
    lore.save({ project, key: 'OrderForm', type: 'component', initial: true, ledger: empty,
      content: componentDoc('OrderForm 주문', '주문을 읽습니다.', '주문 번호를 확인합니다.') });
    exportWiki(store, root, project);
  });
  const page = readFileSync(join(root, project, '_objects/connections/db/Orders/db-Orders.md'), 'utf8');
  const users = page.split('## 사용처')[1].split('## 변경 이력')[0];
  assert.equal(users.match(/^- /gmu)?.length, 3);
  assert.match(users, /OrderForm\/OrderForm\.md/u);
  assert.match(users, /^- ReadOrder$/mu);
  assert.match(users, /^- Panel\.Status$/mu);
  assert.doesNotMatch(users, /OrderForm\.qty|ReadOrder\/id/u);
  assert.match(page, /^\| read \| .*OrderForm\.qty.*ReadOrder\/id/mu);
});

test('위키 사용처: 작업 링크를 건 소유자만 표시하고 문서 없는 점 이름을 보존', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-operation-owner-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const locator = { project, key: 'db/Orders', type: 'connection' };
    const operation = node('operation', locator.key + '#read');
    const result = node('result', 'BuildLabel.text');
    const qty = node('param', 'ValidateOrder.quantity');
    const save = (key: string, links: Link[]) => lore.save({ project, key, type: 'component', initial: true,
      content: componentDoc(key + ' 주문', '주문을 읽습니다.', '주문 번호를 확인합니다.'), ledger: { ...empty, links } });
    lore.save({ ...locator, initial: true, ledger: { ...empty, links: [edge(node('param', 'Panel.Status'), operation), edge(qty, operation)] },
      content: lore.checklist(project, locator.type, locator.key).template!.replace('{key}', locator.key).replace('{name}', '주문 연결') });
    save('Panel', []);
    save('BuildLabel', []);
    save('ReadOrder', [edge(result, operation)]);
    save('ValidateOrder', [edge(node('field', '수량'), qty)]);
    save('OrderForm', [edge(node('field', '주문 번호'), node('param', 'ReadOrder.id')),
      edge(node('column', 'Orders/OrderHead.ID'), node('result', 'OrderForm.id'))]);
    lore.putSchema({ project, db: 'Orders', content: { format: 'lore-schema/1', source: '주문 구조', tables: [
      { name: 'OrderHead', description: '', columns: [col('ID')] },
    ] } });
    exportWiki(store, root, project);
  });
  const page = readFileSync(join(root, project, '_objects/connections/db/Orders/db-Orders.md'), 'utf8');
  const users = page.split('## 사용처')[1].split('## 변경 이력')[0];
  assert.match(users, /ReadOrder\/ReadOrder\.md/u);
  assert.match(users, /ValidateOrder\/ValidateOrder\.md/u);
  assert.match(users, /^- Panel\.Status$/mu);
  assert.doesNotMatch(users, /BuildLabel|OrderForm|Panel\/Panel\.md|^- Panel$/mu);
  assert.match(page, /^\| read \| .*ReadOrder\/ReadOrder\.md">BuildLabel\.text<\/a>/mu);
});

test('위키 매핑: 소유자 페이지에서 방향을 구분하고 호출 문서에는 전달 또는 인라인 매핑 표시', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-mapping-owner-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const save = (key: string, type: string, links: Link[]) => lore.save({ project, key, type, initial: true,
      content: componentDoc(key + ' 주문', '주문을 처리합니다.', '주문 값을 전달합니다.'), ledger: { ...empty, links } });
    const qty = node('param', 'ApplyOrder.qty');
    const price = node('param', 'ApplyOrder.price');
    const total = node('result', 'ApplyOrder.total');
    const tag = node('param', 'TagOrder.tag');
    const raw = node('param', 'FoldTag.raw');
    const column = (name: string) => node('column', 'Orders/OrderHead.' + name);
    save('ApplyOrder', 'routine', [edge(qty, column('QTY'), 'normal'), edge(qty, column('QTY'), 'retry'),
      edge(column('PRICE'), price), edge(column('TOTAL'), total)]);
    save('TagOrder', 'component', [edge(tag, column('TAG'))]);
    save('OrderForm', 'component', [edge(node('field', '수량'), qty), edge(total, node('field', '합계')),
      edge(node('field', '별도 단가'), price), edge(node('field', '표식'), tag),
      edge(node('field', '원래 표식'), raw), edge(raw, column('RAW'))]);
    lore.putSchema({ project, db: 'Orders', content: { format: 'lore-schema/1', source: '주문 구조', tables: [
      { name: 'OrderHead', description: '', columns: [col('QTY'), col('PRICE'), col('TOTAL')] },
    ] } });
    exportWiki(store, root, project);
  });
  const mappings = (key: string) => readFileSync(join(root, project, '_', key, key + '.md'), 'utf8')
    .split('<!-- lore:mappings -->')[1]?.split('<!-- /lore:mappings -->')[0] ?? '';
  const routine = mappings('ApplyOrder');
  const section = (title: string) => routine.split('## ' + title + '\n')[1]?.split('\n## ')[0] ?? '';
  assert.match(section('저장 매핑'), /qty.*OrderHead\.QTY.*normal[\s\S]*qty.*OrderHead\.QTY.*retry/u);
  assert.doesNotMatch(section('저장 매핑'), /PRICE|TOTAL/u);
  assert.match(section('조회 매핑'), /OrderHead\.TOTAL.*total/u);
  assert.match(section('인자 원본'), /OrderHead\.PRICE.*price/u);
  assert.match(mappings('TagOrder'), /저장 매핑[\s\S]*tag.*OrderHead\.TAG/u);
  const caller = mappings('OrderForm');
  assert.match(caller, /전달 매핑[\s\S]*ApplyOrder\/ApplyOrder\.md[\s\S]*수량.*qty[\s\S]*total.*합계/u);
  assert.match(caller, /TagOrder\/TagOrder\.md[\s\S]*표식.*tag/u);
  assert.match(caller, /원래 표식.*raw.*OrderHead\.RAW/u);
  assert.doesNotMatch(caller, /OrderHead\.(?:QTY|PRICE|TOTAL|TAG)/u);
  const table = readFileSync(join(root, project, '_objects/connections/db/Orders/tables/OrderHead.md'), 'utf8');
  assert.match(table, /^\| <a id="column-qty"><\/a>QTY .*\| 수량 \|/mu);
  assert.doesNotMatch(table, /별도 단가/u);
});

test('CLI 위키 그래프: 출처 우선순위·코드 마스터·매핑·DB 분리·외부 연결과 재생성', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-graph-'));
  const home = join(temp.path, 'home');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const run = (status: number, ...args: string[]) => {
    const child = spawnSync(process.execPath, [bin, ...args], { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(child.status, status, child.stderr || child.stdout || child.error?.message);
    return status === 0 ? JSON.parse(child.stdout) : child.stderr;
  };
  const local = <T>(work: (lore: Lore) => T) => withStore(() => new SQLiteStore(home), store => work(new Lore(store, home, { store: 'sqlite' })));
  const order = { project, key: 'OrderForm', type: 'component', module: 'orders' };
  const orderListing = order.key + ' 주문 등록';
  const ledgerInput = 'order-mapping';
  const field = (name: string) => node('field', name);
  const param = (name = '') => node('param', 'usp_ORDER_SAVE' + (name ? '.' + name : ''));
  const result = (name: string) => node('result', 'usp_ORDER_LIST.' + name);
  const column = (name: string) => node('column', 'Orders/OrderHead.' + name);
  const currentState = { ...field('화면 상태'), control: 'stateBox', binding: 'STATE' };
  const orderTable = { name: 'OrderHead', description: '', columns: [
    col('ID', '스키마 식별값'), col('STATE'), col('TAG'), col('AMOUNT'), col('LABEL'), col('CREATED_ON'),
    col('TYPE'), col('COPY_KEY'), col('EMPTY'), col('FLAG'), col('CLIENT_IP'),
  ] };
  const schema = { format: 'lore-schema/1', source: '업무 구조', tables: [
    orderTable, { name: 'OrderOther', description: '', columns: [col('COPY_KEY', '연결 번호')] },
  ] };
  const codes = { format: 'lore-codes/1', source: '업무 코드', groups: [
    { id: 'STATE', name: '상태', codes: [{ value: 'A', name: '접수' }, { value: 'B', name: '보류' }] },
    { id: 'TYPE', name: '종류', codes: [{ value: '01', name: '정기' }] },
  ] };
  const orderDoc = local(lore => {
    const generic = builtinProfile('generic')!;
    const routine = { role: 'routine', template: 'routine.md', sections: [{ title: '개요', question: 'What does the routine do?', needs: ['tool'] }] };
    lore.store.addProfile({ body: { ...generic.body, id: 'order-docs', doc_types: { ...generic.body.doc_types, routine } },
      files: { ...generic.files, 'templates/routine.md': '# {key} {name}\n\n## 개요\n\n업무를 처리합니다.\n' } });
    lore.store.addProject({ id: project, name: '주문', profile: 'order-docs', settings: {} });
    lore.store.addProject({ id: away, name: '승인', profile: 'generic', settings: {} });
    const overview = lore.checklist(away, 'project');
    lore.save({ project: away, type: 'project', key: away, initial: true, ledger: empty,
      content: overview.template!.replace('{key}', away).replace('{name}', '승인 업무')
        .replace('| 모듈 | 이름 | 문서 | 설명 |\n| --- | --- | --- | --- |',
          '| 모듈 | 이름 | 문서 | 설명 |\n| --- | --- | --- | --- |\n| RV | 검토 | 9 | 승인 요청을 검토합니다. |') });
    const key = 'Orders-db.sqlite/common-columns';
    const checklist = lore.checklist(project, 'columns', key);
    lore.save({ project, type: 'columns', key, initial: true, ledger: empty,
      content: checklist.template!.replace('{key}', key).trimEnd() + '\n| ID | 공통 식별값 |\n| TAG | 공통 표식 |\n| AMOUNT | 공통 금액 |\n| CREATED_ON | 등록일시 |' });
    const archive = 'Archive/common-columns';
    lore.save({ project, type: 'columns', key: archive, initial: true, ledger: empty,
      content: checklist.template!.replace('{key}', archive).trimEnd() + '\n| CREATED_ON | 보관일시 |' });

    const connection = (key: string, links: Link[] = []) => {
      const type = 'connection';
      const content = lore.checklist(project, type, key).template!
        .replace('{key}', key).replace('{name}', '업무 연결')
        .replace('{이 연결을 사용하는 목적을 한 문장으로 소개합니다.}', '주문 검토를 위해 연결합니다.');
      return { project, key, type, initial: true, content, ledger: { ...empty, links } };
    };
    const approval = node('operation', 'API/approval-endpoint#submit');
    const api = connection('api/approval', [edge(approval, column('ID')), edge(approval, node('project', away)),
      edge(node('param', 'QueueReview.payload'), approval), edge(approval, node('result', 'queueReview.receipt'))]);
    assert.throws(() => lore.save({ ...api, content: api.content.replace('설정 항목 이름이나 소스에서 연결을 찾을 수 있는 이름', 'https://example.invalid/approval') }),
      /외부 연결.*실제 접속 주소/u);
    const savedApi = lore.save(api);
    assert.equal(savedApi.completeness, '부분');
    assert.equal(lore.exportDoc(savedApi).status, '완료');
    lore.save(connection('db/Orders'));
    const offline = connection('db/Offline', [edge(node('param', 'ArchiveOrder.input'), node('operation', 'db/Offline'))]);
    lore.save({ ...offline, content: offline.content.replace('| --- | --- | --- |',
      '| --- | --- | --- |\n| 보관 확인 | 주문 번호 | 보관 상태 |') });
    const routineDoc = (key: string, links: Link[]) => lore.save({ project, type: 'routine', key, initial: true,
      content: '# ' + key + ' 주문 처리\n\n## 개요\n\n주문을 처리합니다.\n', ledger: { ...empty, links } });
    routineDoc('usp_ORDER_SAVE', [
      edge(param('@ID'), column('ID'), '채번'), edge(param('@AMOUNT'), column('AMOUNT')),
      edge(param('@STATE'), column('STATE')), edge(param(), column('CREATED_ON'), 'GETDATE()'),
      edge(param(), column('FLAG'), "'1'"), edge(param('@CLIENT_ADDR'), column('CLIENT_IP'), '@CLIENT_ADDR'),
      edge(column('TYPE'), node('code_group', 'TYPE')), edge(node('operation', 'db/Orders-client'), param('@ID')),
    ]);
    routineDoc('usp_ORDER_LIST', [edge(column('LABEL'), result('ORDER_LABEL'))]);
    lore.save({ project, type: 'component', key: 'ArchiveForm', module: 'orders', initial: true, ledger: { ...empty,
      links: [edge(field('보관 번호'), node('column', 'Archive-db/OrderHead.ID'))] },
      content: componentDoc('ArchiveForm 보관', '보관 건을 찾습니다.', '보관 건을 읽습니다.') });
    return lore.save({ ...order, initial: true,
      content: componentDoc(orderListing, '주문을 저장합니다.', '금액과 상태를 넣습니다.\n\n'
        + '| 항목 | 필드명 |\n| --- | --- |\n| 금액 | AMOUNT |\n| 주문 번호 | ID |\n| 화면 상태 | STATE |')
        + '\n<!-- lore:mappings -->\n## 저장 매핑\n이전 매핑\n<!-- /lore:mappings -->\n',
      ledger: { ...empty, scope: { ...scope, inputs: [{ name: ledgerInput, hash: 'a'.repeat(64) }] }, columns: [
        { table: 'OrderHead', db: 'Orders', column: 'STATE', label: '장부 상태', evidence,
          values: [{ value: 'A', meaning: '접수 대기', kind: 'inferred' }, { value: 'Z', meaning: '직접 입력', kind: 'observed' }] },
        { table: 'OrderHead', db: 'Orders', column: 'ID', label: '장부 식별값', evidence },
      ], links: [
        edge(field('주문 번호'), param('@ID')), edge(field('금액'), param('@AMOUNT')),
        edge(field('stateBox'), node('code_group', 'state')), edge(currentState, param('@STATE')),
        edge(field('화면 표식'), column('TAG')), edge(result('ORDER_LABEL'), field('목록 이름')),
        edge(field('주문 번호'), approval), edge(approval, column('ID')),
        edge(field('주문 번호'), node('operation', 'db/Offline')),
        edge(field('모호한 컬럼'), node('column', 'OrderHead.ID')),
        edge(field('없는 테이블'), node('column', 'Offline/Unknown.ID')),
      ] } });
  });

  const schemaFile = join(temp.path, 'schema.json');
  const codeFile = join(temp.path, 'codes.json');
  const schemaArgs = ['schema', 'import', schemaFile, '--project', project, '--db'];
  const codeArgs = ['codes', 'import', codeFile, '--project', project];
  writeFileSync(schemaFile, JSON.stringify(schema));
  assert.equal(run(0, ...schemaArgs, 'Orders').db, 'Orders');
  writeFileSync(schemaFile, JSON.stringify({ ...schema, tables: [{ ...orderTable, columns: [col('ID'), col('CREATED_ON')] }] }));
  assert.equal(run(0, ...schemaArgs, 'Archive').changed_tables, 0);
  writeFileSync(codeFile, JSON.stringify({ ...codes, groups: [{ ...codes.groups[0], codes: [codes.groups[0].codes[0], codes.groups[0].codes[0]] }] }));
  assert.match(run(1, ...codeArgs), /코드 마스터.*groups\.0\.codes\.1\.value.*중복/u);
  writeFileSync(codeFile, JSON.stringify(codes));
  assert.deepEqual(run(0, ...codeArgs), { project, snapshot_id: 1, group_count: 2, code_count: 3, changed_groups: 0 });
  assert.equal(run(0, 'export', '--wiki', 'wiki').wiki.status, '완료');
  const root = join(temp.path, 'wiki', project);
  const awayOverview = readFileSync(join(temp.path, 'wiki', away, away + '.md'), 'utf8');
  assert.equal(awayOverview.split('| 모듈 | 이름 | 문서 | 설명 |').length - 1, 1);
  assert.match(awayOverview, /^\| <a class="internal-link" data-href="RV\/RV\.md" href="RV\/RV\.md">RV<\/a> \| 검토 \| 0 \| 승인 요청을 검토합니다\. \|$/mu);
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const db = '_objects/connections/db/Orders';
  const table = db + '/tables/OrderHead.md';
  const orderPage = 'orders/OrderForm/OrderForm.md';
  const orderText = read(orderPage);
  const body = read(table);
  assert.match(body, /id="column-id"><\/a>ID .*스키마 식별값/u);
  assert.match(body, /id="column-state"><\/a>STATE .*장부 상태/u);
  assert.match(body, /id="column-tag"><\/a>TAG .*화면 표식/u);
  assert.match(body, /id="column-amount"><\/a>AMOUNT .*금액/u);
  assert.match(body, /id="column-label"><\/a>LABEL .*목록 이름/u);
  assert.match(body, /id="column-created_on"><\/a>CREATED_ON .*등록일시/u);
  // Another table's same-named column says nothing about this one.
  assert.match(body, /id="column-copy_key"><\/a>COPY_KEY \| text \|  \| 아니요 \|  \|  \|/u);
  assert.match(body, /id="column-empty"><\/a>EMPTY \| text \|  \| 아니요 \|  \|  \|/u);
  assert.doesNotMatch(body, /모호한 컬럼|order-mapping|ArchiveForm/u);
  assert.match(body, /^\| A \| 접수 \| .*OrderForm\/OrderForm\.md.* \|$/mu);
  assert.match(body, /^\| A \| 접수 대기 \(추정\) \| .*OrderForm\/OrderForm\.md.* \|$/mu);
  assert.doesNotMatch(body, /⚠/u);
  assert.match(body, /^\| B \| 보류 \| .*OrderForm\/OrderForm\.md.* \|$/mu);
  assert.match(body, /^\| Z \| 직접 입력 \| .*OrderForm\/OrderForm\.md.* \|$/mu);
  assert.match(body, /^\| 01 \| 정기 \|  \|$/mu);
  const uses = body.slice(body.indexOf('## 연결'));
  // The users list is navigation: each doc draws its own link to the table.
  for (const key of ['OrderForm', 'usp_ORDER_SAVE', 'usp_ORDER_LIST']) assert.equal(uses.split(key + '/' + key + '.md" href=').length - 1, 1);
  assert.doesNotMatch(uses, /\]\(/u);
  assert.doesNotMatch(read(db + '/db-Orders.md'), /OrderOther/u);
  assert.equal(existsSync(join(root, db, 'tables', 'OrderOther.md')), false);
  assert.match(read('_objects/connections/db/Archive/tables/OrderHead.md'), /보관 번호[\s\S]*보관일시/u);
  assert.doesNotMatch(read('_objects/connections/db/Archive/tables/OrderHead.md'), /스키마 식별값|등록일시/u);
  assert.equal(existsSync(join(root, '_sidebar.md')), false);
  assert.match(read(db + '/db-Orders.md'), /^\| <a class="internal-link" data-href="tables\/OrderHead\.md" [^>]+>OrderHead<\/a> \|/mu);
  const dbUses = read(db + '/db-Orders.md').split('## 사용처')[1];
  assert.match(dbUses, /usp_ORDER_SAVE\/usp_ORDER_SAVE\.md/u);
  assert.doesNotMatch(dbUses, /OrderForm\/OrderForm\.md|usp_ORDER_LIST\/usp_ORDER_LIST\.md/u);
  assert.match(read(project + '.md'), /## 외부 연결[\s\S]*\| api \| approval \| .*OrderForm\/OrderForm\.md/u);
  const apiPath = '_objects/connections/api/approval/api-approval.md';
  const api = read(apiPath);
  assert.match(api, /## 확인 방법[\s\S]*## 입력 및 결과[\s\S]*submit.*OrderHead\.md#column-id/u);
  assert.match(api, /submit.*OrderForm\/OrderForm\.md">주문 번호<\/a>/u);
  assert.match(api, /^\| submit \| .*QueueReview\.payload.*queueReview\.receipt.* \|$/mu);
  assert.equal((api.match(/^\| submit \|/gmu) ?? []).length, 1);
  assert.match(api, /## 사용처[\s\S]*^- QueueReview\.payload$/mu);
  assert.equal((api.match(/^- QueueReview\.payload$/gmu) ?? []).length, 1);
  assert.doesNotMatch(api.split('## 사용처')[1], /queueReview\.receipt/u);
  assert.match(api, /상대 위키: <a class="internal-link" data-href="[^"]+\/approval-notes\/approval-notes\.md" [^>]+>승인<\/a>/u);
  const offline = '_objects/connections/db/Offline';
  const offlinePage = read(offline + '/db-Offline.md');
  assert.match(offlinePage, /## 개요[\s\S]*## 사용처[\s\S]*OrderForm\/OrderForm\.md/u);
  assert.match(offlinePage, /## 확인 방법[\s\S]*## 입력 및 결과[\s\S]*## 변경 이력/u);
  assert.match(offlinePage, /\| 보관 확인 \| 주문 번호 \| 보관 상태 \|[\s\S]*## 사용처[\s\S]*이 연결을 사용하는 구성요소를 확인합니다\.[\s\S]*- ArchiveOrder\.input/u);
  assert.doesNotMatch(offlinePage, /\| Offline \||tables\.md/u);
  assert.doesNotMatch(read(db + '/db-Orders.md'), /^\| Orders \|/mu);
  assert.equal(existsSync(join(root, offline, 'tables')), false);
  assert.equal(orderText.split('<!-- lore:mappings -->').length - 1, 1);
  const routinePage = '_/usp_ORDER_SAVE/usp_ORDER_SAVE.md';
  const writeMappings = read(routinePage).split('## 저장 매핑')[1].split('<!-- /lore:mappings -->')[0];
  assert.match(orderText, /## 전달 매핑[\s\S]*\| 금액 \| @AMOUNT \|\n\| 주문 번호 \| @ID \|/u);
  assert.match(orderText, /\| ORDER_LABEL \| 목록 이름 \|/u);
  assert.doesNotMatch(orderText, /GETDATE\(\)|#column-client_ip|#column-label/u);
  assert.match(writeMappings, /\| 멤버 \| 저장 위치 \| 값 \|/u);
  assert.match(writeMappings, /\|  \| .*#column-created_on\) \| GETDATE\(\) \|/u);
  assert.match(writeMappings, /\|  \| .*#column-flag\) \| '1' \|/u);
  assert.match(writeMappings, /\| @CLIENT_ADDR \| .*#column-client_ip\) \| @CLIENT_ADDR \|/u);
  assert.match(read('_/usp_ORDER_LIST/usp_ORDER_LIST.md'), /## 조회 매핑[\s\S]*#column-label\) \| ORDER_LABEL \|/u);
  assert.doesNotMatch(orderText, /이전 매핑/u);
  for (const [path, md] of [[orderPage, orderText], [apiPath, api]]) {
    for (const [, href, anchor] of md.matchAll(/\]\(([^#)]+)(?:#([^)]+))?\)/gu)) {
      const target = resolve(dirname(join(root, path)), decodeURIComponent(href));
      assert.ok(existsSync(target), href);
      if (anchor) assert.ok(readFileSync(target, 'utf8').includes(`id="${anchor}"`), anchor);
    }
  }
  // Each relation is drawn once, by its owner: no two pages draw graph links (Markdown links) to each other.
  const graphEdges = new Set<string>();
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.md'))) {
    for (const [, href] of readFileSync(join(root, file), 'utf8').matchAll(/\]\(([^#)][^#)]*)(?:#[^)]*)?\)/gu)) {
      const target = resolve(dirname(join(root, file)), decodeURIComponent(href));
      if (target.endsWith('.md') && target !== join(root, file)) graphEdges.add(join(root, file) + '\n' + target);
    }
  }
  assert.ok(graphEdges.size > 5);
  for (const edge of graphEdges) assert.ok(!graphEdges.has(edge.split('\n').reverse().join('\n')), edge);

  const updated = local(lore => {
    const routine = lore.get({ project, type: 'routine', key: 'usp_ORDER_SAVE' });
    const next = lore.save(parse(saveSchema, { project, type: 'routine', key: routine.key, content: routine.content,
      base_hash: routine.hash, ledger_patch: { sections: [], links: [edge(param(), column('CREATED_ON'), 'CURRENT_TIMESTAMP')] } }));
    assert.equal(next.ledger?.links?.length, routine.ledger?.links?.length);
    assert.equal(next.hash, routine.hash);
    return lore.get(order);
  });
  assert.equal(updated.hash, orderDoc.hash);
  assert.equal(updated.content, orderDoc.content);
  const newCodes = { ...codes, groups: [{ ...codes.groups[0], codes: [codes.groups[0].codes[0], { value: 'C', name: '완료' }] }, codes.groups[1]] };
  writeFileSync(codeFile, JSON.stringify(newCodes));
  assert.equal(run(0, ...codeArgs).changed_groups, 1);
  assert.equal(run(0, ...codeArgs).changed_groups, 0);
  const codeHistory = run(0, 'history', '--project', project, '--type', 'code_group').history;
  assert.equal(codeHistory.length, 1);
  assert.equal(codeHistory[0].what, '추가 값: C / 삭제 값: B');
  assert.equal(run(0, 'export', '--wiki', 'wiki').wiki.status, '완료');
  assert.doesNotMatch(read(table), /\| B \| 보류/u);
  assert.match(read(table), /\| C \| 완료/u);
  const rootIndex = join(temp.path, 'wiki', 'index.md');
  assert.match(readFileSync(rootIndex, 'utf8'), /approval-notes\/approval-notes\.md/u);
  assert.match(readFileSync(rootIndex, 'utf8'), /order-notes\/order-notes\.md/u);
  const untracked = join(root, '_objects', 'connections', 'db', 'Archive', 'notes.md');
  writeFileSync(untracked, '# 별도 메모');
  writeFileSync(schemaFile, JSON.stringify({ ...schema, tables: [] }));
  assert.equal(run(0, ...schemaArgs, 'Archive').changed_tables, 1);
  assert.equal(run(0, 'export', '--project', project, '--wiki', 'wiki').wiki.status, '완료');
  assert.equal(existsSync(join(root, '_objects/connections/db/Archive/tables/OrderHead.md')), false);
  assert.equal(readFileSync(untracked, 'utf8'), '# 별도 메모');
  assert.match(readFileSync(rootIndex, 'utf8'), /approval-notes\/approval-notes\.md/u);
  assert.doesNotMatch(read(routinePage), /GETDATE\(\)/u);
  assert.match(read(routinePage), /CURRENT_TIMESTAMP/u);

  const store = new DatabaseSync(join(home, 'store.db'));
  try {
    assert.equal(store.prepare('SELECT COUNT(1) AS N FROM CODE_SNAPSHOT').get()?.N, 3);
    assert.throws(() => store.exec('UPDATE CODE_SNAPSHOT SET BODY = BODY'), /수정할 수 없습니다/u);
    assert.throws(() => store.exec('DELETE FROM CODE_SNAPSHOT'), /삭제할 수 없습니다/u);
    assert.throws(() => store.exec('INSERT OR REPLACE INTO CODE_SNAPSHOT SELECT * FROM CODE_SNAPSHOT LIMIT 1'), /교체할 수 없습니다/u);
  } finally { store.close(); }
});

test('SQLite 3 이관: 이름 없던 DB 스냅샷과 공통 컬럼이 첫 명시 DB를 따라간다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-legacy-db-'));
  const snapshot: SchemaSnapshot = { format: 'lore-schema/1', source: '이전 스키마', tables: [
    { name: 'OrderHead', description: '', columns: [col('CREATED_ON')] },
  ] };
  const file = join(temp.path, 'store.db');
  const legacy = new DatabaseSync(file);
  try {
    for (const migration of ['001_schema.sql', '002_assets.sql', '003_schema_snapshots.sql']) {
      legacy.exec(readFileSync(new URL('../../sql/sqlite/' + migration, import.meta.url), 'utf8'));
    }
    legacy.prepare('INSERT INTO PROJECT (PROJECT_ID, DISPLAY_NAME, PROFILE_ID, SETTINGS) VALUES (?, ?, ?, ?)').run(project, '주문', 'generic', '{}');
    legacy.prepare('INSERT INTO DB_SCHEMA_SNAPSHOT (PROJECT_ID, IMPORTED_AT, WORKER, BODY) VALUES (?, ?, ?, ?)')
      .run(project, '2026-01-01T00:00:00Z', 'worker', JSON.stringify(snapshot));
  } finally { legacy.close(); }
  withStore(() => new SQLiteStore(temp.path), store => {
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const loc = { project, type: 'columns', key: 'common-columns' };
    const checklist = lore.checklist(project, loc.type, loc.key);
    lore.save({ ...loc, initial: true, ledger: empty,
      content: checklist.template!.replace('{key}', loc.key).trimEnd() + '\n| CREATED_ON | 최초 등록일시 |' });
    lore.save({ project, type: 'component', key: 'OrderForm', initial: true, ledger: empty,
      content: componentDoc('OrderForm 주문', '주문을 저장합니다.', '데이터: OrderHead.') });
    exportWiki(store, join(temp.path, 'old'));
    const dir = join(temp.path, 'old', project, '_objects', 'connections', 'db', project);
    assert.match(readFileSync(join(dir, 'tables', 'OrderHead.md'), 'utf8'), /최초 등록일시/u);
    assert.equal(lore.putSchema({ project, db: 'Orders', content: snapshot }).changed_tables, 0);
    assert.equal(lore.checklist(project, 'columns').key, 'common-columns');
    assert.equal(lore.putSchema({ project, content: snapshot }).db, 'Orders');
    exportWiki(store, join(temp.path, 'new'));
    const next = join(temp.path, 'new', project, '_objects', 'connections', 'db');
    assert.match(readFileSync(join(next, 'Orders', 'db-Orders.md'), 'utf8'), /최초 등록일시/u);
    assert.equal(existsSync(join(next, project)), false);
  });
  const reopened = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(reopened.prepare('SELECT VERSION FROM SCHEMA_INFO').get()?.VERSION, 5);
    assert.deepEqual(reopened.prepare('SELECT DB_NAME FROM DB_SCHEMA_SNAPSHOT ORDER BY SNAPSHOT_ID').all().map(row => row.DB_NAME),
      [null, 'Orders', 'Orders']);
  } finally { reopened.close(); }
});

test('위키: 정규화하면 이름이 같은 기존 스키마도 별개로 유지', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-schema-keys-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    for (const [db, description] of [['Orders', '현재 식별값'], ['Orders-db', '보관 식별값']]) {
      lore.putSchema({ project, db, content: { format: 'lore-schema/1', source: '업무 구조',
        tables: [{ name: 'OrderHead', description: '', columns: [col('ID', description)] }] } });
    }
    lore.save({ project, type: 'component', key: 'OrderForm', initial: true,
      content: componentDoc('OrderForm 주문', '주문을 처리합니다.', '입력값을 적용합니다.'),
      ledger: { ...empty, links: ['Orders', 'Orders-db'].map(db => edge(node('field', db), node('column', db + '/OrderHead.ID'))) } });
    exportWiki(store, root, project);
  });
  const dbPages = join(root, project, '_objects', 'connections', 'db');
  assert.match(readFileSync(join(dbPages, 'Orders', 'tables', 'OrderHead.md'), 'utf8'), /현재 식별값/u);
  assert.match(readFileSync(join(dbPages, 'Orders-db', 'tables', 'OrderHead.md'), 'utf8'), /보관 식별값/u);
});

test('위키는 다른 문서의 동명 루틴 멤버로 컬럼 설명이나 저장 매핑을 만들지 않습니다.', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-member-'));
  const root = join(temp.path, 'wiki');
  withStore(() => new SQLiteStore(temp.path), store => {
    const bundle = builtinProfile('generic')!;
    const type = 'operation-note';
    store.addProfile({ ...bundle, body: { ...bundle.body, id: 'order-roles', doc_types: { ...bundle.body.doc_types,
      [type]: { ...bundle.body.doc_types.component, role: 'component' },
    } } });
    store.addProject({ id: project, name: '주문', profile: 'order-roles', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const member = node('param', 'ApplyOrder.Quantity');
    const draft = (key: string, links: Link[]) => lore.save({
      project, key, type, module: 'orders', initial: true, ledger: { ...empty, links },
      content: componentDoc(key + ' 주문 처리', '주문을 처리합니다.', '입력값을 적용합니다.'),
    });
    draft('EditOrder', [edge(node('field', '잘못된 캡션'), member)]);
    draft('AcceptOrder', [edge(member, node('column', 'Orders/OrderHead.QTY'))]);
    lore.putSchema({ project, db: 'Orders', content: { format: 'lore-schema/1', source: '업무 구조',
      tables: [{ name: 'OrderHead', description: '', columns: [col('QTY')] }] } });
    exportWiki(store, root, project);
  });
  const module = join(root, project, 'orders');
  assert.match(readFileSync(join(module, 'orders.md'), 'utf8'), /EditOrder\/EditOrder\.md[\s\S]*AcceptOrder\/AcceptOrder\.md|AcceptOrder\/AcceptOrder\.md[\s\S]*EditOrder\/EditOrder\.md/u);
  assert.doesNotMatch(readFileSync(join(module, 'EditOrder', 'EditOrder.md'), 'utf8'), /## 저장 매핑|OrderHead\.md/u);
  assert.match(readFileSync(join(module, 'AcceptOrder', 'AcceptOrder.md'), 'utf8'), /## 저장 매핑[\s\S]*#column-qty/u);
  const table = readFileSync(join(root, project, '_objects', 'connections', 'db', 'Orders', 'tables', 'OrderHead.md'), 'utf8');
  assert.doesNotMatch(table, /EditOrder|잘못된 캡션/u);
  assert.match(table, /AcceptOrder\/AcceptOrder\.md/u);
});

test('CLI 위키: 컬럼 없는 링크도 점이 든 저장 키를 따라 관련 문서와 사용처를 연결', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-dotted-'));
  const home = join(temp.path, 'home');
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const connection = 'api/approval';
  const approval = node('operation', connection + '#request');
  withStore(() => new SQLiteStore(home), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, home, { store: 'sqlite' });
    const save = (key: string, type: string, module: string, links: Link[] = []) => lore.save({
      project, key, type, module, initial: true, ledger: { ...empty, links },
      content: componentDoc(key + ' 주문 처리', '주문을 처리합니다.', '입력값을 적용합니다.'),
    });
    save('OrderRules', 'routine', 'rules');
    save('OrderRules.apply', 'routine', 'rules');
    save('OrderRules.read', 'routine', 'rules');
    save('OrderEditor', 'component', 'orders', [
      edge(node('field', '주문 수량'), node('param', 'OrderRules.apply.payload.quantity')),
      edge(node('result', 'OrderRules.read'), node('field', '표시할 수량')),
      edge(node('field', '승인 버튼'), approval),
    ]);
    save('OrderCard.refresh', 'component', 'orders');
    const draft = lore.checklist(project, 'connection', connection).template!;
    lore.save({ project, key: connection, type: 'connection', initial: true,
      content: draft.replace('{key}', connection).replace('{name}', '승인 연결'),
      ledger: { ...empty, links: [edge(node('field', 'OrderCard.refresh'), approval),
        edge(node('param', 'OrderRules.apply'), approval)] },
    });
  });
  const result = spawnSync(process.execPath, [bin, 'export', '--wiki', 'wiki', '--project', project],
    { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const read = (path: string) => readFileSync(join(temp.path, 'wiki', project, path,
    (path.includes('_objects/connections/') ? path.split('/').slice(-2).join('-') : path.split('/').pop()) + '.md'), 'utf8');
  const related = read('orders/OrderEditor').split('## 관련')[1];
  assert.match(related, /OrderRules\.apply\/OrderRules\.apply\.md/u);
  assert.match(related, /OrderRules\.read\/OrderRules\.read\.md/u);
  assert.match(related, /connections\/api\/approval\/api-approval\.md/u);
  assert.doesNotMatch(related, /OrderRules\/OrderRules\.md/u);
  assert.match(read('rules/OrderRules.apply'), /## 관련[\s\S]*OrderEditor\/OrderEditor\.md/u);
  assert.match(read('rules/OrderRules.read'), /## 관련[\s\S]*OrderEditor\/OrderEditor\.md/u);
  const uses = read('_objects/connections/' + connection).split('## 사용처')[1];
  for (const key of ['OrderEditor', 'OrderCard.refresh', 'OrderRules.apply']) assert.ok(uses.includes(key + '/' + key + '.md'), key);
});

test('위키 라벨: 묶음 멤버는 컬럼을 정하지 않고, 엇갈린 라벨은 고르지 않고 나열하며, 공통 컬럼은 개요의 테이블에만', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-wiki-labels-'));
  const root = join(temp.path, 'wiki');
  const table = (name: string) => (column: string) => node('column', 'Orders/' + name + '.' + column);
  const line = table('OrderLine');
  const item = table('CodeItem');
  withStore(() => new SQLiteStore(temp.path), store => {
    store.addProject({ id: project, name: '주문', profile: 'generic', settings: {} });
    const lore = new Lore(store, temp.path, { store: 'sqlite' });
    const entry = (tableName: string, column: string, label: string) => ({ table: tableName, column, label, evidence });
    const save = (key: string, columns: NonNullable<Ledger['columns']>, links: Link[] = []) => lore.save({ project, key,
      type: 'component', initial: true, content: componentDoc(key + ' 주문', '주문 줄을 다룹니다.', '주문 줄을 저장합니다.'),
      ledger: { ...empty, columns, links } });
    // One member carries the whole row set, so neither column it reaches is the field's.
    const rows = node('param', 'LineForm.rows');
    const qty = node('param', 'LineForm.qty');
    save('LineForm', [entry('OrderLine', '*', '주문 상세'), entry('OrderLine', 'NOTE', '비고'), entry('OrderLine', 'KIND', 'KIND'),
      entry('CodeItem', '*', '주문 종류')], [
      edge(node('field', '줄 상태'), rows), edge(node('field', '줄 상태'), node('code_group', 'LINE_STATE')),
      edge(rows, line('STATUS')), edge(rows, line('LINE_NO')),
      edge(node('field', '수량'), qty), edge(qty, line('QTY'))]);
    save('LineList', [entry('OrderLine', '*', '주문  상세'), entry('OrderLine', 'NOTE', '메모'), entry('OrderLine', 'KIND', '줄 종류'),
      entry('CodeItem', '*', '배송 방법')]);
    save('ShipForm', [entry('OrderLine', '*', '출고 품목'), entry('OrderLine', 'NOTE', '비고')]);
    const connection = 'db/Orders';
    lore.save({ project, key: connection, type: 'connection', initial: true,
      ledger: { ...empty, columns: [entry('CodeItem', '*', '공용 코드 항목')] },
      content: lore.checklist(project, 'connection', connection).template!.replace('{key}', connection).replace('{name}', '주문 DB') });
    const common = 'Orders/common-columns';
    lore.save({ project, type: 'columns', key: common, initial: true, ledger: empty,
      content: lore.checklist(project, 'columns', common).template!.replace('{key}', common)
        .replace('{공통 컬럼을 사용하는 범위를 한 문장으로 소개합니다.}', '주문 줄 `OrderLine`에서 쓰는 컬럼입니다.').trimEnd()
        + '\n| REMARK | 주문 줄 비고 |' });
    lore.putSchema({ project, db: 'Orders', content: { format: 'lore-schema/1', source: '주문 구조', tables: [
      { name: 'OrderLine', description: '', columns: [col('LINE_NO'), col('STATUS'), col('QTY'), col('NOTE'), col('KIND'), col('REMARK')] },
      { name: 'CodeItem', description: '', columns: [col('REMARK')] },
    ] } });
    lore.putCodes({ project, content: { format: 'lore-codes/1', source: '주문 코드', groups: [
      { id: 'LINE_STATE', name: '줄 상태', codes: [{ value: 'O', name: '열림' }] }] } });
    exportWiki(store, root, project);
  });
  const read = (name: string) => readFileSync(join(root, project, '_objects/connections/db/Orders/tables', name + '.md'), 'utf8');
  const column = (page: string, name: string) => page.split('\n').find(row => row.includes('id="column-' + name.toLowerCase() + '"'))!;
  const orderLine = read('OrderLine');
  assert.doesNotMatch(orderLine, /줄 상태|LINE_STATE|열림|## 코드값\n\n<a/u);
  assert.match(column(orderLine, 'QTY'), /\| 수량 \|/u);
  assert.match(column(orderLine, 'STATUS'), /\| 아니요 \|  \|  \|$/u);
  // Labels that differ are listed, the most used first; spacing alone is no difference, and a label that only
  // repeats the column name is no label.
  assert.match(orderLine, /\n\n주문 상세 · 출고 품목\n\n## 컬럼/u);
  assert.match(column(orderLine, 'NOTE'), /\| 비고 · 메모 \|/u);
  assert.match(column(orderLine, 'KIND'), /\| 줄 종류 \|/u);
  assert.match(orderLine, /ShipForm\/ShipForm\.md">ShipForm 주문<\/a> · 출고 품목$/mu);
  assert.match(column(orderLine, 'REMARK'), /\| 주문 줄 비고 \|/u);
  // A database-level label speaks for every use; the common-columns doc covers only the tables its opening names.
  const codeItem = read('CodeItem');
  assert.match(codeItem, /\n\n공용 코드 항목\n\n## 컬럼/u);
  assert.doesNotMatch(codeItem, /주문 종류|배송 방법|주문 줄 비고/u);
});
