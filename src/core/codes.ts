import { z } from 'zod';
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
    const oldCodes = new Map(old.codes.map(code => [code.value, code.name]));
    const newCodes = new Map(next.codes.map(code => [code.value, code.name]));
    const differences = (values: string[], title: string) => values.length ? [title + ': ' + values.join(', ')] : [];
    const details = [
      ...(old.id !== next.id || old.name !== next.name ? ['코드 그룹 이름 변경'] : []),
      ...differences([...newCodes.keys()].filter(value => !oldCodes.has(value)), '추가 값'),
      ...differences([...oldCodes.keys()].filter(value => !newCodes.has(value)), '삭제 값'),
      ...differences([...newCodes.keys()].filter(value => oldCodes.has(value) && oldCodes.get(value) !== newCodes.get(value)), '의미 변경'),
    ];
    return details.length ? [{ id: next.id, what: details.join(' / ') }] : [];
  });
}
