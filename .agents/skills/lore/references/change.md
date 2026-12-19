# Change work

1. Before work check `docs_checklist` (`exists`, `current`) for doc targets. For existing docs read `docs_brief`; if `history_since_update` positive, read `docs_history_list` by type and target key. Check targets against this doc/module (names can overlap); raise or omit limit if truncated and entries missing.
2. Apply the table below (perform real work first). Without doc, report any new history number, propose a doc if named in suggestions and stop; for requested first writing use [write](write.md).
3. For updates get [current evidence](ledger.md#reuse), then latest `docs_get` content and hash. The `version` of `docs_ledger_get` and `docs_get` must be equal; reread both when not. Reanalyze affected claims per [analysis](analysis.md). Edit only affected sections in [project terms](../SKILL.md#terms).
4. Prepare [captures](captures.md) if any. For body or [ledger changes](ledger.md#ledger-patch), [check and save](ledger.md#check-and-save) with latest `base_hash`; send title for H1 change. Attach as needed; [review](review.md) unless in review.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Own real change | Perform requested work then `docs_history_add` once per change with all targets, files, before/after and rationale, then reflect it as the next row says | Even without doc; use profile `history_target_types` incl. non-doc targets like table/library | Agent |
| Recorded changes including others' | Reflect each outstanding entry with one 변경 이력 line containing `이력 #<hist_no>` | Send only newest applicable `history_id` to save, never hist_no | Guard + agent |
| Typo, number, capture, evidence, requested rewrite of an existing doc, [answer](ledger.md#answers-from-people) or someone else's unrecorded change | Doc-only; report others' changed files | No new history, history_id or change line for these | Agent |
