import { z } from 'zod';
import { basename, dirname, join } from 'node:path';
import { wikiModuleCode } from './config.js';
import { guardSecrets, markers } from './guard.js';
import { isOpen } from './ledger.js';
import { hash } from './files.js';
import { markdownLines, visibleHeadings } from './markdown.js';
import { docKey, legacyDocAlias, LoreError, parse, sameId, scopedDocKey, segment } from './model.js';
import { getProfile } from './profile.js';
import { defaultDatabase, type SchemaTable } from './schema.js';
import { addMember, append, agreedLabel, labelList, resolveWikiLinks, wikiMember } from './wiki-graph.js';
import { docBody, docMap, homeMap, markedStatus, totals, type Outlets } from './wiki-summary.js';
import {
  anchorPart, asObject, authoredSection, columnId, commonColumnLabels, connectionSections, connectionsTitle, describe, docTableLabel,
  hasPage, historyRows, kindTitle, label, lines, link, mappingSections, objectId, overviewModules,
  overviewModuleTable, navPage, navLink, nodeSize, treePage, properties, screenLink, docFile, projectHomeFile, moduleFile, groupFile, keyParts, docGroup, connectionFile, tableDescription, tableLabelColumn, tableSections, withoutSection,
  type Connection, type ObjectPage, type Screen, type SharedObject, type TableRef,
} from './wiki-render.js';
import type { DocRecord, Store } from '../store/store.js';

export function projectFolder(root: string, project: string) {
  const id = parse(segment, project);
  return join(root, /^(?:~|index\.md$|\.lore-wiki\.json$)/iu.test(id) ? '~' + id : id);
}

export function* planWiki(store: Store, root: string, projectId?: string) {
  const knownProjects = new Map(store.listProjects().map(project => [project.id.toLowerCase(), project]));
  const projects = [...knownProjects.values()].filter(project => projectId === undefined || sameId(project.id, projectId));
  const headsByProject = new Map<string, number[]>();
  for (const head of store.listDocs()) {
    const key = head.project.toLowerCase();
    append(headsByProject, key, head.id);
  }
  for (const project of projects) {
    const folder = projectFolder(root, project.id);
    const home = projectHomeFile(folder);
    const historyPage = join(folder, '_' + basename(folder) + '-history.md');
    const unknownsPage = join(folder, '_' + basename(folder) + '-unknowns.md');
    const profile = getProfile(store, project.profile).body;
    const role = (doc: DocRecord) => {
      const name = profile.doc_types[doc.type]?.role?.toLowerCase();
      if (name === 'external connection') return 'connection';
      if (name === 'common columns for one database') return 'columns';
      if (name === 'ui' || name === 'page') return 'screen';
      if (!name || name === 'endpoint' || name === 'command') return 'component';
      return name === 'screen' || name === 'routine' || name === 'project' || name === 'connection' || name === 'columns' ? name : 'component';
    };
    const isScreen = (doc: DocRecord) => ['screen', 'component'].includes(role(doc));
    const isRoutine = (doc: DocRecord) => role(doc) === 'routine';
    const history = store.listHistory(project.id);
    const screens: Screen[] = [];
    const modules = new Map<string, Screen[]>();
    let overview: DocRecord | undefined;
    const objects = new Map<string, ObjectPage>();
    const files = new Map<string, string>();
    const docs = (headsByProject.get(project.id.toLowerCase()) ?? []).map(id => store.getDocument(id));
    const docKeys = new Map<string, DocRecord | undefined>();
    const memberKeys = new Map<string, DocRecord | undefined>();
    const groupFolders = new Set<string>();
    for (const doc of docs) {
      const key = doc.key.toLowerCase();
      docKeys.set(key, docKeys.has(key) ? undefined : doc);
      if (isScreen(doc) || isRoutine(doc)) {
        memberKeys.set(key, memberKeys.has(key) ? undefined : doc);
        const group = docGroup(doc.key);
        if (group) groupFolders.add(join(doc.module, group).toLowerCase());
      }
    }
    const databases = store.schemaDatabases(project.id);
    const defaultDb = defaultDatabase(project.id, databases);
    const schemaNames = new Set(databases.map(db => db ?? defaultDb));
    const connections = new Map<string, Connection>();
    const aliases = new Map<string, Set<Connection>>();
    const legacyAliases = new Map<string, Set<Connection>>();
    const connectionAlias = (key: string, legacy = false) => scopedDocKey('connection', key, legacy).toLowerCase();
    const only = (items: Set<Connection> | undefined) => items?.size === 1 ? items.values().next().value : undefined;
    const connectionFor = (key: string) => connections.get(key.toLowerCase())
      ?? only(aliases.get(connectionAlias(key)) ?? legacyAliases.get(connectionAlias(key, true)));
    const addConnection = (key: string) => {
      const [category, name] = key.split('/');
      const kind = category.toLowerCase();
      const item: Connection = { kind, name, dir: join(folder, '_objects', 'connections', kind, name), uses: new Set() };
      connections.set(key.toLowerCase(), item);
      for (const [index, name] of [[aliases, connectionAlias(key)], [legacyAliases, legacyDocAlias('connection', key)]] as const) {
        if (!name) continue;
        const alias = name.toLowerCase();
        addMember(index, alias, item);
      }
      return item;
    };
    for (const doc of docs) {
      if (role(doc) !== 'connection' || doc.module !== '_') continue;
      const key = parse(docKey, doc.key);
      if (key.includes('/')) addConnection(key).doc = doc;
    }
    const snapshotAliases = new Map<string, number>();
    for (const name of schemaNames) {
      const alias = connectionAlias('db/' + name, true);
      snapshotAliases.set(alias, (snapshotAliases.get(alias) ?? 0) + 1);
    }
    const catalogues = new Map<string, Connection>();
    for (const name of schemaNames) {
      const key = 'db/' + name;
      const alias = connectionAlias(key, true);
      // A legacy name can join a doc to a catalogue, but must never merge two catalogues.
      const db = connections.get(key.toLowerCase()) ?? (snapshotAliases.get(alias) === 1 ? connectionFor(key) : undefined)
        ?? addConnection(key);
      catalogues.set(name.toLowerCase(), db);
      db.catalogue = name;
      db.schema = store.latestSchema(project.id, name, sameId(name, defaultDb));
    }
    const dbKey = (name: string) => (catalogues.get(name.toLowerCase()) ?? connectionFor('db/' + name))?.name.toLowerCase()
      ?? (scopedDocKey('connection', 'db/' + name).slice(3).toLowerCase() || name.toLowerCase());
    const defaultDbKey = dbKey(defaultDb);
    const master = new Map(store.latestCodes(project.id)?.groups.map(group => [group.id.toLowerCase(), group]));
    const commonDocs = new Map<string, DocRecord>();
    for (const doc of docs) {
      if (role(doc) !== 'columns' || doc.module !== '_') continue;
      if (sameId(doc.key, 'common-columns')) {
        if (!commonDocs.has(defaultDbKey)) commonDocs.set(defaultDbKey, doc);
      } else {
        commonDocs.set(dbKey(doc.key.split('/')[0]), doc);
      }
    }
    const common = new Map([...commonDocs].map(([key, doc]) => [key, commonColumnLabels(doc.content)]));
    const tables = new Map<string, TableRef[]>();
    for (const db of connections.values()) {
      for (const schema of db.schema?.tables ?? []) {
        const name = schema.name.toLowerCase();
        append(tables, name, { db, schema });
      }
    }
    const findTable = (ref: string) => {
      const source = ref.trim();
      const key = source.toLowerCase();
      const found = tables.get(key) ?? tables.get(key.replace(/[\[\]]/gu, ''));
      if (found) return found.length === 1 ? found[0] : undefined;
      const slash = key.indexOf('/');
      if (slash < 1) return undefined;
      const name = key.slice(slash + 1);
      return (tables.get(name) ?? tables.get(name.replace(/[\[\]]/gu, '')))
        ?.find(table => dbKey(table.db.name) === dbKey(source.split('/', 1)[0]));
    };
    const columnPaths = new Map<string, { table: TableRef; field: SchemaTable['columns'][number] }>();
    const tableColumns = new Map<TableRef, Map<string, string>>();
    for (const candidates of tables.values()) {
      for (const table of candidates) {
        tableColumns.set(table, new Map(table.schema.columns.map(field => [field.name.toLowerCase(), field.name])));
        for (const field of table.schema.columns) columnPaths.set(columnId(table, field.name), { table, field });
      }
    }
    const findColumn = (ref: string) => {
      const dot = ref.lastIndexOf('.');
      if (dot < 1) return undefined;
      const table = findTable(ref.slice(0, dot));
      if (!table) return undefined;
      const col = ref.slice(dot + 1).toLowerCase();
      const names = tableColumns.get(table)!;
      const name = names.get(col) ?? names.get(col.replace(/^\[|\]$/gu, ''));
      return name ? { table, name } : undefined;
    };
    const objectPage = (object: SharedObject): ObjectPage => {
      const id = objectId(object);
      const file = object.name.startsWith('~') || !segment.safeParse(object.name).success || Buffer.byteLength(object.name) > 240
        ? '~' + hash(id) : object.name;
      // Only a table is written (hasPage); a routine object keeps a path for the type alone.
      const dir = object.kind === 'table' ? join(object.table.db.dir, 'tables') : join(folder, '_objects', object.kind);
      return { object, uses: new Set(), path: join(dir, file + '.md') };
    };
    // The overview and connection docs describe the database itself, so their labels speak for every use.
    const databaseLabels = new Map<string, Map<string, string[]>>();
    const addDatabaseLabels = (doc: DocRecord) => {
      for (const entry of doc.ledger?.columns ?? []) {
        const ref = findTable(entry.db ? entry.db + '/' + entry.table : entry.table);
        if (!ref) continue;
        const id = objectId(asObject(ref));
        if (!databaseLabels.has(id)) databaseLabels.set(id, new Map());
        const labels = databaseLabels.get(id)!;
        const key = entry.column.toLowerCase();
        append(labels, key, entry.label);
      }
    };
    for (const doc of docs) {
      if (role(doc) === 'project') {
        if (sameId(doc.key, project.id) && doc.module === '_') overview = doc;
        addDatabaseLabels(doc);
        continue;
      }
      if (role(doc) === 'connection') addDatabaseLabels(doc);
      if (role(doc) === 'connection' || role(doc) === 'columns') continue;
      const module = wikiModuleCode(doc.module);
      const parts = keyParts(doc.key).map(part => parse(segment, part));
      // keyParts escapes leading tildes, reserving this sibling for a doc named like a library.
      if (parts.length === 1 && groupFolders.has(join(module, parts[0]).toLowerCase())) parts[0] = '~doc-' + parts[0];
      const screen = describe(doc, join(folder, module, ...parts), findTable, findColumn, ref => docKeys.get(ref.toLowerCase()));
      screens.push(screen);
      append(modules, module, screen);
      for (const [id, object] of screen.objects) {
        if (!objects.has(id)) objects.set(id, objectPage(object));
        objects.get(id)!.uses.add(screen);
      }
      for (const entry of doc.ledger?.columns ?? []) {
        const ref = findTable(entry.db ? entry.db + '/' + entry.table : entry.table);
        if (!ref) continue;
        const table = objects.get(objectId(asObject(ref)))!;
        table.columns ??= new Map();
        const key = entry.column.toLowerCase();
        append(table.columns, key, { entry, screen });
      }
    }
    const graph = resolveWikiLinks(docs.filter(doc => isScreen(doc) || role(doc) === 'routine' || role(doc) === 'connection'), name => {
      const ref = findColumn(name);
      return ref && columnId(ref.table, ref.name);
    }, isRoutine, memberKeys);
    const screenById = new Map(screens.map(item => [item.doc.id, item]));
    const units = new Map(screens.filter(item => memberKeys.get(item.doc.key.toLowerCase()) === item.doc)
      .map(item => [item.doc.key.toLowerCase(), item]));
    for (const [id, details] of graph.columns) {
      if (!columnPaths.has(id)) continue;
      const object = asObject(columnPaths.get(id)!.table);
      const key = objectId(object);
      if (!objects.has(key)) objects.set(key, objectPage(object));
      for (const doc of details.docs) {
        const item = screenById.get(doc);
        if (!item) continue;
        objects.get(key)!.uses.add(item);
        item.objects.set(key, object);
      }
    }
    const shared = [...objects.values()].filter(hasPage);
    const columnLink = (id: string, from: string, linker = link) => {
      if (!columnPaths.has(id)) return label(id.replace(/^raw:/u, ''));
      const { table, field: { name } } = columnPaths.get(id)!;
      const path = objects.get(objectId(asObject(table)))!.path;
      const qualifier = tables.get(table.schema.name.toLowerCase())!.length > 1 ? (table.db.catalogue ?? table.db.name) + '/' : '';
      return linker(qualifier + table.schema.name + '.' + name, from, path, '#column-' + anchorPart(name));
    };
    // A common-columns doc names in its opening section the tables it covers; naming none covers the whole database.
    const commonScope = new Map<string, Set<string>>();
    for (const [key, doc] of commonDocs) {
      const named = [...authoredSection(doc.content, '개요').matchAll(/`([^`\n]+)`/gu)]
        .map(([, ref]) => findTable(ref)).filter(table => table !== undefined);
      if (named.length) commonScope.set(key, new Set(named.map(table => objectId(asObject(table)))));
    }
    const databaseLabel = (table: TableRef, key: string) =>
      agreedLabel(databaseLabels.get(objectId(asObject(table)))?.get(key) ?? [], key === tableLabelColumn ? undefined : key);
    const columnLabels = new Map<string, string>();
    for (const [id, { table, field }] of columnPaths) {
      const key = field.name.toLowerCase();
      if (key === tableLabelColumn) continue;
      const entries = objects.get(objectId(asObject(table)))?.columns?.get(key) ?? [];
      // Docs that label the column differently each describe their own use: the database-level common-columns label
      // comes first then, and without one the page lists the docs' labels rather than pick one.
      const labels = entries.map(({ entry }) => entry.label);
      const used = entries.length ? agreedLabel(labels, field.name) : graph.columns.get(id)?.caption;
      const db = dbKey(table.db.name);
      const scope = commonScope.get(db);
      const shared = !scope || scope.has(objectId(asObject(table))) ? common.get(db)?.get(key) : undefined;
      const description = field.description.trim() || databaseLabel(table, key) || used || shared || labelList(labels, field.name);
      if (description) columnLabels.set(id, description);
    }
    const describeColumn = (id: string) => columnLabels.get(id) ?? '';
    // Without a schema or database-level description, docs that name a table differently show their own name
    // next to their link, so the listed names on the page can be traced to the docs that use them.
    const namedPerDoc = new Set(shared.filter(entry => !entry.object.table.schema.description.trim()
      && !databaseLabel(entry.object.table, tableLabelColumn)
      && agreedLabel([...entry.uses].map(item => docTableLabel(entry, item))) === undefined));
    const tableDescriptions = new Map(shared.map(entry =>
      [entry, tableDescription(entry, databaseLabel(entry.object.table, tableLabelColumn))]));
    const settings = project.settings;
    const customer = typeof settings.customer === 'string' && settings.customer.trim() ? settings.customer.trim() : '';
    const wikiTitle = customer ? project.name + '_' + customer + '_Wiki' : project.name + '_Wiki';
    const overviewText = overview ? withoutSection(withoutSection(overview.content, '공통 컬럼'), connectionsTitle)
      .replace(/^\s*#[ \t]+[^\n]+\n?/u, '').trimStart()
      : '프로젝트 개요가 아직 작성되지 않았습니다. `docs_checklist`에 `type: "project"`를 지정해 작성 양식을 확인하세요.';
    const visible = markdownLines(overviewText);
    const headings = visibleHeadings(visible);
    const moduleTable = overviewModuleTable(overviewText.split('\n'), visible, headings);
    const configured = settings.modules && typeof settings.modules === 'object' && !Array.isArray(settings.modules)
      ? Object.entries(settings.modules) : [];
    guardSecrets('', { customer, modules: configured });
    const names = new Map<string, string>();
    const moduleIds = new Set([...modules.keys()].map(code => code.toLowerCase()));
    const addModule = (code: string) => {
      if (moduleIds.has(code.toLowerCase())) return;
      moduleIds.add(code.toLowerCase());
      modules.set(code, []);
    };
    for (const [key, value] of configured) {
      if (typeof value !== 'string' || !value.trim()) continue;
      const code = wikiModuleCode(key);
      names.set(code.toLowerCase(), value.trim());
      addModule(code);
    }
    for (const { code } of moduleTable.rows) {
      // A placeholder or a non-code cell is kept as authored, without a wiki link.
      let safeCode;
      try { safeCode = wikiModuleCode(code); } catch (error) {
        if (!(error instanceof LoreError)) throw error;
        continue;
      }
      if (!/[\w\p{L}\p{N}]/u.test(safeCode) || /[{}`]/u.test(safeCode)) continue;
      addModule(safeCode);
    }
    const moduleTitle = (code: string) => {
      const name = names.get(code.toLowerCase());
      return name && !sameId(name, code) ? name + ' (' + code + ')' : name ?? (code === '_' ? '기본 (_)' : code);
    };
    const { body: overviewBody, entries } = overviewModules(moduleTable, modules, names, folder, isScreen);
    const moduleUses = new Map<string, Set<Connection>>();
    const connectionLinks = new Map<number, Outlets>();
    const addConnectionUse = (item: Connection, owner: Screen, operation: string) => {
      item.uses.add(owner);
      addMember(moduleUses, owner.doc.module, item);
      const id = owner.doc.id;
      if (!connectionLinks.has(id)) connectionLinks.set(id, new Map());
      const outlets = connectionLinks.get(id)!;
      if (!outlets.has(item)) outlets.set(item, new Map());
      const operations = outlets.get(item)!;
      const key = operation.toLowerCase();
      if (!operations.has(key)) operations.set(key, operation);
    };
    const operationRows = new Map<Connection, { operation: string; target: string; owner?: Screen; column?: string }[]>();
    const remoteProjects = new Map<Connection, Set<string>>();
    const callerNames = new Map<Connection, Map<string, string>>();
    for (const doc of docs) {
      const owner = screenById.get(doc.id);
      const ownConnection = role(doc) === 'connection' ? connectionFor(doc.key) : undefined;
      if (!ownConnection && !(owner && (isScreen(doc) || role(doc) === 'routine'))) continue;
      const named = new Map<string, Set<string>>();
      if (ownConnection) for (const { from, to } of doc.ledger?.links ?? []) {
        const [operation, caller] = from.kind === 'operation' ? [from, to] : [to, from];
        if (operation.kind === 'operation' && caller.kind === 'param') {
          addMember(named, operation.name.toLowerCase(), caller.name.toLowerCase());
        }
      }
      for (const edge of doc.ledger?.links ?? []) {
        for (const [node, other] of [[edge.from, edge.to], [edge.to, edge.from]] as const) {
          if (node.kind !== 'operation') continue;
          const key = node.name;
          const hash = key.indexOf('#');
          const item = connectionFor(hash < 0 ? key : key.slice(0, hash));
          if (!item) continue;
          const ref = other.kind === 'column' ? findColumn(other.name) : undefined;
          const operation = hash >= 0 && (ref || ['field', 'param', 'result'].includes(other.kind)) ? key.slice(hash + 1) : '';
          if (owner) addConnectionUse(item, owner, operation);
          let callerDoc = owner;
          // On a unit page the ledger belongs to the unit performing the operation, not the value it carries.
          // Keep unresolved names whole unless the same operation also names the owning unit.
          if (ownConnection === item && (other.kind === 'param' || other.kind === 'field')) {
            const caller = wikiMember(other, memberKeys, true)?.[0] ?? other.name;
            const callerKey = caller.toLowerCase();
            const documented = memberKeys.get(callerKey);
            const memberDoc = documented && screenById.get(documented.id);
            if (memberDoc) {
              addConnectionUse(item, memberDoc, operation);
              callerDoc = memberDoc;
            } else if (other.kind === 'param' && !memberKeys.has(callerKey)) {
              const names = named.get(key.toLowerCase());
              const member = [...callerKey.matchAll(/[./]/gu)].some(match => names?.has(callerKey.slice(0, match.index)));
              if (!member) {
                if (!callerNames.has(item)) callerNames.set(item, new Map());
                if (!callerNames.get(item)!.has(callerKey)) callerNames.get(item)!.set(callerKey, caller);
              }
            }
          }
          if (other.kind === 'project' && headsByProject.has(other.name.toLowerCase())) {
            addMember(remoteProjects, item, other.name.toLowerCase());
          }
          if (!operation) continue;
          append(operationRows, item, { operation,
            target: other.name, owner: callerDoc, column: ref && columnId(ref.table, ref.name) });
        }
      }
    }
    const projectTables = new Map<Connection, typeof shared>();
    for (const entry of shared) {
      const { db } = entry.object.table;
      append(projectTables, db, entry);
      for (const screen of entry.uses) addMember(moduleUses, screen.doc.module, db);
    }
    // Tables that docs name explicitly (ledger columns and column links) but no imported schema holds.
    const unavailable = parse(z.strictObject({ schema_unavailable: z.record(z.string(), z.string()).optional() }),
      { schema_unavailable: project.settings.schema_unavailable }).schema_unavailable ?? {};
    const schemaDbs = new Set([...connections.values()].filter(item => item.kind === 'db' && item.schema).map(item => dbKey(item.name)));
    const missing = new Map<string, Map<string, Set<string>>>();
    const noteTable = (ref: string, owner: DocRecord) => {
      if (findTable(ref)) return;
      const slash = ref.indexOf('/');
      const db = slash > 0 ? dbKey(ref.slice(0, slash)) : defaultDbKey;
      const table = (slash > 0 ? ref.slice(slash + 1) : ref).replace(/[\[\]]/gu, '');
      if (!table) return;
      const named = slash > 0 && screenById.has(owner.id) && connectionFor('db/' + db);
      if (named) addMember(moduleUses, owner.module, named);
      if (!missing.has(db)) missing.set(db, new Map());
      const tables = missing.get(db)!;
      if (!tables.has(table.toLowerCase())) tables.set(table.toLowerCase(), new Set([table]));
      tables.get(table.toLowerCase())!.add('\u0000' + owner.key);
    };
    for (const doc of docs) {
      for (const entry of doc.ledger?.columns ?? []) noteTable(entry.db ? entry.db + '/' + entry.table : entry.table, doc);
      for (const link of doc.ledger?.links ?? []) for (const node of [link.from, link.to]) {
        const dot = node.kind === 'column' ? node.name.lastIndexOf('.') : -1;
        if (dot > 0) noteTable(node.name.slice(0, dot), doc);
      }
    }
    const unavailableReason = (db: string) => Object.entries(unavailable).find(([name]) => dbKey(name) === db)?.[1];
    const schemaPending = [...missing].flatMap(([db, tables]) => [...tables.values()].map(values => {
      const [table, ...owners] = [...values];
      const reason = schemaDbs.has(db) ? 'not_in_catalog' : unavailableReason(db) !== undefined ? 'unavailable' : 'not_checked';
      return { db, table, reason, detail: reason === 'unavailable' ? unavailableReason(db) : undefined,
        docs: owners.map(owner => owner.slice(1)).sort() };
    }));
    const schemaStatus = (item: Connection) => {
      if (item.kind !== 'db') return [];
      const db = dbKey(item.name);
      const reason = unavailableReason(db);
      const rows = schemaPending.filter(row => row.db === db);
      const state = item.schema ? [] : reason !== undefined ? ['스키마: 메타데이터를 읽지 못했습니다. ' + label(reason), '']
        : ['스키마: 조회한 기록이 없습니다.', ''];
      return [...state, ...(rows.length ? ['| 스키마에 없는 테이블 | 사유 | 쓰는 문서 |', '| --- | --- | --- |', ...rows.map(row =>
        '| ' + label(row.table) + ' | ' + (row.reason === 'not_in_catalog' ? '카탈로그에서 찾지 못함' : row.reason === 'unavailable' ? '조회 실패' : '조회 기록 없음')
        + ' | ' + row.docs.map(label).join(', ') + ' |'), ''] : [])];
    };
    // The users of a connection draw the relation from their own pages.
    const connectionUses = (item: Connection, dir: string) =>
      [...[...item.uses].map(user => screenLink(user, dir)), ...[...(callerNames.get(item)?.values() ?? [])].map(label)];
    for (const item of connections.values()) {
      const { dir, doc, schema } = item;
      const index = connectionFile(item);
      const operations = new Map<string, { name: string; targets: Set<string> }>();
      for (const { operation, target, owner, column } of operationRows.get(item) ?? []) {
        const destination = column ? columnLink(column, dir, navLink) : owner ? navLink(target, dir, docFile(owner)) : label(target);
        const key = operation.toLowerCase();
        if (!operations.has(key)) operations.set(key, { name: operation, targets: new Set() });
        operations.get(key)!.targets.add(destination);
      }
      const remotes = [...(remoteProjects.get(item) ?? [])].map(key => knownProjects.get(key)!);
      const users = connectionUses(item, dir);
      // A table page links its database as its parent; this list of children is navigation.
      const tableRows = (projectTables.get(item) ?? []).map(entry => {
        const table = entry.object.table.schema;
        return '| ' + navLink(table.name, dir, entry.path) + ' | ' + label(tableDescriptions.get(entry) ?? '') + ' | ' + table.columns.length + ' |';
      });
      const commonDoc = schema && commonDocs.get(dbKey(item.name));
      const commonBody = commonDoc && authoredSection(commonDoc.content, '공통 컬럼');
      const details = [
        ...(operations.size ? ['| 작업 | 연결 항목 |', '| --- | --- |', ...[...operations.values()].map(({ name, targets }) =>
          '| ' + label(name) + ' | ' + [...targets].join(', ') + ' |'), ''] : []),
        ...(remotes.length ? ['상대 위키: ' + remotes.map(remote => navLink(remote.name, dir, projectHomeFile(projectFolder(root, remote.id)))).join(', '), ''] : []),
        ...(tableRows.length ? ['| 테이블 | 설명 | 컬럼 수 |', '| --- | --- | --- |', ...tableRows, ''] : []),
        ...schemaStatus(item),
      ];
      files.set(index, lines([...properties({ type: 'connection', key: doc?.key ?? item.kind + '/' + item.name, module: '_', project: project.id }, nodeSize.connection), '',
        '# ' + label(doc?.title ?? item.name), '', link(project.name, dir, home) + ' / ' + connectionsTitle, '',
        ...connectionSections(doc?.content ?? '', details,
          users.length ? users.map(user => '- ' + user) : ['저장된 링크에 사용처가 없습니다.']),
        ...(commonBody ? ['## 공통 컬럼', '', commonBody, ''] : [])]));
    }
    const external = connections.size ? ['## ' + connectionsTitle, '', '| 종류 | 이름 | 상세 | 사용처 |', '| --- | --- | --- | --- |',
      ...[...connections.values()].map(item => '| ' + label(item.kind) + ' | ' + label(item.name) + ' | '
        + navLink('보기', folder, connectionFile(item)) + ' | ' + connectionUses(item, folder).join(', ') + ' |'), ''] : [];
    const docDestination = (doc: DocRecord) => {
      const item = screenById.get(doc.id);
      if (item) return docFile(item);
      if (role(doc) === 'connection') {
        const connection = connectionFor(doc.key);
        if (connection) return connectionFile(connection);
      }
      if (role(doc) === 'columns') {
        const db = sameId(doc.key, 'common-columns') ? defaultDbKey : dbKey(doc.key.split('/')[0]);
        const connection = connectionFor('db/' + db);
        if (connection) return connectionFile(connection);
      }
      return home;
    };
    // Lists of docs are navigation: each doc links its parent from its own page.
    const docRows = (items: DocRecord[], from: string, withSummary = false) =>
      items.map(doc => '| ' + navLink(doc.key, from, docDestination(doc)) + ' | ' + markedStatus(doc.completeness)
        + ' | ' + doc.open_count + ' |' + (withSummary ? ' ' + label(screenById.get(doc.id)?.summary ?? '') + ' |' : ''));
    const openRows = docs.flatMap(doc => (doc.ledger?.findings ?? []).filter(isOpen).map(finding => {
      const marker = finding.kind === 'needs_runtime' || finding.also ? markers.needs_runtime
        : finding.kind === 'inferred' ? markers.inferred : markers.unknown;
      return '| ' + navLink(doc.key, folder, docDestination(doc)) + ' | ' + label(finding.section)
        + ' | ' + label(finding.claim) + ' ' + marker + ' | ' + label(finding.open ?? '') + ' |';
    }));
    const total = totals(docs, overviewBody);
    files.set(home, treePage(wikiTitle, 'home', [label(project.name) + ' / 프로젝트 개요', '',
      ...total.block, ...homeMap(entries, [...connections.values()], moduleUses),
      overviewBody, '', ...external, '## 문서 상태', '', '| 문서 | 상태 | 확인 필요 |', '| --- | --- | --- |',
      ...docRows(docs, folder), '', navLink('확인 필요 항목', folder, unknownsPage) + ' · ' + total.open + '건',
      '', navLink('프로젝트 이력', folder, historyPage)]));
    files.set(unknownsPage, navPage('확인 필요 항목', [navLink(project.name, folder, home), '',
      ...(openRows.length ? ['| 문서 | 섹션 | 결론 | 확인할 점 |', '| --- | --- | --- | --- |', ...openRows] : ['확인할 결론이 없습니다.'])]));
    files.set(historyPage, navPage('프로젝트 이력', [navLink(project.name, folder, home), '', ...historyRows(history)]));
    for (const [module, items] of modules) {
      const dir = join(folder, module);
      const groups = new Map<string, Screen[]>();
      const loose: Screen[] = [];
      for (const item of items) {
        const group = docGroup(item.doc.key);
        if (group === undefined) loose.push(item);
        else append(groups, group, item);
      }
      const docTable = (rows: Screen[], from: string) => ['| 문서 | 상태 | 확인 필요 | 설명 |', '| --- | --- | --- | --- |',
        ...docRows(rows.map(item => item.doc), from, true)];
      files.set(moduleFile(folder, module), treePage(moduleTitle(module), 'module', [link(project.name, dir, home), '',
        ...totals(items.map(item => item.doc)).block,
        ...(groups.size ? ['| 라이브러리 | 문서 |', '| --- | --- |', ...[...groups].sort(([a], [b]) => a.localeCompare(b))
          .map(([group, rows]) => '| ' + navLink(group, dir, groupFile(folder, module, group)) + ' | ' + rows.length + ' |'), ''] : []),
        ...(loose.length ? docTable(loose, dir) : groups.size ? [] : ['등록된 문서가 없습니다.'])]));
      for (const [group, rows] of groups) {
        const page = groupFile(folder, module, group);
        files.set(page, treePage(group, 'library', [navLink(project.name, dirname(page), home) + ' / '
          + link(moduleTitle(module), dirname(page), moduleFile(folder, module)), '', ...docTable(rows, dirname(page))]));
      }
    }
    // A doc owns the docs it names in evidence and the routines its links call. When two docs name each other,
    // the one with the smaller id draws the relation and the other lists it as navigation.
    const owned = new Map(screens.map(item => [item.doc.id, new Set([...item.references,
      ...[...(graph.related.get(item.doc.id) ?? [])]].filter(other => role(other) !== 'connection'))]));
    const callers = new Map<number, Set<DocRecord>>();
    for (const item of screens) {
      for (const other of owned.get(item.doc.id)!) {
        addMember(callers, other.id, item.doc);
      }
    }
    for (const item of screens) {
      const { doc, folder: dir } = item;
      const group = docGroup(doc.key);
      // The path line links only the parent as a graph edge; the ancestors above it are navigation.
      const moduleLinker = group === undefined ? link : navLink;
      const crumbs = navLink(project.name, dir, home) + ' / ' + moduleLinker(moduleTitle(doc.module), dir, moduleFile(folder, doc.module))
        + (group === undefined ? '' : ' / ' + link(group, dir, groupFile(folder, wikiModuleCode(doc.module), group)));
      const used = [...item.objects.keys()].map(id => objects.get(id)!).filter(hasPage);
      // Only direct relations. Docs that merely share a table meet on that table's page, not on each other's.
      const mine = owned.get(doc.id)!;
      const docLink = (other: DocRecord, linker: typeof link) => {
        const described = screenById.get(other.id);
        return '- ' + linker(described ? other.key + ' ' + described.title : other.key, dir, docDestination(other));
      };
      const relatedLinks = [
        ...[...mine].map(other => docLink(other, owned.get(other.id)?.has(doc) && other.id < doc.id ? navLink : link)),
        ...[...(callers.get(doc.id) ?? [])].filter(other => !mine.has(other)).map(other => docLink(other, navLink)),
      ];
      const objectLinks = used.map(({ object, path }) => '- ' + link(kindTitle[object.kind] + ' · ' + object.name, dir, path));
      // A database is reached through its tables; linking every doc to it would make one hub.
      const connectionsUsed = connectionLinks.get(doc.id);
      const outlets = [...(connectionsUsed?.keys() ?? [])].map(item => '- ' + (item.kind === 'db' ? navLink : link)(item.kind + ' · ' + item.name, dir, connectionFile(item)));
      const rows = graph.mappings(doc);
      const map = docMap(doc, callers.get(doc.id), mine, used.map(entry => entry.object.table), rows,
        id => columnPaths.get(id)?.table, findTable, connectionsUsed);
      files.set(docFile(item), lines([...properties({ type: doc.type, key: doc.key, module: doc.module, project: project.id,
        aliases: [item.title] }), '', crumbs, '', docBody(item, unknownsPage, map), '',
        ...mappingSections(rows, dir, columnLink, units, item), '## 관련', '',
        ...(relatedLinks.length || objectLinks.length || outlets.length
          ? [...new Set([...relatedLinks, ...objectLinks, ...outlets])] : ['관련 문서가 없습니다.'])]));
    }
    for (const entry of shared) {
      const { object, uses, path } = entry;
      const description = tableDescriptions.get(entry);
      files.set(path, lines([...properties({ type: object.kind, key: object.name, project: project.id }, nodeSize.object), '',
        '# ' + label(kindTitle[object.kind] + ' · ' + object.name), '',
        // A table hangs under its database, and the docs that use it draw that relation from their own pages.
        navLink(project.name, dirname(path), home) + ' / ' + link(object.table.db.name, dirname(path), connectionFile(object.table.db)), '',
        ...(description ? [label(description), ''] : []),
        ...tableSections(entry, object.table, dirname(path), describeColumn, graph, master, screenById, isScreen),
        '## 연결', '',
        // A doc that calls the table by another name than the page's description shows that name.
        ...[...uses].map(item => '- ' + screenLink(item, dirname(path))
          + (namedPerDoc.has(entry) && docTableLabel(entry, item) ? ' · ' + label(docTableLabel(entry, item)) : ''))]));
    }
    yield { project: project.id, folder, home, files, assets: screens, schemaPending };
  }
}
