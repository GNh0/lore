---
name: lore
description: Use for LORE project registration, single or bulk operating docs and updates, overviews, captures, wiki exports or history, and before changing components of registered projects. Exclude LORE development and non-recording answers.
metadata:
  version: 4.0.0
---

# LORE

Korean replies and maintainer docs. Support claims with a ledger.

## Always

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Source | Read locally; send only requested inputs, paths relative to root with `/` | No tree uploads or server-side source reads | Agent |
| Sensitive data | Filter keys/columns/rows **before** display; cite credential settings by name | Never print or record addresses, secrets or tokens anywhere; a stored secret stays a secret value when hidden; never describe it as a setting name | Agent |
| Project DB | Read definitions, schema, code masters and aggregates only | No writes, no running routines, no data rows | Agent |
| No images | Leave template 번호 cells blank | Don't add number columns | Agent |

## Source

1. Once per project/session call `docs_project_get` with source-root `.lore.json` contents as `marker`. Absent: call with `{}`, repeat with user's chosen `project` ID. Unresolved: show candidates and ask; for new registration or initial configuration use [settings](references/settings.md).
2. For source targets read [analysis](references/analysis.md) before `docs_resolve_key`; reuse the same selector (never both). Else (overview, connection, common columns) skip `docs_resolve_key` and follow the routes below. Other calls use `project.id` as `project`.

## Pick the flow

- Overview/wiki home or dependency scan: [project](references/project.md).
- External boundary, connection doc or usage: [connections](references/connections.md); schema, code master or common columns: [imports](references/imports.md).
- Mappings: [links](references/links.md). Analysis or recheck: [contract](references/contract.md). Evidence: [ledger](references/ledger.md).
- Images: [captures](references/captures.md).
- Rebuild wiki/copies: `docs_export` for the project; resolve `schema_pending` via [imports](references/imports.md).

## New doc

First write: [write](references/write.md).

## Change work

Code work (`docs_history_add`), updates or answers: [change](references/change.md).

## Review loop

After saving: [review](references/review.md).

## Full-scope run

Project, modules, folder or list of units: [batch](references/batch.md).

## Terms

Use checklist `terms` throughout. For missing domain words prefer product Korean UI/docs, else plain Korean nouns for actual use. Before saving, batch `source=term` in `terms` via `docs_project_set`. Rename only on request; update affected docs as doc-only fixes.

## Report

Verify checks and review for saved docs and history for real work.
A copy in 대기 is pending, not a failed save; rebuild via export. For `pending/` give the filename and server command `lore pending retry <file>`.

```
결론: <됐다 / 일부 / 안 됐다>
대상: <project> · <type> · <module>/<key>
이력: #<hist_no> <what> | 없음(문서만 수정)
문서: v<version> · <완료 / 부분 / 미완 / 근거없음> · 확인 필요 <open_count>건
사본: <완료: 경로> | <대기: 사유>
확인 필요: <남은 결론마다 무엇을 어디서 확인하면 되는지 한 줄>
```
