# Repository rules

Reply in Korean. Write design and roadmap in Korean. Write skills, guides, tool descriptions, tool design and testing rules in English.

## Product and principles

LORE is an MCP server and CLI storing a maintainer doc, history and ledger per component (screen, routine, API, batch).

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Findings | Preserve `observed`, `inferred`, `unknown` and `needs_runtime` in responses, storage and copies. | Never report unchecked scope as absent. | Tests |
| Ledger | Check form only | Never match quotes or judge truth, authenticity or freshness | Review |
| Open findings | Save valid docs and show section status (answered, partial or unresolved), doc status (완료, 부분, 미완 or 근거없음) and open count. | Never save malformed input. | Core |
| Profile | Use declarative `profile.json`, Markdown templates and `guide.md`. Limit behavior to patterns. | No scripts, executable code or commands. | Review |
| Project | Have the agent read source. | No source interpretation or project DB access by core. | Review |
| MCP | Have the agent supply project-relative paths, raw-byte SHA-256 hashes and contents even locally. Allow reads of installed resources and server state. | Never read project paths on the server. | Tests |
| Only source scan | Limit `lore libs scan <folder>` to profile-matched dependency manifests and local DLL version metadata. | No scan outside the user-named folder. | CLI |

## Architecture

1. Keep dependencies one-way: `src/{mcp,cli,setup}` → `src/store` → `src/core`. Adapters validate input, call core (storage via `Store`) and format output. For the same job MCP and CLI must share the core function and interpretation.
2. Limit every store implementation, including SQLite, to persistence, `base_hash` conflicts, version and history numbering and append-only enforcement (block UPDATE and DELETE). Never put business rules there.
3. Keep model, guards, ledger merge, status, profiles, settings, copies and wiki in core alone. Normalize and hash bodies only in `src/core/files.ts` (convert CRLF and CR to LF, trim line-end spaces and tabs, encode UTF-8).
4. Use `doc_types.<type>.role` for wiki page kinds. Core also reserves `project`, `connection` and `columns` IDs. Never interpret profile-specific evidence names in core.

## Safety

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Setup and uninstall | Preview unless `--yes`. Record each installed item in `install-manifest.json`. Refresh or revert only files listed in the manifest with unchanged hashes. | Never overwrite edits or existing settings. | Tests |
| Client `lore` entry | Register only if absent or launching this install. Remove only if the launch path matches the manifest. | Never overwrite another install's entry. | Tests |
| Development and tests | Set `LORE_HOME` and `LORE_CLAUDE_HOME` to temporary folders. Mock external CLIs on PATH or by injection. | Never write to real homes or use real client config. | Audit |
| Secrets | Report only a line or field path in errors. | Never weaken the guard. Never store, print or log secrets such as passwords, tokens and connection strings. | Tests |
| Fixtures | Invent test data. | No real DB, connection information or source. | Review |

## Performance

Keep answers and evidence exact, then optimize in order:
1. Return only what is needed. Minimize context, calls and retries. Cap `docs_brief` at 40 lines. Return full bodies via `docs_get`. Use `include` on `docs_checklist`, `sections` on `docs_ledger_get` and `limit` on `docs_history_list`. Reuse findings with unchanged evidence hashes. Never duplicate content beyond existing contracts.
2. Cut store trips and reads. Key caches by every input affecting results and define invalidation.
3. Save CPU and memory by avoiding needless copies and full scans.

Disclose unmeasured costs. Bytes prove neither time nor token savings.

## Repository content rules

1. Keep repository files and commits LORE-only. Exclude promotions, other tool or product names and real customer, company, project, screen or routine names. Name clients and viewers only for installation or wiki viewing.
2. Invent examples and alternate kinds (`OrderForm`, `createOrder`, `export-report`, `shop-web@acme`). Use stack examples only in stack profiles and tests of those profiles.
3. Put stack doc shapes in profiles and project facts in settings and the overview. Keep stack terms out of core, `generic` and the product skill except required IDs (types, manifests, language links) and reading notes under `references/lang/`.

## Terms

Use these terms consistently in comments, tool descriptions, skills and docs:

| Term | Meaning |
|---|---|
| doc | A doc covers one component's operation. Reserve page for the wiki except the `page` type ID. |
| ledger, finding, evidence | A ledger holds a doc version's evidence JSON. A finding is one entry. Evidence identifies its source (`type`, `ref`, `where`). |
| section, view | A profile section has a noun-phrase title (`##`, or `###` within views). In a single-view template per-view sections may also use `###` after `### 화면 구성` under 개요. A view is a tab, step or mode in one doc. |
| capture, asset | A capture pairs an image with region JSON. An asset stores a capture. |
| copy, wiki | A copy is exported Markdown. A wiki is a separate linked export. |
| history | One entry records a real change. Use `hist_no` for body `#n` and `history_id` for `docs_save`. |
| routine | Other components call a routine by name with named inputs (`param`) and outputs (`result`). An external start defines a component. Never use `SP` in core or the product skill. |
| field, column, code group | Users or callers see a named field. A column belongs to a stored record. A code group names a value list. |
| concept map | Project settings override profile source constructs for entry, action, input, output, collection, persistence, view and error. |
| marker | Use only (추정), (확인 필요) and (실행 확인 필요). The project marker file is `.lore.json`. |
| open count | `open_count` counts open findings. |
| overview | The overview is the `project` doc. Every doc type opens with 개요. |

## Development commands

Use Node ≥22.13 (`node:sqlite`). Use `npm.cmd` if PowerShell blocks npm.

| Command | Use |
|---|---|
| `npm ci` | Install from lock |
| `npm run build` | Build `dist/` with `tsc`. |
| `npm run typecheck` | Check types without emitting files. |
| `npm test` | Build and run all `dist/test/*.test.js`. |
| `node --test dist/test/core.test.js` | Run one file after building. |
| `npm run check:public` | Scan tracked files with local private-word list |
| `npm run check:versions` | Compare manifest versions with `package.json`. |
| `node bin/lore.mjs <command>` | Run the built CLI under [temporary homes](#safety). |

Run related tests and pass the full `npm test` before finishing. Report only checks run, with pass and fail counts. List unchecked scope separately.

## Tool, test and profile changes

- For new or changed tools and commands follow [rules](docs/tool-design.md) and [steps](.agents/skills/lore-tool-design/SKILL.md). For test additions, edits or cleanup follow [rules](docs/testing.md) and use the [audit](.agents/skills/lore-tests-audit/SKILL.md) to check coverage. For profile creation or edits use [profile design](.agents/skills/lore-profile-design/SKILL.md).
- Use Conventional Commits titles (feat, fix, docs, test, refactor, chore). Add `!` for breaking stored formats or tool contracts.

## Skills

1. The entire [product skill](.agents/skills/lore/SKILL.md) ships automatically via npm, both plugins (`.claude-plugin`, `.codex-plugin`) and `lore setup` copying to user skills. Link new files from `SKILL.md` with read conditions.
2. The product skill owns analysis, not core. Under `references/` use `analysis.md` for kinds and units and `contract.md` for extraction. Read `lang/<id>.md` only for languages or platforms seen in source or manifests. Briefly cover extraction if needed, first reads, confirmations, candidates and traps per language or platform.
3. Never package repo-only `.agents/skills/lore-*`. Bump each skill's `metadata.version` when its procedure changes, independently of the package.

## Relation to the design docs

- Keep [design](docs/design.md) limited to implemented behavior. Update the matching section in the same change as the behavior.
- Never build [roadmap](docs/roadmap.md) items under **만들지 않는 것**. Propose excluded items to the user. When implementing **아직 만들지 않은 것** items, move the items to design in the same change.
