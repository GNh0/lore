import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { guardSecrets } from './guard.js';
import { fileHashes, normPath } from './ledger.js';
import { LoreError, scopedDocKey, segment, text } from './model.js';
import type { Store } from '../store/store.js';

export const docListSchema = z.strictObject({
  project: segment, type: segment.optional(), status: z.enum(['완료', '부분', '미완', '근거없음']).optional(),
  ref: text.optional(), stale: text.optional(),
});

export function listDocs(store: Store, { stale, ...filters }: z.infer<typeof docListSchema>, onlyStale = false) {
  guardSecrets('', { ...filters, stale });
  const project = store.getProject(filters.project);
  if (!project) throw new LoreError('등록되지 않은 프로젝트입니다: ' + filters.project);
  const folder = stale === undefined ? undefined : resolve(stale);
  if (folder !== undefined && !statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new LoreError('[stale] 근거 파일을 확인할 폴더를 지정하세요.');
  }
  const rows = store.listDocSummaries({ ...filters, project: project.id }, folder !== undefined);
  const files = folder === undefined ? undefined
    : fileHashes(folder, rows.flatMap(row => row.scope_files?.map(file => normPath(file.path)) ?? []), true);
  const docs = rows.map(({ scope_files, ...doc }) => ({
    ...doc, key: scopedDocKey(doc.type, doc.key),
    ...(files ? { stale: scope_files?.length ? scope_files.some(file => files.get(normPath(file.path)) !== file.hash) : null } : {}),
  })).filter(doc => !onlyStale || doc.stale === true);
  return { project: project.id, docs };
}
