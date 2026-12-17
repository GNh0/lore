import { markdownLines, tableCells, tableEnd, tableStarts } from './markdown.js';
import type { Ledger } from './model.js';
import type { DocRecord } from '../store/store.js';

type LedgerLink = NonNullable<Ledger['links']>[number];
type Node = LedgerLink['from'];
type Edge = { doc: DocRecord; link: LedgerLink; from: string; to: string };
type ColumnDetails = { caption?: string; docs: Set<number>; groups: Map<string, Set<number>> };
type Mapping = { routine: string; member: string; via?: string } & (
  { kind: 'write' | 'read' | 'argument'; column: string; field?: Node }
  | { kind: 'input' | 'output'; field: Node });
const isMember = (node: Node) => node.kind === 'param' || node.kind === 'result';
export function wikiMember(node: Node, keys: ReadonlyMap<string, DocRecord | undefined>, keepUnresolvedOwner = false) {
  if (!isMember(node)) return undefined;
  const name = node.name;
  if (keys.has(name.toLowerCase())) return [name, ''] as const;
  for (let dot = name.lastIndexOf('.'); dot > 0; dot = name.lastIndexOf('.', dot - 1)) {
    const owner = name.slice(0, dot);
    const key = owner.toLowerCase();
    if (dot === name.length - 1 || !keys.has(key)) continue;
    // For an explicit operation owner, a shorter page key alone does not establish that the suffix is a member.
    if (keepUnresolvedOwner && !keys.get(key)?.ledger?.links?.some(({ from, to }) => [from, to]
      .some(member => member.kind === node.kind && member.name.toLowerCase() === name.toLowerCase()))) continue;
    return [owner, name.slice(dot + 1)] as const;
  }
  if (keepUnresolvedOwner) return [name, ''] as const;
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? [name.slice(0, dot), name.slice(dot + 1)] as const
    : node.kind === 'param' ? [name, ''] as const : undefined;
}
// A shared page states a label only when every doc that names the item uses the same one (spacing aside).
// Docs that name it differently each describe their own use, and the wiki keeps those apart rather than pick one.
export function agreedLabel(labels: Iterable<string | undefined>, ignore?: string) {
  const skip = ignore?.replace(/\s+/gu, '').toLowerCase();
  let first: string | undefined;
  let key: string | undefined;
  for (const text of labels) {
    const value = text?.trim();
    const normal = value?.replace(/\s+/gu, '').toLowerCase();
    if (!value || normal === skip) continue;
    if (key === undefined) [first, key] = [value, normal];
    else if (normal !== key) return undefined;
  }
  return first;
}
// When docs name an item differently, a shared page lists their names, the most used first, instead of picking one.
export function labelList(labels: Iterable<string | undefined>, ignore?: string, shown = 3) {
  const skip = ignore?.replace(/\s+/gu, '').toLowerCase();
  const counts = new Map<string, { text: string; count: number }>();
  for (const text of labels) {
    const value = text?.trim();
    const normal = value?.replace(/\s+/gu, '').toLowerCase();
    if (!value || !normal || normal === skip) continue;
    if (!counts.has(normal)) counts.set(normal, { text: value, count: 0 });
    counts.get(normal)!.count++;
  }
  const names = [...counts.values()].sort((a, b) => b.count - a.count).map(item => item.text);
  return names.slice(0, shown).join(' · ') + (names.length > shown ? ' 외 ' + (names.length - shown) : '');
}
const aliases = (field: Node) => [field.name, field.control, field.binding].flatMap(value => value ? [value.toLowerCase()] : []);

function fieldOrder(content: string) {
  const lines = markdownLines(content);
  const order = new Map<string, number>();
  for (let index = 0; index < lines.length; index++) {
    if (!tableStarts(lines, index)) continue;
    const end = tableEnd(lines, index);
    for (index += 2; index < end; index++) {
      for (const cell of tableCells(lines[index])) {
        const key = cell.replace(/^`|`$/gu, '').toLowerCase();
        if (!order.has(key)) order.set(key, index);
      }
    }
    index--;
  }
  return (field: Node) => Math.min(...aliases(field).map(alias => order.get(alias) ?? Infinity));
}

export function resolveWikiLinks(docs: DocRecord[], columnId: (name: string) => string | undefined,
  isRoutine: (doc: DocRecord) => boolean, keys: ReadonlyMap<string, DocRecord | undefined>) {
  const columns = new Map<string, ColumnDetails>();
  const byDoc = new Map<number, Edge[]>();
  const byNode = new Map<string, Edge[]>();
  const edges: Edge[] = [];
  const canonicalFields = new Map<string, Node>();
  const related = new Map<number, Set<DocRecord>>();
  const routineMember = (node: Node) => wikiMember(node, keys);
  const incident = (edge: Edge, id: string) => edge.from === id
    ? { node: edge.link.to, id: edge.to } : { node: edge.link.from, id: edge.from };
  const add = <K>(map: Map<K, Edge[]>, key: K, edge: Edge) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(edge);
  };
  for (const doc of docs) {
    const links = doc.ledger?.links ?? [];
    const namedFields = new Map<string, Set<string>>();
    const fieldIds = new Map<Node, string>();
    const fieldNodes = links.flatMap(({ from, to }) => [from, to]).filter(node => node.kind === 'field');
    const register = (field: Node, id: string) => {
      fieldIds.set(field, id);
      const key = 'field:' + doc.id + ':' + id;
      const known = canonicalFields.get(key);
      // An endpoint may name a bound control rather than repeat the authored caption.
      if (!known || (field.control || field.binding) && sameTechnicalName(known) && !sameTechnicalName(field)) {
        canonicalFields.set(key, field);
      }
      for (const alias of aliases(field)) {
        if (!namedFields.has(alias)) namedFields.set(alias, new Set());
        namedFields.get(alias)!.add(id);
      }
    };
    const sameTechnicalName = (field: Node) => [field.control, field.binding].some(value => value?.toLowerCase() === field.name.toLowerCase());
    const aliasId = (name: string) => {
      const matched = namedFields.get(name.toLowerCase());
      return matched?.size === 1 ? matched.values().next().value : undefined;
    };
    // A grid-like control (a data grid) holds many columns: its binding tells the fields apart.
    for (const field of fieldNodes.filter(field => field.control)) {
      register(field, 'control:' + field.control!.toLowerCase() + (field.binding ? ':' + field.binding.toLowerCase() : ''));
    }
    for (const field of fieldNodes.filter(field => !field.control && field.binding)) {
      register(field, aliasId(field.binding!) ?? 'binding:' + field.binding!.toLowerCase());
    }
    for (const field of fieldNodes.filter(field => !fieldIds.has(field))) {
      const name = field.name.toLowerCase();
      register(field, aliasId(name) ?? 'caption:' + name);
    }
    const key = (node: Node) => {
      if (node.kind === 'field') return 'field:' + doc.id + ':' + fieldIds.get(node);
      if (node.kind === 'column') {
        // A column no imported schema holds still belongs in the mappings, as plain text.
        const column = columnId(node.name);
        return 'column:' + (column ?? 'raw:' + node.name);
      }
      return node.kind + ':' + node.name.toLowerCase();
    };
    for (const link of links) {
      for (const node of [link.from, link.to]) {
        const member = routineMember(node);
        const target = member && keys.get(member[0].toLowerCase());
        if (!target || target.id === doc.id) continue;
        // Directed: the doc whose links name the member owns the relation.
        if (!related.has(doc.id)) related.set(doc.id, new Set());
        related.get(doc.id)!.add(target);
      }
      const from = key(link.from);
      const to = key(link.to);
      if (!from || !to) continue;
      const edge = { doc, link, from, to };
      edges.push(edge);
      add(byDoc, doc.id, edge);
      add(byNode, from, edge);
      if (to !== from) add(byNode, to, edge);
    }
  }
  const neighbors = (id: string) => (byNode.get(id) ?? []).map(edge => ({ ...incident(edge, id), edge }));
  const detail = (id: string) => {
    const key = id.slice('column:'.length);
    if (!columns.has(key)) columns.set(key, { docs: new Set(), groups: new Map() });
    return columns.get(key)!;
  };
  for (const { doc, link, from, to } of edges) {
    if (link.from.kind === 'column') detail(from).docs.add(doc.id);
    if (link.to.kind === 'column') detail(to).docs.add(doc.id);
  }
  // A member may use its owning routine doc, but not another component's mapping.
  const connectsAcrossDocs = (owner: DocRecord, edge: Edge, id: string) => {
    const member = edge.from === id ? edge.link.from : edge.link.to;
    const routine = isMember(member) && routineMember(member)?.[0];
    return edge.doc.id === owner.id || (!!routine && isRoutine(edge.doc) && keys.get(routine.toLowerCase())?.id === edge.doc.id);
  };
  const captions = new Map<string, Set<string>>();
  function groupFor(column: string, group: string, owner: number) {
    const { groups } = detail(column);
    if (!groups.has(group)) groups.set(group, new Set());
    groups.get(group)!.add(owner);
  }
  const knownFields = new Set<string>();
  for (const edge of edges) {
    for (const [field, fieldId] of [[edge.link.from, edge.from], [edge.link.to, edge.to]] as const) {
      if (field.kind !== 'field' || knownFields.has(fieldId)) continue;
      knownFields.add(fieldId);
      const adjacent = neighbors(fieldId);
      // A member that reaches several columns (a whole record or a batch of rows) does not say which one holds
      // this field, so only a member that reaches one column carries the field's caption and code groups.
      const throughMembers = adjacent.filter(({ node }) => isMember(node)).flatMap(({ id, edge: handoff }) => {
        const reached = neighbors(id).filter(target => target.node.kind === 'column'
          && (handoff.to === id ? target.edge.from : target.edge.to) === id && connectsAcrossDocs(edge.doc, target.edge, id));
        return new Set(reached.map(target => target.id)).size === 1 ? reached : [];
      });
      const targets = [...adjacent.filter(({ node }) => node.kind === 'column'), ...throughMembers];
      for (const { id } of targets) {
        const column = detail(id);
        if (!captions.has(id)) captions.set(id, new Set());
        captions.get(id)!.add(canonicalFields.get(fieldId)!.name.trim());
        column.docs.add(edge.doc.id);
        for (const group of adjacent.filter(({ node }) => node.kind === 'code_group')) {
          groupFor(id, group.node.name.toLowerCase(), edge.doc.id);
        }
      }
    }
    if (edge.link.from.kind === 'column' && edge.link.to.kind === 'code_group') {
      groupFor(edge.from, edge.link.to.name.toLowerCase(), edge.doc.id);
    } else if (edge.link.to.kind === 'column' && edge.link.from.kind === 'code_group') {
      groupFor(edge.to, edge.link.from.name.toLowerCase(), edge.doc.id);
    }
  }
  // Fields named differently in different places give the column no single caption.
  for (const [id, names] of captions) {
    const caption = agreedLabel([...names]);
    if (caption) detail(id).caption = caption;
  }

  function mappings(doc: DocRecord): Mapping[] {
    const local = byDoc.get(doc.id) ?? [];
    const rows: Mapping[] = [];
    const bound = new Set<Edge>();
    const seen = new Set<string>();
    const addRow = (row: Mapping, fieldId?: string) => {
      const key = JSON.stringify([row.kind, row.routine, row.member, fieldId, 'column' in row ? row.column : undefined, row.via]);
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    };
    for (const { link, from, to } of local) {
      const input = link.from.kind === 'field' && isMember(link.to);
      if (!input && !(isMember(link.from) && link.to.kind === 'field')) continue;
      const parts = routineMember(input ? link.to : link.from);
      if (!parts) continue;
      const [routine, member] = parts;
      const [fieldId, memberId] = input ? [from, to] : [to, from];
      const field = canonicalFields.get(fieldId)!;
      // Only compose edges that continue in the same direction and belong to this doc.
      const targets = neighbors(memberId).filter(({ node, edge }) => edge.doc.id === doc.id && node.kind === 'column'
        && (input ? edge.from : edge.to) === memberId);
      if (!targets.length) addRow({ kind: input ? 'input' : 'output', routine, member, field, via: link.via }, fieldId);
      for (const { id, edge } of targets) {
        bound.add(edge);
        const kind = input ? 'write' : edge.link.to.kind === 'param' ? 'argument' : 'read';
        const via = [...new Set([link.via, edge.link.via].filter(Boolean))].join(' / ') || undefined;
        addRow({ kind, routine, member, field, column: id.slice('column:'.length), via }, fieldId);
      }
    }
    for (const edge of local) {
      if (bound.has(edge)) continue;
      const write = edge.link.to.kind === 'column';
      if (!write && edge.link.from.kind !== 'column') continue;
      const member = write ? edge.link.from : edge.link.to;
      const parts = routineMember(member);
      const fieldId = member.kind === 'field' ? (write ? edge.from : edge.to) : undefined;
      if (!parts && !fieldId) continue;
      const kind = write ? 'write' : member.kind === 'param' ? 'argument' : 'read';
      addRow({ kind, routine: parts?.[0] ?? doc.key, member: parts?.[1] ?? '', column: (write ? edge.to : edge.from).slice('column:'.length),
        field: fieldId ? canonicalFields.get(fieldId) : undefined, via: edge.link.via }, fieldId);
    }
    if (rows.length < 2) return rows;
    const order = fieldOrder(doc.content);
    return rows.sort((a, b) => (a.field ? order(a.field) : Infinity) - (b.field ? order(b.field) : Infinity)
      || Number(!a.field) - Number(!b.field));
  }
  return { columns, mappings, related };
}
