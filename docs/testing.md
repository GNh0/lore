# Testing rules

For additions, changes and cleanup, [rebuild after edits](../AGENTS.md#development-commands). Filter: `node --test --test-name-pattern "가드" dist/test/core.test.js`.

## Tools and layout

Only `node:test` and `node:assert/strict`. Name tests in Korean by behavior (e.g. `가드: 축소는 shrink_ok로만 통과`).

| test/<area>.test.ts | Covers |
|---|---|
| core | Guards, ledger, status, normalization, quality, profiles |
| sqlite | Round trips, append-only, migration, pending, copy recovery |
| cli / mcp | Public paths below |
| setup | Install, skill refresh, uninstall |
| project | Overview, library snapshots, modules |
| wiki-export / wiki-graph | Pages, relative links, schema tables / links, code master, mappings, connections |

## Isolation

[Safety](../AGENTS.md#safety) applies. Use `using` with `testTempDir`. Give children minimal env or override both homes last. Verify exit and temp cleanup.

## Priority

Choose the strongest path; never duplicate its proof at a weaker level.

1. New/changed tools: spawn `bin/lore.mjs` or use SDK stdio against `lore mcp`: initialize → tools/list → tools/call.
2. Real SQLite file: register → save → history → partial ledger update → read → copy.
3. Remaining cases: core units (guards, merge, reuse, status, key resolution).

## Must cover

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Each guard | Pass and reject; assert reason and location per [error rules](tool-design.md#contract) | No secret values | Core |
| DOC_VERSION, DOC_LEDGER, HISTORY | Append corrections | Block UPDATE and DELETE | SQLite |
| Wrong `base_hash` | Reject | No overwrite | SQLite |
| Open findings | Save; assert partial/unresolved and 부분/미완 | Not complete | Core |
| Changed file/input hash | Invalidate dependent findings | No reuse | Core |
| Copy failure | Assert 대기; re-export from store | No outbox | SQLite |
| Save storage failure | `pending/` → `lore pending retry <file>` | Nothing retained on guard rejection | Store/CLI |
| Setup | Assert [ownership rules](../AGENTS.md#safety), mock args and env (temporary `CLAUDE_CONFIG_DIR`) | Preview writes nothing | Setup |
| SCHEMA_INFO | Migrate 1–4 to 5 on open | Refuse others outside 1–5 unchanged | SQLite |
| Built-ins | Assert `docs_check` per [profile checks](../.agents/skills/lore-profile-design/SKILL.md#verify) | Use each template's own profile | Core |

## When tidying

1. Before merging/deleting tests locate surviving assertions, including invalid input, rejection, cleanup, permissions and user files.
2. Never weaken assertions or increase timeouts to pass.
3. Report mocks as mocks.
