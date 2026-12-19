# Change work

1. After [target selection](../SKILL.md#source) and before work on a doc target read `exists` and `current` from `docs_checklist`. Only for existing docs call `docs_brief`. If `history_since_update` exceeds zero, read `docs_history_list` by type, target key and `module`, so a same-named target in another module stays out. Raise or omit `limit` if truncation hides entries.
2. Use the table to perform and record work. Without a doc report any new history number, propose a doc if `suggestions` names the target and stop unless a first [write](write.md) was requested.
3. For updates read the body with plain `docs_get` and the ledger with `docs_ledger_get` using `hashes` and `inputs` for the [reuse check](ledger.md#reuse). If the versions differ, reread both. Retain findings only after checking reuse and [reanalyze](analysis.md) affected claims. Edit only affected sections using the actionable-facts and classification rules in [write](write.md) and [terms](../SKILL.md#terms), reflecting history as specified below.
4. Prepare [captures](captures.md) if any. For body or ledger changes, [check and save](ledger.md#check-and-save). Use the `docs_get` hash as `base_hash`, not the draft hash, and its `version` as `base_version` when saving without a draft. Send `title` for an H1 change. Attach images as needed and [review](review.md) unless already reviewing.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Own real change | Perform requested work then call `docs_history_add` once per change even without a doc. List each target's type, key and module. Include files, before and after states, change and rationale. Use `docs_project_get` profile `history_target_types` including non-doc types such as table or library | — | Agent |
| Recorded changes including others' | Reflect each outstanding entry with one 변경 이력 line containing `이력 #<hist_no>`. Save with the newest applicable `history_id` | Never pass `hist_no` as `history_id` | Guard + agent |
| Typo, number, capture, evidence, requested doc rewrite, [answer](ledger.md#answers-from-people) or another's unrecorded change | Update only the doc. Report others' changed files | No new history, `history_id` or change line for these edits | Agent |
