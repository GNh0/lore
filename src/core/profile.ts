import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, readJson } from './files.js';
import { LoreError, parse, profileSchema, sameId, segment, type DocType, type ProfileBundle } from './model.js';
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
  const body = parse(profileSchema, readJson(regular(folder, 'profile.json')));
  const files: Record<string, string> = { 'guide.md': readFileSync(regular(folder, 'guide.md'), 'utf8') };
  const readExample = (root: string, name: string) => {
    files[name] = readFileSync(regular(root, name), 'utf8');
    const ledger = name.replace(/\.md$/u, '.ledger.json');
    if (lstatSync(join(root, ledger), { throwIfNoEntry: false })) {
      files[ledger] = readFileSync(regular(root, ledger), 'utf8');
    }
  };
  if (body.example) readExample(folder, body.example);
  if (Object.keys(body.doc_types).length && !lstatSync(join(folder, 'templates')).isDirectory()) {
    throw new LoreError('프로필의 templates는 실제 폴더여야 합니다.');
  }
  for (const item of Object.values(body.doc_types)) {
    files[`templates/${item.template}`] = readFileSync(regular(folder, 'templates', item.template), 'utf8');
    if (item.view_template) files[`templates/${item.view_template}`] = readFileSync(regular(folder, 'templates', item.view_template), 'utf8');
    if (item.example) readExample(folder, item.example);
  }
  const shared = ['columns', 'connection', 'project', ...(body.id === 'web-app' ? ['routine'] : [])]
    .filter(name => !Object.hasOwn(body.doc_types, name));
  if (shared.length && body.id !== 'generic' && builtinProfiles.includes(body.id)) {
    const baseFolder = join(profilesRoot, 'generic');
    const base = parse(profileSchema, readJson(regular(baseFolder, 'profile.json')));
    for (const name of shared) {
      const type = base.doc_types[name];
      body.doc_types[name] = type;
      files[`templates/${type.template}`] = readFileSync(regular(baseFolder, 'templates', type.template), 'utf8');
      if (type.example) readExample(baseFolder, type.example);
      if (!body.routes.some(route => route.target === name)) {
        body.routes.push(...base.routes.filter(route => route.target === name));
      }
    }
  }
  for (const rule of body.key_rules) {
    if (!Object.hasOwn(body.doc_types, rule.type)) throw new LoreError(`key_rules: 정의되지 않은 문서 종류입니다: ${rule.type}`);
  }
  return { body, files };
}

export function getProfile(store: Store, id: string): ProfileBundle {
  const stored = store.getProfile(id);
  const builtin = builtinProfile(id);
  if (builtin) {
    if (!stored || builtin.body.version > stored.body.version) return builtin;
  }
  if (stored) {
    if (Object.hasOwn(stored.body.doc_types, 'project')) return stored;
    const fallback = builtinProfile('generic')!;
    return {
      body: { ...stored.body, doc_types: { ...stored.body.doc_types, project: fallback.body.doc_types.project },
        routes: [...stored.body.routes, ...fallback.body.routes.filter(route => route.target === 'project')],
        history_target_types: [...new Set([...stored.body.history_target_types, 'project', 'library'])] },
      files: { ...stored.files, 'templates/project.md': fallback.files['templates/project.md'] },
    };
  }
  throw new LoreError(`등록되지 않은 프로필입니다: ${id}`);
}

export function docTemplate(bundle: ProfileBundle, type: DocType, viewTitles: string[], toolbar: boolean) {
  const single = bundle.files[`templates/${type.template}`];
  if (!viewTitles.length || !type.view_template) return single;
  const template = normalize(bundle.files[`templates/${type.view_template}`]);
  return template.replace(/<!-- lore:views -->\n([\s\S]+?)\n<!-- \/lore:views -->/u, (_, block: string) =>
    viewTitles.map((title, index) => block.replace('{view_heading}', () => title)
      .replace(/<!-- lore:toolbar -->\n([\s\S]+?)\n<!-- \/lore:toolbar -->\n*/u, (_match, common: string) =>
        toolbar && index === 0 ? common + '\n\n' : '')
      .trimEnd()).join('\n\n'));
}

export function resolveKey(file: string, rules: ProfileBundle['body']['key_rules']) {
  const candidates: { type: string; key: string; module: string; module_source: 'rule' | 'none'; specificity: number }[] = [];
  const win = process.platform === 'win32';
  for (const rule of rules) {
    if (rule.extension !== undefined && !file.toLowerCase().endsWith(rule.extension)) continue;
    const tokens = Array.from(rule.file.replace(/\\/gu, '/').matchAll(/\*\*\/|\*\*|\*|\?|\{key\}|\{module\}|./gu), match => match[0]);
    const captures: string[] = [];
    const pattern = tokens.map(token => {
      if (token === '**/') return '(?:.*/)?';
      if (token === '**') return '.*';
      if (token === '*') return '[^/]*';
      if (token === '?') return '[^/]';
      if (token === '{key}' || token === '{module}') {
        captures.push(token);
        return '([^/]+)';
      }
      return token.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    }).join('');
    const match = new RegExp(`^${pattern}$`, win ? 'iu' : 'u').exec(file);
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
    const specificity = tokens.filter(token => !['**/', '**', '*', '?', '{key}', '{module}'].includes(token)).length
      + (rule.extension?.length ?? 0);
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
}
