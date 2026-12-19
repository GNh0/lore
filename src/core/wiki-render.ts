import { basename, join, relative, sep } from 'node:path';
import { canonicalHeading, headingSpan, markdownLines, matchesHeading, tableCells, tableEnd, tableStarts, visibleHeadings, type Heading } from './markdown.js';
import type { Ledger } from './model.js';
import type { SchemaSnapshot, SchemaTable } from './schema.js';
import type { CodesSnapshot } from './codes.js';
import { append, agreedLabel, labelList, type resolveWikiLinks } from './wiki-graph.js';
import type { DocRecord, HistoryRow } from '../store/store.js';

type SharedKind = 'routine' | 'table';
export type Screen = { doc: DocRecord; folder: string; title: string; summary: string; introEnd: number; objects: Map<string, SharedObject>;
  tableLabels: Map<string, string>; references: Set<DocRecord> };
export type TableRef = { db: Connection; schema: SchemaTable };
export type SharedObject = { kind: 'routine'; name: string } | { kind: 'table'; name: string; table: TableRef };
type LedgerColumn = NonNullable<Ledger['columns']>[number];
export type ObjectPage = { object: SharedObject; uses: Set<Screen>; path: string;
  columns?: Map<string, { entry: LedgerColumn; screen: Screen }[]> };
export type Connection = { kind: string; name: string; dir: string; doc?: DocRecord; schema?: SchemaSnapshot; catalogue?: string; uses: Set<Screen> };
// Page files are named after the doc so note apps show readable node names; only a root list of several projects is index.md.
export const docFile = (item: Screen) => join(item.folder, basename(item.folder) + '.md');
// Navigation pages are named after their folder too; only the wiki's top entry stays index.md.
export const projectHomeFile = (folder: string) => join(folder, basename(folder) + '.md');
export const moduleFile = (folder: string, code: string) => join(folder, code, code + '.md');
export const groupFile = (folder: string, code: string, group: string) => join(folder, code, group, group + '.md');
// A doc key `group/name` (a member of a container file) nests the doc under its group folder.
export const keyParts = (key: string) => key.split('/').map(part => /^(?:~|index\.md$)/iu.test(part) ? '~' + part : part);
export const docGroup = (key: string) => key.includes('/') ? keyParts(key)[0] : undefined;
export const connectionFile = (item: Connection) => join(item.dir, item.kind + '-' + basename(item.dir) + '.md');
export const kindTitle: Record<SharedKind, string> = { routine: '루틴', table: '테이블' };
const reference = /`([^`\n]+)`/gu;
const dataLine = /^\s*(?:[-+*]\s+)?(?:\*\*)?데이터\s*(?:\*\*)?[:：](?:\*\*)?/u;
export const tableLabelColumn = '*';
const tableName = /(?<![\p{L}\p{N}_])(?:`[^`]+`|(?:\[[^\]]+\]|[\p{L}_][\p{L}\p{N}_]*)(?:\.(?:\[[^\]]+\]|[\p{L}_][\p{L}\p{N}_]*))*)/gu;

export function label(text: string) {
  // Underscores inside a word (letters, digits or other underscores on both sides) never start emphasis in
  // CommonMark, so names like C_A_Wiki or PK__T__1 stay readable.
  const word = (ch: string | undefined) => /[\p{L}\p{N}]/u.test(ch ?? '');
  return text.replace(/[\r\n]+/gu, ' ').replace(/[&<>\\`*_[\]|~]/gu, (ch, at: number, all: string) => {
    if (ch !== '_') return '&#' + ch.codePointAt(0) + ';';
    let before = at - 1;
    while (all[before] === '_') before--;
    let after = at + 1;
    while (all[after] === '_') after++;
    return word(all[before]) && word(all[after]) ? ch : '&#95;';
  });
}

// A link that note apps follow but leave out of their graph. Each relation is drawn once, by its owner: a child
// page links its parent, and a doc links the tables, connections and docs it uses. Lists of children and of
// users (the reverse side) use this link. Obsidian and VS Code both read
// `data-href` as a path relative to the page, and other viewers read `href`.
const html = (value: string) => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
export function navLink(text: string, from: string, to: string, anchor = '') {
  const path = relative(from, to).split(sep).join('/');
  const href = path.split('/').map(part => encodeURIComponent(part)).join('/');
  return '<a class="internal-link" data-href="' + html(path + anchor) + '" href="' + html(href + anchor) + '">' + html(text) + '</a>';
}

export function link(text: string, from: string, to: string, anchor = '') {
  const href = relative(from, to).split(sep).map(part =>
    encodeURIComponent(part).replace(/[()]/gu, ch => ch === '(' ? '%28' : '%29')).join('/');
  return '[' + label(text) + '](' + href + anchor + ')';
}

export const objectId = (object: SharedObject) => object.kind + '/' + (object.kind === 'table' ? object.table.db.name.toLowerCase() + '/' : '') + object.name.toLowerCase();
export const asObject = (table: TableRef): SharedObject => ({ kind: 'table', name: table.schema.name, table });
export const columnId = (table: TableRef, column: string) => JSON.stringify([objectId(asObject(table)), column.toLowerCase()]);
export const anchorPart = (name: string) => name.toLowerCase().replace(/[^a-z0-9_-]/gu, ch => '~' + ch.codePointAt(0)!.toString(16) + '~');
// Only tables get a page: a routine is a doc of its own or a name inside the docs that call it.
type TablePage = ObjectPage & { object: Extract<SharedObject, { kind: 'table' }> };
export const hasPage = (page: ObjectPage): page is TablePage => page.object.kind === 'table';
// Docs are listed on the pages they use (the reverse side), so this is a navigation link.
export const screenLink = (item: Screen, from: string) => navLink(item.doc.key + ' ' + item.title, from, docFile(item));


// The label one doc gives a table: its ledger entry for the whole table, else the label its data line gives.
export function docTableLabel({ object, columns }: ObjectPage, screen: Screen) {
  return columns?.get(tableLabelColumn)?.find(item => item.screen === screen)?.entry.label.trim()
    || screen.tableLabels.get(objectId(object)) || '';
}

// A table's own description: the schema's, then the one the database-level docs agree on, then the docs' labels:
// the one they all use, or their names listed most used first. Each doc's own name also shows where it is listed.
export function tableDescription(entry: TablePage, authored?: string) {
  const { object, uses } = entry;
  return object.table.schema.description.trim() || authored || labelList([...uses].map(screen => docTableLabel(entry, screen)));
}

export function tableSections({ columns }: ObjectPage, table: TableRef, from: string, describe: (key: string) => string,
  graph: ReturnType<typeof resolveWikiLinks>, master: Map<string, CodesSnapshot['groups'][number]>, screens: Map<number, Screen>, isScreen: (doc: DocRecord) => boolean) {
  const schema = table.schema;
  const fields = ['## 컬럼', '', '| 컬럼 | 형식 | 키 | NULL | 설명 | 비고 |', '| --- | --- | --- | --- | --- | --- |'];
  const codes = ['## 코드값', ''];
  for (const field of schema.columns) {
    const column = field.name;
    const key = column.toLowerCase();
    const id = columnId(table, column);
    const description = describe(id);
    const anchor = 'code-' + anchorPart(key);
    type Meaning = NonNullable<LedgerColumn['values']>[number];
    const values = new Map<string, Map<Screen | undefined, Map<string, Meaning>>>();
    const add = (item: Meaning, screen?: Screen) => {
      if (!values.has(item.value)) values.set(item.value, new Map());
      const uses = values.get(item.value)!;
      if (!uses.has(screen)) uses.set(screen, new Map());
      uses.get(screen)!.set(JSON.stringify([item.meaning, item.kind]), item);
    };
    for (const { entry, screen } of columns?.get(key) ?? []) {
      for (const item of entry.values ?? []) add(item, isScreen(screen.doc) ? screen : undefined);
    }
    for (const [group, docs] of graph.columns.get(id)?.groups ?? []) {
      const linked = [...docs].map(doc => screens.get(doc)).filter(item => item && isScreen(item.doc));
      for (const code of master.get(group)?.codes ?? []) {
        const item: Meaning = { value: code.value, meaning: code.name, kind: 'observed' };
        const users = new Set(linked);
        for (const [screen, meanings] of values.get(code.value) ?? []) {
          if (screen && [...meanings.values()].some(meaning => meaning.meaning === code.name)) users.add(screen);
        }
        for (const screen of users.size ? users : [undefined]) add(item, screen);
      }
    }
    const screenOrBlank = (screen: Screen | undefined) => screen ? screenLink(screen, from) : '';
    fields.push('| <a id="column-' + anchorPart(key) + '"></a>' + [column, field.type, field.pk ? 'PK' : '',
      field.nullable ? '예' : '아니요', description].map(label).join(' | ') + ' | '
      + (values.size ? '[코드값](#' + anchor + ')' : '') + ' |');
    if (!values.size) continue;
    codes.push('<a id="' + anchor + '"></a>', '', '### ' + label(column + ' ' + description).replace(/#/gu, '&#35;'), '',
      '| 값 | 의미 | 사용처 |', '| --- | --- | --- |');
    const meaningLabel = ({ meaning, kind }: Meaning) => label(meaning) + (kind === 'inferred' ? ' (추정)' : '');
    // Each doc states what it does with a value, so a value gets one row per distinct meaning with the docs that
    // state it. Differing wording across docs is how each describes its own use, not a conflict LORE can judge.
    for (const [value, byScreen] of values) {
      const rows = new Map<string, { item: Meaning; screens: Set<Screen> }>();
      for (const [screen, items] of byScreen) {
        for (const item of items.values()) {
          const key = JSON.stringify([item.meaning.replace(/\s+/gu, ' ').trim(), item.kind]);
          if (!rows.has(key)) rows.set(key, { item, screens: new Set() });
          if (screen) rows.get(key)!.screens.add(screen);
        }
      }
      const code = '| ' + (value === '' ? '`""`' : label(value)) + ' | ';
      for (const { item, screens } of rows.values()) {
        codes.push(code + meaningLabel(item) + ' | ' + [...screens].map(screenOrBlank).join(', ') + ' |');
      }
    }
    codes.push('');
  }
  if (codes.length === 2) codes.push('기록된 코드값이 없습니다.', '');
  const indexes = schema.indexes?.length ? ['## 인덱스', '', '| 인덱스 | 컬럼 | 종류 |', '| --- | --- | --- |',
    ...schema.indexes.map(index => {
      const kinds = [index.primary ? '기본키' : index.unique ? '고유' : '', index.clustered ? '클러스터드' : ''].filter(Boolean);
      return '| ' + label(index.name) + ' | ' + index.columns.map(label).join(', ') + ' | ' + (kinds.join(', ') || '일반') + ' |';
    }), ''] : [];
  return [...fields, '', ...indexes, ...codes];
}

export const lines = (items: string[]) => items.join('\n') + '\n';

// Page properties as YAML frontmatter, read by note apps and static site tools. JSON strings are valid YAML scalars.
const tag = (value: string) => value.replace(/[^\p{L}\p{N}_/-]+/gu, '-').replace(/^-+|-+$/gu, '');
// Graph node size by tree depth: the home is largest and each level below is smaller. Core Obsidian sizes nodes
// by link count and ignores this; graph plugins that read `node_size` (Custom Node Size, Extended Graph) use it.
export const nodeSize = { home: 100, module: 60, connection: 60, library: 40, doc: 25, object: 15, nav: 8 } as const;

export function properties(fields: { type: string; key: string; module?: string; project: string; aliases?: string[] },
  size: number = nodeSize.doc) {
  const aliases = [...new Set((fields.aliases ?? []).map(alias => alias.trim()).filter(alias => alias && alias !== fields.key))];
  const tags = ['lore/' + tag(fields.type), ...(fields.module && fields.module !== '_' ? ['module/' + tag(fields.module)] : [])];
  return ['---', 'type: ' + JSON.stringify(fields.type), 'key: ' + JSON.stringify(fields.key),
    ...(fields.module ? ['module: ' + JSON.stringify(fields.module)] : []), 'project: ' + JSON.stringify(fields.project),
    ...(aliases.length ? ['aliases: [' + aliases.map(alias => JSON.stringify(alias)).join(', ') + ']'] : []),
    'tags: [' + tags.map(item => JSON.stringify(item)).join(', ') + ']', 'node_size: ' + size, '---'];
}
// Navigation pages (home, module lists, history, open items) carry one tag so a graph view can hide them.
// Tree pages (project home, module, library) are graph nodes; their tag lets a graph color them.
export const treePage = (title: string, tag: 'home' | 'module' | 'library', items: string[]) =>
  lines(['---', 'tags: ["lore/' + tag + '"]', 'node_size: ' + nodeSize[tag], '---', '', '# ' + label(title), '', ...items]);
export const navPage = (title: string, items: string[]) =>
  lines(['---', 'tags: ["lore/nav"]', 'node_size: ' + nodeSize.nav, '---', '', '# ' + label(title), '', ...items]);
export const historyRows = (history: HistoryRow[]) => history.length
  ? history.flatMap(row => ['### 이력 #' + row.hist_no + ' · ' + label(row.kind) + ' · ' + label(row.worked_at.slice(0, 10)), '',
    '- 변경: ' + label(row.what), '- 이유: ' + label(row.why),
    ...(row.before ? ['- 이전: ' + label(row.before)] : []), ...(row.after ? ['- 이후: ' + label(row.after)] : []),
    '- 대상: ' + row.targets.map(target => label(target.key) + (target.part ? ' / ' + label(target.part) : '')).join(', '), ''])
  : ['기록된 작업이 없습니다.'];

export function commonColumnLabels(content: string) {
  const visible = markdownLines(content);
  const headings = visibleHeadings(visible);
  const columns = new Map<string, string>();
  const section = headings.find(item => item.level === 2 && item.title === '공통 컬럼');
  if (!section) return columns;
  const { start, end } = headingSpan(headings, section, visible.length);
  for (let index = start; index < end; index++) {
    if (!tableStarts(visible, index) || tableCells(visible[index]).join('|') !== '컬럼|설명') continue;
    const stop = tableEnd(visible, index);
    for (let row = index + 2; row < stop; row++) {
      const [name, description] = tableCells(visible[row]);
      const key = name.replace(/^`|`$/gu, '').trim().toLowerCase();
      if (key && description && !columns.has(key)) columns.set(key, description);
    }
    break;
  }
  return columns;
}

export function overviewModuleTable(raw: string[], visible: string[], headings: Heading[]) {
  const section = headings.find(item => item.level === 2 && item.title === '모듈');
  const span = section && headingSpan(headings, section, raw.length);
  let start = span?.end ?? raw.length;
  let end = start;
  let hasSourceCount = false;
  let rows: { code: string; codeCell: string; name: string; sourceCount: string; description: string }[] = [];
  if (span) {
    for (let index = span.start; index < span.end; index++) {
      if (!tableStarts(visible, index)) continue;
      const columns = tableCells(visible[index]);
      const header = columns.join('|');
      if (!['모듈|이름|화면 수|설명', '모듈|이름|화면 수|문서|설명', '모듈|이름|문서|설명'].includes(header)) continue;
      hasSourceCount = header.includes('|화면 수|');
      start = index;
      end = tableEnd(visible, start);
      rows = visible.slice(start + 2, end).map(line => {
        const cells = tableCells(line);
        const [codeCell, name = '', sourceCount = ''] = cells;
        return { code: codeCell.replace(/^`|`$/gu, ''), codeCell, name, sourceCount, description: cells[columns.length - 1] ?? '' };
      });
      break;
    }
  }
  return { raw, start, end, span, rows, hasSourceCount };
}

export function overviewModules({ raw, start, end, span, rows, hasSourceCount }: ReturnType<typeof overviewModuleTable>, modules: Map<string, Screen[]>,
  names: Map<string, string>, folder: string, isScreen: (doc: DocRecord) => boolean) {
  const authored = new Map(rows.map(row => [row.code.toLowerCase(), row]));
  const codes = new Set([...modules.keys()].map(code => code.toLowerCase()));
  const tableRow = (cells: (string | number)[]) => '| ' + cells.map(cell => String(cell).replace(/\|/gu, '\\|')).join(' | ') + ' |';
  const headers = ['모듈', '이름', ...(hasSourceCount ? ['화면 수'] : []), '문서', '설명'];
  const entries = [...modules].map(([code, items]) => {
    const key = code.toLowerCase();
    const row = authored.get(key);
    const count = hasSourceCount ? items.filter(item => isScreen(item.doc)).length : items.length;
    return { code, count, row, name: names.get(key) || row?.name || (code === '_' ? '기본' : code) };
  });
  const table = [tableRow(headers), tableRow(headers.map(() => '---')), ...entries.map(({ code, name, row, count }) =>
    tableRow([navLink(code, folder, moduleFile(folder, code)), label(name),
      ...(hasSourceCount ? [row?.sourceCount ?? ''] : []), count, row?.description ?? ''])),
    ...rows.filter(row => !codes.has(row.code.toLowerCase()))
    .map(row => tableRow([row.codeCell, row.name, ...(hasSourceCount ? [row.sourceCount] : []), '', row.description]))];
  const body = [...raw.slice(0, start), ...(start === end ? ['', ...(!span ? ['## 모듈', ''] : [])] : []),
    ...table, ...(start === end ? [''] : []), ...raw.slice(end)].join('\n').trimEnd();
  return { entries, body };
}

function section(content: string, title: string) {
  const raw = content.split('\n');
  const headings = visibleHeadings(markdownLines(content));
  const heading = headings.find(item => item.level === 2 && item.title === title)
    ?? headings.find(item => item.level === 2 && matchesHeading(item.title, title, true));
  return { raw, heading, span: heading && headingSpan(headings, heading, raw.length) };
}

export function withoutSection(content: string, title: string) {
  const { raw, heading, span } = section(content, title);
  return heading && span ? [...raw.slice(0, heading.index), ...raw.slice(span.end)].join('\n') : content;
}

export function authoredSection(content: string, title: string) {
  const { raw, span } = section(content, title);
  return span ? raw.slice(span.start, span.end).join('\n').trim() : '';
}

export function connectionSections(content: string, details: string[], uses: string[]) {
  const raw = content.split('\n');
  const headings = visibleHeadings(markdownLines(content)).filter(heading => heading.level === 2);
  const titles = new Set(headings.map(heading => canonicalHeading(heading.title)));
  const inputTitle = '입력 및 결과';
  const usageTitle = '사용처';
  const result = headings.flatMap(heading => {
    const title = canonicalHeading(heading.title);
    const { start, end } = headingSpan(headings, heading, raw.length);
    return ['## ' + title, '', raw.slice(start, end).join('\n').trim(), '',
      ...(title === inputTitle ? details : title === usageTitle ? [...uses, ''] : [])];
  });
  if (!titles.has(inputTitle)) result.push(...details);
  if (!titles.has(usageTitle)) result.push('## ' + usageTitle, '', ...uses, '');
  return result;
}

export function describe(doc: DocRecord, folder: string, findTable: (ref: string) => TableRef | undefined,
  findColumn: (ref: string) => { table: TableRef } | undefined, findDoc: (ref: string) => DocRecord | undefined): Screen {
  const visible = markdownLines(doc.content);
  const headings = visibleHeadings(visible);
  const title = headings.find(heading => heading.level === 1)?.title.slice(doc.key.length).trim() || doc.title;
  const first = headings.find(heading => heading.level === 2);
  let introEnd = first ? 0 : doc.content.length;
  if (first) for (let i = 0; i < first.index; i++) introEnd = doc.content.indexOf('\n', introEnd) + 1;
  const end = headings.find(heading => first && heading.index > first.index)?.index ?? visible.length;
  const summary = first ? visible.slice(first.start, end).find(line => line.trim() && !/^\s*(?:[|!#<>]|[-+*]\s)/u.test(line))?.trim() : undefined;
  const objects = new Map<string, SharedObject>();
  const tableLabels = new Map<string, string>();
  const references = new Set<DocRecord>();
  const inputs = new Map(doc.ledger?.scope.inputs.map(item => [item.name.toLowerCase(), item.name]));
  const add = (ref: string) => {
    const target = findDoc(ref);
    if (target && target.id !== doc.id) { references.add(target); return; }
    const table = findTable(ref) ?? findColumn(ref)?.table;
    const input = inputs.get(ref.toLowerCase());
    const item: SharedObject | undefined = table ? asObject(table) : input && !target ? { kind: 'routine', name: input } : undefined;
    if (item) objects.set(objectId(item), item);
  };
  for (const finding of doc.ledger?.findings ?? []) {
    if (finding.negative) continue;
    for (const evidence of finding.evidence) add(evidence.ref);
  }
  const addNamedTables = (line: string) => {
    for (const [match] of line.matchAll(tableName)) {
      const ref = match.replace(/^`|`$/gu, '');
      const table = findTable(ref) ?? findColumn(ref)?.table;
      if (!table) continue;
      const object = asObject(table);
      objects.set(objectId(object), object);
    }
  };
  for (let index = 0; index < visible.length; index++) {
    const line = visible[index];
    if (tableStarts(visible, index)) {
      addNamedTables(line);
      const end = tableEnd(visible, index);
      for (index += 2; index < end; index++) addNamedTables(visible[index]);
      index--;
    } else {
      const prefix = dataLine.exec(line);
      if (!prefix) continue;
      const data = line.slice(prefix[0].length);
      addNamedTables(data);
      let start = 0;
      for (const match of data.matchAll(reference)) {
        const between = data.slice(start, match.index);
        const text = between.replace(/^[\s,;·]+/u, '').trimEnd();
        const isLabel = (!start || /^\s*[,;·]/u.test(between)) && /\s$/u.test(between);
        start = match.index + match[0].length;
        if (!text || !isLabel) continue;
        const table = findTable(match[1]);
        if (!table) continue;
        const key = objectId(asObject(table));
        if (!tableLabels.has(key)) tableLabels.set(key, text);
      }
    }
  }
  for (const entry of doc.ledger?.columns ?? []) {
    const table = findTable(entry.db ? entry.db + '/' + entry.table : entry.table);
    if (table) {
      const object = asObject(table);
      objects.set(objectId(object), object);
    }
  }
  return { doc, folder, title, summary: summary ?? '개요가 없습니다.', introEnd, objects, tableLabels, references };
}

export const connectionsTitle = '외부 연결';
const mappingStart = '<!-- lore:mappings -->';
const mappingEnd = '<!-- /lore:mappings -->';
export const mappingBlock = /^<!-- lore:mappings -->\n[\s\S]*?^<!-- \/lore:mappings -->\n*/gmu;

export function mappingSections(rows: ReturnType<ReturnType<typeof resolveWikiLinks>['mappings']>, from: string,
  tableLink: (id: string, from: string) => string, units: Map<string, Screen>, owner: Screen) {
  const result: string[] = [];
  for (const [kind, title] of [['write', '저장 매핑'], ['read', '조회 매핑'], ['argument', '인자 원본'], ['handoff', '전달 매핑']] as const) {
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      if ((row.kind === 'input' || row.kind === 'output' ? 'handoff' : row.kind) !== kind) continue;
      const key = row.routine.toLowerCase();
      append(groups, key, row);
    }
    if (!groups.size) continue;
    result.push('## ' + title, '');
    for (const [key, items] of groups) {
      const unit = units.get(key);
      const field = items.some(row => row.field);
      const member = items.some(row => row.member);
      const values = items.some(row => row.via);
      const cells = (items: string[]) => '| ' + items.join(' | ') + ' |';
      const headers = kind === 'handoff' ? ['출발', '도착'] : kind === 'write'
        ? [...(field ? ['항목'] : []), ...(member ? ['멤버'] : []), '저장 위치']
        : ['원본', ...(member ? [kind === 'argument' ? '파라미터' : '결과'] : []), ...(field ? ['항목'] : [])];
      if (values) headers.push(kind === 'write' ? '값' : '경유');
      result.push('### ' + (unit && unit !== owner ? screenLink(unit, from) : label(items[0].routine)), '',
        cells(headers), cells(headers.map(() => '---')),
        ...items.map(row => {
          const display = label(row.field?.name ?? '');
          const name = label(row.member);
          const columns = 'column' in row ? row.kind === 'write'
            ? [...(field ? [display] : []), ...(member ? [name] : []), tableLink(row.column, from)]
            : [tableLink(row.column, from), ...(member ? [name] : []), ...(field ? [display] : [])]
            : row.kind === 'input' ? [display, name || label(row.routine)] : [name || label(row.routine), display];
          return cells(values ? [...columns, label(row.via ?? '')] : columns);
        }), '');
    }
  }
  return result.length ? [mappingStart, ...result, mappingEnd, ''] : [];
}

