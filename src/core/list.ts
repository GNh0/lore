import { z } from 'zod';
import { guardSecrets } from './guard.js';
import { normPath } from './ledger.js';
import { LoreError, relativePath, segment, suppliedHashes, text } from './model.js';
import type { Store } from '../store/store.js';

export const docListSchema = z.strictObject({
  project: segment, type: segment.optional(), status: z.enum(['완료', '부분', '미완', '근거없음']).optional(),
  ref: text.optional(),
  // Current file hashes computed where the source is, and the cited files that no longer exist there.
  hashes: suppliedHashes.optional(), missing: z.array(relativePath).max(5000).optional(),
});

export function listDocs(store: Store, { hashes, missing, ...filters }: z.infer<typeof docListSchema>) {
  guardSecrets('', { ...filters, hashes: hashes?.map(item => item.path), missing });
  const project = store.getProject(filters.project);
  if (!project) throw new LoreError('등록되지 않은 프로젝트입니다: ' + filters.project);
  const checking = hashes !== undefined || missing !== undefined;
  const rows = store.listDocSummaries({ ...filters, project: project.id }, checking);
  const files = new Map((hashes ?? []).map(item => [normPath(item.path), item.hash]));
  const gone = new Set((missing ?? []).map(normPath));
  // A cited file the agent neither hashed nor reported missing leaves its doc undecided unless another file already changed.
  const unhashed = new Set<string>();
  const isStale = (scope: { path: string; hash: string }[] | undefined) => {
    if (!checking || !scope?.length) return null;
    const unknown = scope.map(file => normPath(file.path)).filter(path => !files.has(path) && !gone.has(path));
    for (const path of unknown) unhashed.add(path);
    if (scope.some(file => gone.has(normPath(file.path)) || (files.has(normPath(file.path)) && files.get(normPath(file.path)) !== file.hash))) return true;
    return unknown.length ? null : false;
  };
  const docs = rows.map(({ scope_files, ...doc }) => ({
    ...doc, ...(checking ? { stale: isStale(scope_files) } : {}),
  }));
  return { project: project.id, docs, ...(unhashed.size ? { unhashed: [...unhashed].sort() } : {}) };
}
