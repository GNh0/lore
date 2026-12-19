import { isOpen } from './ledger.js';
import type { resolveWikiLinks } from './wiki-graph.js';
import { label, mappingBlock, navLink, type Connection, type overviewModules, type Screen, type TableRef } from './wiki-render.js';
import type { DocRecord } from '../store/store.js';

const marks = { 완료: '🟢', 부분: '🟡', 미완: '🔴', 근거없음: '⚪' };
export const markedStatus = (status: DocRecord['completeness']) => marks[status] + ' ' + status;

function glance(summary: string, details: string[], body: string) {
  // An authored marker belongs to the body, even without a closing marker.
  const key = body.includes('<!-- lore:glance -->') ? 'glance:auto' : 'glance';
  return ['<!-- lore:' + key + ' -->', '> [!NOTE]', '> ' + summary, ...details, '<!-- /lore:' + key + ' -->', ''];
}

export function totals(docs: DocRecord[], body = '') {
  const counts = { 완료: 0, 부분: 0, 미완: 0, 근거없음: 0 };
  let open = 0;
  for (const doc of docs) {
    counts[doc.completeness]++;
    open += doc.open_count;
  }
  const parts = ['문서 **' + docs.length + '**'];
  for (const status of Object.keys(counts) as (keyof typeof counts)[]) {
    if (counts[status]) parts.push(markedStatus(status) + ' ' + counts[status]);
  }
  parts.push('확인 필요 **' + open + '건**');
  return { block: glance(parts.join(' · '), [], body), open };
}

export function docBody({ doc, folder, introEnd }: Screen, unknowns: string, map: string[]) {
  const count = doc.open_count ? '확인 필요 **' + doc.open_count + '건**' : '확인 필요 없음';
  const inferred = doc.ledger?.findings.reduce((n, finding) => n + Number(finding.kind === 'inferred'), 0);
  const summary = marks[doc.completeness] + ' **' + doc.completeness + '** · ' + count
    + (inferred ? ' · 추정 **' + inferred + '건**' : '')
    + ' · v' + doc.version + ' · ' + doc.created_at.slice(0, 10);
  const details: string[] = [];
  if (doc.open_count) {
    for (const finding of doc.ledger?.findings ?? []) {
      if (!isOpen(finding)) continue;
      details.push('> - ' + label(finding.section) + ': ' + label(finding.open ?? ''));
      if (details.length === 5) break;
    }
    details.unshift('>', '> **확인 필요**');
    if (doc.open_count > 5) details.push('> - ' + navLink('외 ' + (doc.open_count - 5) + '건', folder, unknowns));
  }
  return [doc.content.slice(0, introEnd).trimEnd(), '', ...glance(summary, details, doc.content), ...map,
    doc.content.slice(introEnd)].join('\n').replace(mappingBlock, '').trimEnd();
}

// Mermaid has its own entity syntax. Use literal lookalikes rather than HTML escapes.
function quoted(name: string) {
  const safe = name.replace(/\s+/gu, ' ').replace(/["`<>|[\]\\&#%]/gu,
    ch => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));
  const chars = [...safe];
  return '"' + (chars.length > 40 ? chars.slice(0, 39).join('') + '…' : safe) + '"';
}

const box = (name: string, database = false) => database ? '[(' + quoted(name) + ')]' : '[' + quoted(name) + ']';
const connectionTitle = (item: Connection) => item.kind + ' · ' + item.name;
const diagram = (nodes: string[], edges: Iterable<string>) =>
  ['<!-- lore:relations -->', '```mermaid', 'flowchart LR', ...nodes, ...edges, '```', '<!-- /lore:relations -->', ''];

// Reserve the twelfth slot for the remaining members only when the group overflows.
function capped<T>(items: T[], prefix: string, shape: (item: T) => string, offset = 0) {
  const limit = items.length > 12 ? 11 : items.length;
  const id = (i: number) => prefix + (offset + Math.min(i, limit) + 1);
  const nodes = items.slice(0, limit).map((item, i) => id(i) + shape(item));
  if (limit < items.length) nodes.push(id(limit) + box('외 ' + (items.length - limit)));
  return { nodes, id, limit };
}

export type Outlets = Map<Connection, Map<string, string>>;
type Mappings = ReturnType<ReturnType<typeof resolveWikiLinks>['mappings']>;

export function docMap(doc: DocRecord, cited: Set<DocRecord> | undefined, related: Set<DocRecord>, tables: TableRef[],
  rows: Mappings, tableFor: (column: string) => TableRef | undefined, findTable: (ref: string) => TableRef | undefined, outlets?: Outlets) {
  const nodes: string[] = [];
  const edges: string[] = [];
  let groups = 0;
  const offsets = new Map<string, number>();
  function group<T>(title: string, prefix: string, items: T[], shape: (item: T) => string, connect: (id: string, item?: T) => void) {
    if (!items.length) return;
    const offset = offsets.get(prefix) ?? 0;
    const { nodes: members, id, limit } = capped(items, prefix, shape, offset);
    offsets.set(prefix, offset + members.length);
    nodes.push('  subgraph g' + ++groups + '[' + quoted(title) + ']');
    members.forEach((member, i) => {
      nodes.push('    ' + member);
      connect(id(i), i < limit ? items[i] : undefined);
    });
    nodes.push('  end');
  }
  const outgoing = (id: string) => edges.push('  u --> ' + id);
  // A related doc cites this one, is cited by it, or both: the page's 관련 list does not say who calls whom.
  group('관련 문서', 'r', [...related, ...[...(cited ?? [])].filter(other => !related.has(other))],
    item => box(item.key), id => edges.push('  u --- ' + id));
  type Usage = { name: string; write: boolean; read: boolean };
  const databases = new Map<string, { title: string; refs: Map<string, Usage> }>();
  const usage = (db: string, name: string) => {
    const key = db.toLowerCase();
    if (!databases.has(key)) databases.set(key, { title: db ? 'db · ' + db : '테이블', refs: new Map() });
    const { refs } = databases.get(key)!;
    const table = name.toLowerCase();
    if (!refs.has(table)) refs.set(table, { name, write: false, read: false });
    return refs.get(table)!;
  };
  for (const table of tables) usage(table.db.name, table.schema.name);
  for (const row of rows) {
    if (row.kind !== 'write' && row.kind !== 'read') continue;
    const table = tableFor(row.column);
    if (table) usage(table.db.name, table.schema.name)[row.kind] = true;
    else if (row.column.startsWith('raw:')) {
      // The mapping prints an unresolved column as written. Never infer its database.
      const dot = row.column.lastIndexOf('.');
      if (dot <= 4) continue;
      const ref = row.column.slice(4, dot);
      const known = findTable(ref);
      const slash = ref.indexOf('/');
      if (known) usage(known.db.name, known.schema.name)[row.kind] = true;
      else if (ref.length > slash + 1) usage(slash < 0 ? '' : ref.slice(0, slash), ref.slice(slash + 1))[row.kind] = true;
    }
  }
  for (const { title, refs } of databases.values()) {
    group(title, 't', [...refs.values()], table => box(table.name, true), (id, table) => {
      if (table?.write) edges.push('  u -- 쓰기 --> ' + id);
      if (table?.read) edges.push('  ' + id + ' -- 읽기 --> u');
      if (!table?.write && !table?.read) edges.push('  u --- ' + id);
    });
  }
  for (const [item] of outlets ?? []) {
    if (item.kind === 'db' && !databases.has(item.name.toLowerCase())) {
      group(connectionTitle(item), 't', [item.name], name => box(name, true), outgoing);
    }
  }
  for (const [item, operations] of outlets ?? []) {
    if (item.kind !== 'db') group(connectionTitle(item), 'o', [...operations.values()], name => box(name || item.name), outgoing);
  }
  return nodes.length ? diagram(['  u([' + quoted(doc.key) + '])', ...nodes], edges) : [];
}

export function homeMap(modules: ReturnType<typeof overviewModules>['entries'], connections: Connection[], uses: Map<string, Set<Connection>>) {
  if (!connections.length) return [];
  const left = capped(modules, 'm', ({ name, code, count }) =>
    box((name === code ? name : name + ' (' + code + ')') + ' · ' + count));
  const right = capped(connections, 'k', item => box(connectionTitle(item), item.kind === 'db'));
  const ids = new Map(connections.map((item, i) => [item, right.id(i)]));
  const edges = new Set<string>();
  modules.forEach(({ code }, i) => {
    for (const item of uses.get(code) ?? []) edges.add('  ' + left.id(i) + ' --> ' + ids.get(item));
  });
  const grouped = (id: string, title: string, nodes: string[]) =>
    ['  subgraph ' + id + '[' + quoted(title) + ']', ...nodes.map(node => '    ' + node), '  end'];
  return diagram([...grouped('gm', '모듈', left.nodes), ...grouped('gk', '외부 연결', right.nodes)], edges);
}
