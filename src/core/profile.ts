import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, readJson } from './files.js';
import { numberedColumns } from './markdown.js';
import { LoreError, parse, profileSchema, sameId, segment, type DocType, type ProfileBundle } from './model.js';

// Keys 0.3 profiles could carry that nothing ever read. Dropped on load so older profile folders still load.
const retiredKeys = ['capture', 'prompt_regex'];
function withoutRetiredKeys(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const body: Record<string, unknown> = Object.fromEntries(Object.entries(value).filter(([key]) => !retiredKeys.includes(key)));
  // object_code_spans only tuned the removed object_density warning.
  if (body.quality && typeof body.quality === 'object' && !Array.isArray(body.quality)) {
    const { object_code_spans: _retired, ...quality } = body.quality as Record<string, unknown>;
    body.quality = quality;
  }
  return body;
}
import type { Store } from '../store/store.js';

const profilesRoot = fileURLToPath(new URL('../../../profiles/', import.meta.url));
export const builtinProfiles = ['generic', 'winforms-erp', 'web-app'];

export function builtinProfile(id: string): ProfileBundle | undefined {
  return builtinProfiles.includes(id) ? loadProfile(join(profilesRoot, id)) : undefined;
}

function regular(folder: string, ...parts: string[]) {
  const path = join(folder, ...parts);
  if (!lstatSync(path).isFile()) throw new LoreError(`프로필에는 일반 파일만 사용할 수 있습니다: ${path}`);
  return path;
}

export function loadProfile(folder: string): ProfileBundle {
  const bundle = withGeneric(readProfile(folder));
  for (const rule of bundle.body.key_rules) {
    if (!Object.hasOwn(bundle.body.doc_types, rule.type)) throw new LoreError(`key_rules: 정의되지 않은 문서 종류입니다: ${rule.type}`);
  }
  return bundle;
}

function readProfile(folder: string): ProfileBundle {
  const body = parse(profileSchema, withoutRetiredKeys(readJson(regular(folder, 'profile.json'))));
  const files: Record<string, string> = {};
  const read = (...parts: string[]) => {
    files[parts.join('/')] = readFileSync(regular(folder, ...parts), 'utf8');
  };
  const example = (name: string) => {
    read(name);
    const ledger = name.replace(/\.md$/u, '.ledger.json');
    if (lstatSync(join(folder, ledger), { throwIfNoEntry: false })) read(ledger);
  };
  read('guide.md');
  if (body.example) example(body.example);
  if (Object.keys(body.doc_types).length && !lstatSync(join(folder, 'templates')).isDirectory()) {
    throw new LoreError('프로필의 templates는 실제 폴더여야 합니다.');
  }
  for (const item of Object.values(body.doc_types)) {
    read('templates', item.template);
    if (item.view_template) read('templates', item.view_template);
    if (item.example) example(item.example);
  }
  return { body, files };
}

// One rule for every profile but generic: a doc type named here that the profile leaves out comes from generic,
// with its template, example and routes. History may then target it, and the targets that are not doc types.
const inherited = ['project', 'connection', 'columns', 'routine'];
function withGeneric(bundle: ProfileBundle): ProfileBundle {
  if (bundle.body.id === 'generic') return bundle;
  const names = inherited.filter(name => !Object.hasOwn(bundle.body.doc_types, name));
  if (!names.length) return bundle;
  const generic = readProfile(join(profilesRoot, 'generic'));
  const body = structuredClone(bundle.body);
  const files = { ...bundle.files };
  for (const name of names) {
    const type = generic.body.doc_types[name];
    body.doc_types[name] = type;
    for (const file of [`templates/${type.template}`, ...(type.example ? [type.example, type.example.replace(/\.md$/u, '.ledger.json')] : [])]) {
      if (generic.files[file] !== undefined) files[file] = generic.files[file];
    }
    if (!body.routes.some(route => route.target === name)) body.routes.push(...generic.body.routes.filter(route => route.target === name));
  }
  const targets = generic.body.history_target_types.filter(name => names.includes(name) || !Object.hasOwn(generic.body.doc_types, name));
  body.history_target_types = [...new Set([...body.history_target_types, ...targets])];
  return { body, files };
}

export function getProfile(store: Store, id: string): ProfileBundle {
  return selectProfile(id, store.getProfile(id));
}

export function selectProfile(id: string, stored?: ProfileBundle): ProfileBundle {
  const builtin = builtinProfile(id);
  if (builtin && (!stored || builtin.body.version > stored.body.version)) return builtin;
  if (stored) return withGeneric(stored);
  throw new LoreError(`등록되지 않은 프로필입니다: ${id}`);
}

export function docTemplate(bundle: ProfileBundle, type: DocType, viewTitles: string[], toolbar: boolean) {
  const single = bundle.files[`templates/${type.template}`];
  if (!viewTitles.length || !type.view_template) return single;
  const template = normalize(bundle.files[`templates/${type.view_template}`]);
  return template.replace(/<!-- lore:views -->\n([\s\S]+?)\n<!-- \/lore:views -->/u, (_, block: string) => {
    // Stored profiles may have a view block without a shared toolbar slot.
    const fallback = toolbar && !block.includes('<!-- lore:toolbar -->') && !/^### 공통 도구 모음$/mu.test(block)
      ? '\n\n### 공통 도구 모음\n\n| ' + numberedColumns.join(' | ') + ' |\n| --- | --- | --- | --- |' : '';
    return viewTitles.map((title, index) => block.replace('{view_heading}', () => title + (index === 0 ? fallback : ''))
      .replace(/<!-- lore:toolbar -->\n([\s\S]+?)\n<!-- \/lore:toolbar -->\n*/u, (_match, common: string) =>
        toolbar && index === 0 ? common + '\n\n' : '')
      .trimEnd()).join('\n\n');
  });
}

type KeyRules = ProfileBundle['body']['key_rules'];

export function resolveKey(file: string, rules: KeyRules) {
  return keyResolver(rules)(file);
}

export function keyResolver(rules: KeyRules) {
  const win = process.platform === 'win32';
  const patterns = rules.map(rule => {
    const tokens = Array.from(rule.file.replace(/\\/gu, '/').matchAll(/\*\*\/|\*\*|\*|\?|\{key\}|\{module\}|./gu), match => match[0]);
    const captures: string[] = [];
    let specificity = rule.extension?.length ?? 0;
    const pattern = tokens.map(token => {
      if (token === '**/') return '(?:.*/)?';
      if (token === '**') return '.*';
      if (token === '*') return '[^/]*';
      if (token === '?') return '[^/]';
      if (token === '{key}' || token === '{module}') {
        captures.push(token);
        return '([^/]+)';
      }
      specificity++;
      return token.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    }).join('');
    return { rule, captures, specificity, pattern: new RegExp(`^${pattern}$`, win ? 'iu' : 'u') };
  });
  return (file: string) => {
    const candidates: { type: string; key: string; module: string; module_source: 'rule' | 'none'; specificity: number }[] = [];
    for (const { rule, captures, specificity, pattern } of patterns) {
      if (rule.extension !== undefined && !file.toLowerCase().endsWith(rule.extension)) continue;
      const match = pattern.exec(file);
      if (!match) continue;
      const values = new Map<string, string>();
      let consistent = true;
      for (const [index, capture] of captures.entries()) {
        const previous = values.get(capture);
        const value = match[index + 1];
        if (previous !== undefined && (win ? !sameId(previous, value) : previous !== value)) consistent = false;
        values.set(capture, value);
      }
      if (!consistent) continue;
      const captured = values.get('{module}')?.trim();
      if (captured && /^(?:\([^/]*\)|\[[^/]*\])$/u.test(captured)) continue;
      const key = parse(segment, values.get('{key}'));
      const module = parse(segment, captured || '_');
      candidates.push({ type: rule.type, key, module, module_source: captured ? 'rule' : 'none', specificity });
    }
    // Prefer rules with more literal characters within the same document type.
    const matches = [...new Map(candidates
      .filter(item => !candidates.some(other => other.type === item.type && other.specificity > item.specificity))
      .map(({ type, key, module, module_source }) => [JSON.stringify([type, win ? key.toLowerCase() : key, win ? module.toLowerCase() : module]),
        { type, key, module, module_source }])).values()];
    if (matches.length !== 1) {
      throw new LoreError(`${file}: 문서 키를 하나로 결정할 수 없습니다. 후보: ${matches.map(item => `${item.type}/${item.module}/${item.key}`).join(', ') || '없음'}`);
    }
    return matches[0];
  };
}
