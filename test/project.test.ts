import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hash } from '../src/core/files.js';
import { testTempDir } from './temp-dir.js';

const bin = fileURLToPath(new URL('../../bin/lore.mjs', import.meta.url));

// A minimal PE with one RT_VERSION leaf and a fixed-file version of 2.4.1.7.
function versionedDll() {
  const pe = 0x80;
  const optional = pe + 24;
  const section = optional + 0xe0;
  const resource = 0x200;
  const data = Buffer.alloc(0x400);
  data.writeUInt16LE(0x5a4d, 0);
  data.writeUInt32LE(pe, 0x3c);
  data.writeUInt32LE(0x4550, pe);
  data.writeUInt16LE(1, pe + 6);
  data.writeUInt16LE(0xe0, pe + 20);
  data.writeUInt16LE(0x10b, optional);
  data.writeUInt32LE(0x1000, optional + 112);
  data.writeUInt32LE(0x1000, section + 12);
  data.writeUInt32LE(0x200, section + 16);
  data.writeUInt32LE(resource, section + 20);
  for (const [offset, type, target] of [[0, 16, 0x80000018], [24, 1, 0x80000030], [48, 1, 72]]) {
    data.writeUInt16LE(1, resource + offset + 14);
    data.writeUInt32LE(type, resource + offset + 16);
    data.writeUInt32LE(target, resource + offset + 20);
  }
  data.writeUInt32LE(0x1060, resource + 72);
  const info = resource + 96;
  data.writeUInt16LE(92, info);
  data.writeUInt16LE(52, info + 2);
  data.write('VS_VERSION_INFO\0', info + 6, 'utf16le');
  data.writeUInt32LE(0xfeef04bd, info + 40);
  data.writeUInt32LE(0x20004, info + 48);
  data.writeUInt32LE(0x10007, info + 52);
  return data;
}

test('CLI 프로젝트 개요: 매니페스트 스냅샷·버전 이력·위키 모듈 및 사본 재생성', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-project-'));
  const home = join(temp.path, 'home');
  const cwd = join(temp.path, 'workspace');
  const project = 'sample-order';
  const env = { ...process.env, LORE_HOME: home, LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  mkdirSync(join(cwd, 'OrderDesk', 'vendor'), { recursive: true });
  mkdirSync(join(cwd, 'node_modules', 'ignored'), { recursive: true });
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, status, result.stderr || result.stdout || result.error?.message);
    return status === 0 ? JSON.parse(result.stdout) : result.stderr;
  };
  const write = (file: string, content: string | Buffer) => writeFileSync(join(cwd, file), content);
  write('OrderDesk/vendor/ExampleWidgets.dll', versionedDll());
  write('OrderDesk/OrderDesk.csproj', `<Project>
  <PropertyGroup><TargetFrameworkVersion>v4.8</TargetFrameworkVersion></PropertyGroup>
  <ItemGroup>
    <!-- <Reference Include="Ignored, Version=1.0.0.0"/> -->
    <Reference Include="ExampleWidgets, Version=1.0.0.0"><HintPath>vendor\\ExampleWidgets.dll</HintPath></Reference>
    <Reference Include='ExampleFile, Version=1.2.3.4'><HintPath>vendor/missing.dll</HintPath></Reference>
    <Reference Include="System" />
    <Reference Include="System.Core" />
    <Reference Include="PresentationFramework" />
    <Reference Include="ExamplePlatform.Extensions" />
    <Reference Include="orderlogic" />
    <Reference Include="Dispatch" />
    <Reference Include="ExampleVendor.Controls, Version=2.0" />
    <Reference Include="ExampleVendor.Grid, Version=2.0" />
    <Reference Include="ExampleVendor.Grid, Version=3.0" />
    <Reference Include="ExampleVendor.Print, Version=2.0" />
    <Reference Include="ExampleVendor.Design" />
    <Reference Include="ExampleShared, Version=1.0" />
    <PackageReference Include="ExamplePackage" Version="1.4.0" />
    <PackageReference Update="ExampleAddon"><Version>1.3.0</Version></PackageReference>
  </ItemGroup></Project>`);
  for (const name of ['Archive', 'Billing', 'Dispatch']) {
    write(name + '.csproj', `<Project>
    <PropertyGroup><AssemblyName>${name === 'Dispatch' ? 'OrderLogic' : name}</AssemblyName>
    <TargetFramework>net8.0-windows</TargetFramework></PropertyGroup>
    <ItemGroup>
      <Reference Include="System.Core" />
      <Reference Include="ExampleShared, Version=1.0" />
      <Reference Include="ExampleVendor.Grid, Version=2.0" />
    </ItemGroup></Project>`);
  }
  write('OrderDesk/packages.config', '<packages><package id="ExampleLegacy" version="3.2.1" /></packages>');
  write('package.json', JSON.stringify({ dependencies: { 'example-core': '^1.0.0' },
    devDependencies: { 'example-tool': 'latest' } }));
  write('node_modules/ignored/package.json', '{ this file must not be read');
  const lock = (version: string) => write('package-lock.json',
    JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/example-core': { version } } }));
  lock('1.1.0');
  const profile = run(0, 'profile', 'show', 'winforms-erp');
  const custom = join(temp.path, 'profile');
  mkdirSync(join(custom, 'templates'), { recursive: true });
  for (const [file, content] of Object.entries(profile.files)) writeFileSync(join(custom, file), content as string);
  writeFileSync(join(custom, 'profile.json'), JSON.stringify({
    ...profile.body, id: 'example-desktop', framework_assemblies: ['ExamplePlatform'],
  }));
  run(0, 'profile', 'add', custom);
  run(0, 'init', project, '--here', '--profile', 'example-desktop', '--customer', '예담상점');
  assert.match(run(1, 'libs', 'scan', '.'), /project:/u);
  assert.match(run(1, 'libs', 'scan', 'missing', '--project', project), /스캔할 실제 폴더/u);
  write('package-lock.json', '{ invalid JSON');
  assert.match(run(1, 'libs', 'scan', '.', '--project', project), /package-lock\.json.*매니페스트/u);
  lock('1.1.0');
  const first = run(0, 'libs', 'scan', '.', '--project', project);
  assert.deepEqual(first, { project, snapshot_id: 1, scanned_files: 7,
    manifests: ['Archive.csproj', 'Billing.csproj', 'Dispatch.csproj', 'OrderDesk/OrderDesk.csproj',
      'OrderDesk/packages.config', 'package-lock.json', 'package.json'], library_count: 28, unknown_versions: 11 });
  write('overview.md', profile.files['project-example.md'].replace('## 외부 라이브러리',
    '| QC | 검수 | 3 | 99 | 출고 전 요청을 확인합니다. |\n\n## 외부 라이브러리').replace('\n\n| QC', '\n| QC'));
  const imported = run(0, 'import', 'overview.md', '--type', 'project', '--key', project, '--project', project);
  const original = readFileSync(imported.export.path, 'utf8');
  assert.match(original, /<!-- lore:libraries -->[\s\S]*ExampleWidgets \| 2\.4\.1\.7 \| 어셈블리 참조 \| OrderDesk\/OrderDesk\.csproj/u);
  assert.match(original, /ExampleFile \| 1\.2\.3\.4/u);
  assert.match(original, /ExamplePackage \| 1\.4\.0 \| NuGet/u);
  assert.match(original, /ExampleAddon \| 1\.3\.0/u);
  assert.match(original, /ExampleLegacy \| 3\.2\.1/u);
  assert.match(original, /example-core \| 1\.1\.0 \| npm/u);
  assert.match(original, /example-tool \| 확인 필요/u);
  assert.match(original, /\| ExampleVendor \(3개 어셈블리\) \| 2\.0 \| 어셈블리 참조 \| 4개 프로젝트 \|/u);
  assert.match(original, /\| ExampleVendor\.Grid \| 3\.0 \|/u);
  assert.match(original, /\| ExampleVendor\.Design \| 확인 필요 \|/u);
  assert.match(original, /\| ExampleShared \| 1\.0 \| 어셈블리 참조 \| Archive\.csproj, Billing\.csproj, Dispatch\.csproj 외 1개 \|/u);
  assert.match(original, /\.NET 기본 어셈블리 4개, 솔루션 내부 프로젝트 2개는 표에서 뺐습니다\. \(대상 프레임워크: net8\.0-windows, v4\.8\)/u);
  assert.doesNotMatch(original, /^\| (?:System|System\.Core|PresentationFramework|ExamplePlatform\.Extensions|orderlogic|Dispatch|ExampleVendor\.(?:Controls|Print)) \|/mu);
  assert.doesNotMatch(original, /^\| ExampleVendor\.Grid \| 2\.0 \|/mu);
  assert.doesNotMatch(original, /Ignored|ExampleWidgets \| 1\.0\.0\.0/u);
  write('screen.md', profile.files['templates/screen.md'].replace('{key}', 'OrderForm').replace('{name}', '주문 접수'));
  run(0, 'import', 'screen.md', '--type', 'screen', '--key', 'OrderForm', '--module', 'OR', '--project', project);
  write('routine.md', profile.files['templates/routine.md'].replace('{key}', 'usp_ORDER_SAVE').replace('{name}', '주문 저장'));
  run(0, 'import', 'routine.md', '--type', 'routine', '--key', 'usp_ORDER_SAVE', '--module', 'OR', '--project', project);
  assert.match(run(1, 'project', 'set', project, '--module', 'OR'), /코드.*이름/u);
  assert.match(run(1, 'project', 'set', project, '--module', '_objects=잘못된 이름'), /예약 이름/u);
  assert.deepEqual(run(0, 'project', 'set', project, '--module', 'or=주문 전표').settings.modules, { or: '주문 전표' });
  assert.match(run(1, 'project', 'set', project, '--module', 'SH=출고 준비'), /모듈\/SH.*문서가 없습니다/u);
  const same = run(0, 'libs', 'scan', '.', '--project', project);
  assert.equal(same.snapshot_id, 2);
  assert.equal(same.history, undefined);
  assert.equal(same.overview, undefined);

  const blocking = join(temp.path, 'not-a-folder');
  writeFileSync(blocking, '원본 사본 생성을 막는 테스트 파일');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ export_root: blocking }));
  lock('1.2.0');
  const changed = run(0, 'libs', 'scan', '.', '--project', project);
  assert.equal(changed.snapshot_id, 3);
  assert.equal(changed.history.hist_no, 1);
  assert.equal(changed.overview.status, '대기');
  assert.equal(changed.overview.version, 2);
  const [history] = run(0, 'history', '--project', project, '--type', 'library').history;
  assert.equal(history.kind, '수정');
  assert.equal(history.targets[0].key, '외부 라이브러리');
  assert.match(history.before, /example-core.*1\.1\.0/u);
  assert.match(history.after, /example-core.*1\.2\.0/u);
  assert.equal(readFileSync(imported.export.path, 'utf8'), original);

  const db = new DatabaseSync(join(home, 'store.db'));
  try {
    const versions = db.prepare("SELECT VERSION FROM DEPENDENCY WHERE NAME = 'example-core' ORDER BY SNAPSHOT_ID").all();
    assert.deepEqual(versions.map(row => row.VERSION), ['1.1.0', '1.1.0', '1.2.0']);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM DEPENDENCY WHERE SNAPSHOT_ID = 1').get()?.n, first.library_count);
    const omitted = db.prepare(`SELECT NAME FROM DEPENDENCY WHERE SNAPSHOT_ID = 1 AND LOCATION = 'OrderDesk/OrderDesk.csproj'
      AND NAME IN ('System', 'ExamplePlatform.Extensions', 'orderlogic', 'Dispatch', 'ExampleVendor.Controls') ORDER BY NAME`).all();
    assert.deepEqual(omitted.map(row => row.NAME), ['Dispatch', 'ExamplePlatform.Extensions', 'ExampleVendor.Controls', 'System', 'orderlogic']);
    for (const table of ['DEPENDENCY_SNAPSHOT', 'DEPENDENCY']) {
      assert.throws(() => db.exec(`UPDATE ${table} SET SNAPSHOT_ID = SNAPSHOT_ID`), /수정할 수 없습니다/u);
      assert.throws(() => db.exec(`DELETE FROM ${table}`), /삭제할 수 없습니다/u);
      assert.throws(() => db.exec(`INSERT OR REPLACE INTO ${table} SELECT * FROM ${table} LIMIT 1`), /교체할 수 없습니다/u);
    }
  } finally { db.close(); }
  writeFileSync(join(home, 'config.json'), '{}');
  const copies = run(0, 'export', '--project', project);
  const overview = copies.find((copy: { key: string }) => copy.key === project);
  const refreshed = readFileSync(overview.path, 'utf8');
  assert.equal(overview.hash, hash(refreshed));
  assert.match(refreshed, /\| QC \| 검수 \| 3 \| 99 \|/u);
  assert.match(refreshed, /example-core \| 1\.2\.0/u);
  assert.match(refreshed, /프로그램은 실행 파일 옆 설정에서 접속 옵션을 읽습니다/u);
  const wiki = run(0, 'export', '--wiki', 'wiki', '--project', project).wiki.projects[0].path;
  const wikiBody = readFileSync(wiki, 'utf8');
  assert.match(wikiBody, /^sample-order \/ 프로젝트 개요$/mu);
  assert.match(wikiBody, /^\| 모듈 \| 이름 \| 화면 수 \| 문서 \| 설명 \|$/mu);
  assert.match(wikiBody, /\| <a class="internal-link" data-href="OR\/OR\.md" href="OR\/OR\.md">OR<\/a> \| 주문 전표 \| 4 \| 1 \| 견적과 주문을 접수합니다\./u);
  assert.match(wikiBody, /\| <a class="internal-link" data-href="SH\/SH\.md" href="SH\/SH\.md">SH<\/a> \| 출고 \| 2 \| 0 \|/u);
  assert.match(wikiBody, /\| <a class="internal-link" data-href="QC\/QC\.md" href="QC\/QC\.md">QC<\/a> \| 검수 \| 3 \| 0 \| 출고 전 요청을 확인합니다\./u);
  assert.match(wikiBody, />프로젝트 이력<\/a>/u);
  assert.match(wikiBody, /## 코드 규칙\n\n화면은[^\n]+\n\n- .*tbl_CodeLabel.*\n- .*CodeLoader\.Load.*\n- .*_STATUS/u);
  assert.match(wikiBody, /example-core \| 1\.2\.0/u);
  const wikiRoot = join(cwd, 'wiki', project);
  assert.match(readFileSync(join(wikiRoot, 'OR', 'OR.md'), 'utf8'), /^---\ntags: \["lore\/module"\]\nnode_size: 60\n---\n\n# 주문 전표 \(OR\)/u);
  assert.match(readFileSync(join(wikiRoot, 'QC', 'QC.md'), 'utf8'), /등록된 문서가 없습니다/u);
  assert.equal(existsSync(join(wikiRoot, '_sidebar.md')), false);
  assert.match(readFileSync(join(wikiRoot, '_' + project + '-history.md'), 'utf8'), /이력 #1 · 수정[\s\S]*외부 라이브러리/u);
});

test('CLI 라이브러리: Maven 의존성과 버전 범위를 읽고 내부 패키지와 보조 프레임워크는 제외', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-mixed-manifests-'));
  const cwd = join(temp.path, 'work');
  const project = 'sample-swatch';
  const env = { ...process.env, LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  mkdirSync(join(cwd, 'tools'), { recursive: true });
  const write = (path: string, content: string) => writeFileSync(join(cwd, path), content);
  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return JSON.parse(result.stdout);
  };
  write('pyproject.toml', '[build-system]\nrequires = [\'fixture-builder==1.0\']\n[project]\n'
    + 'dependencies = [\'sample-tint[brush]==2.1.0\', "sample-swatches[paint]>=1,<2", "sample-colors", "local-brush>=1"]\n'
    + '[project.optional-dependencies]\n"check-helpers" = [\n # "sample-disabled==1.0"\n "sample-lint==3.2; extra == \'check\'",\n]\n');
  write('tools/pyproject.toml', '[project]\nname = "local_brush"\n');
  write('Cargo.toml', '[dependencies]\nsample-shade = "= 0.4.2"\nsample-mix = "^1.0"\n'
    + 'local-pigment = { path = "tools", version = "1.0" }\n');
  write('package.json', '{"dependencies":{"@example/local-palette":"^1.0.0","sample-canvas":"*"}}');
  write('tools/package.json', '{"name":"@example/local-palette"}');
  write('npm-shrinkwrap.json', '{}');
  write('package-lock.json', '{ unused by the selected npm lockfile');
  write('tools/SwatchTool.csproj', '<Project><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup>'
    + '<ItemGroup><PackageReference Include="SampleDrawing" Version="3.0" /></ItemGroup></Project>');
  const dependency = (group: string, artifact: string, range?: string) => '<dependency><groupId>' + group
    + '</groupId><artifactId>' + artifact + '</artifactId>' + (range === undefined ? '' : '<version>' + range + '</version>') + '</dependency>';
  write('pom.xml', '<project><groupId>example.colors</groupId><artifactId>swatch-app</artifactId><dependencies>'
    + dependency('example.colors', 'local-canvas', '1.0') + dependency('example.tools', 'color-reader', '[1.0,2.0)')
    + dependency('example.tools', 'color-checker') + '</dependencies><dependencyManagement><dependencies>'
    + dependency('example.tools', 'not-direct', '2.0') + '</dependencies></dependencyManagement></project>');
  write('tools/pom.xml', '<project><parent><groupId>example.colors</groupId><artifactId>swatch-app</artifactId></parent>'
    + '<artifactId>local-canvas</artifactId></project>');
  run('init', project, '--here');
  const scanned = run('libs', 'scan', '.', '--project', project);
  assert.deepEqual(scanned.manifests, ['Cargo.toml', 'npm-shrinkwrap.json', 'package.json', 'pom.xml', 'pyproject.toml',
    'tools/package.json', 'tools/pom.xml', 'tools/pyproject.toml', 'tools/SwatchTool.csproj']);
  assert.equal(scanned.scanned_files, scanned.manifests.length);
  assert.equal(scanned.library_count, 10);
  assert.equal(scanned.unknown_versions, 2);
  const template = run('profile', 'show', 'generic').files['templates/project.md'];
  write('overview.md', template.replace('{key}', project).replace('{name}', '색상 자료'));
  const body = readFileSync(run('import', 'overview.md', '--type', 'project', '--key', project, '--project', project).export.path, 'utf8');
  assert.match(body, /\| sample-tint \| 2\.1\.0 \| pyproject.toml \|/u);
  assert.match(body, /\| sample-lint \| 3\.2 \| pyproject.toml \|/u);
  assert.match(body, /\| sample-swatches \| &#62;=1,&#60;2 \| pyproject.toml \|/u);
  assert.match(body, /\| sample-colors \| 확인 필요 \| pyproject.toml \|/u);
  assert.match(body, /\| sample-shade \| 0\.4\.2 \| Cargo.toml \|/u);
  assert.match(body, /\| sample-mix \| \^1\.0 \| Cargo.toml \|/u);
  assert.match(body, /\| sample-canvas \| &#42; \| npm \|/u);
  assert.match(body, /\| example.tools:color-reader \| &#91;1\.0,2\.0\) \| Maven \|/u);
  assert.match(body, /\| example.tools:color-checker \| 확인 필요 \| Maven \|/u);
  assert.match(body, /\| SampleDrawing \| 3\.0 \| NuGet \| tools\/SwatchTool\.csproj \|/u);
  assert.doesNotMatch(body, /대상 프레임워크|fixture-builder|sample-disabled|not-direct|local(?:-brush|-pigment|-palette|-canvas)/u);
});

test('CLI 위키: 기존 4열 모듈 표의 화면 수와 설명을 보존하고 문서 수를 분리', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-legacy-modules-'));
  const project = 'sample-archive';
  const env = { ...process.env, LORE_HOME: join(temp.path, 'home'), LORE_CLAUDE_HOME: join(temp.path, 'claude') };
  const run = (status: number, ...args: string[]) => {
    const result = spawnSync(process.execPath, [bin, ...args],
      { cwd: temp.path, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, status, result.stderr || result.error?.message);
    return status === 0 ? JSON.parse(result.stdout) : result.stderr;
  };
  run(0, 'init', project, '--here');
  const { files } = run(0, 'profile', 'show', 'generic');
  const template = files['templates/project.md'];
  writeFileSync(join(temp.path, 'overview.md'), template.replace('{key}', project).replace('{name}', '보관')
    .replace('| 모듈 | 이름 | 문서 | 설명 |\n| --- | --- | --- | --- |',
      '| 모듈 | 이름 | 화면 수 | 설명 |\n| --- | --- | --- | --- |\n| AR | 보관 | 8 | 요청을 보관합니다. |'));
  run(0, 'import', 'overview.md', '--type', 'project', '--key', project, '--project', project);
  writeFileSync(join(temp.path, 'lookup.md'), files['templates/component.md'].replace('{key}', 'ArchiveLookup').replace('{name}', '보관 조회'));
  run(0, 'import', 'lookup.md', '--type', 'component', '--key', 'ArchiveLookup', '--project', project);
  assert.match(run(1, 'project', 'set', project, '--module', 'RV=검토'), /모듈\/RV.*먼저 해당 모듈의 문서를 저장/u);
  const wiki = run(0, 'export', '--wiki', 'wiki', '--project', project).wiki.projects[0].path;
  const body = readFileSync(wiki, 'utf8');
  assert.match(body, /^\| <a class="internal-link" data-href="AR\/AR\.md" href="AR\/AR\.md">AR<\/a> \| 보관 \| 8 \| 0 \| 요청을 보관합니다\. \|$/mu);
  assert.match(body, /^\| <a class="internal-link" data-href="_\/_\.md" href="_\/_\.md">_<\/a> \| 기본 \|  \| 1 \|  \|$/mu);
  assert.equal(existsSync(join(temp.path, 'wiki', project, 'RV', 'RV.md')), false);
  assert.match(readFileSync(join(temp.path, 'wiki', project, '_', '_.md'), 'utf8'), /^---\ntags: \["lore\/module"\]\nnode_size: 60\n---\n\n# 기본 \(&#95;\)/u);
  assert.match(readFileSync(join(temp.path, 'wiki', project, 'AR', 'AR.md'), 'utf8'), /등록된 문서가 없습니다/u);
});
