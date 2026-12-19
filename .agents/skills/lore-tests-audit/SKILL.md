---
name: lore-tests-audit
description: Map LORE changes to test evidence or audit tests for cleanup and strengthening. Not for debugging one failure.
metadata:
  version: 1.3.0
---

# LORE test audit

1. Map `git diff` to a table of observable behavior (response, rejection, save or install), test name and proving assertion. Mark missing proof `none` and mock-only proof `weak`.
2. Check success, invalid input and rejection per behavior against [coverage](../../../docs/testing.md#must-cover). Verify [isolation, mocks and cleanup](../../../docs/testing.md#isolation).
3. For audit alone report without edits. If edits are allowed, break suspect behavior in a working copy, confirm test failure, undo the probe and strengthen by [priority](../../../docs/testing.md#priority).
4. [Run the suite and report](../../../AGENTS.md#development-commands) the table, test changes, counts and gaps. Compare real `~/.lore` and `~/.claude/skills/lore` modification times before and after tests or disclose if unchecked.
