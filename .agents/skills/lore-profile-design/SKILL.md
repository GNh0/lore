---
name: lore-profile-design
description: Create or edit LORE profiles, not core or project docs. Use generic without a matching profile.
metadata:
  version: 2.1.0
---

# LORE profile design

Follow [profile constraints](../../../AGENTS.md#product-and-principles) and [content rules](../../../AGENTS.md#repository-content-rules). Keep project ID formats, base form names and customers in project settings. Check field meanings in [design §4](../../../docs/design.md) and working examples under `profiles/{generic,web-app,winforms-erp}/`. The strict `profileSchema` in `src/core/model.ts` rejects unknown fields.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| New profile | Require the same framework in at least two projects and distinct sections, evidence types or key rules. Otherwise use `generic` and the project's concept map. | Never add a profile for language alone. | Review |
| Core and store | Stop on schema gaps and propose a schema change to `docs/design.md`. | No core or store edits except adding a new built-in ID to `builtinProfiles` in `src/core/profile.ts`. | Review |
| Language | Write titles, templates and examples in Korean and `question`, `when`, `entry` and the guide in English. Use [language notes](../../../AGENTS.md#skills) for source reading. | — | Review |

## Build

1. Put `profile.json`, `guide.md`, `templates/<type>.md` and optional root examples in `profiles/<id>/`. Increment `version` on edits.
2. Add one `doc_types` entry per component kind. Choose wiki `role` from screen, routine, component, project, connection or columns.
3. Non-generic profiles inherit omitted `project` (모듈), `connection` (입력 및 결과 and 사용처), `columns` (공통 컬럼) and `routine` from `generic`, including templates, examples and missing routes but not the guide. Override only for a different shape. On the first three types keep the named titles and only add sections.
4. Add a route per defined type plus `no_source` in `routes`. Set `target`, `when` (selecting files or situation) and `entry` (start and trace order).
5. Start templates with `# {key} {name}`. Match unique `sections` titles in spelling and order per [terms](../../../AGENTS.md#terms). Give each section one `question` about what, when or where. Start each `##` section with one placeholder sentence and include each `row_evidence` table header. For reflected changes end with 변경 이력 and `최초 작성: {날짜}, 근거: …`.
6. For multiple views set `views: true`. Set `view_heading` only to replace `{view} 탭`, using one `{view}` and fixed text. In `view_template` put `{view_heading}` inside one `<!-- lore:views -->` block repeated per view. Nest the optional `<!-- lore:toolbar -->` block for the first view only. Follow the [block delimiters](../../../profiles/winforms-erp/templates/screen-tabs.md).
7. Map each `key_rules` file glob (`*`, `**`, `**/`, `?`) to a defined `type`. Capture the doc key with required `{key}` and optionally the module with `{module}`. Per type prefer the rule with the most literal characters including the extension. Use routine names as routine keys. Follow [module precedence](../lore/references/settings.md#project-settings).
8. Start `guide.md` with a read condition. Give trace order, a table mapping each [contract item](../lore/references/contract.md#contract-items) to sections, a stack evidence table and stack link examples. Point to [product procedures](../lore/SKILL.md) for shared rules, not another guide.
9. For types with many sections pair `<example>.md` with `<example>.ledger.json`. Set `doc_types.<type>.example` per type. Only view-capable types fall back to profile `example`.

## Fields

| Field | Meaning |
|---|---|
| needs, optional_needs | List `evidence.type` names required for answered in `needs` and allowed extras in `optional_needs`. Never define `tool`, `runtime` or `human` as profile types. |
| row_evidence | Name the column, heading or caption requiring a finding per row. Follow [column priority and fallback](../lore/references/ledger.md#findings). |
| brief: true | Include the section in `docs_brief`. |
| per_view: false | Write once per doc instead of repeating in each view. |
| requires_finding: false | Allow answered without findings for empty `needs` with a ledger. |
| optional: true | Allow the section to be absent from the body. |
| prose: true | Permit sentences in a per-view section. |
| concept_map | Follow [concept definitions](../lore/references/settings.md#concept-map). Write one sentence per key, `none` for an absent concept or `null` for projects to fill. Legacy screen, list and save_path map to entry, collection and persistence respectively. |
| quality | Justify sentence overrides such as `cell_sentences: 1`. |
| dependency_sources | Supply manifest globs or `{file, pattern, source}` with named `name` and `version` groups. |
| framework_assemblies | List base assembly names to exclude from the library table. |
| history_target_types | Include all defined types plus table, library and code_group. LORE adds inherited types. |

## Verify

1. [Isolate homes](../../../AGENTS.md#safety) and build. With `node bin/lore.mjs` run `profile add profiles/<id>`, then `profile show <id>`.
2. For each template expect `check <file> --profile <id> --type <type>` to return `ok: true`. For view blocks check `docTemplate` output with actual headings. Remove a required heading in a scratch copy and expect an error naming that section.
3. Check each example for `ok: true` with the same profile and type plus `--ledger <example>.ledger.json`.
4. Add a `test/core.test.ts` test using `loadProfile` to compare section and heading order and `resolveKey` to verify type, key and module for representative paths. Leave no real source in the repo. Follow [suite requirements](../../../AGENTS.md#development-commands).
