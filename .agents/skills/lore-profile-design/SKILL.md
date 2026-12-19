---
name: lore-profile-design
description: Create or edit LORE profiles, not core or project docs. Use generic without a matching profile.
metadata:
  version: 2.1.0
---

# LORE profile design

See strict `profileSchema` in `src/core/model.ts`, [design §4](../../../docs/design.md), `profiles/{generic,web-app,winforms-erp}/`.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| New profile | Same framework in ≥2 projects AND distinct sections, evidence types or key rules | Else generic + project concept map; [language notes](../../../AGENTS.md#skills) for reading | Review |
| Core/store | Only register new built-ins in `builtinProfiles` (src/core/profile.ts) | Schema gap: stop; propose design change | Review |
| Language | Korean titles, templates and examples | English question, when, entry and guide | Review |

## Build

1. `profiles/<id>/`: `profile.json`, `guide.md`, `templates/<type>.md`, optional root examples. Increment `version` on edits.
2. One `doc_types` entry per kind; wiki `role`: screen/routine/component/project/connection/columns.
3. Non-generic profiles inherit absent project (모듈), connection (입력 및 결과, 사용처), columns (공통 컬럼) and routine with templates, examples and missing routes, not guide. Override only for different shapes; preserve listed titles and only add sections on those three types.
4. `routes` per type plus `no_source`: target, when (files/situation), entry (start and trace order).
5. Start `# {key} {name}`. Match unique `sections` titles in order ([terms](../../../AGENTS.md#terms)); one what/when/where question each. Start each `##` with one placeholder sentence; include row-evidence headers. For reflected changes end with 변경 이력: `최초 작성: {날짜}, 근거: …`.
6. `views: true` for multiple views. `view_heading`: one `{view}` + fixed text (default `{view} 탭`). Repeat `<!-- lore:views -->` in `view_template` with `{view_heading}`; optional nested `<!-- lore:toolbar -->` first view only. See [blocks](../../../profiles/winforms-erp/templates/screen-tabs.md).
7. `key_rules`: file glob (`*`, `**`, `**/`, `?`), required `{key}`, optional `{module}`, valid type. Most literal characters (including extension) win per type. Routine key = name. See [module precedence](../lore/references/settings.md#project-settings).
8. Guide: read condition first, stack trace, [contract](../lore/references/contract.md#contract-items) → sections table, stack evidence table, link examples. Cite [product](../lore/SKILL.md) for shared rules, not another guide.
9. If templates alone leave structure unclear, pair `<example>.md` + `<example>.ledger.json`. Type `example` first; only view types fall back to profile example.

## Fields

| Field | Meaning |
|---|---|
| needs / optional_needs | Required for answered / allowed extra `evidence.type`. Reserve tool/runtime/human. |
| row_evidence | One finding per row; [column before heading/caption fallback](../lore/references/ledger.md#findings). |
| brief: true / per_view: false | Include in docs_brief / once per doc instead of per view. |
| requires_finding: false / optional: true / prose: true | Answer without finding for empty needs / allow absence / permit per-view sentences. |
| concept_map | [One sentence/key](../lore/references/settings.md#concept-map); none if absent, null for project. Old screen/list/save_path → entry/collection/persistence. |
| quality | Justify sentence overrides, e.g. cell_sentences: 1. |
| dependency_sources / framework_assemblies | Manifest globs or {file, pattern, source} with named name/version groups / base assemblies to exclude. |
| history_target_types | Defined types + table, library, code_group; inheritance automatic. |

## Verify

1. [Isolate homes](../../../AGENTS.md#safety); build. Use `node bin/lore.mjs`: `profile add profiles/<id>`, then `profile show <id>`.
2. Per template: `check <file> --profile <id> --type <type>` → `ok: true`. For views check `docTemplate` output with real view headings, not raw blocks. Remove a required heading in a scratch copy; expect its error.
3. Repeat per example with `--ledger <example>.ledger.json`.
4. Test `loadProfile`, heading order and representative `resolveKey` type/key/module in `test/core.test.ts`. Leave no real source.
