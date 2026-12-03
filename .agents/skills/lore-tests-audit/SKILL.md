---
name: lore-tests-audit
description: Use after changing LORE code to check the change is proven by tests, or when tidying or strengthening tests — asking "what proves what". Not for investigating a single failing test.
metadata:
  version: 1.2.0
---

# LORE test audit

Reply to the user in Korean. The standard is [docs/testing.md](../../../docs/testing.md). If only an audit was requested, report without fixing.

1. **List changed behavior**: read `git diff` and write the changes as user-observable behavior (tool response, rejection rule, saved result, install result).
2. **Behavior ↔ test table**: for each behavior find the test name and assertion that proves it; write "none" if missing. If a test checks only mocks and never goes through the real behavior, write "weak".
3. **Check missing cases**: for each behavior look for:
   - both success and rejection (or invalid input)
   - section and reason in the error message
   - saved even when unresolved, and shown as status
   - rules whose breakage corrupts data: append-only, conflict, reuse invalidation
   - child process exit, temp folder cleanup
4. **Does the test really catch it**: for a suspect test, deliberately break the behavior (in a working copy), confirm it fails, then revert.
5. **Confirm the real home is untouched**:
   - new tests point `LORE_HOME` and `LORE_CLAUDE_HOME` at a temp folder.
   - passing `process.env` to a child process overwrites both variables.
   - external CLI calls go only to mock executables or injected functions.
   - modification times of `~/.lore` and `~/.claude/skills/lore` did not change across the tests. When you cannot check, say so in the report.
6. **Strengthen** (if allowed): per the priority in [testing.md](../../../docs/testing.md), add at the strongest level: MCP stdio / CLI path → store round trip → core unit.
7. **Run**: `npm test` (`npm.cmd test` if needed). Write pass and fail counts.
8. **Report**: the table, tests added or changed, run results, unchecked scope (for example real clients, other OS).
