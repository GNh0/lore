# Batch

1. Use the user's project, modules, folder or list as scope. Ask once if unspecified.
2. Write the [overview](project.md), then [connections](connections.md). For databases follow [imports](imports.md) in order: schema per database, code master, then common columns per database. Next document components with [links](links.md).
3. Enumerate [doc units](analysis.md#doc-units) in scope and run [key resolution](analysis.md#key-and-member-notation) for each. Drop unresolved targets now and report them at the end.
4. Start or resume with `docs_list` and `hashes: []`, then repeat with raw file hashes for `unhashed` and absent paths as `missing`. Resolve `stale: null` by supplying outstanding hashes. Before skipping `stale: false` docs check any input-text evidence with current [inputs](ledger.md#reuse). Update docs with changed inputs despite unchanged files. Open findings alone do not mean stale.
5. [Write](write.md) missing docs and [update](change.md) stale docs, saving each before starting another. Read each unit's source and write each body yourself. Scripts may extract facts such as declared columns or messages, never shared sentences, rows or titles.
6. After the last doc [review](review.md) connections again. Match each operation row and each linked user to a call site. [Export](../SKILL.md#pick-the-flow), settle pending rows and compare each accessible wiki 사용처 list to those sites.
7. Report `키 | 결과 | 상태 | 확인 필요` per unit, then skips and failures with reasons.

## Sub-agents

With more than about 15 units, split step 5 across two sub-agents in this app (no more, and they start none of their own):
- First finish steps 1-4, module registration and `terms` yourself.
- Give each a disjoint key list (one module group), the project ID and this skill. It writes and reviews only those docs, saving each, changes no project settings, and returns `키 | 결과 | 상태 | 확인 필요` plus new terms.
- Then add the reported terms, write any unit `docs_list` still shows missing yourself, recheck every doc's `shared_sentences` warnings, and continue with step 6.
