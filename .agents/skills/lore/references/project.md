# Project overview

1. For the wiki home use [write](write.md) with type `project` (checklist fixes key to project ID and module to `_`); describe project structure, not units.
2. Before drafting send every `dependency_files` match (path/content) to `docs_libs_put`. Retain scan ID and manifests for [evidence](ledger.md#evidence). If already saved refresh `docs_get` after scanning: version may change.
3. Read manifests, entries, shared modules, configuration loaders, build/deploy definitions. Fill [concept map](settings.md#concept-map); include all reads in scope. Follow template questions.
4. Then continue in [batch order](batch.md): connections, database steps.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| 개요 | Users and purpose from code/declarations | No prose-only actors | Agent |
| 구성 | Processes, entries, frameworks/versions (`project_manifest`), shared foundations and concept findings (`concept_source` if allowed, else section needs) | Keep concept row labels; omit `none` rows | Agent |
| 모듈 | Keep headers; row per documented module code with name matching [registration](settings.md#project-settings) | Leave 문서 to wiki | Agent |
| 외부 라이브러리 | Opening sentence | Leave `lore:libraries` block untouched | Agent |
| 코드 규칙 | Where names/values live and how loaded; row per reason with unit for differing uses | Don't flatten different meanings | Agent |
| Settings | Declaration location and read method | Never values | Agent |
| Other questions | Apply [normal classification](contract.md#confirmed-or-candidate) | Omit unsupported optional sections | Agent |

## Concept map

[Configure](settings.md#concept-map)

## Terms

[Glossary](../SKILL.md#terms)

## Key rules

[Patterns](settings.md#key-rules)

## Project settings

[Modules and tree](settings.md#project-settings)
