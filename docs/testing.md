# Testing rules

Follow this when you add, change or tidy tests. The audit procedure is `.agents/skills/lore-tests-audit/`.

## Commands

| Command | Scope |
|---|---|
| `npm test` | build, then every `dist/test/*.test.js` |
| `npm run build`, then `node --test dist/test/<file>.test.js` | one file |
| `node --test --test-name-pattern "가드" dist/test/core.test.js` | pick by name |
| `npm run typecheck` | type check without output |
| `npm run check:public`, `npm run check:versions` | private-word scan, manifest versions equal to `package.json` |

Use `npm.cmd` when Windows PowerShell blocks `npm`. Tests run from `dist/`: rebuild after editing source.

## Tools and layout

- Runner `node:test`, assertions `node:assert/strict`. Add no other test framework.
- Files are `test/<area>.test.ts`:

  | Area | Covers |
  |---|---|
  | `core` | guards, ledger, status, normalization, quality rules, profiles |
  | `sqlite` | store round trip, append-only, schema migration, pending and outbox |
  | `cli` | CLI through a child process |
  | `mcp` | MCP stdio round trips and the tool-list contract |
  | `setup` | install, skill refresh and uninstall |
  | `project` | project overview, library snapshots, module table |
  | `wiki-export` | wiki pages, relative links, schema tables |
  | `wiki-graph` | links, code master, mappings, connections |

- Test names are Korean and state the behavior proved. Example: `가드: 축소는 shrink_ok로만 통과`.

## Isolation

- Tests that need a temp folder use `testTempDir`, cleaned up with `using`.
- Point `LORE_HOME` and `LORE_CLAUDE_HOME` at a temp folder. Write no test that touches the real home (`~/.lore`, `~/.claude`).
- When spawning a child process, pass only the env vars it needs, or overwrite those two variables after passing the env.
- Replace external CLIs (`claude`) with mock executables on PATH or injected functions. Never touch real client config.
- Test data uses made-up names only (`OrderForm`, `usp_ORDER_SAVE`, `shop-web@acme`). No real DB, source or connection info.

## Priority

Pick the strongest test first.

1. **Real public path**: CLI tests that spawn `bin/lore.mjs` as a child process, and tests that attach to `lore mcp` over stdio with the MCP SDK client and round-trip `initialize` → `tools/list` → `tools/call`. Check here first when adding or changing a tool.
2. **Store round trip**: on a real SQLite file, register → save → history → new version from a partial ledger → read → copy, in one run.
3. **Core unit**: rules that path tests cannot cover case by case — guards, ledger merge, reuse decision, status calculation, key resolution.

When a stronger test already proves the behavior, do not add a weaker one.

## Must cover

- **Guards**: for each rule, one rejected case and one passing case. Check that the error message carries the place (section, row, line or field path) and the reason, and never a secret value.
- **Append-only**: UPDATE and DELETE on `DOC_VERSION`, `DOC_LEDGER`, `HISTORY` are blocked, and corrections happen only as new rows.
- **Conflict**: a different `base_hash` is rejected.
- **Unresolved save**: a doc with open findings still saves, and its section status computes to `partial` or `unresolved` and its doc status to `부분` or `미완`.
- **Reuse**: when any file or input hash changes, the finding is no longer reusable.
- **Failure paths**: copy failure → copy status `대기` and an outbox row; store failure → input kept under `pending/` and restored by `lore pending retry`; guard rejection → nothing kept.
- **Setup**: preview writes nothing. Only `--yes` writes. A rerun refreshes unchanged skill files and keeps user-edited ones. Uninstall removes only manifest items. Check the args and env the mock CLI received, for example that `CLAUDE_CONFIG_DIR` is a temp folder.
- **Schema version**: store versions 1–4 migrate to 5 when opened. Any other `SCHEMA_INFO` version is neither opened nor modified.
- **Built-in profiles**: each template passes `docs_check` under its own profile, and each shipped example passes with its ledger.

## When tidying

- Before deleting or merging tests, check that the removed assertions survive in another test. Keep assertions for invalid input, rejection, cleanup (child process exit, temp folders), permissions, and preservation of existing user files.
- Do not weaken an assertion or raise a timeout to make a failing test pass.

## Reporting

- Say "ran" only for commands you ran, with their results (pass and fail counts).
- State unchecked scope. Examples: "real Claude CLI registration checked only with a mock executable", "ran on Windows only".
- Never present a result checked with a mock executable as real client behavior.
