import { markdownLines, tableCells, tableEnd, tableStarts } from './markdown.js';
import type { Ledger } from './model.js';
import type { DocRecord } from '../store/store.js';

type LedgerLink = NonNullable<Ledger['links']>[number];
type Node = LedgerLink['from'];
type Edge = { doc: DocRecord; link: LedgerLink; from: string; to: string };
type ColumnDetails = { caption?: string; docs: Set<number>; groups: Map<string, Set<number>> };
type Mapping = { kind: 'param' | 'result'; routine: string; member: string; field?: Node; column: string; via?: string };
const isMember = (node: Node) => node.kind === 'param' || node.kind === 'result';
export function wikiMember(node: Node, keys: ReadonlyMap<string, DocRecord | undefined>) {
  if (!isMember(node)) return undefined;
  const name = node.name;
  if (keys.has(name.toLowerCase())) return [name, ''] as const;
  for (let dot = name.lastIndexOf('.'); dot > 0; dot = name.lastIndexOf('.', dot - 1)) {
    const owner = name.slice(0, dot);
    if (dot < name.length - 1 && keys.has(owner.toLowerCase())) return [owner, name.slice(dot + 1)] as const;
  }
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? [name.slice(0, dot), name.slice(dot + 1)] as const
    : node.kind === 'param' ? [name, ''] as const : undefined;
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
  const members = new Map<string, Edge[]>();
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
        if (!related.has(doc.id)) related.set(doc.id, new Set());
        if (!related.has(target.id)) related.set(target.id, new Set());
        related.get(doc.id)!.add(target);
        related.get(target.id)!.add(doc);
      }
      const from = key(link.from);
      const to = key(link.to);
      if (!from || !to) continue;
      const edge = { doc, link, from, to };
      edges.push(edge);
      add(byDoc, doc.id, edge);
      add(byNode, from, edge);
      if (to !== from) add(byNode, to, edge);
      for (const node of [link.from, link.to]) {
        if (!isMember(node) || ![link.from, link.to].some(node => node.kind === 'column')) continue;
        const routine = routineMember(node)?.[0].toLowerCase();
        if (routine) add(members, routine, edge);
      }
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
  const bestCaption = new Map<string, number>();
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
      const targets = [...adjacent, ...adjacent.filter(({ node }) => isMember(node))
        .flatMap(({ id }) => neighbors(id).filter(target => connectsAcrossDocs(edge.doc, target.edge, id)))].filter(({ node }) => node.kind === 'column');
      for (const { id } of targets) {
        const column = detail(id);
        if (edge.doc.id < (bestCaption.get(id) ?? Infinity)) {
          bestCaption.set(id, edge.doc.id);
          column.caption = canonicalFields.get(fieldId)!.name;
        }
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

  function mappings(doc: DocRecord, referencedRoutines: string[]): Mapping[] {
    const local = byDoc.get(doc.id) ?? [];
    const routines = new Set(referencedRoutines.map(name => name.toLowerCase()));
    const rows: Mapping[] = [];
    const covered = new Set<string>();
    const seen = new Set<string>();
    const connects = (edge: Edge, id: string, fieldId?: string, fieldVia?: string) => {
      const { node: column, id: columnId } = incident(edge, id);
      const member = edge.from === id ? edge.link.from : edge.link.to;
      if (column.kind !== 'column' || (member.kind !== 'param' && member.kind !== 'result')) return;
      const parts = routineMember(member);
      if (!parts) return;
      if (!connectsAcrossDocs(doc, edge, id)) return;
      const pair = JSON.stringify([id, columnId, edge.link.via]);
      if (!fieldId && covered.has(pair)) return;
      const via = edge.link.via ?? fieldVia;
      const row = JSON.stringify([fieldId, pair, via]);
      if (seen.has(row)) return;
      seen.add(row);
      if (fieldId) covered.add(pair);
      rows.push({ kind: member.kind, routine: parts[0], member: parts[1], field: fieldId ? canonicalFields.get(fieldId) : undefined,
        column: columnId.slice('column:'.length), via });
    };
    for (const edge of local) {
      for (const id of [edge.from, edge.to]) {
        const { node: field, id: fieldId } = incident(edge, id);
        const member = edge.from === id ? edge.link.from : edge.link.to;
        if (!isMember(member)) continue;
        const routine = routineMember(member)?.[0].toLowerCase();
        if (routine) routines.add(routine);
        if (field.kind !== 'field') continue;
        for (const { edge: target } of neighbors(id)) connects(target, id, fieldId, edge.link.via);
      }
    }
    for (const routine of routines) {
      for (const edge of members.get(routine) ?? []) {
        connects(edge, isMember(edge.link.from) ? edge.from : edge.to);
      }
    }
    if (rows.length < 2) return rows;
    const order = fieldOrder(doc.content);
    return rows.sort((a, b) => (a.field ? order(a.field) : Infinity) - (b.field ? order(b.field) : Infinity)
      || Number(!a.field) - Number(!b.field));
  }
  return { columns, mappings, related };
}
