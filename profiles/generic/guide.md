# Generic profile

Read this guide for unmatched stacks or shared `columns` and `connection` docs. For common citations use the type table in `references/ledger.md` (Evidence).

## Component and routine

1. In `references/analysis.md` use Kinds for entry traces, Doc units for external entries, public methods and routine eligibility (including a single caller with a supplied non-file body), and Key and member notation for source keys.
2. Describe internal calls that do not qualify for separate docs under the caller's 동작. Describe shared state and changes in 동작 and 결과 of each component using the state.
3. Follow `references/contract.md` (Contract items) for extraction and row layout. Keep 개요 to one or two sentences. State when a section has no applicable entries.
4. Use `references/contract.md` (Confirmed or candidate) for missing evidence and verified absence, and `references/ledger.md` (Findings) for findings and exact 상황 row matches. Use `references/links.md` (Links) for routine members such as `saveLines.rows/qty`.
5. For distinct visible modes or panels of a `component`, follow `references/analysis.md` (Doc units) to decide view boundaries and `references/write.md` for checklist requests. Keep 개요, 개발 참고 and 변경 이력 outside views. Use the single template without separate views or when `view` is `none`. For missing images follow `SKILL.md` (Always).
6. Follow `references/write.md` to request the checklist example and ledger. Use the example only for a matching kind: API endpoint for `component`, shared library function for `routine`. Otherwise use the template alone.

| Kind | 개요 | 입력 | 동작 | 결과 | 제한 및 오류 |
|---|---|---|---|---|---|
| Web view | Route and audience | Form and query fields | Events and state changes | Display and requests | Validation message |
| API endpoint | Method, path and caller | Request fields | Processing steps | Response and writes | Error response |
| CLI command | Command name | Arguments, options and environment variables | Execution order | Output, exit status and files | Error text and exit status |
| Background job | Schedule or host registration | Parameters and target selection | Per-item work and transaction scope | Written records and logs | Stop and retry conditions |
| Event consumer | Queue, topic or channel subscription | Message fields | Per-message work and transaction scope | Writes, republished events and acknowledgement | Retry or discard conditions |
| Library call | Public entry and callers | Arguments | Processing rules | Returns and side effects | Exceptions |
| App view | Opening action | Accepted items | Events | Display and writes | Error messages |

## Overview and shared docs

1. Replace `{name}` with a readable title distinct from `{key}`. For an overview whose display name repeats the project ID, use 프로젝트 개요.
2. Follow `references/settings.md` for customer eligibility and concept values. In 구성, split concept tables by language, package or entry point when constructs differ. Use `references/project.md` for row labels, omissions, `concept_source` and the wiki 문서 column.
3. Include 공통 구성요소, 설정 방식 and 코드 규칙 only when applicable. Use 코드 규칙 for named values such as states and error codes, not coding style.
4. In 외부 라이브러리 compare the scan with declared dependencies in matched manifests. Keep declared version ranges. Check missed declarations in the manifest and mark uncertain versions (확인 필요). For `go.mod`, read the last module segment before any major-version suffix.
5. In 빌드·배포 separate build and deployment definitions. If checking all relevant definitions finds no deployment setup, record a negative finding with the searched scope. Leave deployment unconfirmed if required files lie outside the search.
6. Use `references/imports.md` for `docs_checklist` on common-columns and for code master import. Follow `references/links.md` (Links) to bind fields or columns to `code_group` by ID after `docs_codes_put`.
7. Follow `references/connections.md` for connection keys, safe setting names, operations and 사용처.
