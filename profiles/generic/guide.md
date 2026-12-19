# Generic profile

For unmatched stacks and shared docs. Product references: `references/analysis.md` (units, keys), `references/contract.md` (extraction), `references/ledger.md` (findings and evidence), `references/links.md` (members).

## Component and routine

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| 개요 | 1–2 sentences; endpoint method + path | Keep 입력/결과 headers, one input or result-condition pair per row; state absence explicitly | Agent |
| Inline unit | Caller 동작; shared state changes also in each user's 결과 | Split qualifying routines, including supplied non-file bodies | Agent |
| Multiple modes | `references/write.md`; 개요, 개발 참고, 변경 이력 once | Single template for view `none`; no image: `SKILL.md#always` | Agent |
| Checklist example | API (component), shared function (routine) + ledgers | Kind check: `references/write.md` | Agent |

Map `references/analysis.md#kinds` traces to 개요 (entry, audience), 입력 (accepted items), 동작 (processing; transaction scope for jobs/messages), 결과 (display, calls, writes, logs, acknowledgement, effects), 제한 및 오류 (including exit, stop/retry/discard).

## Overview and shared docs

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| `{name}` | Human title distinct from `{key}` | Display name = project ID: 프로젝트 개요 | Agent |
| 구성 | Split differing language/package/entry tables. See `references/settings.md` (concepts, customer), `references/project.md` (concept_source, optional sections, wiki columns) | 코드 규칙 = named values, not coding style | Agent |
| 외부 라이브러리 | Compare scan with `dependency_sources`; retain ranges. `go.mod`: last segment before major suffix | Inspect misses; uncertain versions (확인 필요) | Agent |
| 빌드·배포 | Separate build/deployment; cite search for absent deployment | Definitions out of scope: unconfirmed | Agent |
| `docs_checklist` for common-columns | `references/imports.md`; link `code_group` by ID after `docs_codes_put` | See `references/links.md` for bindings | Agent |
| Connection | `references/connections.md` for key, operations and 사용처 | Names only | Agent |
