# Settings

1. For new registration inventory [kinds](analysis.md#kinds) at registration points. Choose a stack profile only if its doc types cover all kinds, otherwise `generic` (e.g. windows plus jobs and worker commands). Apply the [network schedule exception](analysis.md#kinds).
2. For new projects call `docs_project_init` with project ID and profile. Write the returned marker to source-root `.lore.json` unless the checkout must stay untouched. For read-only checkouts use the project ID and store key rules in project settings. Continue with [project selection](../SKILL.md#source).
3. Use `docs_project_set` for settings. Set `customer` only if source or settings name the customer organization, never from product, folder, vendor or publisher.

## Project settings

1. Keep the default tree where a package or module names the unit and the file does not. Set `tree: "source"` with `docs_project_set` before the first doc only when the source names its units by the file or library that holds them (a library file that holds many objects). Keys of those members then keep the container (`lib/member`). Decide once: a later change changes keys.
2. A module code identifies a feature or package folder. Technical subfolders inside it (actions, components, state) belong to that module and get no code of their own. Resolution prefers the longest registered path, then `{module}` in a rule, nearest naming manifest below root, then `_` (기본).
3. Only in a [full-scope run](batch.md), for a module folder with `module_source: "none"` and no saved doc, set `module` to the folder name on its first doc. Immediately include root-relative `module_path` in name registration. Every file under that path then resolves to that module: pass the code as `module` for the folder's remaining units without calling `docs_resolve_key` again. Use one path per code. Never retrofit paths or conflate same-named folders.
4. Send any `module_registration` from `docs_save` to `docs_project_set` after replacing `<name>` with the display name. Names affect labels only. In small runs keep resolved codes and add names only.

## Concept map

1. Once per project inspect `concept_map` from `docs_checklist` for `project`. Keep existing sentences and investigate nulls before writing. Read framework and version from manifests and dependencies. Open two or three entry files identified through registration.
2. Write one sentence per key naming construct and declaration: entry (start), action (event or request handler), input (named value in), output (result out), collection (records shown or returned together), persistence (durable write), view (tabs, steps or modes), error (stop and report why). Label differences by language, package or entry within one value: `[web] route records in routes.ts. [jobs] job registry in jobs.ts`. Set checked absence to `none` and leave unverifiable keys unset.
3. Batch `concepts` as `key=value` via `docs_project_set`. Record evidence under [overview](project.md) 구성 now or when written. Then propose [key rules](#key-rules) from the same registration pattern. If later analysis contradicts a value, update that key and revise 구성 as a doc-only fix.

## Key rules

1. Propose key rules from the registration pattern and write them when the user agrees. The `generic` rule `**/{key}.*` matches every file, so replace it with the project's entry-file pattern. Write `key_rules` in `.lore.json` or via `docs_project_set`; they replace the profile's rules for this project. Marker rules override settings, which override profile rules. Use profile component or routine types only, never project, connection or columns.

```json
{ "project": "shop-web",
  "key_rules": [
    { "type": "component", "file": "src/components/{key}.view" },
    { "type": "component", "file": "app/{key}/entry.txt" },
    { "type": "routine", "file": "features/{module}/{key}.txt" }
  ] }
```

2. Match root-relative paths with `/`. Capture required `{key}` from the filename (first example) or parent when entries share a filename (second). Capture optional `{module}` from the grouping folder (third). Each capture stays within its own segment. Within a segment `*` matches any characters and `?` matches one. Use `**/` for any number of folders. An `extension` filter does not strip suffixes from terminal `{key}`. Among same-type matches most literal characters win. Inspect candidates on ambiguity or no match.
