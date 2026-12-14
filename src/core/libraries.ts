import { Buffer } from 'node:buffer';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, matchesGlob, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { contains } from './config.js';
import { localPath } from './files.js';
import { guardSecrets } from './guard.js';
import { headingSpan, headings } from './markdown.js';
import { LoreError, segment, suppliedFiles, type Profile } from './model.js';
import type { Library, LibrarySnapshot } from '../store/store.js';

export const libraryPutSchema = z.strictObject({ project: segment, manifests: suppliedFiles });
const npmFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const ignoredFolders = new Set(['.git', '.svn', 'node_modules', 'bin', 'obj']);
const dotNetAssemblies = ['System', 'Microsoft.CSharp', 'Microsoft.VisualBasic', 'Accessibility',
  'PresentationCore', 'PresentationFramework', 'WindowsBase', 'mscorlib', 'netstandard'];
const openBlock = '<!-- lore:libraries -->';
const closeBlock = '<!-- /lore:libraries -->';
const blockPattern = /^<!-- lore:libraries -->\n[\s\S]*?^<!-- \/lore:libraries -->$/gmu;

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const field = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const version = (value: unknown) => /^(?:\*|[~^<>=!*\[(,\s]*v?\d[0-9a-z.,_*+^~<>=!|()[\] -]*)$/iu.test(field(value))
  ? field(value) : null;

function* pythonDependencies(content: string) {
  const string = /"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'/.source;
  const array = new RegExp('^[ \\t]*([\\w-]+|' + string + ')[ \\t]*=[ \\t]*\\[((?:' + string
    + '|#[^\\r\\n]*|[\\s,])*)\\]', 'gmu');
  for (const section of content.matchAll(/^[ \t]*\[(project(?:\.optional-dependencies)?)\][ \t]*(?:#[^\r\n]*)?\r?\n([\s\S]*?)(?=^[ \t]*\[|(?![\s\S]))/gmu)) {
    for (const match of section[2].matchAll(array)) {
      if (section[1] === 'project' && match[1].replace(/^['"]|['"]$/gu, '') !== 'dependencies') continue;
      for (const item of match[2].matchAll(new RegExp('#[^\\r\\n]*|' + string, 'gu'))) {
        if (item[0].startsWith('#')) continue;
        const dependency = /^([\w.-]+)(?:\[[^\]]+\])?\s*(.*)$/u.exec(item[0].slice(1, -1).trim());
        if (!dependency) continue;
        const declaration = dependency[2].split(';', 1)[0].trim();
        const pin = /^==\s*([\w.+-]+)$/u.exec(declaration)?.[1];
        yield { name: dependency[1], version: pin ?? declaration };
      }
    }
  }
}

const pythonName = (name: string) => name.toLowerCase().replace(/[-_.]+/gu, '-');

function decodeXml(text: string) {
  const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return text.replace(/&(amp|quot|apos|lt|gt|#\d+|#x[0-9a-f]+);/giu, (entity, name: string) => {
    if (Object.hasOwn(entities, name)) return entities[name];
    const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function xmlValues(xml: string, name: string) {
  const pattern = new RegExp('<' + name + '\\b[^>]*>([^<]*)<\\/' + name + '\\s*>', 'giu');
  return [...xml.matchAll(pattern)].map(match => decodeXml(match[1]).trim());
}

// Where manifests come from: contents an agent read on its own machine, or for the CLI a folder on this one.
export interface ManifestSource {
  find(match: (path: string) => boolean): string[];
  bytes(path: string): Buffer;
  dllVersion?(manifest: string, hint: string): string | undefined;
}

export function folderManifests(folder: string): ManifestSource {
  guardSecrets('', folder);
  const root = localPath(folder);
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    throw new LoreError('[외부 라이브러리] 스캔할 실제 폴더를 지정하세요.');
  }
  return {
    find(match) {
      const found: string[] = [];
      const walk = (dir: string) => {
        let entries;
        try { entries = readdirSync(dir, { withFileTypes: true }); }
        catch { throw new LoreError('[외부 라이브러리] 스캔 폴더 또는 하위 폴더의 읽기 권한을 확인하세요.'); }
        for (const item of entries) {
          const path = join(dir, item.name);
          if (item.isDirectory() && !ignoredFolders.has(item.name.toLowerCase())) walk(path);
          if (!item.isFile()) continue;
          const rel = relative(root, path).split(sep).join('/');
          if (match(rel)) found.push(rel);
        }
      };
      walk(root);
      return found;
    },
    bytes: path => readFileSync(join(root, path)),
    dllVersion: (manifest, hint) => dllVersion(root, join(root, manifest), hint),
  };
}

export function suppliedManifests(items: { path: string; content: string }[]): ManifestSource {
  guardSecrets('', items.map(item => item.path));
  const contents = new Map(items.filter(item => !item.path.split('/').slice(0, -1).some(part => ignoredFolders.has(part.toLowerCase())))
    .map(item => [item.path, item.content]));
  return {
    find: match => [...contents.keys()].filter(match),
    bytes: path => Buffer.from(contents.get(path)!, 'utf8'),
  };
}

function readManifestXml(bytes: Buffer) {
  return (bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.subarray(2).toString('utf16le')
    : bytes[0] === 0xfe && bytes[1] === 0xff ? bytes.subarray(2).swap16().toString('utf16le')
      : bytes.toString('utf8')).replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gu, '');
}

function mavenRefs(bytes: Buffer) {
  const xml = readManifestXml(bytes);
  const body = /^\s*(?:<\?xml[^?]*\?>\s*)?<project\b[^>]*>([\s\S]*?)<\/project\s*>\s*$/u.exec(xml)?.[1];
  if (body === undefined) throw new Error('Invalid dependency manifest root.');
  // Read only direct declarations. Managed, plugin and profile dependencies are not direct dependencies.
  const direct = body.replace(/<(build|reporting|dependencyManagement|profiles|properties)\b[^>]*>[\s\S]*?<\/\1\s*>/gu, '');
  const parent = /<parent\b[^>]*>([\s\S]*?)<\/parent\s*>/u.exec(direct);
  const own = parent ? direct.replace(parent[0], '') : direct;
  const coordinate = (body: string, group = '') => {
    const artifact = xmlValues(body, 'artifactId')[0];
    const owner = xmlValues(body, 'groupId')[0] ?? group;
    return artifact && /^[\w.-]+$/u.test(artifact) && /^[\w.-]+$/u.test(owner) ? owner + ':' + artifact : '';
  };
  const dependencies = /<dependencies\b[^>]*>([\s\S]*?)<\/dependencies\s*>/u.exec(own);
  const id = coordinate(dependencies ? own.replace(dependencies[0], '') : own, xmlValues(parent?.[1] ?? '', 'groupId')[0]);
  const rows = [...(dependencies?.[1] ?? '').matchAll(/<dependency\b[^>]*>([\s\S]*?)<\/dependency\s*>/gu)]
    .map(([, item]) => ({ name: coordinate(item), version: xmlValues(item, 'version')[0] }))
    .filter(row => row.name);
  return { id, rows };
}

function xmlRefs(bytes: Buffer, kind: string) {
  const xml = readManifestXml(bytes);
  const root = kind === 'packages.config' ? 'packages' : 'Project';
  if (!new RegExp('<' + root + '\\b[^>]*(?:/>|>[\\s\\S]*<\\/' + root + '\\s*>)\\s*$', 'iu').test(xml)) {
    throw new Error('Invalid dependency manifest root.');
  }
  const rows: { name: string; version: string; source: string; hint?: string }[] = [];
  const tags = kind === 'packages.config' ? 'package' : 'Reference|PackageReference';
  const pattern = new RegExp('<((?:' + tags + '))\\b((?:"[^"]*"|\'[^\']*\'|[^\'"<>])*?)(?:/\\s*>|>([\\s\\S]*?)<\\/\\1\\s*>)', 'giu');
  for (const match of xml.matchAll(pattern)) {
    const tag = match[1].toLowerCase();
    const attrs = new Map([...match[2].matchAll(/([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)]
      .map(attr => [attr[1].toLowerCase(), decodeXml(attr[2] ?? attr[3]).trim()]));
    const child = (name: string) => xmlValues(match[3] ?? '', name)[0] ?? '';
    if (tag === 'reference') {
      const [name, ...properties] = (attrs.get('include') ?? '').split(',');
      rows.push({ name: name.trim(), source: '어셈블리 참조',
        version: properties.map(part => /^\s*version\s*=\s*([^\s]+)\s*$/iu.exec(part)?.[1]).find(Boolean) ?? '',
        hint: child('HintPath') });
    } else {
      rows.push({ name: attrs.get(tag === 'package' ? 'id' : 'include') ?? attrs.get('update') ?? '',
        source: 'NuGet', version: attrs.get('versionoverride') ?? (child('VersionOverride') || (attrs.get('version') ?? child('Version'))) });
    }
  }
  const assemblies = kind === 'packages.config' ? [] : xmlValues(xml, 'AssemblyName').filter(name => /^[\w.-]+$/u.test(name));
  const frameworks = kind === 'packages.config' ? [] : ['TargetFrameworkVersion', 'TargetFramework']
    .flatMap(name => xmlValues(xml, name)).filter(target => /^[a-z0-9][a-z0-9.-]*$/iu.test(target));
  return { rows, assemblies, frameworks };
}

// Read VS_FIXEDFILEINFO in the PE version resource, without loading the assembly.
function dllVersion(root: string, manifest: string, hint: string): string | undefined {
  const name = hint.replace(/[\\/]/gu, sep);
  if (!name || isAbsolute(name) || /[:$%]/u.test(name) || !/\.dll$/iu.test(name)) return undefined;
  const path = resolve(dirname(manifest), name);
  if (!contains(root, path)) return undefined;
  try {
    // Only ordinary files and directories within the scan tree; do not follow links.
    for (let at = path; at !== root; at = dirname(at)) {
      const info = lstatSync(at);
      if (at === path ? !info.isFile() : !info.isDirectory()) return undefined;
    }
    const data = readFileSync(path);
    const word = (at: number) => data.readUInt16LE(at);
    const dword = (at: number) => data.readUInt32LE(at);
    if (word(0) !== 0x5a4d) return undefined;
    const pe = dword(0x3c);
    if (dword(pe) !== 0x4550) return undefined;
    const optional = pe + 24;
    const magic = word(optional);
    if (magic !== 0x10b && magic !== 0x20b) return undefined;
    const section = optional + word(pe + 20);
    const rvaOffset = (rva: number) => {
      for (let i = 0; i < word(pe + 6); i++) {
        const at = section + i * 40;
        const start = dword(at + 12);
        if (rva >= start && rva - start < dword(at + 16)) return dword(at + 20) + rva - start;
      }
      throw new RangeError();
    };
    const resources = rvaOffset(dword(optional + (magic === 0x10b ? 112 : 128)));
    const entry = (offset: number, id?: number) => {
      const at = resources + offset;
      const count = word(at + 12) + word(at + 14);
      for (let i = 0; i < count; i++) {
        const item = at + 16 + i * 8;
        if (id === undefined || dword(item) === id) return dword(item + 4);
      }
      throw new RangeError();
    };
    const type = entry(0, 16), resource = entry(type & 0x7fffffff), language = entry(resource & 0x7fffffff);
    if (!(type >>> 31) || !(resource >>> 31) || language >>> 31) return undefined;
    const start = rvaOffset(dword(resources + language));
    const fixed = start + 40;
    if (data.toString('utf16le', start + 6, start + 38) !== 'VS_VERSION_INFO\0'
      || word(start + 2) < 52 || dword(fixed) !== 0xfeef04bd) return undefined;
    const high = dword(fixed + 8), low = dword(fixed + 12);
    return [high >>> 16, high & 0xffff, low >>> 16, low & 0xffff].join('.');
  } catch { return undefined; }
}

export function scanLibraries(source: ManifestSource, sources: Profile['dependency_sources']) {
  const patterns: { file: string; regex?: RegExp; source?: string }[] = sources.map(source => {
    if (typeof source === 'string') return { file: source };
    try { return { ...source, regex: new RegExp(source.pattern, 'gmu') }; }
    catch { throw new LoreError('[외부 라이브러리] 프로필의 행 정규식을 확인하세요.'); }
  });
  const files = new Map<string, typeof patterns>();
  if (patterns.length) {
    for (const rel of source.find(rel => patterns.some(item => matchesGlob(rel, item.file)))) {
      files.set(rel, patterns.filter(item => matchesGlob(rel, item.file)));
    }
  }
  const candidates = [...files.keys()].sort((a, b) => a.localeCompare(b));
  const depth = (path: string) => path.split('/').length;
  const nearest = (paths: string[]) => paths.reduce((min, path) => Math.min(min, depth(path)), Infinity);
  const projectDepth = nearest(candidates.filter(path => /\.csproj$/iu.test(path)));
  const otherDepth = nearest(candidates.filter(path => !/(?:\.csproj|(?:^|\/)packages\.config)$/iu.test(path)));
  // Keep dependency rows from auxiliary projects, but do not present their frameworks as the project's stack.
  const showFrameworks = projectDepth <= otherDepth;
  const rows: Library[] = [];
  const projects = new Set<string>();
  const localNpm = new Set<string>();
  const localMaven = new Set<string>();
  const localPython = new Set<string>();
  const frameworks = new Set<string>();
  const scanned = new Set<string>();
  const reads = new Map<string, Record<string, unknown>>();
  const manifestError = (path: string) => new LoreError('[외부 라이브러리] ' + path
    + ': 매니페스트를 읽을 수 없습니다. 파일 형식과 읽기 권한을 확인하세요.');
  const read = (path: string) => {
    if (!reads.has(path)) {
      guardSecrets('', path);
      try {
        const value = JSON.parse(source.bytes(path).toString('utf8').replace(/^\uFEFF/u, '')) as unknown;
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid manifest object.');
        reads.set(path, object(value));
        scanned.add(path);
      } catch { throw manifestError(path); }
    }
    return reads.get(path)!;
  };
  for (const location of candidates) {
    const matching = files.get(location)!;
    guardSecrets('', location);
    const kind = basename(location).toLowerCase();
    const folder = dirname(location).split(sep).join('/');
    const used = kind.endsWith('.csproj') ? location : folder;
    const variants = new Map<string, Map<string | null, Library>>();
    const add = (name: string, value: unknown, source: string) => {
      if (!(source === 'Maven' ? /^[\w.-]+:[\w.-]+$/u : /^(?:@[\w.-]+\/)?[\w.-]+$/u).test(name)) return;
      const row = { name, version: version(value), source, modules: [used], location };
      const id = JSON.stringify([name.toLowerCase(), source]);
      if (!variants.has(id)) variants.set(id, new Map());
      variants.get(id)!.set(row.version, row);
    };
    try {
      if (matching.some(match => !match.regex)) {
        if (kind === 'packages.config' || kind.endsWith('.csproj')) {
          const manifest = xmlRefs(source.bytes(location), kind);
          scanned.add(location);
          if (kind.endsWith('.csproj')) {
            projects.add(basename(location).slice(0, -'.csproj'.length).toLowerCase());
            for (const name of manifest.assemblies) projects.add(name.toLowerCase());
            if (showFrameworks) {
              for (const target of manifest.frameworks) frameworks.add(target.toLowerCase());
            }
          }
          for (const ref of manifest.rows) {
            add(ref.name, (ref.hint && source.dllVersion?.(location, ref.hint)) || ref.version, ref.source);
          }
        } else if (kind === 'pom.xml') {
          const manifest = mavenRefs(source.bytes(location));
          scanned.add(location);
          if (manifest.id) localMaven.add(manifest.id);
          for (const row of manifest.rows) add(row.name, row.version, 'Maven');
        } else if (kind === 'package.json' || kind === 'package-lock.json' || kind === 'npm-shrinkwrap.json') {
          const rootFile = (file: string) => folder === '.' ? file : folder + '/' + file;
          const lock = ['npm-shrinkwrap.json', 'package-lock.json'].map(rootFile)
            .find(file => files.get(file)?.some(match => !match.regex));
          const manifest = rootFile('package.json');
          if (kind === 'package.json' || (location === lock && !files.get(manifest)?.some(match => !match.regex))) {
            const locked = lock ? read(lock) : {};
            const packages = object(locked.packages);
            const legacy = object(locked.dependencies);
            const declaration = kind === 'package.json' ? read(location) : object(packages['']);
            if (field(declaration.name)) localNpm.add(field(declaration.name));
            const direct = new Map(npmFields.flatMap(key => Object.entries(object(declaration[key]))));
            if (kind !== 'package.json' && !Object.hasOwn(packages, '')) {
              for (const [name, item] of Object.entries(legacy)) direct.set(name, object(item).version);
            }
            for (const [name, value] of direct) {
              if (/^(?:workspace|file|link):/u.test(field(value))) continue;
              const installed = object(packages['node_modules/' + name]);
              if (installed.link) continue;
              add(name, version(installed.version) ?? version(object(legacy[name]).version) ?? value, 'npm');
            }
          }
        }
      }
      if (matching.some(match => match.regex)) {
        const content = source.bytes(location).toString('utf8');
        scanned.add(location);
        for (const match of matching) {
          if (!match.regex || !match.source) continue;
          if (kind === 'pyproject.toml' && match.source === 'pyproject.toml') {
            const project = /^[ \t]*\[project\][^\r\n]*\r?\n([\s\S]*?)(?=^[ \t]*\[|(?![\s\S]))/mu.exec(content)?.[1] ?? '';
            const name = /^[ \t]*name[ \t]*=[ \t]*(["'])([\w.-]+)\1/mu.exec(project)?.[2];
            if (name) localPython.add(pythonName(name));
            for (const row of pythonDependencies(content)) add(row.name, row.version, match.source);
          } else {
            for (const row of content.matchAll(match.regex)) {
              const raw = row.groups?.version;
              if (kind === 'cargo.toml') {
                const end = content.indexOf('\n', row.index);
                if (/\{[^}\r\n]*\bpath\s*=/u.test(content.slice(row.index, end < 0 ? undefined : end))) continue;
              }
              add(field(row.groups?.name), kind === 'cargo.toml' ? raw?.replace(/^=\s*/u, '') : raw, match.source);
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof LoreError) throw error;
      throw manifestError(location);
    }
    for (const values of variants.values()) {
      for (const row of values.values()) rows.push(values.size === 1 ? row : { ...row, location: location + '#' + (row.version ?? '-') });
    }
  }
  const snapshot = { rows: rows.filter(row => !(row.source === 'npm' && localNpm.has(row.name))
    && !(row.source === 'Maven' && localMaven.has(row.name))
    && !(['pyproject.toml', '패키지 목록'].includes(row.source) && localPython.has(pythonName(row.name)))),
    projects: [...projects].sort(), frameworks: [...frameworks].sort() };
  guardSecrets('', snapshot);
  const manifests = candidates.filter(path => scanned.has(path));
  return { ...snapshot, scanned_files: manifests.length, manifests };
}

export function libraryChanges(previous: Library[], current: Library[]) {
  const group = (rows: Library[]) => {
    const values = new Map<string, { name: string; file: string; versions: Set<string>; unknown: boolean }>();
    for (const row of rows) {
      const file = row.location.split('#')[0];
      const key = JSON.stringify([row.name.toLowerCase(), row.source, file]);
      if (!values.has(key)) values.set(key, { name: row.name, file, versions: new Set(), unknown: false });
      const item = values.get(key)!;
      if (row.version) item.versions.add(row.version);
      else item.unknown = true;
    }
    return values;
  };
  const before = group(previous);
  return [...group(current)].flatMap(([key, item]) => {
    const old = before.get(key);
    if (!old || old.unknown || item.unknown) return [];
    const from = [...old.versions].sort().join(', ');
    const to = [...item.versions].sort().join(', ');
    return from === to ? [] : [{ name: item.name, file: item.file, from, to }];
  });
}

const cell = (value: string) => value.replace(/[^\S ]+/gu, ' ').replace(/[&<>\\`*_\[\]|~]/gu, ch => '&#' + ch.codePointAt(0) + ';');
export const withoutLibraryBlock = (content: string) => content.replace(blockPattern, '');

export function renderLibraryBlock(content: string, snapshot: LibrarySnapshot | undefined, extraFrameworks: string[] = []) {
  const list = headings(content);
  const section = list.find(item => item.level === 2 && item.title === '외부 라이브러리');
  if (!section) return content;
  const projectNames = new Set(snapshot?.projects);
  const frameworkPrefixes = [...dotNetAssemblies, ...extraFrameworks].map(name => name.toLowerCase());
  const framework = new Set<string>();
  const internal = new Set<string>();
  const grouped = new Map<string, { row: Library; uses: Set<string> }>();
  for (const row of snapshot?.rows ?? []) {
    const name = row.name.toLowerCase();
    if (row.source === '어셈블리 참조' && projectNames.has(name)) { internal.add(name); continue; }
    if (row.source === '어셈블리 참조' && frameworkPrefixes.some(prefix => name === prefix || name.startsWith(prefix + '.'))) {
      framework.add(name);
      continue;
    }
    const key = JSON.stringify([name, row.version, row.source]);
    if (!grouped.has(key)) grouped.set(key, { row, uses: new Set() });
    for (const use of row.modules) grouped.get(key)!.uses.add(use);
  }
  const individual = ({ row, uses }: { row: Library; uses: Set<string> }) => {
    const names = [...uses].sort();
    return { name: row.name, version: row.version ?? '확인 필요', source: row.source,
      uses: names.slice(0, 3).join(', ') + (names.length > 3 ? ` 외 ${names.length - 3}개` : '') };
  };
  const display: ReturnType<typeof individual>[] = [];
  const vendors = new Map<string, { row: Library; uses: Set<string> }[]>();
  for (const item of grouped.values()) {
    const { row } = item;
    if (!row.version || row.source !== '어셈블리 참조') { display.push(individual(item)); continue; }
    const key = JSON.stringify([row.name.split('.')[0].toLowerCase(), row.version]);
    if (!vendors.has(key)) vendors.set(key, []);
    vendors.get(key)!.push(item);
  }
  for (const members of vendors.values()) {
    if (members.length < 3) { display.push(...members.map(individual)); continue; }
    const { row } = members[0];
    const uses = new Set(members.flatMap(member => [...member.uses]));
    display.push({ name: `${row.name.split('.')[0]} (${members.length}개 어셈블리)`,
      version: row.version!, source: row.source, uses: `${uses.size}개 프로젝트` });
  }
  const table = ['| 이름 | 버전 | 출처 | 사용처 |', '| --- | --- | --- | --- |',
    ...display.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version) || a.source.localeCompare(b.source))
      .map(row => '| ' + [row.name, row.version, row.source, row.uses].map(cell).join(' | ') + ' |')];
  const lines = content.split('\n');
  const { start, end } = headingSpan(list, section, lines.length);
  const authored = withoutLibraryBlock(lines.slice(start, end).join('\n')).trimEnd();
  const excluded = [
    ...(framework.size ? ['.NET 기본 어셈블리 ' + framework.size + '개'] : []),
    ...(internal.size ? ['솔루션 내부 프로젝트 ' + internal.size + '개'] : []),
  ];
  const note = snapshot === undefined ? ['외부 라이브러리를 아직 스캔하지 않았습니다.'] : [
    ...(excluded.length ? [excluded.join(', ') + '는 표에서 뺐습니다.'
      + (snapshot.frameworks?.length ? ' (대상 프레임워크: ' + snapshot.frameworks.map(cell).join(', ') + ')' : '')]
      : snapshot.frameworks?.length ? ['대상 프레임워크: ' + snapshot.frameworks.map(cell).join(', ')] : []),
  ];
  const block = [openBlock, ...table, '', ...note,
    ...(snapshot?.rows.length === 0 ? ['', '수집된 라이브러리 항목이 없습니다.'] : []), closeBlock].join('\n');
  return [...lines.slice(0, start), authored, '', block, '', ...lines.slice(end)].join('\n');
}
