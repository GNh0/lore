# Batch

1. Use user's project, modules, folder or list; ask once if unspecified.
2. [Overview](project.md) → [connections](connections.md) → [schema per DB, code master, common columns per DB](imports.md) where applicable → components with links.
3. Enumerate and resolve each [doc unit](analysis.md#doc-units). Skip unresolved keys for reporting.
4. Start or resume via `docs_list` with `hashes: []`, then supply file hashes for `unhashed` and absent paths as `missing`. Skip current docs only after checking inputs via [reuse](ledger.md#reuse), outstanding history via `docs_brief` and applicable open questions; `stale` covers files only, null is undecided.
5. [Write](write.md) missing docs and [update](change.md) affected docs one by one, saving before moving on. Read and author individually; scripts may extract declared columns or messages, never shared sentences, rows or titles.
6. [Review](review.md) connections again against call sites for every operation and user. Export per [router](../SKILL.md#pick-the-flow), settle pending rows and compare accessible wiki 사용처 to those sites.
7. Report `키 | 결과 | 상태 | 확인 필요` per unit, then skips and failures with reasons.
