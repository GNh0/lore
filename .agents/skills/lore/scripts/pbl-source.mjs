import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const blockSize = 512;
const firstDirectory = 3 * blockSize;
const directorySize = 6 * blockSize;
const decoder = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true });
// Object text can hold a stray code unit (a damaged property value); keep the rest of the source readable.
const sourceDecoder = new TextDecoder('utf-16le', { fatal: false, ignoreBOM: true });
const header = Buffer.from('PowerBuilder\0\0' + '0600', 'utf16le');
const entryVersion = Buffer.from('0600', 'utf16le');
const sourceExtension = /\.sr[a-z]$/iu;

function requireFormat(condition, message) {
  if (!condition) throw new Error(message);
}

function sourceEntries(file) {
  requireFormat(file.subarray(0, 4).toString() === 'HDR*' && file.subarray(4, 4 + header.length).equals(header),
    'Unsupported PBL header. This reader supports the UTF-16 0600 layout.');
  const entries = new Map();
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
      requireFormat(cursor + 28 <= end && file.toString('ascii', cursor, cursor + 4) === 'ENT*'
        && file.subarray(cursor + 4, cursor + 12).equals(entryVersion), 'Invalid PBL directory entry.');
      const nameStart = cursor + 28;
      const nameSize = file.readUInt16LE(cursor + 26);
      const nameEnd = nameStart + nameSize;
      requireFormat(nameSize >= 2 && nameSize % 2 === 0 && nameEnd <= end
        && file.readUInt16LE(nameEnd - 2) === 0, 'Invalid PBL entry name.');
      const name = decoder.decode(file.subarray(nameStart, nameEnd - 2));
      if (sourceExtension.test(name)) {
        requireFormat(!/[<>:"/\\|?*\u0000-\u001f]/u.test(name)
          && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])\./iu.test(name)
          && !entries.has(name.toLowerCase()), 'Unsafe or duplicate PBL source name.');
        entries.set(name.toLowerCase(), {
          name, start: file.readUInt32LE(cursor + 12), size: file.readUInt32LE(cursor + 16),
          commentBytes: 2 * file.readUInt16LE(cursor + 24),
        });
      }
      cursor = nameEnd;
    }
  }
  return entries;
}

function readSource(file, { start, size, commentBytes, name }) {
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
  requireFormat(remaining === 0 && commentBytes < size && size % 2 === 0, 'Incomplete PBL source for ' + name);
  const source = sourceDecoder.decode(Buffer.concat(chunks, size).subarray(commentBytes)).replace(/\0+$/u, '');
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

function main([action, input, output, name, ...extra]) {
  requireFormat(input && ((['target', 'list', 'datawindow'].includes(action) && output === undefined) || (action === 'export' && output && !extra.length)),
    'Usage: node pbl-source.mjs target <pbt> | list <pbl> | export <pbl> <new-directory> [object-filename] | datawindow <exported.srd>');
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
  const entries = sourceEntries(file);
  if (action === 'list') {
    for (const { name } of entries.values()) console.log(name);
    return;
  }
  const entry = name === undefined ? undefined : entries.get(name.toLowerCase());
  requireFormat(name === undefined || entry, 'No matching source entries in this PBL.');
  const selected = entry ? [entry] : [...entries.values()];
  const sources = selected.map(entry => ({ name: entry.name, text: readSource(file, entry) }));
  mkdirSync(output);
  for (const source of sources) writeFileSync(join(output, source.name), source.text, { flag: 'wx' });
  const damaged = sources.filter(source => source.text.includes('�')).map(source => source.name);
  if (damaged.length) console.error('Warning: invalid characters were replaced with U+FFFD in ' + damaged.join(', ') + '.');
  console.log('Exported ' + sources.length + ' source files.');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
