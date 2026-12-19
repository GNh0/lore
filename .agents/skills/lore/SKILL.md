---
name: lore
description: Use for LORE project registration, single or bulk operating docs and updates, overviews, captures, wiki exports or history, and before changing components of registered projects. Exclude LORE development and non-recording answers.
metadata:
  version: 4.0.0
---

# LORE

Reply in Korean. Write Korean maintainer docs and support claims with a ledger.

## Always

| Case | Do | Not / exception |
|---|---|---|
| Source | Read project files yourself. Send only requested inputs with `/` paths relative to the source root | No tree uploads or server-side source reads |
| Sensitive data | Select safe keys, columns or rows before displaying settings, seeds or data. Cite credential settings by name only. Describe hidden stored secrets as secret values | Never print or record addresses, connection strings, passwords, tokens or other secrets anywhere. Never call a secret a setting name |
| Project DB | Read only routine definitions, schema metadata, code-master rows and aggregates | No writes, routine execution or other data rows |
| No images | Leave template 번호 cells blank | Never add number columns |

## Source

1. Resolve the project first. Once per project per session call `docs_project_get` with source-root `.lore.json` text as `marker`. Without a marker call with `{}`, show candidates and repeat with the user's chosen `project` ID. If unresolved, show available candidates and stop. For new registration or initial configuration (including tree choice before the first doc) follow [settings](references/settings.md).
2. For components and routines follow [analysis](references/analysis.md) to identify the target. Reuse the same `marker` or `project` for `docs_resolve_key`, never both. Skip file resolution for overview, connection and common-columns docs. Use `project.id` as `project` for other project calls.

## Pick the flow

- For the overview (wiki home) or dependency scans follow [project](references/project.md).
- For external boundaries, connection docs or usage follow [connections](references/connections.md). For schema, code masters or common columns follow [imports](references/imports.md).
- Follow [links](references/links.md) for mappings, [contract](references/contract.md) for extraction and rechecks, and [ledger](references/ledger.md) for evidence.
- To attach or replace images follow [captures](references/captures.md).
- To rebuild wiki or copies call `docs_export` for the project and resolve `schema_pending` via [imports](references/imports.md).

## New doc

Follow [write](references/write.md) for first writes.

## Change work

Follow [change](references/change.md) before changing code, updating docs or recording answers. Use the history procedure there for `docs_history_add`.

## Review loop

After saving follow [review](references/review.md).

## Full-scope run

For a project, modules, folder or list of units follow [batch](references/batch.md).

## Terms

Before writing read checklist `terms`. Use each stored Korean term in titles, tables and sentences. For missing domain words prefer the product's Korean UI or docs, otherwise plain Korean nouns for actual use. Before saving, batch new `source=term` pairs in `terms` via `docs_project_set`. Only on request store a replacement and update affected docs as doc-only fixes.

## Report

Verify saved docs passed `docs_check` (`ok: true`) and review including marker agreement. Verify one history entry per real change and none for doc-only work.
Report a copy in 대기 as a pending copy, not a failed save. Rebuild via [export](#pick-the-flow). If `docs_save` reports `pending/` give the filename and server command `lore pending retry <file>`.

```
결론: <됐다 / 일부 / 안 됐다>
대상: <project> · <type> · <module>/<key>
이력: #<hist_no> <what> | 없음(문서만 수정)
문서: v<version> · <완료 / 부분 / 미완 / 근거없음> · 확인 필요 <open_count>건
사본: <완료: 경로> | <대기: 사유>
확인 필요: <남은 결론마다 무엇을 어디서 확인하면 되는지 한 줄>
```
