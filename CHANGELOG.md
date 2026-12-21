# Changelog

Notable changes to LORE are documented here. The format follows Keep a Changelog;
versions refer to the package, not the internal development milestones.

## [0.5.2] - 2026-12-21

### Changed

- Skill 4.0.2: a full-scope run with more than about 15 units splits the doc writing across two sub-agents in the same app, after the main agent finishes the overview, connections, imports, module registration and terms. Sub-agents change no project settings and report new terms; the main agent fills gaps, rechecks shared sentences and runs the final review.

## [0.5.1] - 2026-12-20

### Fixed

- `docs_save` no longer lets a writer holding an older read overwrite ledger evidence saved in between. A ledger-only save keeps the body hash, so saves that carry a ledger now also check the version read (`base_version`). Drafts from `docs_check` supply it automatically.
- Skill 4.0.1: saving without a draft sends the read `version` as `base_version`.

## [0.5.0] - 2026-12-19

### Added

- `docs_check` can keep a project doc draft in server memory. Start from full content or apply `edits` and `ledger_patch` directly to a stored doc to get a draft and the stored `base_hash` and `version`. Recheck changes and pass the latest `draft` to `docs_save` instead of resending the body and ledger.
- `docs_get` can return the same version's ledger with `ledger: true`. `docs_save` suggests registration on the first doc in an unnamed module.
- `docs_check` warns about missing table and linked column labels without blocking saves.
- Wiki exports show status marks in doc tables, at-a-glance summaries on doc, module and project home pages, and Mermaid relation diagrams on docs and project homes. Stored docs and plain copies are unchanged.

### Changed

- `docs_check` returns failed rules and a `passed` count by default. Use `verbose: true` for all rules.
- Skill 4.0.0: `SKILL.md` is a short router and each task (write, change, review, ledger, connections, settings, imports) reads its own reference. Profile guides and agent docs state each rule once (profiles `generic` 17, `web-app` 4, `winforms-erp` 15).

### Fixed

- `docs_history_list` and `lore history` can filter by module before applying the limit, keeping same-named targets apart.
- Wiki docs no longer overwrite a library page of the same name in the same module.
- Captures accept two-part doc keys and link to the image beside the doc in both copies and wiki exports.
- `docs_list` reports stale evidence retained after a partial ledger update even when the file's scope hash is current.
- Sentence warnings no longer count a dot immediately followed by a letter or digit as a sentence end.
- View checklists follow template heading order and include the requested shared toolbar in the first view.
- Wiki connection users list a unit once when both the unit and its members link to the same operation.
- Wiki doc summaries show inferred findings separately from open findings, even on complete docs.
- `docs_project_set` accepts the same number of concepts, terms and key rules as the CLI.
- `tools/list` shows the required and optional fields of each project key rule.
- `lore uninstall --purge` recognizes wiki records and unchanged generated pages and images without deleting unrelated wiki files.
- Setup and uninstall accept an MCP registration only when it names this installation's entry as a whole argument, not as part of a longer path.
- The version check now rejects a mismatched marketplace package version.

## [0.4.1] - 2026-12-17

### Fixed

- **Wiki table pages no longer state one doc's use as the table's meaning.** A table or column description comes from the schema, then the labels of the overview and connection docs, then the label every doc gives it. When docs label it differently, the page lists their labels, the most used first, and each doc in the table's list shows its own; one doc's label is never picked for all.
- A column no longer gets a `(추정)` description copied from a same-named column of another table.
- A field linked to a member that carries a whole record or a set of rows no longer passes its caption and code groups to every column that member reaches.
- A common-columns doc applies only to the tables its opening section names in backticks; naming none still covers the whole database.
- A code value that docs describe differently gets one row per meaning with the docs that state it, instead of a conflict mark on each row.

### Changed

- Skill 3.2.0: a table label describes what the table stores, not one component's use; a shared code table gets its general meaning. A `db` connection doc labels the tables and columns whose meaning holds for every use. A common-columns doc names its tables. A field sent inside a record or row set links to its nested member.

## [0.4.0] - 2026-12-14

### Changed

- README FAQ: doc accuracy depends on the model; write docs with the strongest model you have.
- **Benchmark audit fixes (skill 3.1.0).** A connection page lists as users only the units with an explicit link to its operation, and keeps an unresolved owner name whole. A unit page shows its own read, write and argument mappings with their direction; a caller shows its handoff and a link instead of the callee's table. A chosen connection or database name keeps its trailing words (only a file extension is dropped); older stored spellings are still found. A sent `title` replaces the wiki title. Identical shared response cells no longer count as repeated sentences, and a code label like `A(확인)` is not a marker. A ledger code value may be an explicit empty string.
- The skill now traces each error row to its first failing step, names the unit that runs each operation, records code meanings per unit, keeps test-only options out of inputs and connections, imports only production schema declarations, and states what a confidence marker still lacks. The web-app profile (version 3) types a manifest-declared command as `server-action`. A route that a schedule calls over the network stays a route, so it no longer pushes a web project to `generic`. An error held in a named value is written with its text, not its name. A caller no longer records the operation of an undocumented routine it calls, so it is not listed as a user of that connection. A receiver on an in-process channel that does its own work per message gets its own consumer doc; only a loop that hands items on stays inside its owner. A unit an entry point registers or starts is named by its source identifier, not only its registered name. A database named only through an environment variable takes the name a sample settings file gives it. Stored values are written whole, and counts and limits follow the comparison the code makes. Whether a caller records an operation follows the doc-unit rule: a one-caller helper or a client wrapper is part of its caller. A message gateway reached over HTTP is an `api` connection. A page calling its own app's route links that route's doc, never a connection. A unit described inside its caller's doc brings its whole contract, one subsection per dispatched unit.
- **One MCP contract for every deployment.** Tools never read files on the server PC, so a local stdio server and a remote HTTP server behave the same. The agent sends the project (`marker`, the contents of `.lore.json`, or `project`), project-relative `paths`, raw-byte SHA-256 `hashes`, `manifests`, routine bodies (`inputs`) and deleted files (`missing`).
  - `docs_resolve_project` is now `docs_project_get`; `docs_libs_scan({folder})` is now `docs_libs_put({manifests})`; `docs_list` takes `hashes` and `missing` instead of a `stale` folder and lists `unhashed` files.
  - `docs_resolve_key` checks key collisions only when `paths` are sent, and says `collisions: "not_checked"` otherwise.
  - `docs_project_set` records `schema_unavailable`. The HTTP body limit is 48 MiB.
- One profile inheritance rule: every profile but `generic`, built-in or added, inherits `project`, `connection`, `columns` and `routine` from `generic` when it does not define them.
- The wiki draws each relation once, by its owner: a child page links its parent and a doc links what it uses. Lists of children and of users are navigation links that graph views skip. Calls between docs are directed.
- The wiki connection page holds its table list and the common columns.
- Skill 3.0.0: a **Source** section says what to send to each tool. Rules that were stated twice now live in one place. A new test fails when agent-facing text names a tool, parameter, command, link or heading that does not exist.
- `local_links` is an error.

### Removed

- `lore map`, `lore stale`, `lore worker add`, the `folders` config (dropped on read) and the `--overview` project setting.
- The ledger `checklist`: new writes reject it and stored ledgers drop it on read.
- Warnings that flagged correct text (parenthesis pairs, identifier lists, object density, spelling, runtime-only results) and the `object_code_spans` quality key.
- Profile `capture` and `prompt_regex` (never read; older profiles still load).
- Wiki pages: per-doc history, routine object pages, the table index page and `_sidebar.md`.
- `benchmarks/`: the answer-keyed benchmarks moved to their own repository, so their answer keys never sit next to the skill under test. They were never part of the package.

## [0.3.1] - 2026-12-03

### Added

- Benchmarks: two made-up projects (C# WinForms with SQL Server procedures, Python FastAPI) with answer keys, a run brief and a scorer weighted toward doc content (`benchmarks/`).

### Fixed

- The skill counts a routine's callers among all units that get their own doc, not only those documented in the current run, and treats addresses read from data rows as no connection.
- Review guidance: column-to-result links, filter keys are not writes, module registration only when no manifest decides, PowerBuilder tokens named by the receiving column, inferred failure chains marked as such.
- `shared_sentences` skips the change history; PowerBuilder export keeps objects whose stored text has a stray UTF-16 code unit; columns no imported schema holds stay in the mappings as plain text.

## [0.3.0] - 2026-12-03

### Added

- Kind-routed analysis: the unit's starting point decides the doc type, the unit and the reading order; a 14-item processing contract; reading notes for C#, PowerBuilder, Python, JavaScript/TypeScript, Java, Go, Rust, SQL and declaration files.
- A review loop in the skill (re-read the stored copy against the source, at most two rounds) and a project glossary (`lore project set --term`).
- PowerBuilder: a reader that takes source out of `.pbl` libraries without a PowerBuilder runtime and extracts DataWindow columns, database columns, keys, update table, SQL and arguments.
- Source tree (`lore project set --tree source`): a member of a library or file keeps its container in the key, and the wiki nests module → library → doc.
- Schema coverage: the export lists tables docs use but no imported schema holds, with the reason; `lore schema unavailable` records why metadata could not be read.
- Page properties (frontmatter) for note apps, and `docs_check` warnings for stamped sentences across docs, error rows written as code, repeated remedies and other style problems.

### Changed

- Modules come from the nearest package manifest, and connection names are normalized on save, so different agents produce the same doc identities.
- Wiki pages are named after their doc. Navigation links that are not parent, child or direct relations use links note apps follow but leave out of their graph view; related docs list direct relations only.
- The wiki folder holds pages and images only; the generated-file record moved into the store. A root project list is written only for two or more projects.
- Installing from GitHub builds the CLI.

## [0.2.0] - 2026-12-01

### Added

- Screen images, tab-specific views, numbered capture regions, and readability checks.
- Project overview and dependency snapshots, including library versions and named modules.
- Schema and code-master snapshots with changes tracked against the previous import.
- Linked wiki export for project and component docs, data tables, and connection pages.
- Plugin and MCP registry manifests, an invented CLI walkthrough, and release checks.

### Changed

- Document templates distinguish input rules, per-view details, and risks. Initial docs and doc-only edits no longer require a change history entry.
- Table pages list all schema columns and indexes for referenced tables, preserving per-component column meanings and filling blank descriptions from common columns.
- The npm distribution uses the scoped name `@gnh0/lore`; the CLI command remains `lore`.

### Fixed

- Wiki titles no longer invent a customer name; underscores inside identifiers remain readable.
- Runtime evidence markers distinguish a required check from a completed check.

## [0.1.0] - 2026-11-30

### Added

- Local SQLite storage for document versions, evidence ledgers, and change history.
- Profile-driven analysis routes, templates, evidence reuse, and section status.
- Save guards, history links, and Markdown export.
- A stdio MCP server, CLI, and preview-first installation and removal.
