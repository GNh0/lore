# Testing rules

For test additions, changes or cleanup [rebuild after edits](../AGENTS.md#development-commands) because tests run from `dist/`. Filter by name with `node --test --test-name-pattern "가드" dist/test/core.test.js`.

## Tools and layout

Use only `node:test` and `node:assert/strict`. Name tests in Korean by behavior (e.g. `가드: 축소는 shrink_ok로만 통과`).

| test/<area>.test.ts | Covers |
|---|---|
| core | Guards, ledger, status, normalization, quality, profiles |
| sqlite | Round trips, append-only, migration, pending, copy recovery |
| cli | CLI child processes |
| mcp | Stdio round trips and tool-list contract |
| setup | Install, skill refresh, uninstall |
| project | Overview, library snapshots, modules |
| wiki-export | Pages, relative links and schema tables |
| wiki-graph | Links, code master, mappings and connections |

## Isolation

Follow [home, mock and fixture rules](../AGENTS.md#safety). For temp folders use `using` with `testTempDir`. Pass children only needed variables or override both home variables after copying the environment. Verify child exit and temp cleanup.

## Priority

Choose the strongest path first. Never duplicate a stronger proof at a weaker level.

1. For new or changed tools or commands first spawn `bin/lore.mjs` for CLI or use the MCP SDK client over stdio against `lore mcp`: initialize → tools/list → tools/call.
2. On one real SQLite file register, save, add history, create a new version from a partial ledger, read and copy in one run.
3. Use core units for remaining cases (guards, merge, reuse, status and key resolution).

## Must cover

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Each guard | Test acceptance and rejection. Assert reason and location per [error rules](tool-design.md#contract). | No secret values in errors. | Core |
| DOC_VERSION, DOC_LEDGER, HISTORY | Verify corrections append rows and UPDATE and DELETE are blocked. | — | SQLite |
| Wrong `base_hash` | Assert rejection. | No overwrite. | Core |
| Open findings | Verify save succeeds with affected section partial or unresolved and doc 부분 or 미완. | Never report completion. | Core |
| Changed file or input hash | Verify dependent findings lose reuse eligibility. | — | Core |
| Copy failure | Assert 대기 and re-export from the store. | No outbox write. | SQLite |
| Save storage failure | Verify input survives in `pending/` and `lore pending retry <file>` restores it. | No retention on guard rejection. | Store and CLI |
| Setup | Check [ownership](../AGENTS.md#safety) on preview, rerun and uninstall. Verify mock arguments and environment including temporary `CLAUDE_CONFIG_DIR`. | No writes in preview. | Setup |
| SCHEMA_INFO | Verify versions 1–4 migrate to 5 on open. | Never open or modify versions outside 1–5. | SQLite |
| Built-ins | Assert `docs_check` passes for every template and each example with its ledger under its own profile. Follow [profile checks](../.agents/skills/lore-profile-design/SKILL.md#verify). | — | Core |

## When tidying

1. Before merging or deleting tests verify all assertions survive elsewhere, including invalid input, rejection, cleanup, permissions and preservation of existing user files.
2. Never weaken assertions or increase timeouts to make tests pass.

## Reporting

In [reports](../AGENTS.md#development-commands) distinguish mock results from real client behavior.
