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
    let stale: boolean | null = false;
    for (const file of scope) {
      const path = normPath(file.path);
      if (gone.has(path) || (files.has(path) && files.get(path) !== file.hash)) stale = true;
      else if (!files.has(path)) {
        unhashed.add(path);
        if (!stale) stale = null;
      }
    }
    return stale;
  };
  const docs = rows.map(({ scope_files, evidence_hashes, ...doc }) => {
    if (!checking) return doc;
    // Collect unhashed paths even when retained evidence already proves the doc stale.
    const stale = isStale(scope_files);
    const changed = evidence_hashes?.some(([ref, hash]) => {
      const path = normPath(ref);
      return files.has(path) && files.get(path) !== hash;
    });
    return { ...doc, stale: changed || stale };
  });
  return { project: project.id, docs, ...(unhashed.size ? { unhashed: [...unhashed].sort() } : {}) };
}
