# Settings

1. For registration inventory [kinds](analysis.md#kinds). Use stack profile only if it covers all entries; otherwise `generic` (e.g. windows plus jobs and worker commands). See [schedule exception](analysis.md#kinds).
2. Call `docs_project_init`. Write returned marker to root `.lore.json` unless checkout must stay untouched; then use project ID and store rules remotely. Continue with [project selection](../SKILL.md#source).
3. Use `docs_project_set` for settings. Customer: explicit source/config only, not product, folder, vendor or publisher.

## Project settings

1. Before first doc choose `tree: "source"` for units named by container file/library (member may become `lib/member`); keep the default where a package or module names the unit and the file does not. Don't change later.
2. Module = feature/package folder code. Priority: longest registered path → rule → nearest naming manifest below root → `_` (기본).
3. Only in a [full-scope run](batch.md), for a folder whose `module_source` is `none` and that has no saved doc: set folder code on its first doc, then immediately register root-relative `module_path` with name. One path per code; never retrofit paths or conflate same-named folders. Re-resolve remaining files.
4. After first component/routine save per code register `module` as `code=name` once. Names affect labels only. Small runs: names only; keep resolved codes.

## Concept map

1. Once per project call `docs_checklist` for `project` and inspect `concept_map`; keep sentences, investigate nulls before writing. Read framework/version from manifests/dependencies; open 2–3 entries from registration.
2. Name construct and declaration per key: entry (start), action (event/request), input, output, collection (repeated results), persistence (durable write), view (tabs/steps/modes), error (stop/report). One sentence each; scope differences like `[web] route records in routes.ts; [jobs] job registry in jobs.ts`. Checked absence: `none`; unverifiable: leave null.
3. Batch `concepts` as `key=value`. Record evidence in [overview](project.md) now or when written. On contradiction correct affected keys and revise 구성 as doc-only.

## Key rules

1. Propose entry patterns from registration instead of broad generic `**/{key}.*`. With approval replace `key_rules` (marker overrides settings overrides profile). Only component/routine types, not project/connection/columns.

```json
{ "project": "shop-web",
  "key_rules": [
    { "type": "component", "file": "src/components/{key}.view" },
    { "type": "component", "file": "app/{key}/entry.txt" },
    { "type": "routine", "file": "features/{module}/{key}.txt" }
  ] }
```

2. `{key}` is the file name when the file names the unit, the parent folder when every entry file has the same name; put `{module}` on the folder that groups one module's files (the three rules above, in that order). Root-relative `/`; required `{key}`, optional `{module}`, `*` and single-character `?` stay in segment; `**/` spans folders. `extension` filters, not strips: terminal `{key}` keeps suffix. Most literal same-type match wins; inspect candidates on ambiguity/no match.
