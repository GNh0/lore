import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Capture, CheckInput } from './capture.js';
import { guardConnection, guardSecrets } from './guard.js';
import { LoreError, parse, sameId, saveSchema, text, type Ledger, type Locator, type SaveInput } from './model.js';

type LocatedCheck = Extract<CheckInput, { project: string }>;
type Draft = Locator & { type: string; content: string; ledger?: Ledger | null; captures?: Capture[]; resolvedModule: string; baseVersion?: number };
const byDraft = saveSchema.omit({ content: true, ledger: true, ledger_patch: true }).extend({ draft: text });
export const saveRequestSchema = z.union([saveSchema, byDraft]);
export const parseSaveRequest = (input: unknown) =>
  input && typeof input === 'object' && Object.hasOwn(input, 'draft') ? parse(byDraft, input) : parse(saveSchema, input);

// Each check creates an independent snapshot. Looking up an ID never refreshes its place in the queue.
export class DraftCache {
  private readonly entries = new Map<string, Draft>();

  keep(value: Draft) {
    try {
      guardSecrets(value.content, value);
      if (value.type === 'connection') guardConnection(value.content, { key: value.key, ledger: value.ledger });
    } catch (error) {
      if (!(error instanceof LoreError)) throw error;
      return undefined; // Keep the ordinary check response, not the rejected input.
    }
    const id = randomUUID();
    if (this.entries.size === 8) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(id, value);
    return id;
  }

  get(id: string, target: Locator) {
    const value = this.entries.get(id);
    if (!value) throw new LoreError('[draft] 초안이 없거나 만료되었습니다. content와 ledger를 다시 보내세요.');
    const module = target.module ?? (value.module === undefined ? value.resolvedModule : '_');
    if (value.type !== target.type || !sameId(value.project, target.project) || !sameId(value.key, target.key)
      || !sameId(value.resolvedModule, module)) {
      throw new LoreError('[draft] 초안의 대상이 다릅니다. project, type, key, module을 확인하세요.');
    }
    return value;
  }

  saveInput(input: z.infer<typeof saveRequestSchema>): SaveInput {
    if (!('draft' in input)) return input;
    const { draft, ...fields } = input;
    const { content, ledger, resolvedModule, baseVersion } = this.get(draft, fields);
    if (baseVersion !== undefined && fields.base_version !== undefined && fields.base_version !== baseVersion) {
      throw new LoreError('[draft] base_version이 초안의 기준 버전과 다릅니다. docs_get(ledger: true)으로 본문과 장부를 다시 읽고 새 초안을 만드세요.');
    }
    // A draft knows the version it started from, so the conflict check needs nothing more from the caller.
    return { ...fields, base_version: fields.base_version ?? baseVersion, module: resolvedModule, content, ledger: ledger ?? undefined };
  }
}

export function editContent(content: string, input: LocatedCheck) {
  guardSecrets('', input);
  for (const [index, edit] of (input.edits ?? []).entries()) {
    const at = content.indexOf(edit.old);
    if (at < 0) throw new LoreError(`[edits.${index}.old] 일치하는 부분이 없습니다. 초안의 원문을 확인하세요.`);
    if (content.indexOf(edit.old, at + 1) >= 0) {
      throw new LoreError(`[edits.${index}.old] 여러 곳이 일치합니다. 앞뒤 원문을 더 포함하세요.`);
    }
    content = content.slice(0, at) + edit.new + content.slice(at + edit.old.length);
  }
  guardSecrets(content, []);
  return content;
}
