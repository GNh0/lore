# Repository rules

Reply to the user in Korean. Files an agent reads in this repo are English: skills, guides, tool descriptions, `docs/tool-design.md`, `docs/testing.md`. `docs/design.md` and `docs/roadmap.md` are for people and stay Korean.

## Product and principles

LORE is an MCP server and CLI that stores, per component (screen, routine, API, batch), a doc for maintainers, a change history and an evidence ledger. [docs/design.md](docs/design.md) describes what is built. [docs/roadmap.md](docs/roadmap.md) lists what is not built yet and what will not be built.

- Findings are observed (`observed`), inferred (`inferred`) or unknown (`unknown`, `needs_runtime`). Keep this split intact through tool responses, the stored format and copies.
- Tools check only the **form** of the ledger. Never build anything that checks **truth**: quote matching, or judging whether evidence is genuine or fresh.
- Accept a save with open findings. Do not reject it; show it through the section status (`answered`, `partial`, `unresolved`), the doc status (`완료`, `부분`, `미완`, `근거없음`) and the open count.
- Profiles are declarative only: `profile.json`, template Markdown and `guide.md`. No executable code, scripts, or behavior beyond patterns in a profile.
- The core never connects to a project's DB and never interprets source. The agent passes in what it read: paths, hashes and contents. MCP tools never read files on the server PC, so a local and a remote server behave the same. The one source read is the CLI `lore libs scan <folder>`: it collects profile-matched dependency manifests and local DLL version metadata from a folder the user names.

## Architecture

Dependencies run one way.

```
src/core   rules: model, guards, ledger merge, status calculation, profile, normalize/hash, settings, copies and wiki
   ↑
src/store  SQLite implementation of the Store contract: conflict check, numbering, append-only
   ↑
src/mcp · src/cli · src/setup   adapters: validate input → call core → format response
```

- Guards, ledger merge and status calculation live only in `src/core`, so any store implementation uses the same rules.
- A store implementation owns only `base_hash` conflicts, version and history numbering, and append-only (UPDATE and DELETE blocked). No business rules in a store.
- Body normalization (CRLF and CR to LF, trailing-space trim, UTF-8) and hashing happen only in `src/core/files.ts`. Adapters and stores never normalize again.
- An MCP tool and a CLI command that do the same job call the same core function. Adapters never interpret results differently.
- No stack-specific terms (Designer, SP, controller) in the core, the `generic` profile, the product skill's `SKILL.md` or its kind-neutral references. In the product skill they are allowed only under `references/lang/`. Stack knowledge that shapes a doc goes into a stack profile, and project-specific knowledge into project settings and the overview. The core decides a doc's kind from the profile's `doc_types.<type>.role` and never interprets an evidence type name.
- The analysis method lives in the product skill, never in the core: `references/analysis.md` routes the target kind and the doc unit, `references/contract.md` lists what to extract, and `references/lang/<id>.md` holds one reading note per language.

## Safety

- `lore setup` and `lore uninstall` default to preview. Write only with `--yes`, and record each written item in `install-manifest.json`. Uninstall reverts only manifest items whose hash is unchanged. Keep user-edited files and existing settings.
- Register the client's `lore` MCP entry only when none exists or the existing one launches this install. Remove it only when it matches the launch path in the manifest. Never overwrite an entry that points elsewhere.
- During development and tests never write to the real user home (`~/.claude`, `~/.lore`). Point `LORE_HOME` and `LORE_CLAUDE_HOME` at a temp folder and replace external CLIs with mock executables.
- Never store, print or log secrets (connection strings, passwords, tokens). Never weaken the secret guard. An error names the field path or line, never the value.
- Never use real DB connection info or customer source as test data.

## Performance

Keep the answer and its evidence exact, then cut cost in this order.

1. **Agent tokens and context**: return only what is needed. `docs_brief` is capped at 40 lines. Large parts are opt-in: `include` on `docs_checklist`, `sections` on `docs_ledger_get`, `limit` on `docs_history_list`. Reuse ledger findings whose evidence hash is unchanged. Never put the same content in a response twice. Count calls and retries too.
2. **Wall time**: cut store round trips and file reads. A cache key includes every input that affects the result, with a defined invalidation condition.
3. **CPU and memory**: avoid needless copies and full scans.

Do not claim fewer tokens or less time because bytes shrank. When you did not measure, say so.

## Repository content rules

- Repository files (code, docs, tests, profiles, commit messages) contain only LORE's own content.
- No other tool or product names, and no real customer, company, project, screen or routine names. No promotional wording.
- Examples use made-up names: `OrderForm`, `createOrder`, `export-report`, `shop-web@acme`. Alternate component kinds across examples. Stack-specific names such as `usp_ORDER_SAVE` appear only where a stack profile is defined or tested.
- Client and viewer names (Claude Code, Codex, Antigravity, Obsidian, VS Code) appear only where an install target or a way to view the wiki is described.

## Terms

Use one word per thing in code comments, tool descriptions, skills and docs.

| Term | Meaning |
|---|---|
| doc | One component's operating doc. `page` means a wiki page only. |
| ledger, finding, evidence | The evidence JSON of a doc version; one entry in it; a finding's source (`type`, `ref`, `where`). |
| section, view | A `##` unit a profile defines, titled with a noun phrase; a display unit of a component inside one doc (a tab, a step, a mode). |
| capture, asset | An image with its region JSON; the stored form of a capture. |
| copy, wiki | The exported Markdown; the separate linked export. |
| history | One real change. `hist_no` is the `#n` written in a body; `history_id` is the value sent to `docs_save`. |
| routine | A unit that other components call by name, with named inputs (`param`) and outputs (`result`): a DB procedure, a server handler, a shared function. A unit started from outside is a component. The core and the product skill never say "SP". |
| field, column, code group | A named item a person or caller sees (caption, request field, option); a field of a stored record; a named list of values. |
| concept map | Eight keys (`entry`, `action`, `input`, `output`, `collection`, `persistence`, `view`, `error`) that name a project's source constructs. Stored in project settings, laid over the profile's values. |
| marker | `(추정)`, `(확인 필요)`, `(실행 확인 필요)` only. `.lore.json` is the project marker file. |
| open count | The number of open findings (`open_count`). |
| overview | The `project` doc. A doc's opening section is its first section, titled `개요` in every doc type. |

## Development commands

Node 22.13 or newer (`node:sqlite` required). When Windows PowerShell blocks `npm` by execution policy, use `npm.cmd`.

| Command | Use |
|---|---|
| `npm ci` | install dependencies from the lock file |
| `npm run build` | build `dist/` with `tsc` |
| `npm run typecheck` | type check without output |
| `npm test` | build, then run every `dist/test/*.test.js` |
| `node --test dist/test/core.test.js` | after a build, run one file |
| `npm run check:public` | scan tracked files for private words (needs a local word list) |
| `npm run check:versions` | check that manifests carry the `package.json` version |
| `node bin/lore.mjs <command>` | run the built CLI directly, always with a temp `LORE_HOME` |

Run the tests related to your change, and pass the full `npm test` once before finishing.

## Tool, test and profile changes

- Adding or changing an MCP tool or CLI command follows [docs/tool-design.md](docs/tool-design.md). Procedure: `.agents/skills/lore-tool-design/`.
- Adding or tidying tests follows [docs/testing.md](docs/testing.md). Audit procedure: `.agents/skills/lore-tests-audit/`.
- A new or edited profile follows `.agents/skills/lore-profile-design/`.
- Commit titles are Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`). Add `!` for a change that breaks the stored format or a tool contract.
- In reports, say "ran" only for checks you ran. List unchecked scope separately.

## Skills

- `.agents/skills/lore/` is the product skill: `SKILL.md` and `references/`. Editing it changes what users install.
- It ships three ways: in the npm package, in both plugin manifests (`.claude-plugin`, `.codex-plugin`), and through `lore setup`, which copies every file of the folder to the user skill folder. A rerun of `lore setup --yes` replaces the files the user has not edited.
- A new file under `.agents/skills/lore/` ships on all three paths without a code change. Link it from `SKILL.md` with the condition for reading it.
- A language note under `references/lang/` covers one language or platform, as short as its content allows: what to read first, what counts as confirmed, what stays a candidate, and the traps. A platform whose source must be extracted first adds that step. It is read only for a language the project's manifests or sources show.
- `.agents/skills/lore-*` are for agents working in this repo. They are not packaged.
- A skill's `metadata.version` is that skill's own version. Raise it when its procedure changes. It is not the package version.

## Relation to the design docs

- `docs/design.md` describes implemented behavior only. When you change behavior, fix the matching section in the same change.
- Do not build anything under **만들지 않는 것** in `docs/roadmap.md`. Propose it to the user instead.
- To build an item under **아직 만들지 않은 것**, write its design into `docs/design.md` and remove it from the roadmap in the same change.
