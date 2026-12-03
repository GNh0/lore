import { z } from 'zod';
import { sameId, scopedDocKey } from './model.js';

export const historyLimit = z.number().int().positive();
import type { DocHead, HistoryTarget } from '../store/store.js';

export function matchesHistoryTarget(target: HistoryTarget, doc: Pick<DocHead, 'type' | 'key' | 'module'> & { id?: number }) {
  if (target.doc_id !== undefined) return target.doc_id === doc.id;
  return target.module !== undefined && sameId(target.module, doc.module)
    && target.type === doc.type && sameId(scopedDocKey(target.type, target.key), scopedDocKey(doc.type, doc.key));
}
