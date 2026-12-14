import { basename, isAbsolute, join, relative, resolve, sep, dirname } from 'node:path';
import { z } from 'zod';
import { missing, readJson, writeAtomic } from './files.js';
import { guardSecrets } from './guard.js';
import { conceptKey, conceptMapSchema, keyRule, LoreError, parse, relativePath, sameId, segment, suppliedFiles, text, type Profile } from './model.js';
import { resolveKey } from './profile.js';
import type { Project } from '../store/store.js';

const configSchema = z.strictObject({
  store: z.literal('sqlite').default('sqlite'),
  worker: text.optional(), export_root: text.optional(), wiki_root: text.optional(),
});
const markerSchema = z.strictObject({ project: segment, key_rules: z.array(keyRule).optional() });
const projectKeyRulesSchema = z.array(keyRule);
// The server reads no project file. An agent names the project by id (project) or by the contents
// of the repository's .lore.json (marker), wherever the server runs.
const placeShape = { project: segment.optional(), marker: text.optional() };
const notBoth = (input: { project?: string; marker?: string }) => input.project === undefined || input.marker === undefined;
const bothMessage = { path: ['project'], message: 'project와 marker 중 하나만 지정하세요.' };
export const placeSchema = z.strictObject(placeShape).refine(notBoth, bothMessage);
export const resolveKeySchema = z.strictObject({ ...placeShape, file: text, member: text.optional(),
  key: segment.optional(), type: segment.optional(),
  // The manifests in the file's folders and, for the collision check, the project's file list.
  manifests: suppliedFiles.optional(), paths: z.array(relativePath).max(100_000).optional() })
  .refine(input => !(input.member !== undefined && input.key !== undefined),
    { path: ['member'], message: 'member와 key 중 하나만 지정하세요.' })
  .refine(input => input.project !== undefined || input.marker !== undefined,
    { path: ['project'], message: 'project 또는 marker를 지정하세요.' })
  .refine(notBoth, bothMessage);
export type ResolveKeyInput = z.infer<typeof resolveKeySchema>;
export type Config = z.infer<typeof configSchema>;
export const configPath = (home: string) => join(home, 'config.json');

// `folders` held the folder links of the removed `lore map`; older config files still load.
function withoutFolders(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { folders: _retired, ...rest } = value as Record<string, unknown>;
  return rest;
}

export function readConfig(home: string): Config {
  try { return parse(configSchema, withoutFolders(readJson(configPath(home)))); }
  catch (error) {
    if (missing(error)) return parse(configSchema, {});
    throw error;
  }
}

export function writeConfig(home: string, config: Config): void {
  writeAtomic(configPath(home), JSON.stringify(config, null, 2) + '\n');
}

export function wikiModuleCode(value: string) {
  const code = parse(segment, value);
  if (/^(?:index\.md|history\.md|unknowns\.md|\.lore-wiki\.json|_sidebar\.md|_objects)$/iu.test(code)) {
    throw new LoreError('[모듈] 위키 예약 이름은 코드로 사용할 수 없습니다.');
  }
  return code;
}

export function projectConceptMap(project: Project) {
  return parse(z.strictObject({ concept_map: conceptMapSchema.optional() }),
    { concept_map: project.settings.concept_map }).concept_map;
}

export function projectTerms(project: Project) {
  return parse(z.strictObject({ terms: z.record(text, text).optional() }), { terms: project.settings.terms }).terms ?? {};
}

// `source` makes a member of a container file (a library, a module file) keep the container in its key: `lib/member`.
export function projectTree(project: Project) {
  return parse(z.strictObject({ tree: z.enum(['module', 'source']).optional() }), { tree: project.settings.tree }).tree ?? 'module';
}

export function projectSettings(project: Project, customer?: string, module?: string, concepts?: string[],
  modulePath?: string, rules?: unknown, terms?: string[], tree?: string) {
  const settings = { ...project.settings };
  if (customer !== undefined) settings.customer = parse(text, customer);
  if (modulePath !== undefined && module === undefined) throw new LoreError('[모듈] 모듈 경로(module_path)는 모듈(module)과 함께 지정하세요.');
  if (module !== undefined) {
    const { code, name } = projectModule(module);
    const modules = settings.modules && typeof settings.modules === 'object' && !Array.isArray(settings.modules)
      ? Object.entries(settings.modules).filter(([key]) => !sameId(code, key)) : [];
    settings.modules = Object.fromEntries([...modules, [code, name]]);
    if (modulePath !== undefined) {
      const path = parse(text, modulePath).replace(/\\/gu, '/').replace(/^(?:\.\/)+|\/$/gu, '');
      if (code === '_' || !path.split('/').every(part => part !== '.' && segment.safeParse(part).success)) {
        throw new LoreError('[모듈] 모듈 경로(module_path)에 프로젝트 기준 하위 폴더 경로를 지정하세요. 기본 모듈(_)에는 경로를 지정하지 않습니다.');
      }
      const paths = modulePaths(project).filter(([key]) => !sameId(code, key));
      if (paths.some(([, value]) => sameId(path, value))) throw new LoreError('[모듈] 이미 다른 모듈에 연결된 경로입니다.');
      settings.module_paths = Object.fromEntries([...paths, [code, path]]);
    }
  }
  if (concepts !== undefined) {
    const map = { ...projectConceptMap(project) };
    for (const concept of concepts) {
      const pair = /^([^=]+)=(.+)$/u.exec(concept);
      if (!pair) throw new LoreError('[concept_map] 개념은 <키>=<값>으로 지정하세요.');
      const input = parse(z.strictObject({ key: conceptKey, value: text }), { key: pair[1].trim(), value: pair[2] });
      map[input.key] = input.value === 'null' ? null : input.value;
    }
    settings.concept_map = map;
  }
  if (terms !== undefined) {
    const glossary = { ...projectTerms(project) };
    for (const term of terms) {
      const pair = /^([^=]+)=(.+)$/u.exec(term);
      if (!pair) throw new LoreError('[terms] 용어는 <원문>=<용어>로 지정하세요.');
      const input = parse(z.strictObject({ source: text, term: text }), { source: pair[1].trim(), term: pair[2].trim() });
      const existing = Object.keys(glossary).find(key => sameId(key, input.source));
      if (existing !== undefined) delete glossary[existing];
      if (input.term !== 'null') glossary[input.source] = input.term;
    }
    settings.terms = glossary;
  }
  if (tree !== undefined) settings.tree = parse(z.enum(['module', 'source']), tree);
  if (rules !== undefined) settings.key_rules = parse(z.strictObject({ key_rules: projectKeyRulesSchema }), { key_rules: rules }).key_rules;
  guardSecrets('', settings);
  return settings;
}

export function projectModule(module: string) {
  const pair = /^([^=]+)=(.+)$/u.exec(module);
  if (!pair) throw new LoreError('[모듈] 모듈은 <코드>=<이름>으로 지정하세요.');
  return { code: wikiModuleCode(pair[1]), name: parse(text, pair[2]) };
}

function modulePaths(project: Project) {
  return Object.entries(parse(z.strictObject({ module_paths: z.record(segment, text).optional() }),
    { module_paths: project.settings.module_paths }).module_paths ?? {});
}

function projectKeyRules(project: Project) {
  return parse(z.strictObject({ key_rules: projectKeyRulesSchema.optional() }), { key_rules: project.settings.key_rules }).key_rules;
}

export function contains(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

// The CLI runs where the source is: the nearest .lore.json at or above the working folder names the project.
export function resolveProject(cwd: string, projects: Project[]) {
  const dir = resolve(cwd);
  const projectById = (id: string) => projects.find(project => sameId(project.id, id));
  const candidates = projects.map(project => project.id).join(', ') || '없음';
  for (let root = dir; ; root = dirname(root)) {
    const marker = join(root, '.lore.json');
    try {
      const value = parse(markerSchema, readJson(marker));
      const project = projectById(value.project);
      if (!project) throw new LoreError(`${marker}: 등록되지 않은 프로젝트 '${value.project}'입니다. 후보: ${candidates}`);
      return { project, root, key_rules: value.key_rules ?? projectKeyRules(project), source: '.lore.json' };
    } catch (error) { if (!missing(error)) throw error; }
    if (root === dirname(root)) break;
  }
  throw new LoreError(`${dir}: 이 폴더와 상위 폴더에 .lore.json이 없습니다. 프로젝트 ID를 지정하세요. 후보: ${candidates}`);
}

// The project an agent names: no file on this machine is read.
export function namedProject({ project: id, marker }: { project?: string; marker?: string }, projects: Project[]) {
  const candidates = projects.map(project => project.id).join(', ') || '없음';
  let value: z.infer<typeof markerSchema> | undefined;
  if (marker !== undefined) {
    try { value = parse(markerSchema, JSON.parse(marker.replace(/^\uFEFF/u, ''))); }
    catch (error) { if (error instanceof SyntaxError) throw new LoreError('[marker] .lore.json 내용이 JSON 형식이 아닙니다.'); throw error; }
  }
  const name = value?.project ?? id!;
  const project = projects.find(item => sameId(item.id, name));
  if (!project) throw new LoreError(`등록되지 않은 프로젝트 '${name}'입니다. 후보: ${candidates}`);
  return { project, root: undefined, key_rules: value?.key_rules ?? projectKeyRules(project), source: value ? '.lore.json' : 'project' };
}

function tomlName(content: string, section: string) {
  const headings = [...content.matchAll(/^[ \t]*(\[{1,2})([^\]\r\n]+)\]{1,2}[ \t]*(?:#[^\r\n]*)?\r?$/gmu)];
  const at = headings.findIndex(match => match[1] === '[' && match[2].trim() === section);
  const body = at < 0 ? '' : content.slice(headings[at].index + headings[at][0].length, headings[at + 1]?.index);
  const name = /^[ \t]*name[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)')[ \t]*(?:#[^\r\n]*)?\r?$/mu.exec(body);
  return name?.[1] ?? name?.[2];
}

interface FolderFiles { files: Set<string>; read: (name: string) => string }
type FolderReader = (folder: string) => FolderFiles | undefined;

function suppliedFolders(manifests: { path: string; content: string }[]): FolderReader {
  return rel => {
    const inFolder = new Map(manifests.filter(item => dirname(item.path) === (rel || '.')).map(item => [basename(item.path), item.content]));
    return { files: new Set(inFolder.keys()), read: name => inFolder.get(name) ?? '' };
  };
}

// The nearest manifest folder above the file names its module. The project root itself never does.
function packageModule(folders: FolderReader, path: string) {
  const found: [string, FolderFiles][] = [];
  const parts = path.split('/').slice(0, -1);
  for (let depth = 1; depth <= parts.length; depth++) {
    const rel = parts.slice(0, depth).join('/');
    const content = folders(rel);
    if (!content) break;
    found.push([rel, content]);
  }
  for (const [folder, { files, read: raw }] of found.reverse()) {
    const read = (name: string) => raw(name).replace(/^\uFEFF/u, '');
    const npmName = () => {
      try {
        const name = JSON.parse(read('package.json'))?.name;
        return typeof name === 'string' ? name.replace(/^@[^/]+\//u, '') : undefined;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    };
    const pythonName = () => {
      const content = read('pyproject.toml');
      return tomlName(content, 'project') || tomlName(content, 'tool.poetry');
    };
    const mavenName = () => /<artifactId\b[^>]*>\s*([^<]+?)\s*<\/artifactId\s*>/u.exec(
      read('pom.xml').replace(/<!--[\s\S]*?-->|<(parent|dependencies|build|profiles|reporting|properties)\b[^>]*>[\s\S]*?<\/\1\s*>/gu, ''))?.[1];
    const names = [
      () => tomlName(read('Cargo.toml'), 'package'),
      npmName, pythonName,
      () => /^[ \t]*module[ \t]+["`]?([^\s"`]+)/mu.exec(read('go.mod'))?.[1].split('/').at(-1),
      () => [...files].sort().find(name => /\.(?:cs|vb)proj$/iu.test(name))?.replace(/\.(?:cs|vb)proj$/iu, ''),
      mavenName,
      () => files.has('build.gradle') || files.has('build.gradle.kts') ? folder.split('/').at(-1) : undefined,
    ];
    for (const name of names) {
      const module = name()?.replace(/[^\p{L}\p{N}_.-]/gu, '');
      if (module && segment.safeParse(module).success) return module;
    }
  }
}

// `place` is what the agent read on its own machine: the manifests in the file's folders and the project's file list.
export function resolveSourceKey(place: { manifests?: { path: string; content: string }[]; paths?: string[] },
  project: Project, profile: Profile, rules: Profile['key_rules'],
  { file, member, key, type }: Pick<ResolveKeyInput, 'file' | 'member' | 'key' | 'type'>) {
  guardSecrets('', { file, member, key, type });
  const path = parse(z.strictObject({ file: relativePath }), { file }).file;
  const folders = suppliedFolders(place.manifests ?? []);
  const registered = project.settings.modules;
  const modules = new Map(registered && typeof registered === 'object' && !Array.isArray(registered)
    ? Object.keys(registered).map(code => [code.toLowerCase(), code]) : []);
  const paths = modulePaths(project).sort((a, b) => b[1].length - a[1].length);
  const modulesByFolder = new Map<string, string | undefined>();
  const moduleFor = (path: string, inferred?: ReturnType<typeof resolveKey>) => {
    const at = process.platform === 'win32' ? path.toLowerCase() : path;
    const match = paths.find(([, prefix]) => at.startsWith((process.platform === 'win32' ? prefix.toLowerCase() : prefix) + '/'));
    if (match) return { module: modules.get(match[0].toLowerCase()) ?? match[0], module_source: 'settings' } as const;
    if (inferred?.module_source === 'rule') return { module: inferred.module, module_source: 'rule' } as const;
    const folder = dirname(path);
    if (!modulesByFolder.has(folder)) modulesByFolder.set(folder, packageModule(folders, path));
    const module = modulesByFolder.get(folder);
    return module ? { module, module_source: 'manifest' } as const : { module: '_', module_source: 'none' } as const;
  };
  if (type !== undefined && (!Object.hasOwn(profile.doc_types, type) || ['project', 'connection', 'columns'].includes(type))) {
    throw new LoreError('[type] 파일 키에 사용할 수 없는 문서 종류입니다. 프로필의 구성요소 또는 루틴 종류를 지정하세요.');
  }
  const memberKey = member === undefined ? undefined : parse(z.strictObject({ member: segment }), {
    member: member.replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^-+|-+$/gu, ''),
  }).member;
  // Under the source tree, a member of a container file keeps the container: `orders_01.pbl` + `w_order_entry` gives `orders_01/w_order_entry`.
  const container = basename(path).replace(/\.[^.]+$/u, '');
  const grouped = memberKey !== undefined && projectTree(project) === 'source'
    && !sameId(container, memberKey.split('.')[0]) && segment.safeParse(container).success ? container + '/' + memberKey : memberKey;
  const override = key ?? grouped;
  const typedRules = type === undefined ? [] : rules.filter(rule => rule.type === type);
  let inferred: ReturnType<typeof resolveKey> | undefined;
  try {
    inferred = resolveKey(path, type === undefined || (override !== undefined && !typedRules.length) ? rules : typedRules);
  } catch (error) {
    if (type !== undefined && override === undefined && !typedRules.length) {
      throw new LoreError('[member] 이 문서 종류의 파일 규칙이 없습니다. member 또는 key를 지정하세요.');
    }
    if (type === undefined || override === undefined || !(error instanceof LoreError)) throw error;
  }
  const target = { type: type ?? inferred!.type, key: override ?? inferred!.key, ...moduleFor(path, inferred) };
  guardSecrets('', target);
  const casePath = (value: string) => process.platform === 'win32' ? value.toLowerCase() : value;
  const collision = (other: string) => {
    guardSecrets('', other);
    throw new LoreError(`[file] ${path}와 ${other}가 같은 문서 키를 사용합니다. member 또는 key로 구분하세요.`);
  };
  const sameTarget = (other: string) => {
    if (casePath(other) === casePath(path)) return;
    let match;
    try { match = resolveKey(other, rules); }
    catch (error) { if (error instanceof LoreError) return; throw error; }
    if (sameId(match.key, target.key) && sameId(moduleFor(other, match).module, target.module)) collision(other);
  };
  // Only inspect candidate file names, not their contents. Declarative file rules cannot discover member selectors.
  const literal = (value: string) => value.replace(/[[\]{}()?*+!@]/gu, ch => '\\' + ch);
  const patterns = rules.map(rule => rule.file.replace(/\\/gu, '/'))
    .filter(pattern => !isAbsolute(pattern) && !/^[a-z]:/iu.test(pattern) && !pattern.split('/').includes('..'))
    .map(pattern => pattern.replace(/\{(?:module|key)\}|[\[\]{}()+!@]/gu, token =>
      token === '{module}' ? '*' : token === '{key}' ? literal(target.key) : literal(token)));
  for (const other of place.paths ?? []) sameTarget(other);
  // Without paths the agent lists the files matching these patterns on its machine and resolves again with them.
  return place.paths ? target : { ...target, collisions: 'not_checked' as const, collision_globs: patterns };
}
