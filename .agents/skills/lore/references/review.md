# Stored review

1. Read `docs_get` and `docs_ledger_get` afresh; reopen cited sources. Never change `type`, `key` or `module`, and register no module.
2. Trace [errors](contract.md#error-rows), including timeouts, size/count limits, panics, catch-all and dependency codes. Verify reachability and surviving effects.
3. Check [links](links.md) to every related doc and connection. A caller without its own doc links to the doc that describes it. Verify operation ownership and callee names for every read, write, log and send.
4. Verify code/declarations, exact identifiers, markers, classes and links per claim. Never link inference as fact; remove inference only after reading binding, unknown/runtime markers only after stated checks. H1 name placeholder (확인 필요) is not a body claim.
5. Test boundaries: < vs ≤, nth vs after n, reserved sizes, rounding to vs at nth place, first timer run. Seek counterexamples to absolutes, exclusivity and immediacy.
6. Recheck [inputs](contract.md#input-rows) and errors. Per [mappings](links.md): every table read or written has its `*` entry; every written column a param→column link, self-set values included; every value read and shown a column→result link; every stored code set or tested a `values` entry with this unit's meaning.
7. Check glossary and remove meta/template residue. Read every `shared_sentences`, `code_condition` and `repeated_action` warning from `docs_check`; revise unsupported reuse, not source-specific text just to clear hints.
8. Correct stored content via [doc-only update](change.md), checking against full corrected ledger. Repeat review only if corrected, two rounds maximum. Report remaining gaps.
