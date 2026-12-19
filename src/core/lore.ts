import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { decodeImage, insertCapture, numberCapture, type AssetBatch, type AssetMeta, type AssetPut, type AssetWrite, type Capture, type CheckInput } from './capture.js';
import { codeChanges, type CodesSnapshot } from './codes.js';
import { contains, type Config, namedProject, projectConceptMap, projectTerms, projectModule, projectSettings, resolveProject, resolveSourceKey, type ResolveKeyInput } from './config.js';
import { editContent, type DraftCache } from './drafts.js';
import { hash, missing, normalize, readJson, writeAtomic } from './files.js';
import { containsSecret, guardCodes, guardConnection, guardLedger, guardParsedSave, guardSchema, guardSecrets, LedgerIssues, markers } from './guard.js';
import { isOpen, ledgerReuse, ledgerScope, ledgerSectionAliases, patchLedger, state } from './ledger.js';
import { libraryChanges, renderLibraryBlock, scanLibraries, withoutLibraryBlock, type ManifestSource } from './libraries.js';
import { conceptKey, conceptMapSchema, docKey, ledgerSchema, legacyDocAlias, LoreError, parse, withoutChecklist, sameId, saveSchema, scopedDocKey, segment, type DocType, type HistoryInput, type Ledger, type Locator, type Profile, type SaveInput } from './model.js';
import { matchesHistoryTarget } from './history.js';
import { canonicalHeading, codeSpans, visibleHeadings, markdownLines, parseMarkdown, type ParsedMarkdown, tableCells, tableEnd, tableStarts } from './markdown.js';
import { builtinProfile, docTemplate, getProfile, selectProfile } from './profile.js';
import { evaluateParsedDoc, guardQuality, mappingWarnings, qualityThresholds, sectionText } from './quality.js';
import { defaultDatabase, schemaChanges, type SchemaSnapshot } from './schema.js';
import { exportWiki } from './wiki.js';
import { docViews, viewLabel, type Issue } from './views.js';
import type { DocHead, DocRecord, HistoryTarget, Store } from '../store/store.js';

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function withStore<T>(open: () => Store, run: (store: Store) => T): T {
  const store = open();
  try { return run(store); }
  finally { store.close(); }
}

const isUnit = (type: string) => !['project', 'connection', 'columns'].includes(type);

function docType(profile: Profile, selected?: string) {
  const keys = Object.keys(profile.doc_types);
  const components = keys.filter(isUnit);
  const id = selected ?? (profile.id === 'generic' && Object.hasOwn(profile.doc_types, 'component') ? 'component'
    : components.length === 1 ? components[0] : keys.length === 1 ? keys[0] : undefined);
  if (!id || !Object.hasOwn(profile.doc_types, id)) throw new LoreError('[프로필]: 문서 종류를 지정하세요. 선택 가능: ' + keys.join(', '));
  return { id, type: profile.doc_types[id] };
}

function checkContent(content: string, parsed: ParsedMarkdown, type: DocType, profile: Profile, key: string,
  stored: AssetMeta[], captures?: Capture[], ledger?: Ledger | null, typeId?: string, aliases = false, keyAlias = key,
  patch?: SaveInput['ledger_patch']) {
  const pending = new Set<string>();
  const captureProblems: { section: string; reason: string }[] = [];
  const assets = [...stored];
  const views = captures?.some(capture => capture.view === 'form') && type.views
    ? docViews(parsed.lines, type).views : [];
  const planned = (captures ?? []).filter(capture => capture.view !== 'form' || views.some(view => view.name === 'form')
    || !captures?.some(other => other.view !== 'form' && views.some(view => view.name === viewLabel(other.view))));
  for (const [index, capture] of planned.entries()) {
    const name = viewLabel(capture.view);
    try {
      guardSecrets('', { capture });
      if (!sameId(capture.doc_key, key)) throw new LoreError('문서 키를 캡처의 doc_key와 맞추세요.');
      if ([...pending].some(view => sameId(viewLabel(view), name))) throw new LoreError('같은 뷰의 캡처는 한 개만 지정하세요.');
      const existing = assets.findIndex(item => sameId(viewLabel(item.view), name));
      if (existing >= 0 && viewLabel(assets[existing].view) !== name) throw new LoreError('기존 뷰 이름과 철자까지 동일하게 지정하세요.');
      const view = existing >= 0 ? assets[existing].view : capture.view;
      const siblings = assets.filter((asset, at) => at !== existing
        && !planned.slice(index + 1).some(other => viewLabel(other.view) === viewLabel(asset.view)));
      const numbered = numberCapture({ ...capture, view }, [...siblings, ...planned.slice(index + 1).map(capture => ({ capture }))]);
      const asset = { capture: numbered, view, filename: '', mime: '', sha256: '', version: 0 };
      if (existing >= 0) assets[existing] = asset;
      else assets.push(asset);
      pending.add(view);
    } catch (error) {
      if (!(error instanceof LoreError)) throw error;
      captureProblems.push({ section: '화면 이미지', reason: error.message });
    }
  }
  const { layout, quality } = evaluateParsedDoc(parsed, content, type, profile.quality, key, assets, pending, aliases, keyAlias);
  if (patch) ledger = patchLedger(layout, ledger, patch);
  if (aliases) ledger = ledgerSectionAliases(ledger, layout.sections);
  const captureRule = quality.rules.find(rule => rule.rule === 'capture_numbers')!;
  captureRule.issues.push(...captureProblems);
  captureRule.pass &&= captureProblems.length === 0;
  const problems: Issue[] = [];
  if (typeId === 'connection') {
    try { guardConnection(content, ledger); }
    catch (error) {
      if (!(error instanceof LoreError)) throw error;
      problems.push({ section: '외부 연결', reason: error.message });
    }
  }
  if (ledger && !layout.sectionIssues.length && !layout.viewIssues.length) {
    try {
      guardSecrets('', { ledger });
      guardLedger(content, layout.sections, ledger, false, layout.locations, typeId === 'project', aliases, parsed.lines);
    } catch (error) {
      if (!(error instanceof LoreError)) throw error;
      if (error instanceof LedgerIssues) problems.push(...error.issues.map(issue => ({
        ...issue, section: containsSecret(issue.section) ? '장부' : issue.section,
        reason: containsSecret(issue.reason) ? '장부의 비밀값을 제거하세요.' : issue.reason,
      })));
      else {
        const match = /^\[([^\]]+)\]\s*(.*)$/u.exec(error.message);
        problems.push({ section: match && !containsSecret(match[1]) ? match[1] : '장부',
          reason: containsSecret(error.message) ? '장부의 비밀값을 제거하세요.' : (match?.[2] ?? error.message).replace(/^:\s*/u, '') });
      }
    }
  }
  quality.rules.push({ rule: 'ledger', severity: 'error', pass: problems.length === 0, issues: problems });
  quality.ok &&= captureRule.pass && problems.length === 0;
  const status = ledger && !problems.length && !layout.sectionIssues.length && !layout.viewIssues.length
    && quality.rules.find(rule => rule.rule === 'secrets')?.pass
    ? state(layout.sections, ledger) : undefined;
  if (status) quality.rules.push({ rule: 'ledger_status', severity: 'warning',
    pass: !status.section_issues.length, issues: status.section_issues });
  if (status && ledger) quality.rules.push(...mappingWarnings(ledger, typeId && isUnit(typeId) ? parsed.lines : []));
  return { quality: { ...quality, sections: status?.sections }, ledger };
}

export function checkDraft(input: Exclude<CheckInput, { project: string }>, store?: Store) {
  const id = input.profile ?? 'generic';
  const bundle = store ? getProfile(store, id) : builtinProfile(id);
  if (!bundle) throw new LoreError('[프로필]: 등록된 프로필을 지정하세요.');
  const { id: typeId, type } = docType(bundle.body, input.type);
  const content = normalize(input.content);
  const parsed = parseMarkdown(content);
  const key = visibleHeadings(parsed.lines).find(item => item.level === 1)?.title.split(/\s+/u)[0] ?? '';
  const { quality } = checkContent(content, parsed, type, bundle.body, key, [], input.captures, input.ledger, typeId);
  return { profile: bundle.body.id, profile_version: bundle.body.version, type: typeId, ...quality };
}

function writePendingBackup(home: string, input: SaveInput, imported: boolean, cause: unknown, retryFile?: string): never {
  if (retryFile) throw new LoreError('저장소 저장에 실패했습니다. 보관 파일을 유지했습니다: ' + retryFile + ' (' + errorText(cause) + ')');
  const pending = join(pendingFolder(home), `${randomUUID()}.json`);
  try { writeAtomic(pending, JSON.stringify({ ...input, imported }, null, 2) + '\n'); }
  catch (backupError) {
    throw new LoreError(`저장소와 임시 백업에 모두 실패했습니다. 저장소: ${errorText(cause)} / 백업: ${errorText(backupError)}`);
  }
  throw new LoreError(`저장소 저장에 실패하여 본문을 임시 보관했습니다: ${pending} (${errorText(cause)}). lore pending retry ${basename(pending)}로 다시 저장하세요.`);
}

export function saveWithPending(open: () => Store, home: string, configOrLoader: Config | (() => Config), input: SaveInput, imported = false, retryFile?: string) {
  guardSecrets(input.content, input);
  if (input.type === 'connection') guardConnection(input.content, { key: input.key, title: input.title, ledger: input.ledger, ledger_patch: input.ledger_patch });
  let config: Config;
  try {
    config = typeof configOrLoader === 'function' ? configOrLoader() : configOrLoader;
  } catch (error) {
    writePendingBackup(home, input, imported, error, retryFile);
  }
  let saved: ReturnType<Lore['save']>;
  try {
    saved = withStore(open, store => new Lore(store, home, config).save(input, imported));
  } catch (error) {
    if (error instanceof LoreError) throw error;
    writePendingBackup(home, input, imported, error, retryFile);
  }
  const copy = tryCopy(saved.version, () => withStore(open, store => new Lore(store, home, config).exportDoc(saved)));
  return { ...saved, export: copy };
}

function tryCopy(version: number, write: () => ReturnType<Lore['exportDoc']>) {
  try { return write(); }
  catch (error) { return { status: '대기' as const, version, error: errorText(error) }; }
}

const pendingName = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/u;

function pendingFolder(home: string) {
  const path = join(home, 'pending');
  if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === false) {
    throw new LoreError('임시 보관 경로는 실제 폴더여야 합니다: ' + path);
  }
  return path;
}

export function listPending(home: string) {
  const path = pendingFolder(home);
  if (!lstatSync(path, { throwIfNoEntry: false })) return [];
  return readdirSync(path, { withFileTypes: true }).filter(item => item.isFile() && pendingName.test(item.name))
    .map(item => ({ file: item.name })).sort((a, b) => a.file.localeCompare(b.file));
}

export function retryPending(open: () => Store, home: string, config: () => Config, name: string) {
  if (!pendingName.test(name)) throw new LoreError('lore pending list에 나온 JSON 파일 이름을 지정하세요.');
  const path = join(pendingFolder(home), name);
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
    throw new LoreError('임시 보관 파일을 찾을 수 없습니다. lore pending list를 확인하세요.');
  }
  const raw = readJson(path);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new LoreError('보관 파일은 JSON 객체여야 합니다.');
  const { imported, ...fields } = raw as Record<string, unknown>;
  for (const key of ['ledger', 'ledger_patch']) if (fields[key] !== undefined) fields[key] = withoutChecklist(fields[key]);
  if (imported !== undefined && typeof imported !== 'boolean') throw new LoreError('[imported] true 또는 false를 지정하세요.');
  const { content: _content, ledger: _ledger, ...saved } = saveWithPending(open, home, config, parse(saveSchema, fields), imported, name);
  unlinkSync(path);
  return saved;
}

export const checklistParts = ['guide', 'example', 'template'] as const;
const emptyConceptMap = Object.fromEntries(conceptKey.options.map(key => [key, null]));

const assetSummary = ({ view, filename, sha256, capture }: AssetMeta) =>
  ({ view, filename, sha256, region_count: capture.regions.length });

export class Lore {
  constructor(readonly store: Store, readonly home: string, readonly config: Config, readonly pc = hostname()) {}

  project(id: string) {
    const project = this.store.getProject(id);
    if (!project) throw new LoreError(`등록되지 않은 프로젝트입니다: ${id}`);
    return project;
  }

  // For the CLI, which runs where the source is.
  resolveProject(cwd: string) {
    return resolveProject(cwd, this.store.listProjects());
  }

  // What an agent needs before it resolves keys: the project with its settings, and the doc types and routes of its profile.
  // Without project or marker, the registered project ids.
  projectInfo(place: { project?: string; marker?: string }) {
    const projects = this.store.listProjects();
    if (place.project === undefined && place.marker === undefined) return { candidates: projects.map(item => item.id) };
    const found = namedProject(place, projects);
    const profile = getProfile(this.store, found.project.profile).body;
    return {
      project: found.project, source: found.source, ...(found.key_rules ? { key_rules: found.key_rules } : {}),
      profile: {
        id: profile.id, version: profile.version, routes: profile.routes,
        // The manifests docs_libs_put reads: send each project file matching one of these globs.
        dependency_files: profile.dependency_sources.map(item => typeof item === 'string' ? item : item.file),
        doc_types: Object.fromEntries(Object.entries(profile.doc_types).map(([name, type]) => [name, { role: type.role, views: type.views === true }])),
        history_target_types: profile.history_target_types,
      },
    };
  }

  private hasModuleDoc(project: string, code: string) {
    return this.store.moduleTypes(project).some(doc => isUnit(doc.type) && sameId(doc.module, code));
  }

  setProject(projectId: string, customer?: string, module?: string, concepts?: string[],
    modulePath?: string, rules?: unknown, terms?: string[], tree?: string) {
    return this.store.transaction(() => {
      const project = this.project(projectId);
      const settings = projectSettings(project, customer, module, concepts, modulePath, rules, terms, tree);
      if (module !== undefined) {
        const { code } = projectModule(module);
        if (!this.hasModuleDoc(project.id, code)) {
          throw new LoreError(`[모듈/${code}] 저장된 구성요소나 루틴 문서가 없습니다. 먼저 해당 모듈의 문서를 저장하세요.`);
        }
      }
      if (rules !== undefined) {
        const profile = getProfile(this.store, project.profile).body;
        for (const [index, rule] of (settings.key_rules as Profile['key_rules']).entries()) {
          if (!Object.hasOwn(profile.doc_types, rule.type) || ['project', 'connection', 'columns'].includes(rule.type)) {
            throw new LoreError(`[key_rules.${index}.type] 프로필의 구성요소나 루틴 문서 종류를 지정하세요.`);
          }
        }
      }
      this.store.setProjectSettings(project.id, settings);
      return { project: project.id, settings };
    });
  }

  // Registers a project. The caller writes the returned marker as .lore.json in the folder that holds the source.
  initProject(id: string, profileId: string, customer?: string) {
    return this.store.transaction(() => {
      const project = { id, name: id, profile: profileId, settings: {} };
      const settings = projectSettings(project, customer);
      const stored = this.store.getProfile(profileId);
      const bundle = selectProfile(profileId, stored);
      if (!stored) this.store.addProfile(bundle);
      this.store.addProject({ ...project, settings });
      return { project: id, profile: profileId, marker: JSON.stringify({ project: id }, null, 2) + '\n' };
    });
  }

  // Rebuilds the copies under export_root and the wiki under `wiki` or the configured wiki_root.
  // `wikiDefault` builds the wiki under the LORE home when no wiki_root is configured.
  exportAll(projectId?: string, wiki?: string, wikiDefault = false) {
    const project = projectId === undefined ? undefined : this.project(projectId).id;
    const root = this.config.wiki_root ?? (wikiDefault ? 'wiki' : undefined);
    const wikiPath = wiki ?? (root && resolve(this.home, root));
    const copies = wiki === undefined
      ? this.store.listDocs(project).map(doc => ({ project: doc.project, key: doc.key, ...this.exportDoc(doc) }))
      : undefined;
    let result;
    if (wikiPath) {
      try {
        result = { status: '완료' as const, ...exportWiki(this.store, wikiPath, project, resolve(this.home, this.config.export_root ?? 'export')) };
      } catch (error) {
        result = { status: '대기' as const, path: wikiPath, error: errorText(error) };
      }
    }
    return { copies, wiki: result };
  }

  // Records why a database's metadata could not be read, so the wiki says so instead of a bare open question.
  setSchemaUnavailable(projectId: string, db: string, reason: string) {
    return this.store.transaction(() => {
      const project = this.project(projectId);
      guardSecrets('', { db, reason });
      const current = project.settings.schema_unavailable;
      const records = current && typeof current === 'object' && !Array.isArray(current) ? { ...current as Record<string, string> } : {};
      for (const name of Object.keys(records)) if (sameId(name, db)) delete records[name];
      records[db] = reason;
      const settings = { ...project.settings, schema_unavailable: records };
      this.store.setProjectSettings(project.id, settings);
      return { project: project.id, db, reason };
    });
  }

  resolveKey(input: ResolveKeyInput) {
    const found = namedProject(input, this.store.listProjects());
    const profile = getProfile(this.store, found.project.profile);
    return { project: found.project.id, ...resolveSourceKey({ manifests: input.manifests, paths: input.paths },
      found.project, profile.body, found.key_rules ?? profile.body.key_rules, input) };
  }

  checklist(projectId: string, type: string, key?: string, module?: string, viewNames?: string[], commonToolbar?: boolean,
    include?: (typeof checklistParts)[number][]) {
    guardSecrets('', { key, module });
    const project = this.project(projectId);
    const bundle = getProfile(this.store, project.profile);
    const definition = Object.hasOwn(bundle.body.doc_types, type) && bundle.body.doc_types[type];
    if (!definition) throw new LoreError(`[${project.id}] 프로필에 없는 문서 종류입니다: ${type}`);
    const concept_map = { ...emptyConceptMap, ...parse(conceptMapSchema.optional(), bundle.body.concept_map), ...projectConceptMap(project) };
    guardSecrets('', { concept_map });
    // Keep the layout of saved views readable after the project disables new views.
    const views = !!definition.views && concept_map.view !== 'none';
    const docType = views ? definition : { ...definition, views: false };
    if (type === 'project') {
      this.projectLocator(project.id, key ?? project.id, module);
      key = project.id;
      module = '_';
    } else if (type === 'columns' || type === 'connection') {
      if (type === 'columns' && key === undefined) {
        const scoped = defaultDatabase(project.id, this.store.schemaDatabases(project.id)) + '/common-columns';
        key = this.findHeads({ project: project.id, type, module: '_', key: scoped }).length
          || !this.store.findDocs({ project: project.id, type, module: '_', key: 'common-columns' }).length ? scoped : 'common-columns';
      }
      if (key !== undefined) this.checkDocKey(type, key, module);
      module = '_';
    }
    const doc = key ? this.find({ project: projectId, type, key, module }) : undefined;
    const pattern = docType.view_heading ?? '{view} 탭';
    if (viewNames?.length && !docType.views) throw new LoreError('[뷰]: 이 문서 종류는 뷰를 지원하지 않습니다.');
    if (commonToolbar !== undefined && !viewNames?.length) throw new LoreError('[공통 도구 모음]: 초안의 view_names와 함께 지정하세요.');
    if (viewNames?.some(view => /[\x00-\x1f]/u.test(view))) throw new LoreError('[뷰]: 뷰 이름을 한 줄로 적으세요.');
    const draft = viewNames?.map(view => '## ' + pattern.replace('{view}', () => viewLabel(view))).join('\n');
    const scoped = draft !== undefined || doc ? docViews(markdownLines(draft ?? doc!.content),
      draft === undefined ? definition : docType, commonToolbar, true, draft === undefined) : undefined;
    if (viewNames?.length && scoped?.views.length !== viewNames.length) throw new LoreError('[뷰]: 뷰 이름을 한 줄로 중복 없이 적으세요.');
    const requested = new Set(include ?? (!doc || draft !== undefined ? ['template'] : []));
    const template = requested.has('template') ? docTemplate(bundle, docType,
      scoped?.views.map(view => view.heading.title) ?? [], !!(commonToolbar || scoped?.toolbarTable)) : undefined;
    if (template && scoped?.views.length && docType.view_template) {
      const { locations } = docViews(markdownLines(template), docType);
      scoped.sections.sort((a, b) => (locations.get(a.title)?.index ?? Infinity) - (locations.get(b.title)?.index ?? Infinity));
    }
    const exampleName = docType.example ?? (definition.views ? bundle.body.example : undefined);
    const example = requested.has('example') && exampleName ? bundle.files[exampleName] : undefined;
    const exampleJson = example && exampleName ? bundle.files[exampleName.replace(/\.md$/u, '.ledger.json')] : undefined;
    let example_ledger: Ledger | undefined;
    if (exampleJson !== undefined) {
      let value: unknown;
      try { value = JSON.parse(exampleJson.replace(/^\uFEFF/u, '')); }
      catch { throw new LoreError('[example_ledger] JSON 형식이 올바르지 않습니다. 프로필의 예시 장부를 확인하세요.'); }
      guardSecrets('', { example_ledger: value });
      example_ledger = parse(ledgerSchema, withoutChecklist(value));
    }
    return {
      project: project.id, profile: bundle.body.id, profile_version: bundle.body.version, type,
      key: doc?.key ?? (key === undefined ? undefined : scopedDocKey(type, key)), module: doc?.module ?? module ?? (key ? '_' : undefined),
      routes: bundle.body.routes.filter(item => item.target === type || item.target === 'no_source'),
      exists: !!doc, thresholds: qualityThresholds(bundle.body.quality), markers,
      sections: (scoped?.sections ?? docType.sections).map(section => ({ id: section.title, ...section })),
      views, view_heading: views ? pattern : undefined,
      concept_map, terms: projectTerms(project),
      ...(requested.has('template') ? {
        template,
        template_scope: scoped?.views.length && docType.view_template ? 'views' : 'single',
      } : {}),
      guide: requested.has('guide') ? bundle.files['guide.md'] : undefined,
      example,
      example_ledger,
      example_warning: requested.has('example') && !example ? '이 문서 종류에는 제공되는 예시가 없습니다.' : undefined,
      current: doc && { version: doc.version, hash: doc.hash, completeness: doc.completeness, sections: doc.sections },
    };
  }

  private find(locator: Locator, aliases = true) {
    const matches = this.findHeads(locator, aliases);
    if (matches.length > 1) {
      throw new LoreError(`[${locator.project}/${locator.key}] 문서가 여러 개입니다: ${matches.map(doc => `${doc.type}/${doc.module}`).join(', ')}. type 또는 module을 지정하세요.`);
    }
    return matches.length ? this.store.getDocument(matches[0].id) : undefined;
  }

  private findHeads(locator: Locator, aliases = true) {
    const exact = this.store.findDocs(locator);
    if (exact.length || !locator.key.includes('/') || (locator.module !== undefined && locator.module !== '_')) return exact;
    const types = ['connection', 'columns'].filter(type => locator.type === undefined || locator.type === type);
    if (!types.length) return exact;
    const normalized = types.flatMap(type => {
      const key = scopedDocKey(type, locator.key);
      return key !== locator.key && docKey.safeParse(key).success ? this.store.findDocs({ ...locator, type, key }) : [];
    });
    if (normalized.length || !aliases) return normalized;
    // Old spellings are only a fallback. Never coalesce names that now have separate docs.
    return this.store.listDocs(locator.project).filter(doc => {
      if (doc.module !== '_' || !types.includes(doc.type)) return false;
      const alias = legacyDocAlias(doc.type, doc.key);
      return alias !== undefined && sameId(alias, scopedDocKey(doc.type, locator.key, true));
    });
  }

  private projectLocator(project: string, key: string, module?: string) {
    if (!sameId(key, project) || (module !== undefined && module !== '_')) {
      throw new LoreError('[프로젝트 개요] key는 프로젝트 ID, module은 _로 지정하세요.');
    }
    return { project, type: 'project', key: project, module: '_' } as const;
  }

  private checkDocKey(type: string, key: string, module?: string) {
    const parsed = parse(docKey, key);
    // A component key may carry its container under the source tree: `lib/member`.
    if (type !== 'connection' && type !== 'columns') return parsed;
    guardSecrets('', { key });
    if ((module !== undefined && module !== '_') || (type === 'connection' ? !key.includes('/')
      : !sameId(key.split('/').at(-1)!, 'common-columns'))) {
      throw new LoreError(type === 'connection' ? '[외부 연결] key를 종류/이름, module을 _로 지정하세요.'
        : '[공통 컬럼] key를 DB이름/common-columns, module을 _로 지정하세요.');
    }
    return parse(z.strictObject({ key: docKey }), { key: scopedDocKey(type, key) }).key;
  }

  private requireDoc(locator: Locator) {
    const doc = this.find(locator);
    if (!doc) throw new LoreError(`[${locator.project}/${locator.key}] 문서를 찾을 수 없습니다. 키와 모듈을 확인하세요.`);
    return doc;
  }

  get(locator: Locator) {
    this.project(locator.project);
    return this.requireDoc(locator);
  }

  private storedProfile(profile: Profile, doc: DocRecord) {
    if (doc.profile_version === profile.version) return profile;
    const previous = this.store.getProfile(profile.id, doc.profile_version)?.body;
    return previous && Object.hasOwn(previous.doc_types, doc.type) ? previous : profile;
  }

  check(input: Extract<CheckInput, { project: string }>, drafts?: DraftCache) {
    if (input.draft && !drafts) throw new LoreError('[draft] 초안을 사용할 수 없습니다. content와 ledger를 다시 보내세요.');
    const cached = input.draft ? drafts!.get(input.draft, input) : undefined;
    if (input.content !== undefined && input.ledger_patch) guardSecrets('', { ledger_patch: input.ledger_patch });
    const project = this.project(input.project);
    const fromStore = input.content === undefined && !cached;
    const doc = fromStore ? this.requireDoc(input) : this.find(cached ? { ...input, module: cached.resolvedModule } : input);
    const correction = fromStore && input.type && (input.edits || input.ledger_patch || input.ledger) ? doc : undefined;
    const stored = fromStore && !correction;
    const bundle = getProfile(this.store, project.profile);
    const profile = stored && doc ? this.storedProfile(bundle.body, doc) : bundle.body;
    const { id, type } = docType(profile, doc?.type ?? input.type);
    const key = doc?.key ?? scopedDocKey(id, input.key);
    const source = cached?.content ?? input.content ?? doc!.content;
    const content = normalize(cached || correction ? editContent(source, input) : source);
    const parsed = parseMarkdown(content);
    const captures = input.captures ?? cached?.captures;
    const previous = cached ?? (fromStore || input.ledger_patch ? doc : undefined);
    const base = input.ledger ?? previous?.ledger;
    const { quality, ledger } = checkContent(content, parsed, type, profile, key,
      doc ? this.store.listAssets(doc.id, doc.version) : [], captures, base, id, stored, input.key, input.ledger_patch);
    quality.rules.push(this.sharedSentences(project.id, parsed.lines, doc?.id, bundle.files));
    const draft = !stored && input.type && drafts ? drafts.keep({
      project: project.id, type: id, key: input.key, module: input.module, resolvedModule: doc?.module ?? input.module ?? '_',
      content, captures, ledger, baseVersion: cached ? cached.baseVersion : doc?.version,
    }) : undefined;
    return { project: project.id, key, type: id, module: doc?.module ?? input.module,
      version: fromStore ? doc?.version : undefined, hash: cached || correction ? hash(content) : stored ? doc?.hash : undefined,
      ...(correction ? { base_hash: correction.hash } : {}),
      ...(draft ? { draft } : {}),
      profile: profile.id, profile_version: profile.version,
      completeness: stored ? doc?.completeness : undefined,
      open_count: stored ? doc?.open_count : undefined, ...quality };
  }

  // A sentence copied into three or more other docs of the project (outside the profile's own templates) is a sign the
  // bodies were stamped from one script rather than read and written per component.
  private sharedSentences(projectId: string, content: string[], selfId: number | undefined, files: Record<string, string>) {
    const sentences = (lines: string[]) => {
      const found = new Map<string, { line: number; response: boolean }>();
      let end = 0;
      let responseCells: boolean[] = [];
      // The change history follows the template's dated pattern in every doc; it is not stamped content.
      let history = false;
      for (const [index, line] of lines.entries()) {
        const heading = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/u.exec(line);
        if (heading) { history = canonicalHeading(heading[1]) === canonicalHeading('변경 이력'); continue; }
        if (history) continue;
        const header = index >= end && tableStarts(lines, index);
        if (header) {
          end = tableEnd(lines, index);
          const headers = tableCells(line).map(cell => cell.replace(/^\*\*|\*\*$/gu, ''));
          const errors = headers.some(cell => ['상황', '오류', '상황/오류'].includes(cell));
          responseCells = headers.map(cell => ['응답', '응답 본문', '응답 내용', '본문'].includes(cell)
            || errors && ['결과', '메시지'].includes(cell)
            || cell === '내용' && headers.includes('결과') && headers.includes('조건'));
        }
        if (/^\s*(?:<!--|---|\|\s*-{3})/u.test(line)) continue;
        const tableRow = index < end && !header;
        const parts = tableRow || header || /^\s*\|/u.test(line) ? tableCells(line) : line.split(/(?<=[.!?。])\s+/u);
        for (const [at, part] of parts.entries()) {
          const response = tableRow && (responseCells[at] ?? false);
          const prose = response ? part : part.replace(/^\s*(?:[-+*]|\d+\.)\s+/u, '').trim();
          const sentence = response ? prose : prose.replace(codeSpans, '`…`');
          if (sentence.length >= 20 && /[가-힣]/u.test(sentence) && !containsSecret(prose)
            && (!found.has(sentence) || !response && found.get(sentence)!.response)) {
            found.set(sentence, { line: index + 1, response });
          }
        }
      }
      return found;
    };
    const template = Object.values(files).join('\n');
    const mine = [...sentences(content)].filter(([sentence, { response }]) => !template.includes(response ? sentence : sentence.replace(/`…`/gu, '')));
    const counts = new Map<string, number>();
    const ids = mine.length ? this.store.listDocs(projectId)
      .filter(head => head.id !== selfId && !['project', 'connection', 'columns'].includes(head.type)).map(head => head.id) : [];
    for (const body of ids.length < 3 ? [] : this.store.readBodies(ids)) {
      const other = sentences(markdownLines(body));
      for (const [sentence, { response }] of mine) {
        const match = other.get(sentence);
        if (match && !(response && match.response)) counts.set(sentence, (counts.get(sentence) ?? 0) + 1);
      }
    }
    const issues = mine.filter(([sentence]) => (counts.get(sentence) ?? 0) >= 3).map(([sentence, { line }]) =>
      ({ section: '', line, reason: `다른 문서 ${counts.get(sentence)}건에 같은 문장이 있습니다. 구성요소마다 읽고 쓰세요: ${sentence.slice(0, 60)}` }));
    return { rule: 'shared_sentences', pass: issues.length === 0, severity: 'warning' as const, issues };
  }

  assetList(locator: Locator & { version?: number }) {
    const doc = this.get(locator);
    const version = locator.version ?? doc.version;
    if (version > doc.version) throw new LoreError('[화면 이미지]: 저장된 문서 버전을 지정하세요.');
    return { project: doc.project, type: doc.type, module: doc.module, key: doc.key, version,
      assets: this.store.listAssets(doc.id, version) };
  }

  assetPut(input: AssetPut) {
    const { doc, assets, duplicate } = this.attachAssets({ ...input, assets: [input] });
    return { doc, asset: assets[0], duplicate };
  }

  private attachAssets(input: AssetBatch) {
    const uploads = input.assets.map(item => {
      const decoded = decodeImage(item.image, item.capture.image);
      guardSecrets(decoded.svg ?? '', { view: item.view, capture: item.capture }, 'image');
      return { ...item, decoded };
    });
    return this.store.transaction(() => {
      const project = this.project(input.project);
      const doc = this.requireDoc(input);
      if (input.base_hash !== doc.hash) throw new LoreError('[화면 이미지]: base_hash가 현재 본문과 다릅니다. 최신 문서를 다시 읽으세요.');
      const profile = getProfile(this.store, project.profile).body;
      const { type } = docType(profile, doc.type);
      const existing = this.store.listAssets(doc.id, doc.version);
      const names = new Set<string>();
      const planned = uploads.map(({ view, capture, decoded }) => {
        if (!sameId(capture.doc_key, doc.key)) throw new LoreError('[화면 이미지]: capture.doc_key를 문서 키에 맞추세요.');
        const label = viewLabel(view);
        if (viewLabel(capture.view) !== label) throw new LoreError('[화면 이미지]: view의 뷰 이름을 capture.view와 맞추세요.');
        if (names.has(label.toLowerCase())) throw new LoreError('[화면 이미지]: 같은 뷰의 캡처는 한 개만 지정하세요.');
        names.add(label.toLowerCase());
        const current = existing.find(asset => sameId(viewLabel(asset.view), label));
        if (current && viewLabel(current.view) !== label) throw new LoreError('[화면 이미지]: 기존 뷰 이름과 철자까지 동일하게 지정하세요.');
        const storedView = current?.view ?? capture.view;
        return { current, capture: { ...capture, view: storedView }, decoded };
      });
      const siblings = existing.filter(asset => !names.has(viewLabel(asset.view).toLowerCase()));
      let layout = docViews(markdownLines(doc.content), type);
      if (!layout.views.length && siblings.length + planned.length > 1) {
        throw new LoreError('[화면 이미지]: 여러 캡처는 뷰별 제목이 있는 문서에만 등록할 수 있습니다.');
      }
      const changed: AssetWrite[] = [];
      const assets: AssetMeta[] = [];
      let content = doc.content;
      const numbered = [...siblings];
      for (const [index, { current, capture: draft, decoded }] of planned.entries()) {
        const capture = numberCapture(draft, [...numbered, ...planned.slice(index + 1)]);
        const view = capture.view;
        const sha256 = hash(decoded.content);
        const asset: AssetWrite = { view, filename: hash(view) + '-' + sha256 + '.' + decoded.ext,
          mime: decoded.mime, sha256, capture, content: decoded.content };
        const updated = insertCapture(content, layout, asset, doc.key);
        if (current?.sha256 === sha256 && current.filename === asset.filename
          && JSON.stringify(current.capture) === JSON.stringify(capture) && updated === content) {
          assets.push(current);
          numbered.push(current);
          continue;
        }
        const { content: _content, ...meta } = asset;
        const entry = { ...meta, version: doc.version + 1 };
        assets.push(entry);
        numbered.push(entry);
        changed.push(asset);
        content = updated;
        if (index + 1 < planned.length) layout = docViews(markdownLines(content), type);
      }
      if (!changed.length) return { doc, duplicate: true, assets };
      const saved = this.save({
        project: doc.project, type: doc.type, key: doc.key, module: doc.module, base_hash: input.base_hash,
        content,
      }, false, { changes: changed, assets: numbered });
      return { doc: saved, duplicate: false, assets };
    });
  }

  putAndExport(input: AssetPut): ReturnType<Lore['assetCopy']> & { asset: ReturnType<typeof assetSummary> };
  putAndExport(input: AssetBatch): ReturnType<Lore['assetCopy']> & { assets: ReturnType<typeof assetSummary>[] };
  putAndExport(input: AssetPut | AssetBatch): ReturnType<Lore['assetCopy']>
    & ({ assets: ReturnType<typeof assetSummary>[] } | { asset: ReturnType<typeof assetSummary> });
  putAndExport(input: AssetPut | AssetBatch) {
    if ('assets' in input) {
      const { doc, assets, duplicate } = this.attachAssets(input);
      return { ...this.assetCopy(doc, duplicate), assets: assets.map(assetSummary) };
    }
    const { doc, asset, duplicate } = this.assetPut(input);
    return { ...this.assetCopy(doc, duplicate), asset: assetSummary(asset) };
  }

  private assetCopy(doc: DocRecord, duplicate: boolean) {
    const copy = tryCopy(doc.version, () => this.exportDoc(doc));
    return { project: doc.project, key: doc.key, type: doc.type, module: doc.module, version: doc.version,
      hash: doc.hash, history_id: doc.history_id, completeness: doc.completeness, open_count: doc.open_count,
      duplicate, export: copy };
  }

  // File hashes come from where the source is: the server never opens a project file.
  ledger(locator: Locator, inputs: { name: string; content: string }[], scopeOnly = false, sections?: string[],
    hashes: { path: string; hash: string }[] = []) {
    const doc = scopeOnly ? undefined : this.get(locator);
    const project = doc?.project ?? this.project(locator.project).id;
    guardSecrets('', { project: locator.project, key: locator.key, hashes: hashes.map(({ path }) => path),
      inputs: inputs.map(({ name }) => ({ name })), sections });
    if (scopeOnly && sections !== undefined) throw new LoreError('[sections] 이 옵션은 저장된 장부를 조회할 때만 사용하세요.');
    const supplied = new Map(hashes.map(item => [item.path, item.hash]));
    if (supplied.size !== hashes.length) throw new LoreError('[장부] hashes의 path를 중복 없이 지정하세요.');
    if (!doc) {
      const matched = locator.type === 'connection' || locator.type === 'columns' ? this.findHeads(locator) : [];
      const key = matched.length === 1 ? matched[0].key : scopedDocKey(locator.type ?? '', locator.key);
      return { project, key, scope: ledgerScope(supplied, inputs), ledger: undefined };
    }
    return { ...this.ledgerView(doc, sections, hashes.length > 0 || inputs.length > 0, ledger => ledgerReuse(ledger, supplied, inputs)) };
  }

  private ledgerView(doc: ReturnType<Lore['get']>, sections: string[] | undefined, reuseChecked: boolean,
    reuse: (ledger: Ledger) => ReturnType<typeof ledgerReuse>) {
    const storedNames = new Set(doc.sections.map(item => item.section));
    const selected = sections && new Set(sections.map(section => storedNames.has(section) ? section
      : doc.sections.find(item => canonicalHeading(item.section) === canonicalHeading(section))?.section));
    if (selected?.has(undefined)) {
      throw new LoreError('[sections] 저장된 장부의 섹션 이름을 지정하세요.');
    }
    const ledger = doc.ledger && (selected ? {
      scope: doc.ledger.scope,
      findings: doc.ledger.findings.filter(item => selected.has(item.section)),
    } : doc.ledger);
    return {
      project: doc.project, key: doc.key, version: doc.version, hash: doc.hash, reuse_checked: reuseChecked,
      ledger: !ledger ? null : reuseChecked ? reuse(ledger) : {
        ...ledger, findings: ledger.findings as (Ledger['findings'][number] & { reusable?: boolean })[],
        open: ledger.findings.filter(isOpen).map(item => item.id),
      },
    };
  }

  history(project: string, target?: string, type?: string, limit?: number, module?: string) {
    const id = this.project(project).id;
    const matches = target?.includes('/') ? this.findHeads({ project: id, key: target, type, module }) : [];
    const key = matches.length === 1 ? matches[0].key : target === undefined || (module && module !== '_') ? target
      : scopedDocKey(type ?? (target.toLowerCase().endsWith('/common-columns') ? 'columns' : 'connection'), target);
    const history = this.store.listHistory(id, key, type, limit === undefined ? undefined : Math.min(limit + 1, Number.MAX_SAFE_INTEGER), module);
    return limit === undefined ? { project: id, history }
      : { project: id, history: history.slice(0, limit), truncated: history.length > limit };
  }

  brief(locator: Locator) {
    const project = this.project(locator.project);
    const doc = this.requireDoc(locator);
    const profile = getProfile(this.store, project.profile).body;
    const { type } = docType(this.storedProfile(profile, doc), doc.type);
    const changed = this.store.countHistorySince(doc);
    const layout = docViews(markdownLines(doc.content), type, false, false, true);
    const overview = layout.sections.filter(section => section.brief)
      .map(section => '## ' + section.title + '\n' + sectionText(doc.content, layout, section.title).trim()).join('\n\n');
    const header = `[lore ${doc.type}/${doc.key} v${doc.version} · ${doc.completeness} · 확인 필요 ${doc.open_count}]`;
    const body = (overview || doc.content).replace(/^\s*<!--\s*\/?lore:screen\b[^\n]*-->[ \t]*\n?/gmu, '').trim().split('\n');
    const truncated = body.length > 38;
    return {
      project: doc.project, key: doc.key, version: doc.version, hash: doc.hash, completeness: doc.completeness,
      open_count: doc.open_count, history_since_update: changed, truncated,
      summary: [header, `프로젝트: ${doc.project} · 갱신 후 이력 ${changed}건`,
        ...(truncated ? [...body.slice(0, 37), '… (생략: docs_get으로 전체 본문을 읽으세요.)'] : body)].join('\n'),
    };
  }

  save(input: SaveInput, imported = false, capture?: { changes: AssetWrite[]; assets: AssetMeta[] }): DocRecord & {
    section_issues: Issue[]; module_registration?: { project: string; module: string };
  } {
    guardSecrets(input.content, input);
    return this.store.transaction(() => {
      const project = this.project(input.project);
      const profile = getProfile(this.store, project.profile).body;
      const type = Object.hasOwn(profile.doc_types, input.type) && profile.doc_types[input.type];
      if (!type) throw new LoreError(`[${project.id}] 프로필에 없는 문서 종류입니다: ${input.type}`);
      const normalizedKey = this.checkDocKey(input.type, input.key, input.module);
      const current = this.find(input.type === 'project' ? this.projectLocator(project.id, input.key, input.module) : input, !input.initial);
      if (imported && current) throw new LoreError(`[${input.key}] 이미 문서가 있습니다. import는 최초 등록에만 사용할 수 있습니다.`);
      const module = current?.module ?? input.module ?? '_';
      const key = current?.key ?? (input.type === 'project' ? project.id : normalizedKey);
      if (!current && this.findHeads({ project: input.project, module, key }, false).length) {
        throw new LoreError(`[${module}/${key}] 같은 사본 경로를 사용하는 다른 문서가 있습니다.`);
      }
      if (input.ledger && input.ledger_patch) throw new LoreError('[장부] ledger와 ledger_patch 중 하나만 지정하세요.');
      const authored = normalize(input.content);
      if (input.type === 'project') guardSecrets(authored, []);
      const content = input.type === 'project'
        ? renderLibraryBlock(authored, this.store.latestLibraries(project.id), profile.framework_assemblies) : authored;
      const assets = capture ? capture.assets
        : current ? this.store.listAssets(current.id, current.version) : [];
      const parsed = parseMarkdown(content);
      const { layout, quality } = evaluateParsedDoc(parsed, content, type, profile.quality, key, assets, undefined, false, input.key);
      guardQuality(quality);
      const ledger = input.ledger_patch ? patchLedger(layout, current?.ledger, input.ledger_patch)
        : input.ledger ?? ledgerSectionAliases(current?.ledger, layout.sections) ?? null;
      if (input.type === 'connection') guardConnection(content, { key, title: input.title, ledger });
      const history = input.history_id === undefined ? undefined : this.store.getHistory(project.id, input.history_id);
      if (input.history_id !== undefined && !history) {
        throw new LoreError('[이력] 현재 프로젝트에서 history_id를 찾을 수 없습니다.');
      }
      if (history && !history.targets.some(target => matchesHistoryTarget(target, { id: current?.id, type: input.type, key, module }))) {
        throw new LoreError(`[이력] 이력 #${history.hist_no}의 대상에 이 문서(${input.type}/${key})가 없습니다.`);
      }
      const untrackedCopy = current?.ledger === null && !history && ledger === null;
      guardParsedSave(parsed, input, content, layout.sections, current, ledger, history, imported || untrackedCopy, layout.locations,
        input.type === 'project' ? withoutLibraryBlock : undefined);
      const { section_issues, ...status } = state(layout.sections, ledger);
      const register = !current && isUnit(input.type)
        && !Object.keys(project.settings.modules ?? {}).some(code => sameId(code, module))
        && !this.hasModuleDoc(project.id, module);
      const id = this.store.writeDocument({
        current, pc: this.pc, project: project.id, type: input.type, module, key, content, ledger,
        title: input.title ?? current?.title ?? layout.headings.find(heading => heading.level === 1)!.title,
        hash: hash(content), version: (current?.version ?? 0) + 1,
        history_id: history?.history_id ?? null, profile_version: profile.version, worker: this.worker(),
        created_at: new Date().toISOString(), ...status,
      });
      for (const asset of capture?.changes ?? []) this.store.writeAsset(id, current!.version + 1, asset);
      return { ...this.store.getDocument(id), section_issues,
        ...(register ? { module_registration: { project: project.id, module: module + '=<name>' } } : {}) };
    });
  }

  private worker(): string {
    return this.config.worker ?? userInfo().username;
  }

  // `source` holds the manifests an agent sent, or for the CLI a folder on this machine.
  scanLibraries(projectId: string, source: ManifestSource) {
    const project = this.project(projectId);
    const profile = getProfile(this.store, project.profile).body;
    const { scanned_files, manifests, ...snapshot } = scanLibraries(source, profile.dependency_sources);
    const { rows } = snapshot;
    const scanned_at = new Date().toISOString();
    const worker = this.worker();
    const { snapshot_id, history, updated } = this.store.transaction(() => {
      const changes = libraryChanges(this.store.latestLibraries(project.id)?.rows ?? [], rows);
      const snapshot_id = this.store.writeLibrarySnapshot(project.id, scanned_at, worker, snapshot);
      const history = changes.length ? this.store.writeHistory({
        project: project.id, kind: '수정', what: '외부 라이브러리 버전이 바뀌었습니다.',
        why: '이전 스냅샷과 현재 스냅샷에 기록된 버전 또는 버전 범위를 비교했습니다.',
        before: changes.map(row => `${row.name} (${row.file}): ${row.from}`).join('\n'),
        after: changes.map(row => `${row.name} (${row.file}): ${row.to}`).join('\n'),
        files: [...new Set(changes.map(row => row.file))], targets: [{ type: 'library', key: '외부 라이브러리' }],
        worker, recorded_at: scanned_at, fingerprint: hash(`library/${snapshot_id}`),
      }) : undefined;
      const current = this.find(this.projectLocator(project.id, project.id));
      if (!current) return { snapshot_id, history };
      const content = renderLibraryBlock(current.content, snapshot, profile.framework_assemblies);
      if (current.content === content) return { snapshot_id, history };
      this.store.writeDocument({ ...current, current, pc: this.pc, content, hash: hash(content),
        version: current.version + 1, history_id: null, created_at: scanned_at, worker });
      return { snapshot_id, history, updated: { ...current, version: current.version + 1 } };
    });
    const copy = updated && tryCopy(updated.version, () => this.exportDoc(updated));
    return { project: project.id, snapshot_id, scanned_files, manifests, library_count: rows.length,
      unknown_versions: rows.filter(row => !row.version).length,
      history: history && { history_id: history.history_id, hist_no: history.hist_no },
      overview: copy };
  }

  private recordChange(project: string, worker: string, recorded_at: string, what: string,
    snapshot: number, id: string, db?: string) {
    this.store.writeHistory({ project, kind: '수정', what, files: [], worker, recorded_at,
      why: db === undefined ? '이전 코드 마스터 스냅샷과 비교했습니다.' : '이전 DB 스키마 스냅샷과 비교했습니다.',
      targets: [db === undefined ? { type: 'code_group', key: id } : { type: 'table', key: '테이블 ' + id, part: db }],
      fingerprint: hash(JSON.stringify([db === undefined ? 'codes' : 'schema', snapshot, id])) });
  }

  putSchema({ project: projectId, db: named, content }: { project: string; db?: string; content: SchemaSnapshot }) {
    guardSchema(projectId, content, named);
    const project = this.project(projectId).id;
    const worker = this.worker();
    const importedAt = new Date().toISOString();
    return this.store.transaction(() => {
      const databases = this.store.schemaDatabases(project);
      const first = databases.find(db => db !== null);
      const db = named === undefined ? defaultDatabase(project, databases) : databases.find(db => db && sameId(named, db)) ?? named;
      const changes = schemaChanges(this.store.latestSchema(project, db, !first || sameId(first, db)), content);
      const snapshot_id = this.store.writeSchemaSnapshot(project, named === undefined && !first ? undefined : db, importedAt, worker, content);
      for (const { name, what } of changes) this.recordChange(project, worker, importedAt, what, snapshot_id, name, db);
      return { project, db, snapshot_id, table_count: content.tables.length,
        column_count: content.tables.reduce((count, table) => count + table.columns.length, 0), changed_tables: changes.length };
    });
  }

  putCodes({ project: projectId, content }: { project: string; content: CodesSnapshot }) {
    guardCodes(projectId, content);
    const project = this.project(projectId).id;
    const worker = this.worker();
    const importedAt = new Date().toISOString();
    return this.store.transaction(() => {
      const changes = codeChanges(this.store.latestCodes(project), content);
      const snapshot_id = this.store.writeCodesSnapshot(project, importedAt, worker, content);
      for (const { id, what } of changes) this.recordChange(project, worker, importedAt, what, snapshot_id, id);
      return { project, snapshot_id, group_count: content.groups.length,
        code_count: content.groups.reduce((count, group) => count + group.codes.length, 0), changed_groups: changes.length };
    });
  }

  addHistory(input: HistoryInput, now = new Date()) {
    guardSecrets('', input);
    return this.store.transaction(() => {
      const project = this.project(input.project);
      const profile = getProfile(this.store, project.profile).body;
      if (input.corrects_history_id !== undefined && !this.store.getHistory(project.id, input.corrects_history_id)) {
        throw new LoreError('[이력] 현재 프로젝트에서 corrects_history_id를 찾을 수 없습니다.');
      }
      const unique = new Map<string, HistoryTarget>();
      const normalized = input.targets.map(target => ['connection', 'columns'].includes(target.type)
        ? { ...target, key: this.checkDocKey(target.type, target.key, target.module) } : target);
      for (const [index, target] of input.targets.entries()) {
        if (!profile.history_target_types.includes(target.type)) {
          throw new LoreError(`[${target.key}] 프로필에 없는 이력 대상 종류입니다: ${target.type}`);
        }
        const matches = this.findHeads({ project: project.id, ...target });
        const match = matches.length === 1 ? matches[0] : undefined;
        const key = match?.key ?? normalized[index].key;
        const doc_id = match?.id;
        const module = match?.module ?? target.module;
        unique.set(JSON.stringify([target.type, key.toLowerCase(), module?.toLowerCase(), target.part, doc_id]),
          { type: target.type, key, part: target.part, module, doc_id });
      }
      const worker = this.worker();
      const fingerprint = hash(JSON.stringify({
        ...input, project: project.id, worked_at: undefined, worker,
        files: [...new Set(input.files)].sort(),
        targets: [...new Set(normalized.map(target => JSON.stringify([target.type, target.key.toLowerCase(), target.part, target.module?.toLowerCase()])))].sort(),
      }));
      const recent = this.store.findRecentHistory(project.id, fingerprint, new Date(now.getTime() - 10 * 60_000).toISOString());
      if (recent) return { ...recent, duplicate: true, suggestions: [] };
      const targets = [...unique.values()];
      const row = this.store.writeHistory({
        ...input, project: project.id, targets, worker, fingerprint, recorded_at: now.toISOString(),
        worked_at: input.worked_at && new Date(input.worked_at).toISOString(),
      });
      const proposals = new Map<string, { type: string; key: string }>();
      for (const { type, key } of targets) {
        if (!this.store.findDocs({ project: project.id, type, key }).length && this.store.listHistory(project.id, key, type, 4).length === 3) {
          proposals.set(`${type}/${key.toLowerCase()}`, { type, key });
        }
      }
      return { ...row, duplicate: false, suggestions: [...proposals.values()] };
    });
  }

  exportDoc(head: DocHead) {
    const doc = this.store.getDocument(head.id);
    const root = resolve(this.home, this.config.export_root ?? 'export');
    let path = join(root, doc.project, doc.module, `${doc.key}.md`);
    let failure: string | undefined;
    try {
      const safeProject = parse(segment, doc.project);
      const safeModule = parse(segment, doc.module);
      const keyParts = parse(docKey, doc.key).split('/');
      const safeKey = keyParts.pop()!;
      const keyFolders = keyParts.map(part => part + '~');
      path = resolve(root, safeProject, safeModule, ...keyFolders, `${safeKey}.md`);
      if (!contains(root, path)) {
        throw new LoreError(`사본 경로가 export_root 밖에 있습니다: ${path}`);
      }
      mkdirSync(root, { recursive: true });
      if (!lstatSync(root).isDirectory()) throw new LoreError(`사본 루트는 실제 폴더여야 합니다: ${root}`);
      function directory(folder: string) {
        try {
          if (!lstatSync(folder).isDirectory()) throw new LoreError(`사본 하위 경로는 실제 폴더여야 합니다: ${folder}`);
        } catch (error) {
          if (!missing(error)) throw error;
          mkdirSync(folder);
        }
      }
      const projectFolder = join(root, safeProject);
      let folder = join(projectFolder, safeModule);
      directory(projectFolder);
      directory(folder);
      for (const part of keyFolders) {
        folder = join(folder, part);
        directory(folder);
      }
      const assets = this.store.readAssets(doc.id, doc.version);
      if (assets.length) {
        const assetFolder = join(folder, safeKey + '.assets');
        directory(assetFolder);
        for (const asset of assets) {
          const filename = join(assetFolder, parse(segment, asset.filename));
          if (hash(asset.content) !== asset.sha256) throw new LoreError('[화면 이미지]: 저장된 이미지 해시가 일치하지 않습니다.');
          writeAtomic(filename, asset.content);
          if (hash(readFileSync(filename)) !== asset.sha256) throw new LoreError('[화면 이미지]: 내보낸 이미지 해시가 일치하지 않습니다.');
        }
      }
      writeAtomic(path, doc.content);
      if (hash(readFileSync(path)) !== doc.hash) throw new LoreError('사본 해시가 저장된 본문 해시와 다릅니다.');
    } catch (error) { failure = errorText(error); }
    // Read the head after writing: a version saved meanwhile makes this copy stale.
    if (!failure) failure = this.store.transaction(() => {
      const latest = this.store.readHead(doc.id);
      return latest.version !== doc.version || latest.hash !== doc.hash
        ? `사본 생성 중 문서가 바뀌었습니다 (사본 v${doc.version}, 최신 v${latest.version}).` : undefined;
    });
    return { status: failure ? '대기' as const : '완료' as const, path, hash: doc.hash, version: doc.version, error: failure };
  }
}
