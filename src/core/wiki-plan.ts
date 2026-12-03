import { z } from 'zod';
import { basename, dirname, join } from 'node:path';
import { wikiModuleCode } from './config.js';
import { guardSecrets, markers } from './guard.js';
import { matchesHistoryTarget } from './history.js';
import { isOpen } from './ledger.js';
import { hash } from './files.js';
import { markdownLines, visibleHeadings } from './markdown.js';
import { connectionName, docKey, LoreError, parse, sameId, scopedDocKey, segment } from './model.js';
import { getProfile } from './profile.js';
import { defaultDatabase, type SchemaTable } from './schema.js';
import { resolveWikiLinks, wikiMember } from './wiki-graph.js';
import {
  anchorPart, asObject, authoredSection, columnId, commonColumnLabels, connectionSections, connectionsTitle, describe, firstLedgerLabel,
  hasPage, historyRows, kindTitle, label, lines, link, mappingBlock, mappingSections, objectId, overviewModules,
  overviewModuleTable, navPage, navLink, treePage, page, properties, screenLink, docFile, projectHomeFile, moduleFile, groupFile, keyParts, docGroup, docHistoryFile, connectionFile, connectionTablesFile, tableDescription, tableLabelColumn, tableSections, withoutSection,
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
    if (!headsByProject.has(key)) headsByProject.set(key, []);
    headsByProject.get(key)!.push(head.id);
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
    for (const doc of docs) {
      const key = doc.key.toLowerCase();
      docKeys.set(key, docKeys.has(key) ? undefined : doc);
      if (isScreen(doc) || isRoutine(doc)) memberKeys.set(key, memberKeys.has(key) ? undefined : doc);
    }
    const databases = store.schemaDatabases(project.id);
    const defaultDb = defaultDatabase(project.id, databases);
    const schemaLabels = new Map<string, string[]>();
    const schemaNames = new Set(databases.map(db => db ?? defaultDb));
    for (const name of schemaNames) {
      const key = connectionName(name);
      if (!schemaLabels.has(key)) schemaLabels.set(key, []);
      schemaLabels.get(key)!.push(name);
    }
    const schemaName = (name: string) => {
      const labels = schemaLabels.get(connectionName(name));
      return labels?.length === 1 ? labels[0] : labels?.find(label => sameId(label, name));
    };
    const dbKey = (name: string) => {
      const canonical = connectionName(name);
      const exact = schemaName(name);
      // A canonical alias must not merge two existing schema snapshots.
      return exact && schemaLabels.get(canonical)!.length > 1 ? exact.toLowerCase() : canonical || name.toLowerCase();
    };
    const defaultDbKey = dbKey(defaultDb);
    const connectionKey = (key: string) => {
      const normalized = scopedDocKey('connection', key);
      return /^db\/[^/]+$/u.test(normalized) ? 'db/' + dbKey(key.split('/')[1]) : normalized;
    };
    const connections = new Map<string, Connection>();
    const connection = (key: string) => {
      if (!connections.has(key)) {
        const [kind, canonical] = key.split('/');
        const name = (kind === 'db' ? schemaName(canonical) : undefined) ?? canonical;
        connections.set(key, { kind, name, dir: join(folder, '_objects', 'connections', kind, name), uses: new Set() });
      }
      return connections.get(key)!;
    };
    for (const doc of docs) {
      if (role(doc) !== 'connection' || doc.module !== '_') continue;
      const key = connectionKey(parse(docKey, doc.key));
      if (key.includes('/') && docKey.safeParse(key).success) connection(key).doc = doc;
    }
    for (const name of schemaNames) {
      const db = connection('db/' + dbKey(name));
      db.schema = store.latestSchema(project.id, name, sameId(name, defaultDb));
    }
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
        if (!tables.has(name)) tables.set(name, []);
        tables.get(name)!.push({ db, schema });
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
      const dir = object.kind === 'table' ? join(object.table.db.dir, 'tables') : join(folder, '_objects', object.kind);
      return { object, uses: new Set(), path: join(dir, file + '.md') };
    };
    for (const doc of docs) {
      if (role(doc) === 'project') {
        if (sameId(doc.key, project.id) && doc.module === '_') overview = doc;
        continue;
      }
      if (role(doc) === 'connection' || role(doc) === 'columns') continue;
      const module = wikiModuleCode(doc.module);
      const parts = keyParts(doc.key).map(part => parse(segment, part));
      const screen = describe(doc, join(folder, module, ...parts), findTable, findColumn, ref => docKeys.get(ref.toLowerCase()));
      screens.push(screen);
      if (!modules.has(module)) modules.set(module, []);
      modules.get(module)!.push(screen);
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
        if (!table.columns.has(key)) table.columns.set(key, []);
        table.columns.get(key)!.push({ entry, screen });
      }
    }
    const graph = resolveWikiLinks(docs.filter(doc => isScreen(doc) || role(doc) === 'routine' || role(doc) === 'connection'), name => {
      const ref = findColumn(name);
      return ref && columnId(ref.table, ref.name);
    }, isRoutine, memberKeys);
    const screenById = new Map(screens.map(item => [item.doc.id, item]));
    const routines = new Map(screens.filter(item => isRoutine(item.doc) && memberKeys.get(item.doc.key.toLowerCase()) === item.doc)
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
    const columnLink = (id: string, from: string) => {
      if (!columnPaths.has(id)) return label(id.replace(/^raw:/u, ''));
      const { table, field: { name } } = columnPaths.get(id)!;
      const path = objects.get(objectId(asObject(table)))!.path;
      const qualifier = tables.get(table.schema.name.toLowerCase())!.length > 1 ? table.db.name + '/' : '';
      return link(qualifier + table.schema.name + '.' + name, from, path, '#column-' + anchorPart(name));
    };
    const columnLabels = new Map<string, string>();
    const nameLabels = new Map<Connection, Map<string, Set<string>>>();
    for (const [id, { table, field }] of columnPaths) {
      const key = field.name.toLowerCase();
      const entries = key === tableLabelColumn ? undefined : objects.get(objectId(asObject(table)))?.columns?.get(key);
      const description = field.description.trim() || firstLedgerLabel(entries)
        || graph.columns.get(id)?.caption || common.get(dbKey(table.db.name))?.get(key);
      if (!description) continue;
      columnLabels.set(id, description);
      if (/\((?:추정|확인 필요|실행 확인 필요)\)/u.test(description)) continue;
      if (!nameLabels.has(table.db)) nameLabels.set(table.db, new Map());
      const labels = nameLabels.get(table.db)!;
      if (!labels.has(key)) labels.set(key, new Set());
      labels.get(key)!.add(description);
    }
    const describeColumn = (id: string) => {
      const direct = columnLabels.get(id);
      if (direct) return direct;
      const { table, field: { name } } = columnPaths.get(id)!;
      const guesses = nameLabels.get(table.db)?.get(name.toLowerCase());
      return guesses?.size === 1 ? guesses.values().next().value + ' (추정)' : '';
    };
    const tableDescriptions = new Map(shared.filter(entry => entry.object.kind === 'table')
      .map(entry => [entry, tableDescription(entry)]));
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
    const moduleLinks = [...modules].map(([code, items]) =>
      '- ' + link(moduleTitle(code), folder, moduleFile(folder, code)) + ' · ' + items.length + '건');
    const navModuleLinks = [...modules].map(([code, items]) =>
      '- ' + navLink(moduleTitle(code), folder, moduleFile(folder, code)) + ' · ' + items.length + '건');
    const overviewBody = overviewModules(moduleTable, modules, names, folder, isScreen);
    const indexes = [...connections.values()].filter(db => db.schema);
    const connectionLinks = new Map<number, Set<Connection>>();
    const addConnectionUse = (item: Connection, owner: Screen) => {
      item.uses.add(owner);
      if (!connectionLinks.has(owner.doc.id)) connectionLinks.set(owner.doc.id, new Set());
      connectionLinks.get(owner.doc.id)!.add(item);
    };
    const operationRows = new Map<Connection, { operation: string; target: string; owner?: Screen; column?: string }[]>();
    const remoteProjects = new Map<Connection, Set<string>>();
    const callerNames = new Map<Connection, Map<string, string>>();
    for (const doc of docs) {
      const owner = screenById.get(doc.id);
      const ownConnection = role(doc) === 'connection' ? connections.get(connectionKey(doc.key)) : undefined;
      if (!ownConnection && !(owner && (isScreen(doc) || role(doc) === 'routine'))) continue;
      for (const edge of doc.ledger?.links ?? []) {
        for (const [node, other] of [[edge.from, edge.to], [edge.to, edge.from]] as const) {
          if (node.kind !== 'operation') continue;
          const key = node.name;
          const hash = key.indexOf('#');
          const item = connections.get(connectionKey(hash < 0 ? key : key.slice(0, hash)));
          if (!item) continue;
          if (owner) addConnectionUse(item, owner);
          let callerDoc = owner;
          const caller = other.kind === 'field' && !owner ? other.name : wikiMember(other, memberKeys)?.[0];
          if (caller) {
            const callerKey = caller.toLowerCase();
            const documented = memberKeys.get(callerKey);
            const memberDoc = documented && screenById.get(documented.id);
            if (memberDoc) {
              addConnectionUse(item, memberDoc);
              callerDoc = memberDoc;
            } else if (!owner && other.kind !== 'field') {
              if (!callerNames.has(item)) callerNames.set(item, new Map());
              if (!callerNames.get(item)!.has(callerKey)) callerNames.get(item)!.set(callerKey, caller);
            }
          }
          if (other.kind === 'project' && headsByProject.has(other.name.toLowerCase())) {
            if (!remoteProjects.has(item)) remoteProjects.set(item, new Set());
            remoteProjects.get(item)!.add(other.name.toLowerCase());
          }
          if (hash < 0 || hash === key.length - 1 || !['field', 'param', 'result', 'column'].includes(other.kind)) continue;
          const ref = other.kind === 'column' ? findColumn(other.name) : undefined;
          if (other.kind === 'column' && !ref) continue;
          if (!operationRows.has(item)) operationRows.set(item, []);
          operationRows.get(item)!.push({ operation: node.name.slice(hash + 1),
            target: other.name, owner: callerDoc, column: ref && columnId(ref.table, ref.name) });
        }
      }
    }
    const projectTables = new Map<Connection, ObjectPage[]>();
    for (const entry of shared) {
      if (entry.object.kind !== 'table') continue;
      const { db } = entry.object.table;
      if (!projectTables.has(db)) projectTables.set(db, []);
      projectTables.get(db)!.push(entry);
      for (const item of entry.uses) {
        if (isScreen(item.doc) || isRoutine(item.doc)) addConnectionUse(db, item);
      }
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
    const connectionUses = (item: Connection, dir: string) =>
      [...[...item.uses].map(user => screenLink(user, dir)), ...[...(callerNames.get(item)?.values() ?? [])].map(label)];
    const connectionNavUses = (item: Connection, dir: string) =>
      [...[...item.uses].map(user => navLink(user.doc.key + ' ' + user.title, dir, docFile(user))), ...[...(callerNames.get(item)?.values() ?? [])].map(label)];
    for (const item of connections.values()) {
      const { dir, doc, schema } = item;
      const index = connectionFile(item);
      const tableIndex = connectionTablesFile(item);
      const operations = new Map<string, { name: string; targets: Set<string> }>();
      for (const { operation, target, owner, column } of operationRows.get(item) ?? []) {
        const destination = column ? columnLink(column, dir) : owner
          ? (item.kind === 'db' ? navLink : link)(target, dir, docFile(owner)) : label(target);
        const key = operation.toLowerCase();
        if (!operations.has(key)) operations.set(key, { name: operation, targets: new Set() });
        operations.get(key)!.targets.add(destination);
      }
      const remotes = [...(remoteProjects.get(item) ?? [])].map(key => knownProjects.get(key)!);
      const users = item.kind === 'db' ? connectionNavUses(item, dir) : connectionUses(item, dir);
      const details = [
        ...(operations.size ? ['| 작업 | 연결 항목 |', '| --- | --- |', ...[...operations.values()].map(({ name, targets }) =>
          '| ' + label(name) + ' | ' + [...targets].join(', ') + ' |'), ''] : []),
        ...(remotes.length ? ['상대 위키: ' + remotes.map(remote => navLink(remote.name, dir, projectHomeFile(projectFolder(root, remote.id)))).join(', '), ''] : []),
        ...(schema ? [navLink('테이블 목록', dir, tableIndex), '', ...(projectTables.get(item) ?? []).map(entry => '- ' + link(
          '테이블 · ' + (entry.object as Extract<SharedObject, { kind: 'table' }>).table.schema.name, dir, entry.path)), ''] : []),
        ...schemaStatus(item),
      ];
      files.set(index, lines([...properties({ type: 'connection', key: item.kind + '/' + item.name, module: '_', project: project.id }), '',
        '# ' + label(item.name), '', link(project.name, dir, home) + ' / ' + connectionsTitle, '',
        ...connectionSections(doc?.content ?? '', details,
          users.length ? users.map(user => '- ' + user) : ['저장된 링크에 사용처가 없습니다.'])]));
      if (!schema) continue;
      const commonDoc = commonDocs.get(dbKey(item.name));
      const commonBody = commonDoc && authoredSection(commonDoc.content, '공통 컬럼');
      files.set(tableIndex, navPage('테이블 목록 · ' + item.name, [navLink(project.name, dir, home) + ' / ' + navLink(item.name, dir, index), '',
        '| 테이블 | 설명 | 컬럼 수 | 문서 |', '| --- | --- | --- | --- |',
        ...(projectTables.get(item) ?? []).map(entry => {
          const table = (entry.object as Extract<SharedObject, { kind: 'table' }>).table.schema;
          return '| ' + label(table.name) + ' | ' + label(tableDescriptions.get(entry) ?? '') + ' | ' + table.columns.length
            + ' | ' + navLink('보기', dir, entry.path) + ' |';
        }), ...(commonBody ? ['', '## 공통 컬럼', '', commonBody] : [])]));
    }
    const external = connections.size ? ['## ' + connectionsTitle, '', '| 종류 | 이름 | 상세 | 사용처 |', '| --- | --- | --- | --- |',
      ...[...connections.values()].map(item => '| ' + label(item.kind) + ' | ' + label(item.name) + ' | '
        + link('보기', folder, connectionFile(item)) + ' | ' + connectionNavUses(item, folder).join(', ') + ' |'), ''] : [];
    const docDestination = (doc: DocRecord) => {
      const item = screenById.get(doc.id);
      if (item) return docFile(item);
      if (role(doc) === 'connection') {
        const connection = connections.get(connectionKey(doc.key));
        if (connection) return connectionFile(connection);
      }
      if (role(doc) === 'columns') {
        const db = sameId(doc.key, 'common-columns') ? defaultDbKey : dbKey(doc.key.split('/')[0]);
        const connection = connections.get('db/' + db);
        if (connection?.schema) return connectionTablesFile(connection);
      }
      return home;
    };
    const docRows = (items: DocRecord[], from: string, withSummary = false, linker = link) =>
      items.map(doc => '| ' + linker(doc.key, from, docDestination(doc)) + ' | ' + doc.completeness
        + ' | ' + doc.open_count + ' |' + (withSummary ? ' ' + label(screenById.get(doc.id)?.summary ?? '') + ' |' : ''));
    const openRows = docs.flatMap(doc => (doc.ledger?.findings ?? []).filter(isOpen).map(finding => {
      const marker = finding.kind === 'needs_runtime' || finding.also ? markers.needs_runtime
        : finding.kind === 'inferred' ? markers.inferred : markers.unknown;
      return '| ' + navLink(doc.key, folder, docDestination(doc)) + ' | ' + label(finding.section)
        + ' | ' + label(finding.claim) + ' ' + marker + ' | ' + label(finding.open ?? '') + ' |';
    }));
    files.set(home, treePage(wikiTitle, 'home', [label(project.name) + ' / 프로젝트 개요', '',
      overviewBody, '', ...external, '## 문서 상태', '', '| 문서 | 상태 | 확인 필요 |', '| --- | --- | --- |',
      ...docRows(docs, folder, false, navLink), '', navLink('확인 필요 항목', folder, unknownsPage) + ' · ' + docs.reduce((sum, doc) => sum + doc.open_count, 0) + '건',
      '', navLink('프로젝트 이력', folder, historyPage)]));
    files.set(unknownsPage, navPage('확인 필요 항목', [navLink(project.name, folder, home), '',
      ...(openRows.length ? ['| 문서 | 섹션 | 결론 | 확인할 점 |', '| --- | --- | --- | --- |', ...openRows] : ['확인할 결론이 없습니다.'])]));
    files.set(historyPage, navPage('프로젝트 이력', [navLink(project.name, folder, home), '', ...historyRows(history)]));
    files.set(join(folder, '_sidebar.md'), lines(['- ' + navLink(wikiTitle, folder, home), ...navModuleLinks,
      '- ' + navLink('프로젝트 이력', folder, historyPage),
      '- ' + navLink('확인 필요 항목', folder, unknownsPage),
      ...indexes.map(db => '- ' + navLink('테이블' + (indexes.length > 1 ? ' · ' + db.name : ''), folder, connectionTablesFile(db))),
      ...shared.filter(({ object }) => object.kind !== 'table').map(({ object, path }) =>
        '- ' + navLink(kindTitle[object.kind] + ' · ' + object.name, folder, path))]));
    for (const [module, items] of modules) {
      const dir = join(folder, module);
      const groups = new Map<string, Screen[]>();
      const loose: Screen[] = [];
      for (const item of items) {
        const group = docGroup(item.doc.key);
        if (group === undefined) loose.push(item);
        else groups.set(group, [...(groups.get(group) ?? []), item]);
      }
      const docTable = (rows: Screen[], from: string) => ['| 문서 | 상태 | 확인 필요 | 설명 |', '| --- | --- | --- | --- |',
        ...docRows(rows.map(item => item.doc), from, true)];
      files.set(moduleFile(folder, module), treePage(moduleTitle(module), 'module', [link(project.name, dir, home), '',
        ...(groups.size ? ['| 라이브러리 | 문서 |', '| --- | --- |', ...[...groups].sort(([a], [b]) => a.localeCompare(b))
          .map(([group, rows]) => '| ' + link(group, dir, groupFile(folder, module, group)) + ' | ' + rows.length + ' |'), ''] : []),
        ...(loose.length ? docTable(loose, dir) : groups.size ? [] : ['등록된 문서가 없습니다.'])]));
      for (const [group, rows] of groups) {
        const page = groupFile(folder, module, group);
        files.set(page, treePage(group, 'library', [navLink(project.name, dirname(page), home) + ' / '
          + link(moduleTitle(module), dirname(page), moduleFile(folder, module)), '', ...docTable(rows, dirname(page))]));
      }
    }
    for (const item of screens) {
      const { doc, folder: dir } = item;
      const screenHistory = docHistoryFile(item);
      const group = docGroup(doc.key);
      // The path line links only the parent as a graph edge; the ancestors above it are navigation.
      const moduleLinker = group === undefined ? link : navLink;
      const crumbs = navLink(project.name, dir, home) + ' / ' + moduleLinker(moduleTitle(doc.module), dir, moduleFile(folder, doc.module))
        + (group === undefined ? '' : ' / ' + link(group, dir, groupFile(folder, wikiModuleCode(doc.module), group)));
      const navCrumbs = navLink(project.name, dir, home) + ' / ' + navLink(moduleTitle(doc.module), dir, moduleFile(folder, doc.module))
        + (group === undefined ? '' : ' / ' + navLink(group, dir, groupFile(folder, wikiModuleCode(doc.module), group)));
      const used = [...item.objects.keys()].map(id => objects.get(id)!).filter(hasPage);
      // Only direct relations: a doc named in this doc's evidence, or one whose routine this doc's links call.
      // Docs that merely share a table or routine meet on that object's page, not on each other's.
      const relatedDocs = new Set([...item.references,
        ...[...(graph.related.get(doc.id) ?? [])].filter(other => role(other) !== 'connection')]);
      const relatedLinks = [...relatedDocs].map(other => {
        const described = screenById.get(other.id);
        return '- ' + link(described ? other.key + ' ' + described.title : other.key, dir, docDestination(other));
      });
      const objectLinks = used.map(({ object, path }) => '- ' + link(kindTitle[object.kind] + ' · ' + object.name, dir, path));
      // A database is reached through its tables; linking every doc to it would make one hub.
      const outlets = [...(connectionLinks.get(doc.id) ?? [])].map(item => '- ' + (item.kind === 'db' ? navLink : link)(item.kind + ' · ' + item.name, dir, connectionFile(item)));
      const rows = isScreen(doc) ? graph.mappings(doc, [
        ...[...item.references].filter(isRoutine).map(other => other.key),
        ...[...item.objects.values()].flatMap(object => object.kind === 'routine' ? [object.name] : []),
      ]) : [];
      files.set(docFile(item), lines([...properties({ type: doc.type, key: doc.key, module: doc.module, project: project.id,
        aliases: [item.title] }), '', crumbs, '', doc.content.replace(mappingBlock, '').trimEnd(), '',
        ...mappingSections(rows, dir, columnLink, routines), '## 관련', '',
        ...(relatedLinks.length || objectLinks.length || outlets.length
          ? [...new Set([...relatedLinks, ...objectLinks, ...outlets])] : ['관련 문서가 없습니다.']),
        '', navLink('문서 이력', dir, screenHistory)]));
      files.set(screenHistory, navPage(doc.key + ' 이력', [navCrumbs + ' / ' + navLink(item.title, dir, docFile(item)), '',
        ...historyRows(history.filter(row => row.targets.some(target => matchesHistoryTarget(target, doc)))) ]));
    }
    for (const entry of shared) {
      const { object, uses, path } = entry;
      const description = tableDescriptions.get(entry);
      files.set(path, lines([...properties({ type: object.kind, key: object.name, project: project.id }), '',
        '# ' + label(kindTitle[object.kind] + ' · ' + object.name), '',
        // A table hangs under its database; a routine page has no parent of its own.
        object.kind === 'table' ? navLink(project.name, dirname(path), home) + ' / ' + link(object.table.db.name, dirname(path), connectionFile(object.table.db))
          : navLink(project.name, dirname(path), home), '',
        ...(description ? [label(description), ''] : []),
        ...(object.kind === 'table' ? tableSections(entry, object.table, dirname(path), describeColumn, graph, master, screenById, isScreen) : []),
        object.kind === 'table' ? '## 연결' : '## 사용처', '',
        ...[...uses].map(item => '- ' + screenLink(item, dirname(path)))]));
    }
    yield { project: project.id, folder, home, files, assets: screens, schemaPending };
  }
}
