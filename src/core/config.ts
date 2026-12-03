import { globSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep, dirname } from 'node:path';
import { z } from 'zod';
import { missing, readJson, writeAtomic } from './files.js';
import { guardSecrets } from './guard.js';
import { conceptKey, conceptMapSchema, keyRule, LoreError, parse, sameId, segment, text, type Profile } from './model.js';
import { resolveKey } from './profile.js';
import type { Project } from '../store/store.js';

const configSchema = z.strictObject({
  store: z.literal('sqlite').default('sqlite'),
  worker: text.optional(), export_root: text.optional(), wiki_root: text.optional(),
  folders: z.array(z.strictObject({ folder: text, project: segment })).default([]),
});
const markerSchema = z.strictObject({ project: segment, key_rules: z.array(keyRule).optional() });
const projectKeyRulesSchema = z.array(keyRule);
export const resolveKeySchema = z.strictObject({ cwd: text, file: text, member: text.optional(),
  key: segment.optional(), type: segment.optional() }).refine(input => !(input.member !== undefined && input.key !== undefined),
  { path: ['member'], message: 'member와 key 중 하나만 지정하세요.' });
export type ResolveKeyInput = z.infer<typeof resolveKeySchema>;
export type Config = z.infer<typeof configSchema>;
export const configPath = (home: string) => join(home, 'config.json');

export function readConfig(home: string): Config {
  try { return parse(configSchema, readJson(configPath(home))); }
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

export function projectSettings(project: Project, customer?: string, module?: string, overview?: string, concepts?: string[],
  modulePath?: string, rules?: unknown, terms?: string[], tree?: string) {
  const settings = { ...project.settings };
  if (customer !== undefined) settings.customer = parse(text, customer);
  if (overview !== undefined) settings.overview = parse(text, overview);
  if (modulePath !== undefined && module === undefined) throw new LoreError('[모듈] --module-path는 --module과 함께 지정하세요.');
  if (module !== undefined) {
    const { code, name } = projectModule(module);
    const modules = settings.modules && typeof settings.modules === 'object' && !Array.isArray(settings.modules)
      ? Object.entries(settings.modules).filter(([key]) => !sameId(code, key)) : [];
    settings.modules = Object.fromEntries([...modules, [code, name]]);
    if (modulePath !== undefined) {
      const path = parse(text, modulePath).replace(/\\/gu, '/').replace(/^(?:\.\/)+|\/$/gu, '');
      if (code === '_' || !path.split('/').every(part => part !== '.' && segment.safeParse(part).success)) {
        throw new LoreError('[모듈] --module-path에 프로젝트 기준 하위 폴더 경로를 지정하세요. 기본 모듈(_)에는 경로를 지정하지 않습니다.');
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
      if (!pair) throw new LoreError('[concept_map] --concept <키>=<값>으로 지정하세요.');
      const input = parse(z.strictObject({ key: conceptKey, value: text }), { key: pair[1].trim(), value: pair[2] });
      map[input.key] = input.value === 'null' ? null : input.value;
    }
    settings.concept_map = map;
  }
  if (terms !== undefined) {
    const glossary = { ...projectTerms(project) };
    for (const term of terms) {
      const pair = /^([^=]+)=(.+)$/u.exec(term);
      if (!pair) throw new LoreError('[terms] --term <원문>=<용어>로 지정하세요.');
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
  if (!pair) throw new LoreError('[모듈] --module <코드>=<이름>으로 지정하세요.');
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

export function resolveProject(cwd: string, config: Config, projects: Project[]) {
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
  const maps = config.folders.filter(item => contains(resolve(item.folder), dir))
    .sort((a, b) => resolve(b.folder).length - resolve(a.folder).length);
  if (maps.length) {
    const best = maps.filter(item => resolve(item.folder).length === resolve(maps[0].folder).length);
    const ids = [...new Map(best.map(item => [item.project.toLowerCase(), item.project])).values()];
    if (ids.length === 1) {
      const project = projectById(ids[0]);
      if (!project) throw new LoreError(dir + ': 폴더에 연결된 프로젝트가 등록되지 않았습니다. 등록하거나 폴더 연결을 수정하세요: ' + ids[0]);
      return { project, root: resolve(maps[0].folder), key_rules: projectKeyRules(project), source: 'folder_map' };
    }
    throw new LoreError(`${dir}: 폴더 연결이 중복되어 프로젝트를 결정할 수 없습니다. 후보: ${ids.join(', ')} (등록: ${candidates})`);
  }
  throw new LoreError(`${dir}: 프로젝트를 결정할 수 없습니다. 후보: ${candidates}`);
}

export function relativeSource(root: string, cwd: string, file: string): string {
  const absolute = resolve(cwd, file);
  if (!contains(root, absolute)) throw new LoreError(`파일이 프로젝트 폴더 밖에 있습니다: ${file}`);
  return relative(root, absolute).split(sep).join('/');
}

function tomlName(content: string, section: string) {
  const headings = [...content.matchAll(/^[ \t]*(\[{1,2})([^\]\r\n]+)\]{1,2}[ \t]*(?:#[^\r\n]*)?\r?$/gmu)];
  const at = headings.findIndex(match => match[1] === '[' && match[2].trim() === section);
  const body = at < 0 ? '' : content.slice(headings[at].index + headings[at][0].length, headings[at + 1]?.index);
  const name = /^[ \t]*name[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)')[ \t]*(?:#[^\r\n]*)?\r?$/mu.exec(body);
  return name?.[1] ?? name?.[2];
}

function packageModule(root: string, path: string) {
  const folders: string[] = [];
  let folder = root;
  for (const part of path.split('/').slice(0, -1)) {
    folder = join(folder, part);
    if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) break;
    folders.push(folder);
  }
  for (const folder of folders.reverse()) {
    const files = new Set(readdirSync(folder, { withFileTypes: true }).filter(item => item.isFile()).map(item => item.name));
    const read = (name: string) => files.has(name) ? readFileSync(join(folder, name), 'utf8').replace(/^\uFEFF/u, '') : '';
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
      () => files.has('build.gradle') || files.has('build.gradle.kts') ? basename(folder) : undefined,
    ];
    for (const name of names) {
      const module = name()?.replace(/[^\p{L}\p{N}_.-]/gu, '');
      if (module && segment.safeParse(module).success) return module;
    }
  }
}

export function resolveSourceKey(root: string, project: Project, profile: Profile, rules: Profile['key_rules'],
  { cwd, file, member, key, type }: ResolveKeyInput, resolvedFiles: Map<string, string>) {
  guardSecrets('', { cwd, file, member, key, type });
  const path = relativeSource(root, cwd, file);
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
    if (!modulesByFolder.has(folder)) modulesByFolder.set(folder, packageModule(root, path));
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
  // The wiki path is shared by doc types with the same project, module and key.
  const identity = JSON.stringify([project.id.toLowerCase(), target.module.toLowerCase(), target.key.toLowerCase()]);
  const collision = (other: string) => {
    guardSecrets('', other);
    throw new LoreError(`[file] ${path}와 ${other}가 같은 문서 키를 사용합니다. member 또는 key로 구분하세요.`);
  };
  const absolute = resolve(root, path);
  const previous = resolvedFiles.get(identity);
  if (previous !== undefined && casePath(previous) !== casePath(absolute)) {
    collision(contains(root, previous) ? relativeSource(root, root, previous) : previous);
  }
  // Only inspect candidate file names, not their contents. Declarative file rules cannot discover member selectors.
  const literal = (value: string) => value.replace(/[[\]{}()?*+!@]/gu, ch => '\\' + ch);
  const patterns = rules.map(rule => rule.file.replace(/\\/gu, '/'))
    .filter(pattern => !isAbsolute(pattern) && !/^[a-z]:/iu.test(pattern) && !pattern.split('/').includes('..'))
    .map(pattern => pattern.replace(/\{(?:module|key)\}|[\[\]{}()+!@]/gu, token =>
      token === '{module}' ? '*' : token === '{key}' ? literal(target.key) : literal(token)));
  for (const item of globSync(patterns, { cwd: root, withFileTypes: true,
    exclude: entry => entry.isSymbolicLink() || entry.isDirectory() && ['.git', '.svn', 'node_modules'].includes(entry.name) })) {
    if (!item.isFile()) continue;
    const other = relativeSource(root, item.parentPath, item.name);
    if (casePath(other) === casePath(path)) continue;
    let match;
    try { match = resolveKey(other, rules); }
    catch (error) { if (error instanceof LoreError) continue; throw error; }
    if (sameId(match.key, target.key) && sameId(moduleFor(other, match).module, target.module)) collision(other);
  }
  resolvedFiles.set(identity, absolute);
  return target;
}
