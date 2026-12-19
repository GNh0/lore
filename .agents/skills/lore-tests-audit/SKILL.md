---
name: lore-tests-audit
description: Map LORE changes to test evidence or audit tests for cleanup and strengthening. Not for debugging one failure.
metadata:
  version: 1.3.0
---

# LORE test audit

1. Map `git diff` to a table: observable behavior (response, rejection, save, install), test name, assertion. Mark missing proofs `none`, mock-only `weak`.
2. Check [coverage, isolation and cleanup](../../../docs/testing.md) per behavior.
3. Audit only: no edits. Otherwise break suspect behavior in a working copy, verify failure, revert the probe; strengthen as allowed.
4. [Run and report](../../../AGENTS.md#development-commands): table, test changes, results, gaps. Compare pre/post mtimes of `.lore` and `.claude/skills/lore` under the real home or disclose if unchecked.
