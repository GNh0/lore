---
name: lore-profile-design
description: Use before creating a LORE profile (profile.json, templates, guide.md) for a stack or editing a built-in profile. Not for changing core code, and not for documenting a project on a stack without a profile (use `generic`).
metadata:
  version: 1.4.0
---

# LORE profile design

Reply to the user in Korean. A profile is a declarative folder that holds stack knowledge. The schema is `profileSchema` in `src/core/model.ts`: unknown fields are rejected. Field meanings: [design.md §4](../../../docs/design.md). Working examples: `profiles/generic/`, `profiles/web-app/`, `profiles/winforms-erp/`.

```
profiles/<id>/
├─ profile.json
├─ guide.md
├─ templates/<doc type>.md
└─ <example>.md            optional
```

## Rules

- JSON and Markdown only. No executable code, scripts or external commands.
- Do not change the core (`src/core`, `src/store`). When a profile cannot express something, stop and propose the schema change as a design.md change.
- Project-specific values (ID formats, base form names, the customer) go in project settings, not in the profile.
- Section `title` values, template text and examples are read by people: write them in Korean. `question`, `when`, `entry` and `guide.md` are read by agents: write them in English.
- Use invented names in every example (`OrderForm`, `createOrder`, `export-report`).
- A stack that needs no sections, evidence types or key rules of its own uses `generic`. Do not add a profile for it.
- Add a stack profile only when the same framework recurs in two projects. Until then the project's concept map carries the stack knowledge.
- Stack words stay inside the stack profile: control types, naming prefixes, framework class names. `generic`, the core and the product skill use neutral words. The one exception is the product skill's `references/lang/`: reading notes per language, which change how source is read and never how a doc is shaped.
- A profile exists for a doc shape, never for a language. Reading rules that hold for every project of a language go into `references/lang/<id>.md` of the product skill.
- Section titles are noun phrases. Every doc type opens with `개요`. A doc type that lists reflected changes ends with `변경 이력`.

## Steps

1. **List the doc types.** One per component kind of the stack (for example `screen`, `routine`). Give each a `role`: `screen`, `routine`, `component`, `project`, `connection` or `columns`. The wiki picks the page kind from `role`.
2. **Decide the shared types.** A built-in profile inherits `project`, `connection` and `columns` from `generic` when it does not define them. `web-app` also inherits `routine`. A profile added with `lore profile add` gets only `project` from `generic`: copy the `connection` and `columns` doc types and their templates from `profiles/generic/` when the stack needs them.
   The core finds these sections by title: `모듈` in `project`; `입력 및 결과` and `사용처` in `connection`; `공통 컬럼` in `columns`. A profile that redefines one of these types keeps those titles and only adds sections.
3. **Write `routes`.** One per doc type plus `no_source`: `target`, `when` (which files or situation select the route), `entry` (first entry point and the order to follow).
4. **Write `sections`.** One section answers one question. Titles are unique within a doc type.

   | Field | Use |
   |---|---|
   | `title` | Equals the `##` heading in the template. Inside a view it is a `###` heading. |
   | `question` | What the section answers: what, when, where. |
   | `needs` | Evidence type names required to call the section answered. They become ledger `evidence.type`. Do not define `tool`, `runtime` or `human`. |
   | `optional_needs` | Evidence types accepted but not required. |
   | `row_evidence` | Name of a table (its heading or caption) whose every row needs a finding. |
   | `brief: true` | Include the section in `docs_brief`. |
   | `per_view: false` | The section is written once for the doc. Without it, a doc type with views repeats the section in each view. |
   | `requires_finding: false` | With empty `needs`, the section is answered without findings (for example 변경 이력). |
   | `optional: true` | The section may be absent from the body. |
   | `prose: true` | A per-view section that may hold sentences, not only tables. |

5. **Add views when one doc covers several screens.** Set `views: true`. Set `view_heading` only to replace the default `{view} 탭`: one `{view}` plus fixed text. Add a `view_template` whose `<!-- lore:views -->` block repeats per view with `{view_heading}`, and an optional `<!-- lore:toolbar -->` block inside it for the first view.
6. **Write `key_rules`.** Each maps a file pattern to a doc `type`. `{key}` is required and becomes the doc key. `{module}` becomes the module (`_` without it). `*`, `**`, `**/` and `?` are wildcards. Among rules of one type, the rule with more fixed characters wins. Every `type` must exist in `doc_types`. For a routine, the key is the routine name.
7. **Write the templates.** Start with `# {key} {name}`. Use the section headings in the order and spelling of `profile.json`. Open each `##` section with one placeholder sentence. Include the header row of each `row_evidence` table. End with the **변경 이력** line `최초 작성: {날짜}, 근거: …`.
8. **Write `guide.md`.** Open with one line saying when to read it. Give the trace order, a table that maps each [contract item](../lore/references/contract.md#contract-items) to the profile's sections, an evidence type table and the link examples of the stack. Do not repeat the product skill (`.agents/skills/lore/`): it holds the kind table, the contract items and the `generic` evidence types.
9. **Add an example when the doc type has many sections.** Set `example` for the default example of view docs, or `doc_types.<type>.example` per type. Pair it with a ledger JSON file that passes `docs_check` together with it.
10. **Fill the remaining fields.**

    | Field | Use |
    |---|---|
    | `concept_map` | The source construct behind `entry`, `action`, `input`, `output`, `collection`, `persistence`, `view` and `error` in this stack, one sentence per key. Write `none` for a concept the stack does not have and `null` for one that each project fills in. The old keys `screen`, `list` and `save_path` load as `entry`, `collection` and `persistence`. |
    | `quality` | Override sentence limits only with a reason, for example `cell_sentences: 1`. |
    | `dependency_sources` | Manifest globs, or `{file, pattern, source}` with named groups `name` and `version`. |
    | `framework_assemblies` | Base assembly names to leave out of the library table. |
    | `history_target_types` | Every doc type of the profile, plus `table`, `library` and `code_group`. List no type the profile does not define. |
    | `capture` | A capture hint (`command`, `views: "auto"`). LORE shows it and never runs it. |

    Leave `prompt_regex` out: nothing reads it.
11. **For a built-in profile**, add the id to `builtinProfiles` in `src/core/profile.ts`. This is the only core change allowed. When you edit an existing profile, raise `version`.

## Verify

1. Build, then load the profile with a temp home:
   ```
   $env:LORE_HOME = "<temp folder>"
   node bin/lore.mjs profile add profiles/<id>
   node bin/lore.mjs profile show <id>
   ```
2. Check each template under its own profile: `node bin/lore.mjs check profiles/<id>/templates/<type>.md --profile <id> --type <type>` returns `ok: true`. Remove one section heading and confirm it returns an error for that section.
3. Check each example with its ledger: `node bin/lore.mjs check <example>.md --profile <id> --type <type> --ledger <example>.ledger.json` returns `ok: true`.
4. In `test/core.test.ts`, add a test that loads the profile with `loadProfile`, compares section order with the template headings, and checks that `resolveKey` maps representative paths to the expected type, key and module.
5. Pass `npm test` (`npm.cmd test` on Windows PowerShell). When you tried real project source, leave none of it in the repo.
