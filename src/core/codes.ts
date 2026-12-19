import { z } from 'zod';
import { differences } from './schema.js';
import { segment, text } from './model.js';

const code = z.strictObject({
  value: z.string().refine(value => value.trim().length > 0, '빈 값을 입력할 수 없습니다.'), name: text,
});
const group = z.strictObject({ id: text, name: text, codes: z.array(code) });
const snapshot = z.strictObject({ format: z.literal('lore-codes/1'), source: text, groups: z.array(group) });
export const codesPutSchema = z.strictObject({ project: segment, content: snapshot });
export type CodesSnapshot = z.infer<typeof snapshot>;

export function codeChanges(previous: CodesSnapshot | undefined, content: CodesSnapshot) {
  if (!previous) return [];
  const before = new Map(previous.groups.map(group => [group.id.toLowerCase(), group]));
  const after = new Map(content.groups.map(group => [group.id.toLowerCase(), group]));
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(key => {
    const old = before.get(key);
    const next = after.get(key);
    if (!old || !next) return [{ id: (next ?? old)!.id, what: next ? '코드 그룹 추가' : '코드 그룹 삭제' }];
    const values = (group: typeof next) => new Map(group.codes.map(code => [code.value, code]));
    const details = [
      ...(old.id !== next.id || old.name !== next.name ? ['코드 그룹 이름 변경'] : []),
      ...differences(values(old), values(next), '값', code => code.value, (a, b) => a.name !== b.name, '의미 변경'),
    ];
    return details.length ? [{ id: next.id, what: details.join(' / ') }] : [];
  });
}
