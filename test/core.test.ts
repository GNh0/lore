import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assetPutSchema, decodeImage, maxAssetBytes } from '../src/core/capture.js';
import { readConfig, resolveProject, resolveSourceKey } from '../src/core/config.js';
import { hash, localPath, loreHome, normalize, readJson } from '../src/core/files.js';
import { guardSave, guardSecrets } from '../src/core/guard.js';
import { ledgerReuse, mergeLedger, state } from '../src/core/ledger.js';
import { scanLibraries } from '../src/core/libraries.js';
import { historySchema, ledgerSchema, parse, segment, type Finding, type Ledger, type SaveInput, type Section } from '../src/core/model.js';
import { builtinProfile, builtinProfiles, docTemplate, getProfile, loadProfile, resolveKey } from '../src/core/profile.js';
import { checkDraft, Lore } from '../src/core/lore.js';
import { evaluateDoc } from '../src/core/quality.js';
import type { DocRecord, HistoryRow, Store } from '../src/store/store.js';
import { testTempDir } from './temp-dir.js';

const section: Section = { title: '저장', question: '언제 막히는가', needs: ['server_error'], row_evidence: '막히는 경우' };
const body = '# OrderForm 주문\n\n## 저장\n\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 수량 0 | 거부한다. |\n';
const input: SaveInput = { project: 'shop-web@acme', type: 'screen', key: 'OrderForm', content: body };
const initialInput: SaveInput = { ...input, initial: true };
const finding: Finding = { id: 'F1', section: '저장', row: '수량 0', claim: '수량이 0이면 거부한다', kind: 'observed',
  evidence: [{ type: 'server_error', ref: 'usp_ORDER_SAVE', where: '저장 분기의 수량 검사' }] };
const scope: Ledger['scope'] = { files: [], inputs: [], not_read: [] };
const ledger: Ledger = { scope, findings: [finding], checklist: [{ section: '저장', status: 'answered', open: [] }] };
const current: DocRecord = {
  ...input, module: '_', id: 1, title: input.key, version: 1, hash: hash(body), completeness: '완료', open_count: 0,
  reviewed_by: null, reviewed_at: null, ledger, sections: [], history_id: null, profile_version: 1, worker: '작업자',
  created_at: '2026-11-30T00:00:00Z',
};
const history: HistoryRow = {
  history_id: 8, hist_no: 2, project: input.project, kind: '수정', what: '저장 검사 수정', why: '조건 명시',
  worker: '작업자', worked_at: current.created_at, recorded_at: current.created_at, files: [], targets: [],
};

test('본문 정규화와 UTF-8 SHA-256', () => {
  assert.equal(normalize('가 \r\n나\t\r\n\r다  '), '가\n나\n\n다');
  assert.equal(hash(normalize('abc\t')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.notEqual(hash('가'), hash('나'));
});

const genericResult = '\n## 결과\n처리 결과를 돌려줍니다.\n\n## 제한 및 오류\n입력이 없으면 처리를 멈춥니다.\n'
  + '\n## 변경 이력\n아직 기록된 변경은 없습니다.\n';

test('가독성: 도입 문장·문단·목록·허용 표기·객체 경고·비밀값의 통과와 실패', () => {
  const content = '# OrderForm 주문\n\n## 개요\n설명하는 문장이다. 두 번째 문장이다.\n\n- 항목은 한 문장이다.\n'
    + '\n## 입력\n주문 번호를 받습니다.\n\n## 동작\n注文を表示します。操作を保存します。\n\n검증할 범위를 분리한다 (확인 필요).\n'
    + genericResult;
  const report = checkDraft({ content });
  assert.equal(report.ok, true);
  assert.ok(report.rules.every(rule => rule.pass));
  const testRule = (id: string, draft: string, reason: RegExp, ok = false) => {
    const checked = checkDraft({ content: draft });
    assert.deepEqual(checked.rules.map(rule => rule.rule), report.rules.map(rule => rule.rule));
    assert.equal(checked.ok, ok);
    const rule = checked.rules.find(rule => rule.rule === id)!;
    assert.equal(rule.pass, false);
    assert.equal(rule.issues[0].section, id === 'secrets' ? '문서' : '개요');
    assert.match(rule.issues[0].reason, reason);
  };
  testRule('section_intro', content.replace(/설명하는 문장이다.*\n/u, '| 항목 | 설명 |\n| --- | --- |\n'), /설명 문장/u, true);
  testRule('paragraph_sentences', content.replace('두 번째 문장이다.', '두 번째 문장이다. 세 번째 문장이다.'), /문단.*2문장/u, true);
  const two = content.replace('항목은 한 문장이다.', '항목은 한 문장이다.\n  다른 사실도 쓴다.');
  assert.equal(checkDraft({ content: two }).rules.find(rule => rule.rule === 'bullet_sentences')?.pass, true);
  testRule('bullet_sentences', two.replace('다른 사실도 쓴다.', '다른 사실도 쓴다. 마지막 사실을 덧붙인다.'), /목록 항목.*2문장/u, true);
  testRule('markers', content.replace('- 항목은 한 문장이다.', '- (unknown) 항목을 검토한다.'), /표기로 사용/u);
  testRule('object_density', content.replace('설명하는 문장이다.', '아'.repeat(130) + ' `TableA` `RoutineB` `FileC`를 조회한다.'), /객체 이름/u, true);
  testRule('secrets', content.replace('설명하는 문장이다.', 'Server=synthetic;Database=example;'), /비밀값/u);
});

test('품질: 제목과 필수 섹션 순서만 차단하고 인용·코드·버전이 있는 표 셀도 채점', () => {
  const draft = '# OrderForm (확인 필요)\n\n## 개요\n주문을 확인합니다.\n\n## 입력\n주문 번호를 받습니다.\n\n## 동작\n'
    + '- .NET 8.0.1에서 `Read.v2()`가 “처리되었습니다. 계속하세요.”라고 표시합니다.\n'
    + '\n| 상태 | 설명 |\n| --- | --- |\n| 조회 | 첫 문장입니다. 두 번째 문장입니다. 세 번째 문장입니다. |\n'
    + '| 표시 | ' + '긴 설명 '.repeat(25) + ' `A`, `B`, `C`를 확인합니다. |\n'
    + genericResult;
  const checked = checkDraft({ content: draft });
  assert.equal(checked.ok, true);
  assert.equal(checked.rules.find(rule => rule.rule === 'bullet_sentences')?.pass, true);
  assert.equal(checked.rules.find(rule => rule.rule === 'cell_sentences')?.pass, false);
  assert.equal(checked.rules.find(rule => rule.rule === 'object_density')?.pass, true);
  const denseIntro = checkDraft({ content: draft.replace('주문을 확인합니다.', '긴 설명 '.repeat(25) + '`A`, `B`, `C`를 확인합니다.') });
  const density = denseIntro.rules.find(rule => rule.rule === 'object_density')!;
  assert.equal(denseIntro.ok, true);
  assert.equal(density.pass, false);
  assert.equal(density.issues[0].section, '개요');
  assert.match(density.issues[0].reason, /첫 문장이 길고 객체 이름이 많습니다/u);
  assert.equal(checkDraft({ content: draft.replace('라고 표시합니다.', '라고 표시합니다. 이어서 갱신합니다. 결과를 저장합니다.') })
    .rules.find(rule => rule.rule === 'bullet_sentences')?.pass, false);
  assert.equal(checkDraft({ content: draft.replace('# OrderForm (확인 필요)', '# OrderForm') }).ok, false);
  const order = checkDraft({ content: draft.replace('## 개요', '## 전환').replace('## 동작', '## 개요').replace('## 전환', '## 동작') });
  assert.equal(order.ok, false);
  assert.match(order.rules.find(rule => rule.rule === 'sections')!.issues[0].reason, /순서/u);
});

test('가독성 임계값: 프로필별 문장 수와 객체 이름 밀집 기준', () => {
  const type = { role: 'component', template: 'component.md', sections: [{ title: '개요', question: 'What does it do?', needs: [] }] };
  const content = '## 개요\n`A`와 `B`를 읽는다. 변경을 확인한다.\n\n- 읽는다. 내보낸다.\n';
  const check = (quality?: Parameters<typeof evaluateDoc>[2]) => evaluateDoc(content, type, quality, 'OrderForm', []).quality;
  assert.equal(check().rules.find(rule => rule.rule === 'object_density')?.pass, true);
  const strict = check({ paragraph_sentences: 1, bullet_sentences: 2, object_sentence_chars: 5, object_code_spans: 1 });
  assert.equal(strict.rules.find(rule => rule.rule === 'paragraph_sentences')?.pass, false);
  assert.equal(strict.rules.find(rule => rule.rule === 'bullet_sentences')?.pass, true);
  assert.equal(strict.rules.find(rule => rule.rule === 'object_density')?.pass, false);
});

test('파일 키: 가까운 하위 매니페스트의 이름만 모듈로 쓰고 루트 이름은 제외', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-manifest-keys-'));
  const root = temp.path;
  const profile = builtinProfile('generic')!.body;
  const project = { id: 'shop', name: '주문', profile: profile.id, settings: {} };
  writeFileSync(join(root, 'package.json'), '{"name":"root-only"}');
  const cases = [
    ['native/Cargo.toml', '[workspace]\nname = "workspace"\n[package] # package metadata\nname = "palette-core"\n[dependencies]\nname = "fixture"', 'palette-core'],
    ['native/extensions/Make/package.json', '{"name":"@example/swatch-tools"}', 'swatch-tools'],
    ['python/pyproject.toml', '[tool.poetry]\nname = "old-name"\n[project]\nname = "tone.core_1"', 'tone.core_1'],
    ['poetry/pyproject.toml', "[tool.poetry]\r\nname = 'tone-plugin' # note\r\n", 'tone-plugin'],
    ['go/go.mod', 'module example.invalid/palette/swatch\n', 'swatch'],
    ['desktop/Palette.App.csproj', '', 'Palette.App'],
    ['legacy/Palette.Tools.vbproj', '', 'Palette.Tools'],
    ['jvm/pom.xml', '<project><parent><artifactId>parent-tone</artifactId></parent><artifactId>tone-ui</artifactId></project>', 'tone-ui'],
    ['gradle/tone#tools/build.gradle.kts', '', 'tonetools'],
    ['gradle/script-tools/build.gradle', '', 'script-tools'],
  ];
  for (const [manifest, content, module] of cases) {
    const folder = manifest.slice(0, manifest.lastIndexOf('/'));
    mkdirSync(join(root, folder, 'src'), { recursive: true });
    writeFileSync(join(root, manifest), content);
    assert.deepEqual(resolveSourceKey(root, project, profile, profile.key_rules, { cwd: root, file: folder + '/src/kernel.ts' }, new Map()),
      { type: 'component', key: 'kernel', module, module_source: 'manifest' }, manifest);
  }
  writeFileSync(join(root, 'native', 'extensions', 'package.json'), '{}');
  writeFileSync(join(root, 'native', 'extensions', 'Cargo.toml'), '[package]\n[[bin]]\nname = "not-a-package"\n');
  const fallback = (file: string) => resolveSourceKey(root, project, profile, profile.key_rules, { cwd: root, file }, new Map());
  assert.equal(fallback('native/extensions/src/palette.ts').module, 'palette-core');
  assert.equal(fallback('folder/kernel.ts').module, '_');
  assert.equal(fallback('folder/kernel.ts').module_source, 'none');
});

test('프로필 개념 맵: 범용의 빈 맵과 사용자 뷰 제목 패턴', () => {
  assert.deepEqual(builtinProfiles, ['generic', 'winforms-erp', 'web-app']);
  const generic = builtinProfile('generic')!;
  assert.deepEqual(Object.keys(generic.body.concept_map!).sort(),
    ['entry', 'action', 'input', 'output', 'collection', 'persistence', 'view', 'error'].sort());
  assert.ok(Object.values(generic.body.concept_map!).every(value => value === null));
  assert.deepEqual(resolveKey('listings/CatalogCard.txt', generic.body.key_rules),
    { type: 'component', key: 'CatalogCard', module: '_', module_source: 'none' });
  const template = generic.files['templates/component.md'];
  assert.equal(checkDraft({ profile: 'generic', type: 'component', content: template,
    ledger: { scope, findings: [], checklist: [] } }).ok, true);
  const type = { ...generic.body.doc_types.component, views: true, view_heading: 'View: {view}', sections: [] };
  const content = '# OrderForm 주문\n\n## View: Orders\n\n![화면 이미지](orders.svg)\n';
  assert.equal(evaluateDoc(content, type, undefined, 'OrderForm', []).layout.views[0].name, 'Orders');
  assert.equal(evaluateDoc(content, type, undefined, 'OrderForm', []).quality.ok, true);
});

test('범용 프로필: 구성요소와 루틴 양식이 같은 섹션 및 오류 행 규칙을 사용', () => {
  const profile = loadProfile(fileURLToPath(new URL('../../profiles/generic/', import.meta.url)));
  const expected = ['개요', '입력', '동작', '결과', '제한 및 오류', '개발 참고', '변경 이력'];
  const empty: Ledger = { scope, findings: [], checklist: [] };
  for (const id of ['component', 'routine']) {
    const type = profile.body.doc_types[id];
    const content = profile.files['templates/' + type.template];
    assert.equal(type.role, id);
    assert.deepEqual(type.sections.map(section => section.title), expected);
    assert.deepEqual([...content.matchAll(/^## (.+)$/gmu)].map(match => match[1]), expected);
    assert.match(content, /^\| 항목 \| 이름 \| 형식 \| 필수 \| 설명 \|$/mu);
    assert.match(content, /^\| 결과 \| 조건 \| 내용 \|$/mu);
    assert.equal(type.sections.find(section => section.title === '개발 참고')?.optional, true);
    assert.equal(checkDraft({ profile: 'generic', type: id, content, ledger: empty }).ok, true);
    const missing = checkDraft({ profile: 'generic', type: id, content: content.replace('## 입력', '## 다른 제목'), ledger: empty });
    assert.equal(missing.ok, false);
    assert.equal(missing.rules.find(rule => rule.rule === 'sections')?.issues[0].section, '입력');
  }
  assert.deepEqual(resolveKey('normalizePalette.ts', profile.body.key_rules),
    { type: 'component', key: 'normalizePalette', module: '_', module_source: 'none' });
  assert.deepEqual(resolveKey('src/colors/normalizeHex.ts', [{ type: 'routine', file: 'src/{module}/{key}.ts' }]),
    { type: 'routine', key: 'normalizeHex', module: 'colors', module_source: 'rule' });
  assert.equal(profile.body.history_target_types.includes('routine'), true);
  assert.equal(profile.body.history_target_types.includes('screen'), false);
});

test('범용 구성요소 체크리스트: 뷰마다 입출력 섹션을 두고 개요와 변경 이력은 한 번만 작성', () => {
  const profile = builtinProfile('generic')!;
  const type = profile.body.doc_types.component;
  using temp = testTempDir(join(tmpdir(), 'lore-generic-views-'));
  const settings: Record<string, unknown> = {};
  const store = {
    getProject: () => ({ id: 'palette@sample', name: 'Palette', profile: 'generic', settings }),
    getProfile: () => undefined,
  } satisfies Pick<Store, 'getProject' | 'getProfile'>;
  const lore = new Lore(store as unknown as Store, temp.path, readConfig(temp.path));
  const views = ['미리보기', '내보내기'];
  const single = lore.checklist('palette@sample', 'component');
  assert.equal(single.template_scope, 'single');
  assert.equal(single.template, profile.files['templates/component.md']);
  assert.throws(() => lore.checklist('palette@sample', 'routine', undefined, undefined, views), /뷰.*지원하지 않습니다/u);
  const checklist = lore.checklist('palette@sample', 'component', undefined, undefined, views);
  assert.equal(checklist.views, true);
  assert.equal(checklist.view_heading, '{view} 뷰');
  assert.equal(checklist.template_scope, 'views');
  const names = views.map(name => `${name} 뷰`);
  const sections = ['입력', '동작', '결과', '제한 및 오류'];
  assert.deepEqual(checklist.sections.map(section => section.id),
    ['개요', '개발 참고', '변경 이력', ...names.flatMap(name => sections.map(title => `${name} / ${title}`))]);
  const content = checklist.template!;
  const layout = evaluateDoc(content, type, undefined, '{key}', []).layout;
  assert.deepEqual(layout.views.map(view => view.name), views);
  assert.deepEqual(layout.headings.filter(heading => heading.level === 2).map(heading => heading.title),
    ['개요', ...names, '개발 참고', '변경 이력']);
  assert.equal((content.match(/^\| 항목 \| 이름 \| 형식 \| 필수 \| 설명 \|$/gmu) ?? []).length, 2);
  assert.equal((content.match(/^\| 결과 \| 조건 \| 내용 \|$/gmu) ?? []).length, 2);
  const check = (draft: string) => checkDraft({ profile: 'generic', type: 'component', content: draft,
    ledger: { scope, findings: [], checklist: [] } });
  const checked = check(content);
  assert.equal(checked.ok, true);
  assert.equal(checked.rules.find(rule => rule.rule === 'view_content')?.pass, true);
  const missing = check(content.replace('### 결과', '### 다른 제목'));
  assert.equal(missing.ok, false);
  const issue = missing.rules.find(rule => rule.rule === 'views')?.issues[0];
  assert.equal(issue?.section, `${names[0]} / 결과`);
  assert.match(issue?.reason ?? '', /필수 섹션 제목/u);
  settings.concept_map = { view: 'none' };
  const disabled = lore.checklist('palette@sample', 'component');
  assert.equal(disabled.views, false);
  assert.equal(disabled.view_heading, undefined);
  assert.equal(disabled.template_scope, 'single');
  assert.throws(() => lore.checklist('palette@sample', 'component', undefined, undefined, views), /뷰.*지원하지 않습니다/u);
});

test('범용 프로필: Node·Python·Rust·Go 매니페스트로 의존성을 읽음', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-generic-manifests-'));
  const fixtures = {
    'package.json': '{"dependencies":{"palette-web":"^1.2.0"}}',
    'requirements.txt': 'tint-fixture==2.3.4\n',
    'pyproject.toml': '[project]\nversion = "1.0"\ndependencies = [\n    "swatch-fixture==1.2.3",\n    "tone-fixture>=2.0",\n]\n',
    'Cargo.toml': '[package]\nversion = "0.1.0"\nedition = "2024"\nlicense = "0BSD"\n[dependencies]\n'
      + 'sample-pigment = "0.2"\nshade-fixture = { version = "1.1", features = ["paint"] }\n'
      + '[dev-dependencies]\npaint-fixture = "3.1"\n',
    'go.mod': 'module sample.invalid/palette\n\nrequire sample.invalid/tint v1.2.3\n'
      + 'require (\n\tsample.invalid/brush/v2 v2.3.0 // indirect\n)\n',
  };
  for (const [name, content] of Object.entries(fixtures)) writeFileSync(join(temp.path, name), content);
  const scan = scanLibraries(temp.path, builtinProfile('generic')!.body.dependency_sources);
  assert.equal(scan.scanned_files, Object.keys(fixtures).length);
  assert.deepEqual(scan.rows.map(row => [row.name, row.version, row.location]), [
    ['sample-pigment', '0.2', 'Cargo.toml'],
    ['shade-fixture', '1.1', 'Cargo.toml'],
    ['paint-fixture', '3.1', 'Cargo.toml'],
    ['tint', 'v1.2.3', 'go.mod'],
    ['brush', 'v2.3.0', 'go.mod'],
    ['palette-web', '^1.2.0', 'package.json'],
    ['swatch-fixture', '1.2.3', 'pyproject.toml'],
    ['tone-fixture', '>=2.0', 'pyproject.toml'],
    ['tint-fixture', '2.3.4', 'requirements.txt'],
  ]);
});

test('프로필 상속: 내장 프로필의 공통 정의와 양식, 재정의, 기존 저장 프로필', () => {
  const generic = builtinProfile('generic')!;
  const erp = builtinProfile('winforms-erp')!;
  for (const name of ['columns', 'connection']) {
    assert.deepEqual(erp.body.doc_types[name], generic.body.doc_types[name], name);
    const path = 'templates/' + generic.body.doc_types[name].template;
    assert.equal(erp.files[path], generic.files[path], name);
    assert.deepEqual(erp.body.routes.filter(route => route.target === name),
      generic.body.routes.filter(route => route.target === name), name);
  }
  assert.notEqual(erp.files['templates/project.md'], generic.files['templates/project.md']);

  using temp = testTempDir(join(tmpdir(), 'lore-profile-inherit-'));
  const path = join(temp.path, 'profile.json');
  const routes = erp.body.routes.filter(route => route.target !== 'project');
  writeFileSync(join(temp.path, 'guide.md'), '# Sample profile');
  writeFileSync(path, JSON.stringify({ ...erp.body, example: undefined, routes, key_rules: [], doc_types: {} }));
  const inherited = loadProfile(temp.path);
  assert.deepEqual(inherited.body.doc_types.project, generic.body.doc_types.project);
  assert.equal(inherited.files['templates/project.md'], generic.files['templates/project.md']);
  assert.deepEqual(inherited.body.routes.filter(route => route.target === 'project'),
    generic.body.routes.filter(route => route.target === 'project'));

  const legacy = { body: { ...erp.body, id: 'desktop-ui', version: 8, prompt_regex: ['OrderForm'] }, files: erp.files };
  const stored = { getProfile: (id: string) => id === legacy.body.id ? legacy : undefined } as Store;
  assert.equal(builtinProfile(legacy.body.id), undefined);
  assert.equal(getProfile(stored, legacy.body.id), legacy);
  assert.throws(() => getProfile(stored, 'component-web'), /등록되지 않은 프로필/u);
  const sparse = { ...legacy, body: { ...legacy.body, routes: [], doc_types: { screen: legacy.body.doc_types.screen } } };
  const fallback = getProfile({ getProfile: () => sparse } as unknown as Store, sparse.body.id);
  assert.deepEqual(Object.keys(fallback.body.doc_types), ['screen', 'project']);
  assert.equal(fallback.files['templates/project.md'], generic.files['templates/project.md']);
  assert.deepEqual(fallback.body.prompt_regex, ['OrderForm']);
});

test('프로필: 모든 내장 프로필의 프로젝트 개요 양식 순서와 예시', () => {
  for (const id of builtinProfiles) {
    const profile = loadProfile(fileURLToPath(new URL('../../profiles/' + id, import.meta.url)));
    const type = profile.body.doc_types.project;
    const erp = id === 'winforms-erp';
    const expected = ['개요', '구성', ...(erp ? ['공통 플랫폼', '접속 설정 방식'] : ['공통 구성요소', '설정 방식']),
      '코드 규칙', '모듈', '외부 라이브러리', '빌드·배포', ...(erp ? ['개발 참고'] : []), '변경 이력'];
    const template = profile.files['templates/project.md'];
    assert.deepEqual(type.sections.map(section => section.title), expected, id);
    assert.deepEqual([...template.matchAll(/^## (.+)$/gmu)].map(match => match[1]), expected, id);
    assert.match(template, erp ? /^\| 모듈 \| 이름 \| 화면 수 \| 문서 \| 설명 \|$/mu
      : /^\| 모듈 \| 이름 \| 문서 \| 설명 \|$/mu, id);
    assert.deepEqual(type.sections[2].needs, ['project_manifest'], id);
    assert.match(template, erp ? /## 공통 플랫폼\n\n[^\n]+\n\n\| 프로젝트 \| 역할 \| 주요 클래스 \| 사용처 \|/u
      : /## 공통 구성요소\n\n[^\n]+\n\n\| 구성요소 \| 역할 \| 사용처 \|/u, id);
    assert.doesNotMatch(template, /^\| 공통 플랫폼 \|/mu, id);
    assert.deepEqual(type.sections.find(section => section.title === '코드 규칙')?.needs, ['source'], id);
    assert.match(template, /## 코드 규칙\n\n[^\n]+\n\n- [^\n]+\n- [^\n]+/u, id);
    assert.deepEqual(type.sections.filter(section => section.optional).map(section => section.title),
      erp ? [] : ['공통 구성요소', '설정 방식', '코드 규칙'], id);
    if (!erp) {
      const composition = template.split('## 구성\n')[1].split('\n## ')[0];
      assert.deepEqual([...composition.matchAll(/^\| ([^|]+?) \| \{/gmu)].map(match => match[1]),
        ['진입점', '동작', '입력', '결과', '항목 묶음', '저장', '뷰', '오류']);
      assert.doesNotMatch(template, /업무 단위/u);
      const withoutViewOrCodeRules = template.replace(/^\| 뷰 \|.*\n/mu, '').replace(/## 코드 규칙\n[\s\S]*?(?=## 모듈)/u, '');
      assert.equal(checkDraft({ profile: id, type: 'project', content: withoutViewOrCodeRules }).ok, true);
    }
    assert.equal(checkDraft({ profile: id, type: 'project', content: template.replace('## 코드 규칙', '## 다른 제목') }).ok, !erp, id);
    assert.equal(checkDraft({ profile: id, type: 'project', content: template.replace('## 모듈', '## 다른 제목') }).ok, false, id);
    const legacy = template.replace('## 모듈', '## 공통 컬럼\n\n이전 개요의 공통 컬럼입니다.\n\n## 모듈');
    assert.equal(checkDraft({ profile: id, type: 'project', content: legacy }).ok, true, id);
    assert.equal(checkDraft({ profile: id, type: 'project', content: template, ledger: { scope, findings: [], checklist: [] } }).ok, true, id);
    if (type.example) {
      const example = profile.files[type.example];
      assert.equal(checkDraft({ profile: id, type: 'project', content: example }).ok, true);
      assert.doesNotMatch(example, /^## 공통 컬럼$/mu);
    }
    const connection = profile.files['templates/connection.md'];
    const columns = profile.files['templates/columns.md'];
    assert.deepEqual([...columns.matchAll(/^## (.+)$/gmu)].map(match => match[1]), ['개요', '공통 컬럼'], id);
    assert.match(columns, /## 공통 컬럼\n\n[^\n]+\n\n\| 컬럼 \| 설명 \|\n\| --- \| --- \|/u, id);
    const connectionSections = ['개요', '확인 방법', '입력 및 결과', '사용처', '변경 이력'];
    assert.deepEqual(profile.body.doc_types.connection.sections.map(section => section.title), connectionSections, id);
    assert.deepEqual([...connection.matchAll(/^## (.+)$/gmu)].map(match => match[1]), connectionSections, id);
    assert.match(connection, /^\| 작업 \| 입력 \| 결과 \|$/mu, id);
    assert.equal(checkDraft({ profile: id, type: 'columns', content: columns, ledger: { scope, findings: [], checklist: [] } }).ok, true, id);
    const connectionCheck = checkDraft({ profile: id, type: 'connection', content: connection, ledger: { scope, findings: [], checklist: [] } });
    assert.equal(connectionCheck.ok, true, id);
    assert.equal(connectionCheck.rules.find(rule => rule.rule === 'section_intro')?.pass, true, id);
    assert.equal(checkDraft({ profile: id, type: 'connection', content: connection.replace('## 확인 방법', '## 다른 제목') }).ok, false, id);
  }
});

test('웹 프로필: 등록 파일의 종류·키·모듈, 각 양식과 범용 루틴 상속', () => {
  const profile = loadProfile(fileURLToPath(new URL('../../profiles/web-app/', import.meta.url)));
  const generic = builtinProfile('generic')!;
  const pageSections = ['개요', '화면 구성', '사용자 동작', '상태', '호출 API', '제한 및 오류', '개발 참고', '변경 이력'];
  const sections = {
    page: pageSections,
    component: ['개요', '입력', '사용자 동작', '이벤트 및 결과', ...pageSections.slice(-3)],
    store: ['개요', '입력', '상태', '상태 변경', ...pageSections.slice(-3)],
    'api-client': ['개요', '입력', '요청', '결과', ...pageSections.slice(-3)],
    'server-route': ['개요', '요청', '처리 흐름', '호출 API', '결과', ...pageSections.slice(-3)],
    'server-action': ['개요', '입력', '처리 흐름', '호출 API', '결과', ...pageSections.slice(-3)],
  };
  const empty: Ledger = { scope, findings: [], checklist: [] };
  for (const [type, expected] of Object.entries(sections)) {
    const docType = profile.body.doc_types[type];
    const content = profile.files['templates/' + docType.template];
    assert.deepEqual(docType.sections.map(section => section.title), expected, type);
    assert.deepEqual([...content.matchAll(/^## (.+)$/gmu)].map(match => match[1]), expected, type);
    assert.equal(checkDraft({ profile: 'web-app', type, content, ledger: empty }).ok, true, type);
    const missing = checkDraft({ profile: 'web-app', type,
      content: content.replace('## 제한 및 오류', '## 다른 제목'), ledger: empty });
    assert.equal(missing.ok, false, type);
    assert.equal(missing.rules.find(rule => rule.rule === 'sections')?.issues[0].section, '제한 및 오류', type);
  }
  const page = profile.body.doc_types.page;
  const views = docTemplate(profile, page, ['목록 뷰', '미리보기 뷰'], false);
  assert.deepEqual([...views.matchAll(/^### (.+)$/gmu)].map(match => match[1]),
    [...pageSections.slice(1, -2), ...pageSections.slice(1, -2)]);
  assert.equal(checkDraft({ profile: 'web-app', type: 'page', content: views, ledger: empty }).ok, true);
  const paths = [
    ['src/views/SwatchList.vue', 'page', 'SwatchList', '_'],
    ['src/components/SwatchCard.vue', 'component', 'SwatchCard', '_'],
    ['src/components/SwatchChip.tsx', 'component', 'SwatchChip', '_'],
    ['src/app/swatches/[swatchId]/page.tsx', 'page', '[swatchId]', 'swatches'],
    ['src/app/(dashboard)/swatches/page.tsx', 'page', 'swatches', '_'],
    ['src/app/[region]/swatches/page.tsx', 'page', 'swatches', '_'],
    ['src/app/(dashboard)/swatches/route.ts', 'server-route', 'swatches', '_'],
    ['public/help/api.html', 'page', 'api.html', '_'],
    ['pages/palette/index.tsx', 'page', 'index', 'palette'],
    ['pages/palette/preview.js', 'page', 'preview', 'palette'],
    ['app/api/swatches/route.ts', 'server-route', 'swatches', 'api'],
    ['src/stores/useSwatchStore.ts', 'store', 'useSwatchStore', '_'],
    ['src/features/swatches/stores/useSwatchStore.ts', 'store', 'useSwatchStore', '_'],
    ['src/clients/loadSwatches.ts', 'api-client', 'loadSwatches', '_'],
    ['src/actions/selectSwatch.ts', 'server-action', 'selectSwatch', '_'],
  ];
  for (const [file, type, key, module] of paths) {
    assert.deepEqual(resolveKey(file, profile.body.key_rules),
      { type, key, module, module_source: module === '_' ? 'none' : 'rule' }, file);
  }
  const pagesApi = 'pages/api/swatches.ts';
  assert.throws(() => resolveKey(pagesApi, profile.body.key_rules), /page\/api\/swatches.*server-route\/_\/swatches/u);
  assert.deepEqual(resolveKey(pagesApi, profile.body.key_rules.filter(rule => rule.type === 'server-route')),
    { type: 'server-route', key: 'swatches', module: '_', module_source: 'none' });
  assert.throws(() => resolveKey('src/lib/chooseShade.ts', profile.body.key_rules), /후보: 없음/u);
  assert.throws(() => resolveKey('public/help/data.json', profile.body.key_rules), /후보: 없음/u);
  for (const type of ['project', 'connection', 'columns', 'routine']) {
    assert.deepEqual(profile.body.doc_types[type], generic.body.doc_types[type], type);
    const file = 'templates/' + generic.body.doc_types[type].template;
    assert.equal(profile.files[file], generic.files[file], type);
    assert.deepEqual(profile.body.routes.filter(route => route.target === type),
      generic.body.routes.filter(route => route.target === type), type);
    assert.ok(profile.body.history_target_types.includes(type), type);
  }
});

test('프로필 예시: 웹·범용·ERP 예시의 짝 장부와 체크리스트 반환', () => {
  const examples = [
    ['generic', 'component', 'example'],
    ['generic', 'component', 'cli-example'],
    ['generic', 'routine', 'routine-example'],
    ['web-app', 'page', 'example'],
    ['winforms-erp', 'project', 'project-example'],
    ['winforms-erp', 'routine', 'routine-example'],
  ];
  for (const [profile, type, name] of examples) {
    const dir = '../../profiles/' + profile + '/';
    const content = readFileSync(new URL(dir + name + '.md', import.meta.url), 'utf8');
    const sample = parse(ledgerSchema, readJson(fileURLToPath(new URL(dir + name + '.ledger.json', import.meta.url))));
    const result = checkDraft({ profile, type, content, ledger: sample });
    assert.equal(result.ok, true, profile + '/' + name + ': ' + JSON.stringify(result.rules.filter(rule => !rule.pass)));
    assert.deepEqual(result.sections?.filter(section => section.status !== 'answered'), [], profile + '/' + name);
    if (profile === 'generic') {
      assert.match(content, /^\| 항목 \| 이름 \| 형식 \| 필수 \| 설명 \|$/mu);
      assert.match(content, /^\| 결과 \| 조건 \| 내용 \|$/mu);
    }
  }
  using temp = testTempDir(join(tmpdir(), 'lore-profile-example-'));
  const store = {
    getProject: () => ({ id: 'palette@sample', name: 'Palette', profile: 'web-app', settings: {} }),
    getProfile: () => undefined,
    findDocs: () => [],
  } satisfies Pick<Store, 'getProject' | 'getProfile' | 'findDocs'>;
  const lore = new Lore(store as unknown as Store, temp.path, readConfig(temp.path));
  for (const [type, profile, file] of [['page', 'web-app', 'example'], ['routine', 'generic', 'routine-example']]) {
    const checklist = lore.checklist('palette@sample', type, undefined, undefined, undefined, undefined, ['example']);
    const bundle = builtinProfile(profile)!;
    assert.equal(checklist.example, bundle.files[file + '.md']);
    assert.deepEqual(checklist.example_ledger, parse(ledgerSchema, JSON.parse(bundle.files[file + '.ledger.json'])));
    assert.equal(checklist.example_warning, undefined);
  }
  const missing = lore.checklist('palette@sample', 'project', undefined, undefined, undefined, undefined, ['example']);
  assert.equal(missing.example, undefined);
  assert.equal(missing.example_ledger, undefined);
  assert.match(missing.example_warning ?? '', /예시가 없습니다/u);
});

test('프로필 예시: 카탈로그와 ERP 본문을 짝 장부로 검사', () => {
  const fixtures = [
    ['generic', 'component', 'examples/catalog-card', '동작'],
    ['winforms-erp', 'screen', 'profiles/winforms-erp/example', '제한 및 오류'],
  ] as const;
  for (const [profile, type, file, section] of fixtures) {
    const base = new URL('../../' + file, import.meta.url).href;
    const content = readFileSync(new URL(base + '.md'), 'utf8');
    const sample = parse(ledgerSchema, readJson(fileURLToPath(new URL(base + '.ledger.json'))));
    const checked = checkDraft({ profile, type, content, ledger: sample });
    assert.equal(checked.ok, true, JSON.stringify(checked.rules.filter(rule => !rule.pass)));
    assert.ok(sample.columns?.length && sample.links?.length, profile);
    assert.equal(checked.sections?.find(item => item.section === section)?.status, 'answered');
    assert.equal(checked.sections?.filter(item => item.status !== 'answered').length, type === 'screen' ? 1 : 0);
    if (type === 'screen') {
      assert.deepEqual(checked.sections?.find(item => item.status === 'partial'),
        { section: '요청 입력 탭 / 목록', status: 'partial', open_count: 1 });
    } else {
      assert.equal(sample.scope.files[0].hash,
        hash(readFileSync(new URL('../../examples/project/' + sample.scope.files[0].path, import.meta.url))));
    }
  }
});

test('범용 프로필 API 예시: 응답 근거와 오류 행의 장부가 일치', () => {
  const profile = builtinProfile('generic')!;
  const example = profile.body.doc_types.component.example!;
  const content = profile.files[example];
  const ledgerPath = new URL('../../profiles/generic/' + example.replace(/\.md$/u, '.ledger.json'), import.meta.url);
  const sample = parse(ledgerSchema, readJson(fileURLToPath(ledgerPath)));
  const check = (ledger: Ledger) => checkDraft({ profile: 'generic', type: 'component', content, ledger });
  const checked = check(sample);
  assert.equal(checked.ok, true, JSON.stringify(checked.rules.filter(rule => !rule.pass)));
  assert.ok(checked.sections?.every(section => section.status === 'answered'));
  const missing = check({ ...sample, findings: sample.findings.filter(item => item.row !== '색 이름이 비어 있음') });
  assert.equal(missing.ok, false);
  assert.match(missing.rules.find(rule => rule.rule === 'ledger')!.issues[0].reason, /색 이름이 비어 있음/u);
});

test('이미지 가드: 8 MiB·형식·Base64·실행 가능한 SVG를 거부', () => {
  const svg = (value: string) => Buffer.from(value).toString('base64');
  assert.equal(decodeImage(svg('<svg><circle r="1"/></svg>'), 'main.svg').mime, 'image/svg+xml');
  const jpeg = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT'
    + '/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB'
    + '/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6'
    + '/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==';
  assert.equal(decodeImage(jpeg, 'main.jpeg').mime, 'image/jpeg');
  assert.throws(() => decodeImage('/9j/2Q==', 'main.jpeg'), /JPEG 형식/u);
  assert.throws(() => decodeImage(svg('text'), 'main.gif'), /PNG, JPEG 또는 SVG/u);
  assert.throws(() => decodeImage(svg('text'), 'main.png'), /PNG 형식/u);
  assert.throws(() => decodeImage(svg('text'), 'main.jpg'), /JPEG 형식/u);
  assert.throws(() => decodeImage(' YQ==', 'main.svg'), /정규 Base64/u);
  assert.throws(() => decodeImage(Buffer.alloc(maxAssetBytes + 1).toString('base64'), 'main.svg'), /8 MiB/u);
  for (const illegal of ['<svg onload="alert(1)"/>', '<svg><script/></svg>', '<svg><rect fill="url(//example.invalid)"/></svg>',
    '<svg><image href="https://example.invalid/a.png"/></svg>', '<svg><rect></g></svg>', '<!DOCTYPE svg><svg/>']) {
    assert.throws(() => decodeImage(svg(illegal), 'main.svg'), /정적 도형/u);
  }
  assert.throws(() => parse(assetPutSchema, { image: 'A'.repeat(Math.ceil(maxAssetBytes / 3) * 4 + 1) }), /8 MiB/u);
});

test('SQLite 네트워크 경로 및 장치 경로 거부', () => {
  for (const path of ['\\\\server\\share', '//server/share', '\\\\?\\UNC\\server\\share']) {
    assert.throws(() => localPath(path), /네트워크 또는 장치 경로/u);
  }
});

test('리뷰 #6: localPath는 대상이 없는(dangling) UNC 심볼릭 링크와 순환 링크를 거부', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-unc-sym-'));
  const linkPath = join(temp.path, 'store.db');
  const fakeSymlinkStat = { isSymbolicLink: () => true } as ReturnType<typeof import('node:fs').lstatSync>;
  const fakeDirStat = { isSymbolicLink: () => false } as ReturnType<typeof import('node:fs').lstatSync>;
  // dangling UNC symlink at leaf (realpathSync.native would throw ENOENT)
  assert.throws(() => localPath(linkPath, {
    lstatSync: (target => String(target) === linkPath ? fakeSymlinkStat : fakeDirStat) as typeof import('node:fs').lstatSync,
    readlinkSync: (() => '\\\\server\\share\\store.db') as unknown as typeof import('node:fs').readlinkSync,
    realpathSyncNative: ((target: unknown) => {
      if (String(target) === linkPath) { const err = new Error('ENOENT') as NodeJS.ErrnoException; err.code = 'ENOENT'; throw err; }
      return String(target);
    }) as unknown as typeof import('node:fs').realpathSync.native,
  }), /네트워크 또는 장치 경로/u);
  // symlink loop rejected
  assert.throws(() => localPath(linkPath, {
    lstatSync: (target => String(target) === linkPath ? fakeSymlinkStat : fakeDirStat) as typeof import('node:fs').lstatSync,
    readlinkSync: (() => linkPath) as unknown as typeof import('node:fs').readlinkSync,
  }), /심볼릭 링크가 너무 많습니다/u);
});

test('리뷰 #14(#6): 실제 정션/심볼릭 링크·끊어진 링크·순환 링크에 대한 localPath 검증', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-real-junc-'));
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  // 1) 정상 로컬 정션/심볼릭 링크 통과
  const realDir = join(temp.path, 'real-dir');
  const localLink = join(temp.path, 'local-link');
  mkdirSync(realDir);
  symlinkSync(realDir, localLink, linkType);
  assert.equal(localPath(join(localLink, 'store.db')), join(localLink, 'store.db'));
  // 2) 대상이 삭제된(dangling) 로컬 정션/심볼릭 링크도 오류 없이 통과
  const vanished = join(temp.path, 'vanished-dir');
  const danglingLink = join(temp.path, 'dangling-link');
  mkdirSync(vanished);
  symlinkSync(vanished, danglingLink, linkType);
  rmdirSync(vanished);
  assert.equal(localPath(join(danglingLink, 'store.db')), join(danglingLink, 'store.db'));
  // 3) 실제 상호 순환 정션/심볼릭 링크(a <-> b) 거부
  const cycleA = join(temp.path, 'cycle-a');
  const cycleB = join(temp.path, 'cycle-b');
  symlinkSync(cycleB, cycleA, linkType);
  symlinkSync(cycleA, cycleB, linkType);
  assert.throws(() => localPath(join(cycleA, 'store.db')), /심볼릭 링크가 너무 많습니다/u);
});

test('가드: 충돌, 현재 버전 일치', () => {
  assert.throws(() => guardSave(input, body, [section], current, ledger, history), /base_hash/u);
  const update = { ...input, base_hash: current.hash };
  assert.doesNotThrow(() => guardSave(update, body + '(2026-11-30 변경, 이력 #2)', [section], current, ledger, history));
});

test('가드: 본문과 근거 장부의 비밀값', () => {
  assert.throws(() => guardSave(initialInput, body + '\nPassword=example-value;', [section], undefined, ledger, undefined), /비밀값/u);
  assert.throws(() => guardSave(initialInput, body, [section], undefined, { ...ledger, findings: [{
    ...finding, evidence: [{ ...finding.evidence[0], quote: 'Server=example;Database=orders' }],
  }] }, undefined), /비밀값/u);
});

test('가드: 축소는 shrink_ok로만 통과', () => {
  const long = { ...current, content: body.repeat(20) };
  const update = { ...input, base_hash: long.hash };
  const next = body + '\n이력 #2';
  assert.throws(() => guardSave(update, next, [section], long, ledger, history), /50%/u);
  assert.doesNotThrow(() => guardSave({ ...update, shrink_ok: true }, next, [section], long, ledger, history));
});

test('가드: 필수 섹션과 장부, import 예외', () => {
  assert.throws(() => guardSave(initialInput, '```md\n## 저장\n```', [section], undefined, ledger, undefined), /\[저장\].*필수 섹션 제목/u);
  assert.throws(() => guardSave(initialInput, '<!--\n## 저장\n-->', [section], undefined, ledger, undefined), /\[저장\].*필수 섹션 제목/u);
  assert.throws(() => guardSave(initialInput, body, [section], undefined, null, undefined), /\[장부\]/u);
  assert.doesNotThrow(() => guardSave(initialInput, body, [section], undefined, null, undefined, true));
});

test('가드: 문서만 갱신할 수 있고 작업 이력을 연결하면 같은 연번을 표시해야 함', () => {
  const update = { ...input, base_hash: current.hash };
  assert.doesNotThrow(() => guardSave(update, body, [section], current, ledger, undefined));
  assert.throws(() => guardSave(update, body + '이력 #21', [section], current, ledger, history), /이력 #2/u);
});

test('가드: observed 근거, 부정 결론 searched', () => {
  const withFinding = (item: Finding) => guardSave(initialInput, body, [section], undefined, { ...ledger, findings: [item] }, undefined);
  assert.throws(() => withFinding({ ...finding, evidence: [] }), /수량 0.*ref와 where/u);
  assert.throws(() => withFinding({ ...finding, evidence: [{ ...finding.evidence[0], where: '' }] }), /ref와 where/u);
  assert.throws(() => withFinding({ ...finding, negative: true }), /searched/u);
  assert.doesNotThrow(() => withFinding({ ...finding, negative: true, searched: '저장 분기 전체' }));
});

test('가드: 추정·미확인·실행 확인 필요 표기의 양방향 일치', () => {
  const variants = [
    [{ ...finding, kind: 'inferred', reason: '조건 분기를 관찰했다' }, '(추정)'],
    [{ ...finding, kind: 'unknown', open: '호출부에서 검사한다' }, '(확인 필요)'],
    [{ ...finding, kind: 'needs_runtime', open: '실제 화면에서 확인한다' }, '(실행 확인 필요)'],
  ] as const;
  for (const [item, label] of variants) {
    const next = { ...ledger, findings: [item] };
    const markedRowBody = body.replace('거부한다.', `거부한다. ${label}`);
    assert.throws(() => guardSave(initialInput, body, [section], undefined, next, undefined), /본문에 .*표기 없음.*F1/u);
    assert.throws(() => guardSave(initialInput, body + label, [section], undefined, ledger, undefined), /장부에 .*결론 없음/u);
    assert.doesNotThrow(() => guardSave(initialInput, markedRowBody, [section], undefined, next, undefined));
  }
});

test('가드: 표 행의 결론과 실행 근거', () => {
  assert.throws(() => guardSave(initialInput, body + '| 기간이 지남 | 거부한다 |\n', [section], undefined, ledger, undefined),
    /기간이 지남.*장부에 row/u);
  assert.throws(() => guardSave(initialInput, body.replace('막히는 경우', '조건'), [section], undefined, ledger, undefined),
    /필수 표 '막히는 경우'가 없습니다/u);
  assert.throws(() => guardSave(initialInput, body + '\n(실행 확인)', [section], undefined, ledger, undefined), /runtime 근거/u);
  const runtime = { ...finding, evidence: [...finding.evidence, { type: 'runtime', ref: 'OrderForm', where: '저장 확인' }] };
  assert.doesNotThrow(() => guardSave(initialInput, body + '\n(실행 확인)', [section], undefined, { ...ledger, findings: [runtime] }, undefined));
});

test('가드: 실행 요청·부정 문구는 통과하고 실제 완료 주장에는 runtime 근거가 필요', () => {
  const open: Finding = { ...finding, kind: 'needs_runtime', open: '화면에서 다시 저장합니다.', evidence: [] };
  const check = (claim: string, content: string, evidence: Finding['evidence'] = []) => guardSave(initialInput,
    body.replace('거부한다.', content + ' (실행 확인 필요).'), [section], undefined,
    { ...ledger, findings: [{ ...open, claim, evidence }] }, undefined);
  for (const claim of ['실행으로 확인해야 한다', '실제 실행으로 확인하지 않았습니다', '실행하여 확인할 예정입니다',
    '실행 확인 완료가 필요합니다', '실행으로 확인 완료하지 않았습니다']) {
    assert.doesNotThrow(() => check(claim, claim));
  }
  for (const completed of ['실행으로 확인했다', '실행하여 확인했습니다', '실행으로 확인함', '실행 확인 완료', '실행 확인을 완료했습니다']) {
    assert.throws(() => check(completed, '저장 메시지는 미확인입니다'), new RegExp(`F1.+${completed}.+runtime`, 'u'));
    assert.throws(() => check('저장 메시지는 미확인입니다', completed), new RegExp(`\\[저장\\] 7행.+${completed}.+runtime`, 'u'));
    assert.doesNotThrow(() => check(completed, completed, [{ type: 'runtime', ref: 'OrderForm', where: '저장 확인' }]));
  }
  assert.throws(() => guardSave(initialInput, body.replace('주문\n', '주문: 실행으로 확인했습니다.\n'),
    [section], undefined, ledger, undefined), /1행.+실행으로 확인했습니다.+runtime/u);
});

test('부분 장부 병합: 선택 섹션만 교체하고 공유 근거의 결론별 해시 및 resolved_not_read 반영', () => {
  const old = {
    ...ledger,
    scope: { ...scope, inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('전') }], not_read: ['공통 팝업 내부', '외부 API'] },
    findings: [finding, { ...finding, id: 'F2', section: '조회' }],
  };
  const merged = mergeLedger(old, {
    sections: ['저장'],
    scope: {
      ...scope,
      inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('후') }, { name: 'OrderForm', hash: hash('새') }],
      not_read: ['추가 미확인'],
      resolved_not_read: ['공통 팝업 내부'],
    },
    findings: [{ ...finding, id: 'F3' }], checklist: [],
  });
  assert.deepEqual(merged.findings.map(item => item.id), ['F2', 'F3']);
  assert.equal(merged.findings[0].evidence[0].hash, hash('전'));
  assert.equal(merged.findings[1].evidence[0].hash, hash('후'));
  assert.equal(merged.scope.inputs[0].hash, hash('후'));
  assert.equal(merged.scope.inputs[1].hash, hash('새'));
  assert.deepEqual(merged.scope.not_read, ['외부 API', '추가 미확인']);
  assert.deepEqual(merged.checklist, []);
  assert.throws(() => mergeLedger(old, { sections: ['조회'], findings: [finding], checklist: [] }), /ledger_patch\.sections/u);
});

test('상태 계산: 완료·부분·미완·근거없음과 미확인 건수', () => {
  assert.equal(state([section], ledger).completeness, '완료');
  assert.equal(state([section, { ...section, title: '조회' }], ledger).completeness, '부분');
  const open = { ...finding, id: 'F2', kind: 'unknown' as const, open: '화면에서 확인' };
  const incomplete = { ...ledger, findings: [open], checklist: [{ ...ledger.checklist[0], open: ['F2'] }] };
  const { section_issues, ...unresolved } = state([section], incomplete);
  assert.deepEqual(unresolved, {
    completeness: '미완', open_count: 1, sections: [{ section: '저장', status: 'unresolved', open_count: 1 }],
  });
  assert.equal(section_issues[0].section, '저장');
  assert.match(section_issues[0].reason, /server_error.*미확인 결론: 1건/u);
  assert.equal(state([section], null).completeness, '근거없음');
});

test('재사용: 파일과 입력 해시가 모두 같을 때만 가능', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-ledger-'));
  const file = 'OrderForm.cs';
  writeFileSync(join(temp.path, file), '파일 바이트\r\n');
  const sample = { ...ledger,
    scope: { ...scope, files: [{ path: file, hash: hash('파일 바이트\r\n') }],
      inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('분기\n') }] },
    findings: [{ ...finding, evidence: [...finding.evidence, { type: 'tool', ref: file, where: '저장 이벤트' }] }],
  };
  const reuse = (content: string) => ledgerReuse(sample, temp.path, [file], [{ name: 'usp_ORDER_SAVE', content }]).findings[0].reusable;
  assert.equal(reuse('분기  \r\n'), true);
  assert.equal(reuse('변경\n'), false);
  writeFileSync(join(temp.path, file), '변경');
  assert.equal(reuse('분기\n'), false);
});

test('프로젝트 확인: 표식 우선, 최장 폴더맵, 없으면 후보', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-project-'));
  const nested = join(temp.path, 'orders');
  const different = join(temp.path, 'orders-other');
  mkdirSync(join(nested, 'ui'), { recursive: true });
  mkdirSync(different);
  const projects = ['shop', 'orders'].map(id => ({ id, name: id, profile: 'generic', settings: {} }));
  const config = { store: 'sqlite' as const, folders: [{ folder: temp.path, project: 'shop' }, { folder: nested, project: 'orders' }] };
  assert.equal(resolveProject(join(nested, 'ui'), config, projects).project.id, 'orders');
  assert.equal(resolveProject(different, config, projects).project.id, 'shop');
  assert.throws(() => resolveProject(different, { ...config, folders: [] }, projects), /후보: shop, orders/u);
  writeFileSync(join(temp.path, '.lore.json'), JSON.stringify({ project: 'shop', key_rules: [{ type: 'component', file: 'src/{key}.ts' }] }));
  const marked = resolveProject(join(nested, 'ui'), config, projects);
  assert.equal(marked.project.id, 'shop');
  assert.equal(marked.key_rules?.[0].file, 'src/{key}.ts');
});

test('파일 키: Designer 접미사·명시한 모듈과 모듈 없는 규칙', () => {
  const key_rules = [{ type: 'screen', file: '**/{key}.cs' }, { type: 'screen', file: '{module}/ui/{key}.Designer.cs' }];
  assert.deepEqual(resolveKey('orders/ui/OrderForm.Designer.cs', key_rules),
    { type: 'screen', key: 'OrderForm', module: 'orders', module_source: 'rule' });
  assert.deepEqual(resolveKey('OrderForm.cs', key_rules), { type: 'screen', key: 'OrderForm', module: '_', module_source: 'none' });
  assert.throws(() => resolveKey('OrderForm.sql', key_rules), /후보: 없음/u);
  assert.equal(resolveKey('Order.Form.ts', [{ type: 'component', file: '**/{key}.*' }]).key, 'Order.Form');
  assert.equal(resolveKey('ignored/Order.Form.ts', [{ type: 'component', file: '**/{key}.*' }]).module, '_');
  assert.throws(() => resolveKey('one/two/OrderForm.ts', [{ type: 'component', file: '{module}/{module}/{key}.ts' }]), /후보: 없음/u);
});

test('WinForms 프로필: 업무 질문·단일 화면 양식·두 탭 예시·모듈·차단 표', () => {
  const profile = loadProfile(fileURLToPath(new URL('../../profiles/winforms-erp/', import.meta.url)));
  const type = profile.body.doc_types.screen;
  assert.deepEqual(type.sections.map(item => item.title),
    ['개요', '기능', '목록', '입력 규칙', '조회 조건', '조회 제외 조건', '저장 항목', '제한 및 오류', '데이터 흐름', '개발 참고', '변경 이력']);
  assert.equal(type.sections.find(item => item.title === '제한 및 오류')?.row_evidence, '상황');
  assert.equal(profile.body.concept_map?.entry, 'form');
  assert.equal(Object.keys(profile.body.concept_map ?? {}).length, 8);
  assert.equal(resolveKey('Programs/DesktopApp.Shipping/OrderForm.Designer.cs', profile.body.key_rules).module, 'Shipping');
  assert.throws(() => resolveKey('Programs/DesktopApp.Shipping/OrderRules.cs', profile.body.key_rules), /후보: 없음/u);
  const template = profile.files['templates/screen.md'];
  const check = (content: string) => checkDraft({ profile: 'winforms-erp', type: 'screen', content });
  assert.equal(check(template).ok, true);
  assert.match(template, /## 개요[\s\S]*\*\*주의 사항\*\*[\s\S]*데이터:[\s\S]*### 화면 구성[\s\S]*### 기능[\s\S]*### 목록[\s\S]*#### 입력 항목:[\s\S]*### 입력 규칙/u);
  assert.equal(check(template.replace('## 조회 조건', '## 조회 없음')).ok, false);
  assert.equal(checkDraft({ profile: 'winforms-erp', type: 'screen', content: template,
    ledger: { scope, findings: [], checklist: [] } }).ok, true);
  const tabs = docTemplate(profile, type, ['목록 탭', '입력 탭'], true);
  assert.equal(checkDraft({ profile: 'winforms-erp', type: 'screen', content: tabs,
    ledger: { scope, findings: [], checklist: [] } }).ok, true);
  const example = profile.files['example.md'];
  assert.match(example, /## 요청 목록 탭\n\n<!-- docs_asset_put/u);
  assert.match(example, /## 요청 입력 탭\n\n<!-- docs_asset_put/u);
  assert.doesNotMatch(example, /OrderForm\.assets\//u);
  assert.deepEqual([...example.matchAll(/^## (.+)$/gmu)].map(match => match[1]),
    ['개요', '요청 목록 탭', '요청 입력 탭', '조회 조건', '조회 제외 조건', '저장 항목', '제한 및 오류', '데이터 흐름', '개발 참고', '변경 이력']);
  assert.equal((example.match(/^### 공통 도구 모음$/gmu) ?? []).length, 1);
  assert.match(example, /\| 상황 \| 메시지 \| 막는 곳 \| 이유 \|/u);
  assert.match(example, /^#### 입력 항목: 요청 기본정보$/mu);
  assert.match(example, /^#### 요청 품목$[\s\S]*^#### 수량 합계$[\s\S]*^### 입력 규칙$[\s\S]*붙여넣을 수 있습니다/mu);
  assert.match(example, /## 제한 및 오류[\s\S]*\*\*주의 사항\*\*[\s\S]*루틴에서는 요청일을 검사하지 않습니다[\s\S]*\| 상황 \|/u);
  assert.match(example, /"확정된 요청은 수정할 수 없습니다\." \| 루틴 \|/u);
  assert.match(profile.files['guide.md'], /shortcuts[\s\S]*one sentence per cell/u);
  assert.match(example, /"출고 수량을 입력하세요\. \/ 수량은 0보다 커야 합니다\."/u);
  assert.match(example, /줄바꿈을 유지합니다 \(실행 확인 필요\)\./u);
  assert.match(example, /## 개발 참고[\s\S]*\n- [^\n]*트랜잭션/u);
  assert.doesNotMatch(example.slice(0, example.indexOf('## 개발 참고')), /트랜잭션|XML|저장 로그/u);
  const fields = example.split('\n').flatMap(line => {
    const match = /^\| [^|]+ \| (`[A-Z_]+`) \| ([^|]+) \| ([^|]+) \|/u.exec(line);
    return match ? [match] : [];
  });
  assert.equal(fields.length, 12);
  for (const [, , entry, required] of fields) {
    assert.match(entry.trim(), /^(가능|불가|자동|팝업)$/u);
    assert.match(required.trim(), /^(예|아니요)$/u);
  }
  const checked = check(example);
  assert.equal(checked.ok, true);
  for (const rule of ['view_content', 'cell_sentences', 'local_links']) assert.equal(checked.rules.find(item => item.rule === rule)?.pass, true);
  assert.equal(check(example.replace('#입력-규칙', '#없는-제목')).rules.find(item => item.rule === 'local_links')?.pass, false);
  const ledgerFor = (rows: string[]): Ledger => ({ scope, checklist: [], findings: [{
    id: 'M1', section: '요청 입력 탭 / 목록', claim: '다시 열어도 전달 메모의 줄바꿈을 유지합니다.',
    kind: 'needs_runtime', open: '여러 줄 메모를 저장하고 다시 엽니다.', evidence: [],
  }, ...rows.map((row, index): Finding => ({
    id: 'S' + index, section: '제한 및 오류', row, claim: row + ' 조건은 저장을 막습니다.', kind: 'observed',
    evidence: [{ type: 'server_error', ref: 'usp_SHIP_REQUEST_SAVE', where: '수량과 상태 검사' }],
  }))] });
  const checkRows = (rows: string[]) => checkDraft({ profile: 'winforms-erp', type: 'screen', content: example, ledger: ledgerFor(rows) });
  const blockingRows = ['요청일이 비어 있음', '품목을 선택하지 않음', '수량이 0 이하', '이미 확정된 요청'];
  assert.equal(checkRows(blockingRows).ok, true);
  assert.match(checkRows(blockingRows.slice(0, -1)).rules.find(rule => rule.rule === 'ledger')!.issues[0].reason, /이미 확정된 요청/u);
  const misplaced = checkDraft({ profile: 'winforms-erp', type: 'screen',
    content: example.replace('| 상황 |', '| 다른 열 |'), ledger: ledgerFor([]) });
  assert.match(misplaced.rules.find(rule => rule.rule === 'ledger')!.issues[0].reason, /필수 표 '상황'/u);
});

test('WinForms 프로필: 루틴 이름 키·양식 순서·오류 행 근거', () => {
  const profile = builtinProfile('winforms-erp')!;
  const type = profile.body.doc_types.routine;
  const key = 'usp_SHIP_REQUEST_SAVE';
  assert.deepEqual(resolveKey('database/Shipping/' + key + '.sql', profile.body.key_rules),
    { type: 'routine', key, module: 'Shipping', module_source: 'rule' });
  assert.deepEqual(resolveKey(key + '.sql', profile.body.key_rules), { type: 'routine', key, module: '_', module_source: 'none' });
  assert.deepEqual(type.sections.map(item => item.title), ['개요', '분기', '검사와 오류', '쓰기 대상', '변경 이력']);
  assert.equal(type.sections.find(item => item.title === '검사와 오류')?.row_evidence, '상황');
  const empty: Ledger = { scope, findings: [], checklist: [] };
  const check = (content: string, ledger: Ledger) => checkDraft({ profile: 'winforms-erp', type: 'routine', content, ledger });
  const template = profile.files['templates/routine.md'];
  assert.equal(check(template, empty).ok, true);
  assert.equal(check(template.replace('## 쓰기 대상', '## 다른 제목'), empty).ok, false);
  const example = profile.files[type.example!];
  const missing = check(example, empty);
  assert.equal(missing.ok, false);
  assert.match(missing.rules.find(rule => rule.rule === 'ledger')!.issues[0].reason, /이미 확정된 요청/u);
  const findings: Finding[] = [{ id: 'R1', section: '검사와 오류', row: '이미 확정된 요청', claim: '확정된 요청은 수정할 수 없습니다.',
    kind: 'observed', evidence: [{ type: 'server_error', ref: key, where: 'Save / confirmed request rejection' }] }];
  assert.equal(check(example, { ...empty, findings }).ok, true);
});

test('리뷰 #1: 부분 장부 병합 후 공유 근거 해시 변경 및 복원 시 재사용 판정', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-merge-reuse-'));
  const old = {
    ...ledger,
    scope: { ...scope, inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('H1') }] },
    findings: [
      { ...finding, id: 'F1', section: '저장' },
      { ...finding, id: 'F2', section: '조회', row: undefined },
    ],
  };
  const merged = mergeLedger(old, {
    sections: ['저장'],
    scope: { ...scope, inputs: [{ name: 'usp_ORDER_SAVE', hash: hash('H2') }] },
    findings: [{ ...finding, id: 'F3', section: '저장' }],
    checklist: [],
  });
  // 패치 직후 H2: 새 결론 F3는 재사용 가능, 미수정 F2는 재사용 불가
  const atH2 = ledgerReuse(merged, temp.path, [], [{ name: 'usp_ORDER_SAVE', content: 'H2' }]);
  assert.equal(atH2.findings.find(item => item.id === 'F3')?.reusable, true);
  assert.equal(atH2.findings.find(item => item.id === 'F2')?.reusable, false);
  // H1으로 되돌아가면: H2 기준 F3는 재사용 불가, H1 기준 F2는 재사용 가능
  const atH1 = ledgerReuse(merged, temp.path, [], [{ name: 'usp_ORDER_SAVE', content: 'H1' }]);
  assert.equal(atH1.findings.find(item => item.id === 'F3')?.reusable, false);
  assert.equal(atH1.findings.find(item => item.id === 'F2')?.reusable, true);
  // 제3의 해시 H3: 둘 다 재사용 불가
  const atH3 = ledgerReuse(merged, temp.path, [], [{ name: 'usp_ORDER_SAVE', content: 'H3' }]);
  assert.equal(atH3.findings.find(item => item.id === 'F3')?.reusable, false);
  assert.equal(atH3.findings.find(item => item.id === 'F2')?.reusable, false);
});

test('리뷰 #2: 마크다운 파싱 및 비프로필 섹션·인라인 코드·구분선·GFM 표 가드 우회 차단', () => {
  const initInput = { ...input, initial: true };
  // 1) 서문·비프로필 섹션 표기 거부
  assert.throws(() => guardSave(initInput, '# OrderForm 주문\n\n(확인 필요) 서문 미확인\n\n## 저장\n\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 수량 0 | 거부한다. |\n',
    [section], undefined, ledger, undefined), /\(확인 필요\)/u);
  assert.throws(() => guardSave(initInput, body + '\n## 비고\n\n(추정) 근거 없는 추정\n',
    [section], undefined, ledger, undefined), /비고.*\(추정\)/u);
  // 2) 백틱 인라인 코드 스팬 ```참고``` 및 인라인 `<!--` 오판 차단
  const backtickBypass = '# OrderForm 주문\n\n## 저장\n\n| 막히는 경우 | 결과 |\n| --- | --- |\n\n```참고```\n(추정) 근거 없는 내용\n| 막히는 경우 | 결과 |\n| -- | -- |\n| 임의 행 | 거부 |\n';
  assert.throws(() => guardSave(initInput, backtickBypass, [section], undefined, ledger, undefined), /\(추정\)/u);
  const inlineCommentBypass = body + '\n설명 `<!--` 이후 (추정) 숨긴 내용\n';
  assert.throws(() => guardSave(initInput, inlineCommentBypass, [section], undefined, ledger, undefined), /\(추정\)/u);
  // 3) 문단 아래 --- 로 섹션 조기 종료 불가 및 중첩 필수 섹션 레벨 불일치 거부
  const hrBypass = '# OrderForm 주문\n\n## 저장\n\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 수량 0 | 거부한다. |\n\n문단\n---\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 누락 행 | 거부 |\n';
  assert.throws(() => guardSave(initInput, hrBypass, [section], undefined, ledger, undefined), /누락 행/u);
  const nestedSections: Section[] = [
    { title: '조회', question: '무엇을 읽는가', needs: ['server_error'] },
    section,
  ];
  const nestedDoc = '# OrderForm 주문\n\n## 조회\n조회 본문\n\n### 저장\n\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 수량 0 | 거부한다. |\n';
  assert.throws(() => guardSave(initInput, nestedDoc, nestedSections, undefined,
    { ...ledger, findings: [finding, { ...finding, id: 'F2', section: '조회', row: undefined }] }, undefined), /제목 수준/iu);
  // 4) GFM 1~2칸 표 구분선 인식
  const shortDivider = '# OrderForm 주문\n\n## 저장\n\n| 막히는 경우 | 결과 |\n| - | -- |\n| 수량 0 | 거부한다. |\n| 미등록 행 | 거부 |\n';
  assert.throws(() => guardSave(initInput, shortDivider, [section], undefined, ledger, undefined), /미등록 행/u);
});

test('리뷰 #2 재검토: 닫히지 않은 HTML 주석·펜스와 목록 내부 들여쓴 펜스 가드 우회 차단', () => {
  const initInput = { ...input, initial: true };
  // 1) 줄 중간의 닫히지 않은 <!-- 뒤 문서 전체 숨김 우회 차단
  const unclosedInlineComment = body + '\n참고 <!-- 메모\n(추정) 숨긴 추정\n| 막히는 경우 | 결과 |\n| --- | --- |\n| 미등록 행 | 거부 |\n';
  assert.throws(() => guardSave(initInput, unclosedInlineComment, [section], undefined, ledger, undefined),
    /닫히지 않은 HTML 주석|\(추정\)|미등록 행/u);
  // 2) 줄 중간 <!-- 가 빈 줄을 넘어 뒤쪽 --> 와 닫히는 오판 차단
  const crossParagraphComment = body + '\n참고 <!-- 메모\n\n(추정) 문단 밖 추정\n\n-->\n';
  assert.throws(() => guardSave(initInput, crossParagraphComment, [section], undefined, ledger, undefined),
    /닫히지 않은 HTML 주석|\(추정\)/u);
  // 3) 문서 끝까지 닫히지 않은 코드 펜스 거부
  const unclosedFence = body + '\n```md\n(추정) 닫히지 않은 펜스\n';
  assert.throws(() => guardSave(initInput, unclosedFence, [section], undefined, ledger, undefined),
    /닫히지 않은 코드 블록|\(추정\)/u);
  // 4) 목록 항목 안의 들여쓴 펜스는 숨기지 않고 본문으로 검사
  const listIndentedFenceClosed = body + '\n- 참고\n  ```md\n  (추정) 목록 안 들여쓴 펜스\n  ```\n';
  assert.throws(() => guardSave(initInput, listIndentedFenceClosed, [section], undefined, ledger, undefined), /\(추정\)/u);
  const listIndentedFenceBreakout = body + '\n- 참고\n  ```md\n  코드\n\n(추정) 목록 종료 후 본문\n```\n';
  assert.throws(() => guardSave(initInput, listIndentedFenceBreakout, [section], undefined, ledger, undefined),
    /닫히지 않은 코드 블록|\(추정\)/u);
});

test('리뷰 #3: 비밀값 가드의 밑줄 변수명·JSON 이스케이프·순서 무관 연결 문자열 탐지', () => {
  assert.throws(() => guardSecrets('db_password = "super_secret_123"', null), /secret|credential|비밀값/iu);
  assert.throws(() => guardSecrets('client_secret=my_real_secret_value', null), /secret|credential|비밀값/iu);
  assert.throws(() => guardSecrets('OPENAI_API_KEY=my_real_key_12345', null), /secret|credential|비밀값/iu);
  assert.throws(() => guardSecrets('jwt_secret: real_token_value', null), /secret|credential|비밀값/iu);
  assert.throws(() => guardSecrets('정상 본문', [{ quote: '{"password": "super_secret_123"}' }]), /secret|credential|비밀값/iu);
  assert.throws(() => guardSecrets('Uid=sa;Database=ERP;Server=10.0.0.5', null), /secret|credential|비밀값/iu);
});

test('리뷰 #3 재검토: camelCase 식별자 접두어 차단 및 SQL 파라미터(@P_PWD) 허용', () => {
  assert.throws(() => guardSecrets('dbPassword = "abc123"', null), /비밀값/u);
  assert.throws(() => guardSecrets('clientSecret=my_real_secret_value', null), /비밀값/u);
  assert.throws(() => guardSecrets('정상 본문', [{ quote: '{"dbPassword": "abc123"}' }]), /비밀값/u);
  assert.throws(() => guardSecrets('dbPassword = "@SuperSecret1"', null), /비밀값/u);
  // SQL 파라미터(@P_PWD)는 본문과 장부 인용 모두 허용
  assert.doesNotThrow(() => guardSecrets('WHERE USER_PWD = @P_PWD AND USE_YN = \'Y\'', null));
  assert.doesNotThrow(() => guardSave(initialInput, body + '\n```sql\nWHERE USER_PWD = @P_PWD\n```\n', [section], undefined, {
    ...ledger,
    findings: [{
      ...finding,
      evidence: [{ ...finding.evidence[0], quote: 'WHERE USER_PWD = @P_PWD' }],
    }],
  }, undefined));
});

test('리뷰 #4: 근거 없는 부정 결론(설계서 F3) 허용, row_evidence 행 표기·결론 일치 및 also 표기 검증', () => {
  const initInput = { ...input, initial: true };
  // 설계서 8장 F3: evidence 없는 observed negative 결론 허용
  const negFinding: Finding = {
    id: 'F3', section: '저장', claim: '입고 이력 검사는 저장 루틴에 없다',
    kind: 'observed', negative: true, searched: 'usp_ORDER_SAVE 전체 본문', evidence: [],
  };
  assert.doesNotThrow(() => guardSave(initInput, body, [section], undefined,
    { ...ledger, findings: [finding, negFinding] }, undefined));
  // row_evidence 표에서 행 본문에 표기 없이 unknown 결론만 연결하면 거부
  const rowBodyWithExtra = body + '| 재고 부족 | 거부한다. |\n\n다른 문장 (확인 필요)\n';
  const rowUnknownLedger: Ledger = {
    ...ledger,
    findings: [
      finding,
      { id: 'F2', section: '저장', row: '재고 부족', claim: '재고 부족 처리 미확인', kind: 'unknown', open: '저장 루틴 확인', evidence: [] },
    ],
  };
  assert.throws(() => guardSave(initInput, rowBodyWithExtra, [section], undefined, rowUnknownLedger, undefined), /재고 부족/u);
  // 행 본문에 표기를 넣으면 통과
  const rowBodyMarked = body + '| 재고 부족 | 거부한다. (확인 필요) |\n';
  assert.doesNotThrow(() => guardSave(initInput, rowBodyMarked, [section], undefined, rowUnknownLedger, undefined));
  // 행에 (확인 필요)만 적고 해당 행 결론을 생략하면 거부 (다른 unknown 결론이 섹션에 있어도 거부)
  const otherUnknownLedger: Ledger = {
    ...ledger,
    findings: [
      finding,
      { id: 'F9', section: '저장', claim: '기타 미확인', kind: 'unknown', open: '확인 필요', evidence: [] },
    ],
  };
  assert.throws(() => guardSave(initInput, rowBodyMarked, [section], undefined, otherUnknownLedger, undefined), /재고 부족/u);
  // also: needs_runtime 양방향 표기 일치
  const alsoFinding: Finding = {
    id: 'F4', section: '저장', claim: '제한 수정 중 붙여넣기 가능',
    kind: 'inferred', also: 'needs_runtime',
    evidence: [{ type: 'server_error', ref: 'OrderForm.cs', where: '붙여넣기 핸들러' }],
    reason: '편집 모드 검사가 보이지 않음', open: '실제 화면에서 시험',
  };
  assert.throws(() => guardSave(initInput, body + '\n(추정) 붙여넣기', [section], undefined,
    { ...ledger, findings: [finding, alsoFinding] }, undefined), /\(실행 확인 필요\)/u);
  assert.doesNotThrow(() => guardSave(initInput, body + '\n(추정) (실행 확인 필요) 붙여넣기', [section], undefined,
    { ...ledger, findings: [finding, alsoFinding] }, undefined));
});

test('리뷰 #5: 빈 문자열 LORE_HOME 거부', () => {
  assert.throws(() => loreHome({ LORE_HOME: '' }), /LORE_HOME/u);
  assert.throws(() => loreHome({ LORE_HOME: '   ' }), /LORE_HOME/u);
});

test('리뷰 #8: 프로젝트 ID·Windows 경로 대소문자 무시, 동률 폴더맵 충돌, 복수 {key} 규칙', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-case-'));
  const nested = join(temp.path, 'Orders');
  mkdirSync(join(nested, 'UI'), { recursive: true });
  const projects = [{ id: 'Shop', name: 'Shop', profile: 'generic', settings: {} },
    { id: 'Orders', name: 'Orders', profile: 'generic', settings: {} }];
  // .lore.json의 프로젝트 ID 대소문자 차이 허용
  writeFileSync(join(nested, '.lore.json'), JSON.stringify({ project: 'shop' }));
  assert.equal(resolveProject(join(nested, 'UI'), { store: 'sqlite', folders: [] }, projects).project.id, 'Shop');
  // 폴더맵 프로젝트 ID 대소문자 차이 및 동률 충돌
  const altDir = join(temp.path, 'MixCase');
  mkdirSync(altDir);
  assert.equal(resolveProject(altDir, { store: 'sqlite', folders: [{ folder: altDir.replace(/\\/gu, '/'), project: 'orders' }] }, projects).project.id, 'Orders');
  if (process.platform === 'win32') {
    assert.equal(resolveProject(altDir.toLowerCase(), { store: 'sqlite', folders: [{ folder: altDir.toUpperCase(), project: 'orders' }] }, projects).project.id, 'Orders');
    assert.deepEqual(resolveKey('src/orderform/OrderForm.cs', [{ type: 'screen', file: '{module}/{key}/{key}.cs' }]),
      { type: 'screen', key: 'OrderForm', module: 'src', module_source: 'rule' });
  }
  assert.throws(() => resolveProject(altDir, {
    store: 'sqlite',
    folders: [{ folder: altDir, project: 'Shop' }, { folder: altDir, project: 'Orders' }],
  }, projects), /Shop.*Orders|Orders.*Shop/u);
});

test('리뷰 #9: checklist.open 정합성 검증 및 tool/human/부정 결론의 answered 도달', () => {
  const initInput = { ...input, initial: true };
  // 존재하지 않는 ID, 이미 해결된 ID, 다른 섹션 ID 모두 거부
  assert.throws(() => guardSave(initInput, body, [section], undefined,
    { ...ledger, checklist: [{ section: '저장', status: 'partial', open: ['MISSING'] }] }, undefined), /MISSING/u);
  assert.throws(() => guardSave(initInput, body, [section], undefined,
    { ...ledger, checklist: [{ section: '저장', status: 'partial', open: ['F1'] }] }, undefined), /F1/u);
  const twoSections: Section[] = [section, { title: '조회', question: '무엇을 읽는가', needs: ['server_error'] }];
  const twoBody = body + '\n## 조회\n조회 내용 (확인 필요)\n';
  const crossLedger: Ledger = {
    scope,
    findings: [
      finding,
      { id: 'F2', section: '조회', claim: '조회 미확인', kind: 'unknown', open: '확인', evidence: [] },
    ],
    checklist: [{ section: '저장', status: 'partial', open: ['F2'] }],
  };
  assert.throws(() => guardSave(initInput, twoBody, twoSections, undefined, crossLedger, undefined), /F2/u);

  // 부정·tool·human 결론은 대상 need를 명시하지 않으면 다른 need를 충족하지 못하며, 부정 결론만으로는 answered 불가
  const multiNeed: Section = { title: '개발 참고', question: '설정·리소스', needs: ['config', 'resource'] };
  const toolWithoutNeeds: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'T1', section: '개발 참고', claim: 'DLL 분석 결과', kind: 'observed',
      evidence: [{ type: 'tool', ref: 'Lib.dll', where: 'ExportTable' }] }],
  };
  assert.equal(state([multiNeed], toolWithoutNeeds).sections[0].status, 'partial');
  const humanWithoutNeeds: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'H1', section: '개발 참고', claim: '담당자 확인 결과', kind: 'observed',
      evidence: [{ type: 'human', ref: '담당자', where: '답변' }] }],
  };
  assert.equal(state([multiNeed], humanWithoutNeeds).sections[0].status, 'partial');
  const negWithoutNeeds: Ledger = {
    scope, checklist: [],
    findings: [
      { id: 'C1', section: '개발 참고', claim: '설정 확인', kind: 'observed',
        evidence: [{ type: 'config', ref: 'app.config', where: 'appSettings' }] },
      { id: 'N1', section: '개발 참고', claim: '리소스 없음', kind: 'observed', negative: true, searched: '프로젝트 전체 .resx', evidence: [] },
    ],
  };
  assert.equal(state([multiNeed], negWithoutNeeds).sections[0].status, 'partial');
  // 근거 없는 부정 결론만으로는 answered 불가, 근거와 범위가 있으면 가능
  const negOnlyLedger: Ledger = {
    scope, checklist: [],
    findings: [
      { id: 'N1', section: '개발 참고', claim: '해당 없음', kind: 'observed', negative: true, searched: '프로젝트 전체',
        satisfies: ['config', 'resource'], evidence: [] },
    ],
  };
  const negOnlyState = state([multiNeed], negOnlyLedger);
  assert.equal(negOnlyState.sections[0].status, 'partial');
  assert.equal(negOnlyState.completeness, '부분');
  assert.equal(state([multiNeed], { ...negOnlyLedger, findings: negOnlyLedger.findings.map(item => ({
    ...item, evidence: [{ type: 'human', ref: 'Owner', where: '확인된 답변' }],
  })) }).sections[0].status, 'answered');
  // tool·human은 satisfies로 명시한 need만 충족한다
  const toolOneNeed: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'T1', section: '개발 참고', claim: 'DLL 설정 확인', kind: 'observed',
      satisfies: ['config'], evidence: [{ type: 'tool', ref: 'Lib.dll', where: 'ExportTable' }] }],
  };
  assert.equal(state([multiNeed], toolOneNeed).sections[0].status, 'partial');
  const toolAllNeeds: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'T1', section: '개발 참고', claim: 'DLL 분석 결과', kind: 'observed',
      satisfies: ['config', 'resource'], evidence: [{ type: 'tool', ref: 'Lib.dll', where: 'ExportTable' }] }],
  };
  assert.equal(state([multiNeed], toolAllNeeds).sections[0].status, 'answered');
  const humanAllNeeds: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'H1', section: '개발 참고', claim: '담당자 확인 결과', kind: 'observed',
      satisfies: ['config', 'resource'], evidence: [{ type: 'human', ref: '담당자', where: '답변' }] }],
  };
  assert.equal(state([multiNeed], humanAllNeeds).sections[0].status, 'answered');
  // 긍정 결론 + 대상 need를 명시한 부정 결론 조합은 answered 도달
  const posPlusNegNamed: Ledger = {
    scope, checklist: [],
    findings: [
      { id: 'C1', section: '개발 참고', claim: '설정 확인', kind: 'observed',
        evidence: [{ type: 'config', ref: 'app.config', where: 'appSettings' }] },
      { id: 'N1', section: '개발 참고', claim: '리소스 없음', kind: 'observed', negative: true,
        searched: '프로젝트 전체 .resx', satisfies: ['resource'], evidence: [] },
    ],
  };
  assert.equal(state([multiNeed], posPlusNegNamed).sections[0].status, 'answered');
  // guardSave는 잘못된 satisfies 대상 또는 일반 결론의 satisfies를 거부
  assert.throws(() => guardSave(initInput, body, [section], undefined, {
    ...ledger, findings: [{ ...finding, satisfies: ['server_error'] }],
  }, undefined), /satisfies/u);
  assert.throws(() => guardSave(initInput, body, [section], undefined, {
    ...ledger, findings: [{ ...finding, negative: true, searched: '전체', satisfies: ['unknown_need'] }],
  }, undefined), /unknown_need/u);
  // 단순 누락(config만 있고 resource 없음)은 여전히 partial
  const missingNeedLedger: Ledger = {
    scope, checklist: [],
    findings: [{ id: 'C1', section: '개발 참고', claim: '설정만 확인', kind: 'observed',
      evidence: [{ type: 'config', ref: 'app.config', where: 'appSettings' }] }],
  };
  assert.equal(state([multiNeed], missingNeedLedger).sections[0].status, 'partial');
});

test('리뷰 #10: Zod 검증 오류가 오타 키와 허용값을 구체적으로 노출', () => {
  assert.throws(() => parse(historySchema, {
    project: 'shop', kind: '수정', what: '변경', why: '이유', targets: [{ type: 'screen', key: 'OrderForm' }], extraKey: 1,
  }), /extraKey/u);
  assert.throws(() => parse(historySchema, {
    project: 'shop', kind: '잘못된종류', what: '변경', why: '이유', targets: [{ type: 'screen', key: 'OrderForm' }],
  }), /추가.*수정.*버그.*삭제/u);
});

test('리뷰 #12: 최초 작성 시 initial: true 강제 및 빈 줄·주석 패딩 축소 우회 차단', () => {
  assert.throws(() => guardSave({ ...input, initial: undefined }, body, [section], undefined, ledger, undefined), /initial/u);
  assert.throws(() => guardSave({ ...input, initial: false }, body, [section], undefined, ledger, undefined), /initial/u);
  const long = { ...current, content: body + '\n' + '가나다라마바사아자차'.repeat(40) };
  const update = { ...input, base_hash: long.hash };
  const paddedBlank = body + '\n이력 #2' + '\n'.repeat(500);
  const paddedComment = body + '\n이력 #2\n<!-- ' + 'x'.repeat(500) + ' -->\n';
  assert.throws(() => guardSave(update, paddedBlank, [section], long, ledger, history), /50%/u);
  assert.throws(() => guardSave(update, paddedComment, [section], long, ledger, history), /50%/u);
});

test('리뷰 #13/#14: Windows 구분자 경로 재사용 정규화 및 경로 세그먼트 보안 검증', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-path-reuse-'));
  mkdirSync(join(temp.path, 'orders'));
  writeFileSync(join(temp.path, 'orders', 'OrderForm.cs'), 'class OrderForm {}');
  const sample: Ledger = {
    ...ledger,
    scope: { ...scope, files: [{ path: 'orders/OrderForm.cs', hash: hash('class OrderForm {}') }] },
    findings: [{ ...finding, evidence: [{ type: 'server_error', ref: 'orders/OrderForm.cs', where: 'Save' }] }],
  };
  const reused = ledgerReuse(sample, temp.path, ['orders\\OrderForm.cs'], []);
  assert.equal(reused.findings[0].reusable, true);
  for (const bad of ['..', '../x', 'C:', 'a/b', 'a\\b', 'CON', 'NUL', 'COM1', 'bad.']) {
    assert.throws(() => parse(segment, bad));
  }
});
