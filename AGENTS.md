# Repository rules

Korean: replies, design, roadmap. English: skills, guides, tool descriptions, tool design, testing rules.

## Product and principles

LORE (MCP/CLI) stores a maintainer doc, history and ledger per component (screen, routine, API, batch).

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Findings | Preserve observed/inferred/unknown/needs_runtime in responses, storage and copies | Unchecked ≠ absent | Tests |
| Ledger | Check form only | Never match quotes or judge truth, authenticity or freshness | Review |
| Open findings | Save; show section answered/partial/unresolved, doc 완료/부분/미완/근거없음 and open count | Reject bad form | Core |
| Profile | Declarative `profile.json`, Markdown templates and `guide.md` | Patterns only; no scripts/code/commands | Review |
| Project | Agent reads source | No interpretation or project DB access by core | Review |
| MCP | Agent supplies relative paths, raw SHA-256 and contents | Read installed resources/server state, never project paths | Tests |
| Only source scan | `lore libs scan <folder>`: profile-matched manifests + local DLL versions | User-named folder only | CLI |

## Architecture

1. One way: `src/{mcp,cli,setup}` → `store` → `core`. Adapters validate, call core (storage via `Store`), format. Share functions and interpretation across MCP/CLI.
2. SQLite: `base_hash` conflicts, version/history numbering and append-only (block UPDATE/DELETE), no business rules.
3. Core only: model, guards, ledger merge, status, profiles, settings, copies, wiki. Normalize and hash bodies only in `src/core/files.ts` (CRLF/CR → LF, trim line-end spaces/tabs, UTF-8).
4. Wiki uses `doc_types.<type>.role`; core also reserves project/connection/columns IDs. Never interpret profile-specific evidence names.

## Safety

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Setup/uninstall | Preview unless `--yes`; log each installed item in `install-manifest.json` | Refresh/revert only unchanged hashes; keep edits/settings | Tests |
| Client `lore` | Register only if absent or launching this install | Remove only matching manifest launch path | Tests |
| Dev/tests | Temporary `LORE_HOME` and `LORE_CLAUDE_HOME`; mock external CLIs via PATH or injection | No real homes/client config | Audit |
| Secrets | Never weaken guard; report line or field path only | Never store, print or log passwords, tokens or connection strings | Tests |
| Fixtures | Invent data | No real DB, connections or source | Review |

## Performance

Keep answers and evidence exact, then optimize:
1. Context, calls, retries: `docs_brief` ≤40 lines; body via `docs_get`. Use checklist `include`, ledger `sections`, history `limit`. Reuse findings by unchanged evidence hash. No duplication beyond existing contracts.
2. Time: cut store trips and reads. Cache by all inputs; define invalidation.
3. CPU/memory: avoid needless copies and full scans.

Disclose unmeasured costs. Bytes prove neither time nor token savings.

## Repository content rules

1. LORE only, including commits. No ads, real names or other tools/products. Name clients/viewers only for installs/wiki viewing.
2. Invent examples; alternate kinds (`OrderForm`, `createOrder`, `export-report`, `shop-web@acme`). Stack examples only in stack profiles/tests.
3. Stack doc shape → stack profiles; project facts → settings/overview. No stack terms in core, generic or product skill except required IDs (types, manifests, language links) and reading notes under `references/lang/`.

## Terms

Use in comments, tools, skills and docs:

| Term | Meaning |
|---|---|
| doc | Component operating doc. Page = wiki only except `page` type ID. |
| ledger / finding / evidence | Version evidence JSON / entry / source (`type`, `ref`, `where`). |
| section / view | Profile noun phrase (`##`; `###` in views or single-view 화면 구성 area) / tab, step or mode in one doc. |
| capture / asset | Image + region JSON / stored capture. |
| copy / wiki | Exported Markdown / separate linked export. |
| history | Real change: body `#n` uses `hist_no`; `docs_save` takes `history_id`. |
| routine | Named call with named inputs (param) and outputs (result); external start = component. No `SP` in core/product skill. |
| field / column / code group | Named user/caller item / stored record field / named value list. |
| concept map | Source constructs (settings over profile): entry, action, input, output, collection, persistence, view, error. |
| marker | (추정), (확인 필요), (실행 확인 필요). Project marker file: `.lore.json`. |
| open count | Open findings (`open_count`). |
| overview | `project` doc. All opening sections: 개요. |

## Development commands

Node ≥22.13 (`node:sqlite`); use `npm.cmd` if PowerShell blocks npm.

| Command | Use |
|---|---|
| `npm ci` | Install from lock |
| `npm run build` | tsc → dist |
| `npm run typecheck` | No emit |
| `npm test` | Build + all `dist/test/*.test.js` |
| `node --test dist/test/core.test.js` | One file after build |
| `npm run check:public` | Scan tracked files with local private-word list |
| `npm run check:versions` | Manifests vs package.json |
| `node bin/lore.mjs <command>` | Built CLI; see [safety](#safety) |

Run related tests and pass full `npm test`. Report actual checks, counts and gaps.

## Tool, test and profile changes

- Tools/CLI: [rules](docs/tool-design.md), [steps](.agents/skills/lore-tool-design/SKILL.md). Tests: [rules](docs/testing.md), [audit](.agents/skills/lore-tests-audit/SKILL.md). [Profiles](.agents/skills/lore-profile-design/SKILL.md).
- Conventional Commits (feat/fix/docs/test/refactor/chore); `!` for breaking storage or contracts.

## Skills

1. [Product](.agents/skills/lore/SKILL.md): entire folder ships via npm, both plugins (`.claude-plugin`, `.codex-plugin`) and setup copy to user skills. Link new files from router with read condition.
2. Product, not core, owns analysis: under `references/`, `analysis.md` selects kind/unit, `contract.md` defines extraction. `lang/<id>.md` only for languages/platforms found in source or manifests: briefly cover extraction if needed, first reads, confirmations, candidates, traps.
3. `.agents/skills/lore-*`: repo only. Bump `metadata.version` per changed skill procedure, independently of package.

## Relation to the design docs

- [Design](docs/design.md): implemented behavior only; update with behavior.
- [Roadmap](docs/roadmap.md): propose, never build **만들지 않는 것**. Move **아직 만들지 않은 것** items to design on implementation.
