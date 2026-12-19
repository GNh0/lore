import { z } from 'zod';
import { segment, text } from './model.js';

const name = text.refine(value => !/[\x00-\x1f\x7f]/u.test(value), '이름에 제어 문자를 넣지 마세요.');
const schemaColumn = z.strictObject({
  name, type: text, nullable: z.boolean(), pk: z.boolean(), description: z.string(),
});
const schemaIndex = z.strictObject({
  name, columns: z.array(name).min(1, '인덱스 컬럼을 한 개 이상 입력하세요.'),
  unique: z.boolean(), primary: z.boolean(), clustered: z.boolean().optional(),
});
const schemaTable = z.strictObject({ name, description: z.string(), columns: z.array(schemaColumn), indexes: z.array(schemaIndex).optional() });
const snapshotSchema = z.strictObject({ format: z.literal('lore-schema/1'), source: text, tables: z.array(schemaTable) });
export const schemaPutSchema = z.strictObject({ project: segment, db: segment.optional(), content: snapshotSchema });

export type SchemaSnapshot = z.infer<typeof snapshotSchema>;
export type SchemaTable = z.infer<typeof schemaTable>;

export const defaultDatabase = (project: string, databases: (string | null)[]) =>
  databases.find(db => db !== null) ?? project;

function byName<T extends { name: string }>(items: T[] = []) {
  return new Map(items.map(item => [item.name.toLowerCase(), item]));
}

export function differences<T>(before: Map<string, T>, after: Map<string, T>, kind: string,
  name: (item: T) => string, changed: (old: T, next: T) => boolean, changeTitle = '변경 ' + kind) {
  const added: string[] = [], removed: string[] = [], updated: string[] = [];
  for (const [key, item] of after) {
    if (!before.has(key)) added.push(name(item));
    else if (changed(before.get(key)!, item)) updated.push(name(item));
  }
  for (const [key, item] of before) if (!after.has(key)) removed.push(name(item));
  const detail = (title: string, values: string[]) => values.length ? [title + ': ' + values.join(', ')] : [];
  return [...detail('추가 ' + kind, added), ...detail('삭제 ' + kind, removed), ...detail(changeTitle, updated)];
}

export function schemaChanges(previous: SchemaSnapshot | undefined, current: SchemaSnapshot) {
  if (!previous) return [];
  const before = byName(previous.tables);
  const after = byName(current.tables);
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(key => {
    const old = before.get(key);
    const next = after.get(key);
    const details = [
      ...(!old ? ['테이블 추가'] : !next ? ['테이블 삭제'] : []),
      ...(old && next && old.name !== next.name ? ['테이블 이름 표기 변경'] : []),
      ...(old && next && old.description !== next.description ? ['테이블 설명 변경'] : []),
      ...differences(byName(old?.columns), byName(next?.columns), '컬럼', column => column.name,
        (a, b) => a.name !== b.name || a.type !== b.type || a.nullable !== b.nullable || a.pk !== b.pk || a.description !== b.description),
      ...differences(byName(old?.indexes), byName(next?.indexes), '인덱스', index => index.name,
        (a, b) => a.name !== b.name || a.unique !== b.unique || a.primary !== b.primary || a.clustered !== b.clustered
          || a.columns.length !== b.columns.length || a.columns.some((column, at) => column !== b.columns[at])),
    ];
    return details.length ? [{ name: (next ?? old)!.name, what: details.join(' / ') }] : [];
  });
}
