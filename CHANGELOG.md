# Changelog

Notable changes to LORE are documented here. The format follows Keep a Changelog;
versions refer to the package, not the internal development milestones.

## [Unreleased]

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
