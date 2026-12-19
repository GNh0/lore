import { lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { hash, missing, readJson, writeAtomic } from './files.js';
import { docKey, LoreError, parse, sameId, segment, sha256 } from './model.js';
import { planWiki, projectFolder } from './wiki-plan.js';
import { link, navPage, projectHomeFile } from './wiki-render.js';
import type { Store } from '../store/store.js';

const manifestName = '.lore-wiki.json';
const filePath = z.string().refine(path => path !== manifestName && path.split('/').every(
  part => !!part && part.trim() === part && segment.safeParse(part).success),
'위키 사본 기록의 파일 경로가 올바르지 않습니다.');
const manifestSchema = z.strictObject({ version: z.literal(1), files: z.record(filePath, sha256) });

function realDirectory(path: string, create: boolean): boolean {
  const parent = dirname(path);
  if (parent !== path && !realDirectory(parent, create)) return false;
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isDirectory()) return true;
  if (stat) throw new LoreError('위키 경로는 실제 폴더여야 합니다: ' + path);
  if (!create) return false;
  mkdirSync(path);
  return true;
}

// The record of generated files is LORE's own state, kept under LORE_HOME so the wiki folder holds only pages and images.
function manifestPath(home: string, folder: string) {
  const key = resolve(folder);
  return join(home, 'wiki', hash(process.platform === 'win32' ? key.toLowerCase() : key) + '.json');
}

function readRecord(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile()) throw new LoreError('위키 사본 기록은 일반 파일이어야 합니다: ' + path);
  return parse(manifestSchema, readJson(path));
}

function readManifest(home: string, folder: string) {
  if (!realDirectory(folder, false)) return undefined;
  // Older exports kept the record inside the wiki folder; it is read once and removed on the next write.
  return readRecord(manifestPath(home, folder)) ?? readRecord(join(folder, manifestName));
}

// The default wiki shares its root with the records for all exports, including external ones.
export function wikiHomeFiles(home: string, root: string) {
  const files = new Map<string, string>();
  const records = new Map<string, z.infer<typeof manifestSchema>>();
  const projects: string[] = [];
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) projects.push(name.replace(/^~/u, ''));
    if (!stat.isFile() || !/^[a-f0-9]{64}\.json$/u.test(name)) continue;
    const record = readRecord(path)!;
    // Every project export includes its home, history and open findings, even with no docs.
    if (!Object.keys(record.files).some(file => !file.includes('/') && file.endsWith('.md')
      && record.files['_' + file.slice(0, -3) + '-history.md'] && record.files['_' + file.slice(0, -3) + '-unknowns.md'])) continue;
    records.set(path, record);
    files.set(path, hash(JSON.stringify(record, null, 2) + '\n'));
  }
  // Match the project list's case-insensitive ASCII ordering.
  const sortKey = (id: string) => Buffer.from(id.replace(/[A-Z]/gu, ch => ch.toLowerCase()));
  const indexes: string[] = [];
  for (const id of projects.sort((a, b) => sortKey(a).compare(sortKey(b)))) {
    const folder = projectFolder(root, id);
    const record = records.get(manifestPath(home, folder));
    if (!record) continue;
    for (const [file, checksum] of Object.entries(record.files)) files.set(join(folder, file), checksum);
    const page = projectHomeFile(folder);
    if (files.has(page)) indexes.push('- ' + link(id, root, page));
  }
  if (indexes.length > 1) files.set(join(root, 'index.md'), hash(navPage('프로젝트 위키', indexes)));
  return files;
}

export function exportWiki(store: Store, root: string, projectId?: string, rawRoot?: string) {
  root = resolve(root);
  if (rawRoot && (process.platform === 'win32' ? sameId(root, resolve(rawRoot)) : root === resolve(rawRoot))) {
    throw new LoreError('위키 폴더와 원본 사본 폴더를 서로 다르게 지정하세요.');
  }
  const built = [];
  for (const { project, folder, home, files, assets, schemaPending } of planWiki(store, root, projectId)) {
    const previous = readManifest(store.home, folder);
    const generated = new Map<string, string>();
    const dirs = new Set<string>();
    const write = (path: string, content: string | Buffer, checksum?: string) => {
      const rel = relative(folder, path);
      if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) {
        throw new LoreError('위키 파일 경로가 프로젝트 사본 폴더 밖에 있습니다.');
      }
      const key = parse(filePath, rel.split(sep).join('/'));
      const dir = dirname(path);
      if (!dirs.has(dir)) {
        realDirectory(dir, true);
        dirs.add(dir);
      }
      writeAtomic(path, content);
      generated.set(key, checksum ?? hash(content));
    };
    for (const [path, body] of files) write(path, body);
    for (const { doc, folder: dir } of assets) {
      for (const asset of store.readAssets(doc.id, doc.version)) {
        if (hash(asset.content) !== asset.sha256) throw new LoreError('위키 이미지가 저장된 해시와 다릅니다: ' + doc.key);
        const path = join(dir, parse(docKey, doc.key).split('/').at(-1)! + '.assets', parse(segment, asset.filename));
        write(path, asset.content, asset.sha256);
        if (hash(readFileSync(path)) !== asset.sha256) throw new LoreError('위키 이미지 사본의 해시가 다릅니다: ' + path);
      }
    }
    const obsoleteDirs = new Set<string>();
    const nameKey = (name: string) => process.platform === 'win32' ? name.toLowerCase() : name;
    const currentNames = new Set([...generated.keys()].map(nameKey));
    for (const [file, checksum] of Object.entries(previous?.files ?? {})) {
      if (currentNames.has(nameKey(file))) continue;
      const path = join(folder, ...file.split('/'));
      if (!realDirectory(dirname(path), false) || !lstatSync(path, { throwIfNoEntry: false })?.isFile()
        || hash(readFileSync(path)) !== checksum) continue;
      unlinkSync(path);
      for (let dir = dirname(path); dir !== folder; dir = dirname(dir)) obsoleteDirs.add(dir);
    }
    for (const dir of [...obsoleteDirs].sort((a, b) => b.length - a.length)) {
      try { rmdirSync(dir); } catch (error) {
        if (!missing(error) && !['ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      }
    }
    const record = manifestPath(store.home, folder);
    realDirectory(dirname(record), true);
    writeAtomic(record, JSON.stringify({ version: 1, files: Object.fromEntries(generated) }, null, 2) + '\n');
    const legacy = join(folder, manifestName);
    if (lstatSync(legacy, { throwIfNoEntry: false })?.isFile()) unlinkSync(legacy);
    built.push({ project, path: home, pages: files.size, schema_pending: schemaPending });
  }
  const indexes = store.listProjects().flatMap(project => {
    const folder = projectFolder(root, project.id);
    const home = projectHomeFile(folder);
    return readManifest(store.home, folder) && lstatSync(home, { throwIfNoEntry: false })?.isFile() ? ['- ' + link(project.name, root, home)] : [];
  });
  realDirectory(root, true);
  // A list page is only useful when the folder holds several projects; one project starts at its own home.
  const entry = join(root, 'index.md');
  const listing = navPage('프로젝트 위키', indexes);
  if (indexes.length > 1) writeAtomic(entry, listing);
  else if (lstatSync(entry, { throwIfNoEntry: false })?.isFile()
    && readFileSync(entry, 'utf8').startsWith(listing.slice(0, listing.indexOf('\n\n', listing.indexOf('# '))))) unlinkSync(entry);
  return { path: root, projects: built };
}
