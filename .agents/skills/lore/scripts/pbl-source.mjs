import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const blockSize = 512;
const directorySize = 6 * blockSize;
const decoder = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true });
const sourceExtension = /\.sr[a-z]$/iu;
// PowerBuilder 10 and later store UTF-16 text; earlier versions store text in the Windows code page.
// Both keep the same blocks; the ANSI layout has one header block less and a shorter entry header.
const unicodeLayout = {
  name: 'UTF-16', firstDirectory: 3 * blockSize, header: Buffer.from('PowerBuilder\0\0' + '0600', 'utf16le'),
  entryVersion: Buffer.from('0600', 'utf16le'), entryHeader: 28, charBytes: 2,
  names: decoder,
  // Object text can hold a stray code unit (a damaged property value); keep the rest of the source readable.
  text: new TextDecoder('utf-16le', { fatal: false, ignoreBOM: true }),
};
const ansiLayout = codePage => {
  const korean = new TextDecoder(codePage).encoding === 'euc-kr';
  return {
    name: 'ANSI', firstDirectory: 2 * blockSize, header: Buffer.from('PowerBuilder\0\0' + '0600', 'latin1'),
    entryVersion: Buffer.from('0600', 'latin1'), entryHeader: 24, charBytes: 1,
    names: korean ? { decode: bytes => decodeCp949(bytes, true) } : new TextDecoder(codePage, { fatal: true }),
    text: korean ? { decode: bytes => decodeCp949(bytes, false) } : new TextDecoder(codePage, { fatal: false }),
  };
};

// The platform's EUC-KR decoder holds only the KS X 1001 table. Windows code page 949 adds the 8,822 Hangul
// syllables KS X 1001 lacks, in Unicode order, at lead bytes 0x81-0xC6 with trail bytes 0x41-0x5A, 0x61-0x7A
// and 0x81-0xFE (only 0x81-0xA0 from lead 0xA1, where KS X 1001 takes the rest).
let extendedHangul;
function cp949Extended(lead, trail) {
  if (!extendedHangul) {
    const ksx = new TextDecoder('euc-kr');
    const inKsx = new Set();
    for (let a = 0xb0; a <= 0xc8; a++) for (let b = 0xa1; b <= 0xfe; b++) inKsx.add(ksx.decode(Buffer.from([a, b])));
    extendedHangul = [];
    for (let code = 0xac00; code <= 0xd7a3; code++) if (!inKsx.has(String.fromCharCode(code))) extendedHangul.push(String.fromCharCode(code));
  }
  if (lead < 0x81 || lead > 0xc6) return undefined;
  let column = 0;
  let found = -1;
  for (const [from, to] of [[0x41, 0x5a], [0x61, 0x7a], [0x81, lead < 0xa1 ? 0xfe : 0xa0]]) {
    if (trail >= from && trail <= to) found = column + trail - from;
    column += to - from + 1;
  }
  if (found < 0) return undefined;
  return extendedHangul[lead < 0xa1 ? (lead - 0x81) * 178 + found : 32 * 178 + (lead - 0xa1) * 84 + found];
}

function decodeCp949(bytes, fatal) {
  const ksx = new TextDecoder('euc-kr', { fatal: true });
  let text = '';
  for (let i = 0; i < bytes.length; i++) {
    const lead = bytes[i];
    if (lead <= 0x80) { // Windows maps 0x80 to U+0080
      text += String.fromCharCode(lead);
      continue;
    }
    const trail = bytes[i + 1];
    let char;
    // Code page 949 adds two symbols to KS X 1001: 0xA2E6 and 0xA2E7.
    if (lead === 0xa2 && (trail === 0xe6 || trail === 0xe7)) char = trail === 0xe6 ? '€' : '®';
    else if (trail !== undefined && lead >= 0xa1 && lead <= 0xfe && trail >= 0xa1 && trail <= 0xfe) {
      try { char = ksx.decode(bytes.subarray(i, i + 2)); } catch { char = undefined; }
    } else if (trail !== undefined) char = cp949Extended(lead, trail);
    if (char === undefined) {
      requireFormat(!fatal, 'Invalid code page 949 text in a PBL name.');
      // Like Windows, a lead byte takes the next byte with it into one replacement character.
      text += '�';
      if (lead >= 0x81 && lead <= 0xfe && trail !== undefined && trail !== 0) i++;
      continue;
    }
    text += char;
    i++;
  }
  return text;
}

function requireFormat(condition, message) {
  if (!condition) throw new Error(message);
}

function pblLayout(file, codePage) {
  const isLayout = layout => file.subarray(0, 4).toString() === 'HDR*' && file.subarray(4, 4 + layout.header.length).equals(layout.header);
  if (isLayout(unicodeLayout)) return unicodeLayout;
  const ansi = ansiLayout(codePage);
  requireFormat(isLayout(ansi), 'Unsupported PBL header. This reader supports the UTF-16 layout of PowerBuilder 10 and later '
    + 'and the ANSI layout of earlier versions; export this library with the IDE or ORCA of its PowerBuilder version.');
  return ansi;
}

function sourceEntries(file, layout) {
  const { firstDirectory, entryVersion, entryHeader, charBytes } = layout;
  const at = entryHeader - 16; // start, size, time, comment length and name length follow the 8 or 12 version bytes
  const entries = new Map();
  const compiled = new Set();
  const visited = new Set();
  const directories = [firstDirectory];
  while (directories.length) {
    const offset = directories.pop();
    if (!offset || visited.has(offset)) continue;
    visited.add(offset);
    const end = offset + directorySize;
    requireFormat(offset >= firstDirectory && offset % blockSize === 0 && end <= file.length
      && file.toString('ascii', offset, offset + 4) === 'NOD*', 'Invalid PBL directory block.');
    directories.push(file.readUInt32LE(offset + 4), file.readUInt32LE(offset + 8), file.readUInt32LE(offset + 12));
    const count = file.readUInt16LE(offset + 20);
    let cursor = offset + 32;
    for (let i = 0; i < count; i++) {
      requireFormat(cursor + entryHeader <= end && file.toString('ascii', cursor, cursor + 4) === 'ENT*'
        && file.subarray(cursor + 4, cursor + 4 + entryVersion.length).equals(entryVersion), 'Invalid PBL directory entry.');
      const nameStart = cursor + entryHeader;
      const nameSize = file.readUInt16LE(cursor + at + 14);
      const nameEnd = nameStart + nameSize;
      requireFormat(nameSize >= 2 * charBytes && nameSize % charBytes === 0 && nameEnd <= end
        && file.subarray(nameEnd - charBytes, nameEnd).every(byte => byte === 0), 'Invalid PBL entry name.');
      const name = layout.names.decode(file.subarray(nameStart, nameEnd - charBytes));
      if (!sourceExtension.test(name) && !/\.des$/iu.test(name)) compiled.add(name.replace(/\.[^.]+$/u, '').toLowerCase());
      if (sourceExtension.test(name)) {
        requireFormat(!/[<>:"/\\|?*\u0000-\u001f]/u.test(name)
          && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])\./iu.test(name)
          && !entries.has(name.toLowerCase()), 'Unsafe or duplicate PBL source name.');
        entries.set(name.toLowerCase(), {
          name, start: file.readUInt32LE(cursor + at), size: file.readUInt32LE(cursor + at + 4),
          commentBytes: charBytes * file.readUInt16LE(cursor + at + 12),
        });
      }
      cursor = nameEnd;
    }
  }
  // Source without a compiled object is not part of the built library: the IDE and ORCA do not list it.
  for (const entry of entries.values()) entry.uncompiled = !compiled.has(entry.name.replace(/\.[^.]+$/u, '').toLowerCase());
  return entries;
}

function readSource(file, layout, { start, size, commentBytes, name }) {
  const chunks = [];
  const visited = new Set();
  let offset = start;
  let remaining = size;
  while (offset) {
    requireFormat(!visited.has(offset) && offset % blockSize === 0 && offset + blockSize <= file.length
      && file.toString('ascii', offset, offset + 4) === 'DAT*', 'Invalid PBL source block for ' + name);
    visited.add(offset);
    const length = file.readUInt16LE(offset + 8);
    requireFormat(length > 0 && length <= Math.min(blockSize - 10, remaining), 'Invalid PBL source length for ' + name);
    chunks.push(file.subarray(offset + 10, offset + 10 + length));
    remaining -= length;
    offset = file.readUInt32LE(offset + 4);
  }
  requireFormat(remaining === 0 && commentBytes < size && size % layout.charBytes === 0, 'Incomplete PBL source for ' + name);
  const source = layout.text.decode(Buffer.concat(chunks, size).subarray(commentBytes)).replace(/\0+$/u, '');
  requireFormat(source.length > 0 && !source.includes('\0'), 'Invalid PBL source text for ' + name);
  return source;
}

function readTarget(file) {
  const content = file[0] === 0xff && file[1] === 0xfe
    ? decoder.decode(file.subarray(2))
    : new TextDecoder('utf-8', { fatal: true }).decode(file);
  const readSetting = name => new RegExp('^' + name + '[ \\t]+"([^"\\r\\n]*)"[ \\t]*;', 'imu').exec(content)?.[1];
  const application = readSetting('appname');
  const applicationLibrary = readSetting('applib');
  const libraries = readSetting('liblist');
  requireFormat(application && applicationLibrary && libraries, 'PBT target is missing appname, applib, or LibList.');
  const decodePath = path => path.replace(/\\(?:u([0-9a-f]{4})|(\\))/giu,
    (_, code, slash) => code ? String.fromCharCode(Number.parseInt(code, 16)) : slash);
  return { application, applicationLibrary: decodePath(applicationLibrary),
    libraries: libraries.split(';').map(item => decodePath(item.trim())).filter(Boolean) };
}

// A DataWindow's own declaration names the database column behind each column, the key and the update table,
// so the screen-to-table links can be read without judgment.
function readDataWindow(text) {
  const value = (body, name) => new RegExp('(?:^|\\s)' + name + '=("(?:[^"~]|~.)*"|[^\\s)]+)', 'u').exec(body)?.[1]
    ?.replace(/^"|"$/gu, '').replace(/~(.)/gu, '$1');
  const columns = [...text.matchAll(/(?:^|\n)\s*(?:table\()?column=\(([^\n]*)\)\s*$/gmu)].map(([, body]) => ({
    name: value(body, 'name'), type: /(?:^|\s)type=([a-z]+(?:\(\d+(?:,\s*\d+)?\))?)/iu.exec(body)?.[1], dbname: value(body, 'dbname'),
    key: value(body, 'key') === 'yes', update: value(body, 'update') === 'yes',
  })).filter(column => column.name);
  const retrieve = /\sretrieve="((?:[^"~]|~.)*)"/su.exec(text)?.[1].replace(/~(.)/gu, '$1').trim();
  const update = /\supdate="([^"]*)"\s+updatewhere=(\d)/u.exec(text);
  const args = /\sarguments=\(((?:\("[^"]*",\s*[^)]*\)\s*,?\s*)*)\)/u.exec(text)?.[1];
  return {
    columns, retrieve, arguments: args ? [...args.matchAll(/\("([^"]*)",\s*([^)]*)\)/gu)].map(([, name, type]) => ({ name, type: type.trim() })) : [],
    update: update ? { table: update[1], where: Number(update[2]), keys: columns.filter(column => column.key).map(column => column.dbname ?? column.name) } : undefined,
  };
}

function main(argv) {
  // --codepage names the Windows code page of an ANSI library (PowerBuilder 9 and earlier); the default is Korean.
  const codePageAt = argv.indexOf('--codepage');
  const codePage = codePageAt < 0 ? 'windows-949' : argv[codePageAt + 1];
  const [action, input, output, name, ...extra] = codePageAt < 0 ? argv : argv.filter((_, i) => i !== codePageAt && i !== codePageAt + 1);
  requireFormat(input && codePage && ((['target', 'list', 'datawindow'].includes(action) && output === undefined) || (action === 'export' && output && !extra.length)),
    'Usage: node pbl-source.mjs target <pbt> | list <pbl> | export <pbl> <new-directory> [object-filename] | datawindow <exported.srd>'
    + ' [--codepage <name>]');
  const file = readFileSync(input);
  if (action === 'target') {
    console.log(JSON.stringify(readTarget(file), null, 2));
    return;
  }
  if (action === 'datawindow') {
    const text = file[0] === 0xef && file[1] === 0xbb && file[2] === 0xbf ? file.subarray(3).toString('utf8') : file.toString('utf8');
    console.log(JSON.stringify(readDataWindow(text), null, 2));
    return;
  }
  const layout = pblLayout(file, codePage);
  const entries = sourceEntries(file, layout);
  if (action === 'list') {
    for (const { name, uncompiled } of entries.values()) console.log(uncompiled ? name + '\t(no compiled object)' : name);
    return;
  }
  const entry = name === undefined ? undefined : entries.get(name.toLowerCase());
  requireFormat(name === undefined || entry, 'No matching source entries in this PBL.');
  const selected = entry ? [entry] : [...entries.values()];
  const sources = selected.map(entry => ({ name: entry.name, text: readSource(file, layout, entry) }));
  mkdirSync(output);
  for (const source of sources) writeFileSync(join(output, source.name), source.text, { flag: 'wx' });
  const damaged = sources.filter(source => source.text.includes('�')).map(source => source.name);
  if (damaged.length) console.error('Warning: invalid characters were replaced with U+FFFD in ' + damaged.join(', ') + '.');
  const uncompiled = selected.filter(entry => entry.uncompiled).map(entry => entry.name);
  if (uncompiled.length) console.error('Warning: no compiled object, so the built application does not use: ' + uncompiled.join(', ') + '.');
  console.log('Exported ' + sources.length + ' source files.');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
