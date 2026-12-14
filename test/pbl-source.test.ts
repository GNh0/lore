import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { testTempDir } from './temp-dir.js';

const reader = fileURLToPath(new URL('../../.agents/skills/lore/scripts/pbl-source.mjs', import.meta.url));
const object = 'w_order.srw';
const source = 'forward\r\n// 주문 창\r\n' + '// a long source line\r\n'.repeat(15) + 'end forward\r\n';

function sampleLibrary(text = source) {
  const library = Buffer.alloc(5632);
  library.write('HDR*');
  library.write('PowerBuilder\0\0' + '0600', 4, 'utf16le');
  library.write('NOD*', 1536);
  library.writeUInt16LE(2, 1536 + 20);
  const comment = '창 설명';
  const payload = Buffer.from(comment + text + '\0', 'utf16le');
  let entry = 1536 + 32;
  for (const name of [object, 'w_order.win']) {
    const filename = Buffer.from(name + '\0', 'utf16le');
    library.write('ENT*', entry);
    library.write('0600', entry + 4, 'utf16le');
    library.writeUInt32LE(4608, entry + 12);
    library.writeUInt32LE(payload.length, entry + 16);
    library.writeUInt16LE(comment.length, entry + 24);
    library.writeUInt16LE(filename.length, entry + 26);
    filename.copy(library, entry + 28);
    entry += 28 + filename.length;
  }
  for (const [start, next, contents] of [
    [4608, 5120, payload.subarray(0, 502)],
    [5120, 0, payload.subarray(502)],
  ] as const) {
    library.write('DAT*', start);
    library.writeUInt32LE(next, start + 4);
    library.writeUInt16LE(contents.length, start + 8);
    contents.copy(library, start + 10);
  }
  return library;
}

test('PBL 소스: 목록에서 컴파일 객체를 빼고 여러 블록의 원본 소스를 UTF-8로 추출합니다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-pbl-'));
  const input = join(temp.path, 'order.pbl');
  const output = join(temp.path, 'export');
  const original = sampleLibrary();
  writeFileSync(input, original);
  const run = (...args: string[]) => spawnSync(process.execPath, [reader, ...args], {
    env: { ...process.env, LORE_HOME: join(temp.path, 'store'), LORE_CLAUDE_HOME: join(temp.path, 'client') },
    encoding: 'utf8', timeout: 10000, windowsHide: true,
  });

  const list = run('list', input);
  assert.equal(list.status, 0, list.stderr);
  assert.equal(list.stdout.trim(), object);

  const exportOne = run('export', input, output, object.toUpperCase());
  assert.equal(exportOne.status, 0, exportOne.stderr);
  assert.deepEqual(readdirSync(output), [object]);
  assert.equal(readFileSync(join(output, object), 'utf8'), source);
  assert.deepEqual(readFileSync(input), original);

  const existing = run('export', input, output);
  assert.equal(existing.status, 1);
  assert.equal(readFileSync(join(output, object), 'utf8'), source);

  const invalid = join(temp.path, 'invalid.pbl');
  const missing = join(temp.path, 'missing');
  const truncated = original.subarray(0, 5120);
  writeFileSync(invalid, truncated);
  const broken = run('export', invalid, missing);
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /Invalid PBL source block/u);
  assert.equal(existsSync(missing), false);

  const empty = original.subarray(0, 4608);
  empty.writeUInt16LE(0, 1536 + 20);
  writeFileSync(invalid, empty);
  const missingObject = run('export', invalid, missing, object);
  assert.equal(missingObject.status, 1);
  assert.equal(existsSync(missing), false);
  const emptyExport = run('export', invalid, missing);
  assert.equal(emptyExport.status, 0, emptyExport.stderr);
  assert.match(emptyExport.stdout, /Exported 0 source files/u);
  assert.deepEqual(readdirSync(missing), []);

  writeFileSync(invalid, 'HDR*PowerBuilder\0\0' + '0500');
  const unsupported = run('list', invalid);
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stderr, /Unsupported PBL header/u);
});

test('PBT 대상: 앱과 라이브러리의 검색 순서를 선언 그대로 읽습니다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-pbt-'));
  const target = join(temp.path, 'orders.pbt');
  writeFileSync(target, '\uFEFF' + String.raw`appname "orders";
applib "app.pbl";
LibList "..\\\uC8FC\uBB38\\orders.pbl;app.pbl;..\\shared\\orders.pbl";
`, 'utf16le');
  const run = () => spawnSync(process.execPath, [reader, 'target', target], {
    env: { ...process.env, LORE_HOME: join(temp.path, 'store'), LORE_CLAUDE_HOME: join(temp.path, 'client') },
    encoding: 'utf8', timeout: 10000, windowsHide: true,
  });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    application: 'orders',
    applicationLibrary: 'app.pbl',
    libraries: [String.raw`..\주문\orders.pbl`, 'app.pbl', String.raw`..\shared\orders.pbl`],
  });
  writeFileSync(target, 'appname "orders";\napplib "app.pbl";');
  const incomplete = run();
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stderr, /missing appname, applib, or LibList/u);
});

test('DataWindow: 컬럼의 DB 컬럼·키·수정 테이블·조회 인자를 선언 그대로 읽습니다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-srd-'));
  const file = join(temp.path, 'd_order.srd');
  writeFileSync(file, '﻿release 10.5;\ndatawindow(units=0 )\n'
    + 'table(column=(type=char(20) update=yes updatewhereclause=yes key=yes name=order_no dbname="order_head.order_no" )\n'
    + ' column=(type=decimal(2) update=yes updatewhereclause=yes name=amount dbname="order_head.amount" )\n'
    + ' column=(type=char(1) updatewhereclause=yes name=chk dbname="chk" )\n'
    + ' retrieve="SELECT order_no, amount, ~"N~" AS chk FROM order_head WHERE order_no = :as_no"'
    + ' update="order_head" updatewhere=1 updatekeyinplace=no arguments=(("as_no", string)) )\n');
  const result = spawnSync(process.execPath, [reader, 'datawindow', file], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.deepEqual(parsed.columns.map((column: { name: string; type: string; dbname: string; key: boolean }) =>
    [column.name, column.type, column.dbname, column.key]),
  [['order_no', 'char(20)', 'order_head.order_no', true], ['amount', 'decimal(2)', 'order_head.amount', false], ['chk', 'char(1)', 'chk', false]]);
  assert.deepEqual(parsed.update, { table: 'order_head', where: 1, keys: ['order_head.order_no'] });
  assert.deepEqual(parsed.arguments, [{ name: 'as_no', type: 'string' }]);
  assert.equal(parsed.retrieve, 'SELECT order_no, amount, "N" AS chk FROM order_head WHERE order_no = :as_no');
});

test('PBL 소스: 깨진 UTF-16 문자가 든 객체도 내보내고 경고로 알립니다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-pbl-bad-'));
  const input = join(temp.path, 'order.pbl');
  writeFileSync(input, sampleLibrary(source.replace('주문 창', '주문\uD800창')));
  const result = spawnSync(process.execPath, [reader, 'export', input, join(temp.path, 'export')], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /U\+FFFD in w_order\.srw/u);
  assert.match(readFileSync(join(temp.path, 'export', object), 'utf8'), /주문�창/u);
});

// An ANSI library (PowerBuilder 9 and earlier): one header block less, a 24-byte entry header, code page text.
function ansiLibrary() {
  const cp949 = (hex: string) => Buffer.from(hex.replace(/ /gu, ''), 'hex');
  const korean = cp949('c1 d6 b9 ae 20 c3 a2 20 8b 9a 20 a2 e6'); // 주문 창 떄 € (KS X 1001, extended Hangul, added symbol)
  const text = Buffer.concat([Buffer.from('forward\r\n// '), korean, Buffer.from('\r\n' + '// a long source line\r\n'.repeat(25) + 'end forward\r\n')]);
  const comment = cp949('c3 a2 20 bc b3 b8 ed'); // 창 설명
  const payload = Buffer.concat([comment, text, Buffer.from([0])]);
  const library = Buffer.alloc(4608);
  library.write('HDR*');
  library.write('PowerBuilder\0\0' + '0600', 4, 'latin1');
  library.write('NOD*', 1024);
  library.writeUInt16LE(2, 1024 + 20);
  let entry = 1024 + 32;
  for (const name of [object, 'w_order.win']) {
    const filename = Buffer.from(name + '\0', 'latin1');
    library.write('ENT*', entry);
    library.write('0600', entry + 4, 'latin1');
    library.writeUInt32LE(3072, entry + 8);
    library.writeUInt32LE(payload.length, entry + 12);
    library.writeUInt16LE(comment.length, entry + 20);
    library.writeUInt16LE(filename.length, entry + 22);
    filename.copy(library, entry + 24);
    entry += 24 + filename.length;
  }
  for (const [start, next, contents] of [[3072, 3584, payload.subarray(0, 502)], [3584, 0, payload.subarray(502)]] as const) {
    library.write('DAT*', start);
    library.writeUInt32LE(next, start + 4);
    library.writeUInt16LE(contents.length, start + 8);
    contents.copy(library, start + 10);
  }
  return { library, expected: 'forward\r\n// 주문 창 떄 €\r\n' + '// a long source line\r\n'.repeat(25) + 'end forward\r\n' };
}

test('PBL 소스: PB 9 이하의 ANSI 라이브러리를 코드 페이지 949로 읽고, 모르는 형식은 내보낼 방법을 알려 줍니다', () => {
  using temp = testTempDir(join(tmpdir(), 'lore-pbl-ansi-'));
  const run = (...args: string[]) => spawnSync(process.execPath, [reader, ...args], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  const { library, expected } = ansiLibrary();
  const input = join(temp.path, 'order.pbl');
  writeFileSync(input, library);
  const list = run('list', input);
  assert.equal(list.status, 0, list.stderr);
  assert.equal(list.stdout.trim(), object);
  const output = join(temp.path, 'export');
  const exported = run('export', input, output);
  assert.equal(exported.status, 0, exported.stderr);
  assert.equal(readFileSync(join(output, object), 'utf8'), expected);

  const unknown = join(temp.path, 'unknown.pbl');
  const other = Buffer.from(library);
  other.write('0500', 4 + 14, 'latin1');
  writeFileSync(unknown, other);
  const refused = run('list', unknown);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /export this library with the IDE or ORCA/u);
});
