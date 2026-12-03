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

export function schemaChanges(previous: SchemaSnapshot | undefined, current: SchemaSnapshot) {
  if (!previous) return [];
  const before = byName(previous.tables);
  const after = byName(current.tables);
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(key => {
    const old = before.get(key);
    const next = after.get(key);
    const oldColumns = byName(old?.columns);
    const newColumns = byName(next?.columns);
    const added = [...newColumns].filter(([id]) => !oldColumns.has(id)).map(([, col]) => col.name);
    const removed = [...oldColumns].filter(([id]) => !newColumns.has(id)).map(([, col]) => col.name);
    const changed = [...newColumns].filter(([id, col]) => {
      const prior = oldColumns.get(id);
      return prior && (prior.name !== col.name || prior.type !== col.type || prior.nullable !== col.nullable
        || prior.pk !== col.pk || prior.description !== col.description);
    }).map(([, col]) => col.name);
    const oldIndexes = byName(old?.indexes);
    const newIndexes = byName(next?.indexes);
    const addedIndexes = [...newIndexes].filter(([id]) => !oldIndexes.has(id)).map(([, index]) => index.name);
    const removedIndexes = [...oldIndexes].filter(([id]) => !newIndexes.has(id)).map(([, index]) => index.name);
    const changedIndexes = [...newIndexes].filter(([id, index]) => {
      const prior = oldIndexes.get(id);
      return prior && (prior.name !== index.name || prior.unique !== index.unique || prior.primary !== index.primary
        || prior.clustered !== index.clustered || prior.columns.length !== index.columns.length
        || prior.columns.some((column, at) => column !== index.columns[at]));
    }).map(([, index]) => index.name);
    const details = [
      ...(!old ? ['테이블 추가'] : !next ? ['테이블 삭제'] : []),
      ...(old && next && old.name !== next.name ? ['테이블 이름 표기 변경'] : []),
      ...(old && next && old.description !== next.description ? ['테이블 설명 변경'] : []),
      ...(added.length ? ['추가 컬럼: ' + added.join(', ')] : []),
      ...(removed.length ? ['삭제 컬럼: ' + removed.join(', ')] : []),
      ...(changed.length ? ['변경 컬럼: ' + changed.join(', ')] : []),
      ...(addedIndexes.length ? ['추가 인덱스: ' + addedIndexes.join(', ')] : []),
      ...(removedIndexes.length ? ['삭제 인덱스: ' + removedIndexes.join(', ')] : []),
      ...(changedIndexes.length ? ['변경 인덱스: ' + changedIndexes.join(', ')] : []),
    ];
    return details.length ? [{ name: (next ?? old)!.name, what: details.join(' / ') }] : [];
  });
}
