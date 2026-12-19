# Project overview

1. For the wiki home follow [write](write.md) with type `project`. Use the checklist key (project ID) and module `_`. Describe project structure, not individual units. Follow steps 2–4 for updates too.
2. For a standalone scan or before drafting, send path and content of every `dependency_files` match to `docs_libs_put`. Retain scan ID and manifests for [library_snapshot evidence](ledger.md#evidence) in the overview. If the overview exists refresh `docs_get` after scanning because the version may change.
3. Read manifests, entries, shared modules, configuration loaders and build and deployment definitions. Fill the [concept map](settings.md#concept-map). Include all reads and sent manifests in scope. Answer each template question in its section.
4. Continue in [batch order](batch.md) with connections and applicable database steps.

| Case | Do | Not / exception |
|---|---|---|
| 개요 | Identify users and purpose from code or declarations | No actors from prose alone |
| 구성 | Describe processes, entries, frameworks and versions (`project_manifest`), shared foundations and findings per concept (`concept_source` for code if listed, otherwise section needs). Keep template concept row labels | No rows for `none` |
| 모듈 | Keep headers and write one row per documented module code with the name to [register](settings.md#project-settings). The overview may name a module before its registration, which follows that module's first saved doc. Leave 문서 empty for wiki export | — |
| 외부 라이브러리 | Write one opening sentence | Never edit the `lore:libraries` block. LORE fills it on save, so the stored body differs from your draft there: that difference is not an error |
| 코드 규칙 | Explain where named values and names live and how units load them. For differing uses of one value write one row per reason naming the unit | — |
| Settings | Give declaration location and read method | No values |
| All sections | Omit optional sections without source support. Mark missing answers unknown per [classification](contract.md#confirmed-or-candidate) | — |

## Concept map

[Configure the map](settings.md#concept-map) while writing the overview.

## Terms

[Use and extend project terms](../SKILL.md#terms).

## Key rules

[Propose entry patterns](settings.md#key-rules) from registration.

## Project settings

[Set modules and tree](settings.md#project-settings) at the specified stages.
