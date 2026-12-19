# Evidence ledger

Write one strict JSON ledger per doc version. LORE checks form, not truth.

## Scope

1. Call `docs_ledger_get` with `scope_only: true`. Send `hashes` (path and SHA-256 of raw bytes, e.g. `Get-FileHash -Algorithm SHA256`) for every file read including manifests. Send non-file bodies as `inputs` with routine name and definition. Read DB definitions with a read-only tool. Mark inaccessible definitions unknown.
2. Copy returned `scope`. If reading expands, repeat with the complete list before building the ledger. Never hash inputs yourself. LORE hashes normalized UTF-8 with LF endings, trailing spaces and tabs stripped per line and final LF retained. Add unread scope to `not_read`.

## Findings

Give each finding a doc-unique `id`, one-sentence `claim`, [kind](contract.md#confirmed-or-candidate) and checklist section ID (`view heading / section title` in views). Match each uncertainty marker to a finding of the same kind and vice versa per section and row, including `also` markers. Guards do not judge sentence meaning.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| `row_evidence` | Give every row a finding. Set `row` to the cell under the named column without backticks or emphasis | Except use the first cell if only caption or heading matches | Guard |
| observed or inferred | Cite evidence. For inference name the unresolved step in `reason` | Except negative findings may omit evidence | Guard |
| Negative | Set `negative: true` and name the whole search scope in `searched`. Cite that scope as evidence for observation credit | No assumed absence | Guard + agent |
| unknown or needs_runtime | Write `open` as one sentence naming the check, location and who or what can answer | — | Guard + agent |
| observed or inferred still needing a run | Add `also: "needs_runtime"` and describe the required run in `open` | — | Guard + agent |
| Other findings | Omit `open` on settled findings. Any `open` counts toward `open_count` | Except inference may specify one settling check in `open` | Agent |
| Unmet section needs covered indirectly | List covered `needs` names in `satisfies` only for negative findings or findings backed by tool or human evidence | Never for runtime evidence alone | Guard |

## Evidence

Use doc-type `needs` or `optional_needs`, or `tool`, `runtime` or `human`. Set `ref` to the exact scope path or input name, tool name or respondent as applicable. Give function, branch or declaration in `where`, never line numbers. Optionally add a short safe `quote`. Omit `hash` on new evidence. Patches pin hashes where possible.

| Common evidence | What to cite by type |
|---|---|
|Unit|entry: registration. input: parser or schema. data_flow: transform or mutation. output: return, emission or write. error: rejection and response|
|Project|project_purpose: declared user and purpose. project_manifest: runtime, reference or shared module. concept_source: scoped construct|
|Setup|config_loader: declaration and reader. module_map: registered code and path. build_definition: build output or deployment task|
|Calls|call_site: operation, input or result. source: declaration, binding or shared use|
|library_snapshot|Cite one manifest read by `docs_libs_put` in `scope.files`. Put snapshot ID then declaration in `where`, e.g. `snapshot_id 3 / dependencies`|

## Status

Never submit section or doc status. With a ledger, `answered` requires no open finding even in optional sections, every need covered by settled observed findings and one such observation unless `requires_finding: false` waives that last requirement. Otherwise a section with observed or inferred findings is `partial`, and any other is `unresolved`. Inference alone neither meets needs nor blocks answered unless open.
Report 완료 for all answered, 미완 for all unresolved, 부분 otherwise and 근거없음 without a ledger. On check read each `sections[].status` and the `ledger_status` warning in `rules`, which lists the sections not yet answered. On save read `completeness` and `section_issues`. `docs_list` filters by the same value as `status`. Missing coverage permits saving, but malformed findings or a missing required ledger do not. Never cut markers, findings or useful text for status.

## Columns

For columns and links use [mappings](links.md).

## Ledger patch

Send `ledger_patch` or `ledger`, never both.

1. List edited ledger sections in `sections` and send all findings for each listed section. Omissions there delete stored findings. Refresh [scope](#scope) for reread files and inputs, merged by path and name respectively. In patch scope list resolved `not_read` entries in `resolved_not_read`.
2. Replace columns by matching db, table and column, and links by matching `from` and `to`. Use `sections: []` for just columns or links. To delete a column or link send the full ledger without it. For body-only saves send neither.
3. Before resending the `docs_ledger_get` ledger strip `ledger.open` and each finding's `reusable`, never a finding's `open`.

## Reuse

1. Supply current hashes and inputs to `docs_ledger_get`. Use `sections` for selected IDs only. Use a [patch](#ledger-patch) for changes based on a subset because columns and links are absent.
2. When `reuse_checked` is true keep `reusable: true` findings without rereading. For `reusable: false` reread the cited locations of file or input evidence. Null hashes, absent evidence and missing inputs cannot establish reuse. Keep claims backed only by tool, runtime or human evidence unless affected.

## Answers from people

For a settled user answer switch to observed and remove `open`, any `also` and the body marker. Cite `human` with respondent in `ref` and date and question in `where`. For reported run results use `runtime` instead. Add `satisfies` for each need the answer covers that source cannot show, subject to [eligibility](#findings). [Update only the doc](change.md) with a patch for that section.

## Check and save

1. Start `docs_check` with `project`, `type`, `key`, the applicable `module` and any `captures`. For a new doc send full `content` and `ledger`. For a stored doc send `edits` and [`ledger_patch`](#ledger-patch) as needed against the stored version instead of resending `content`, and treat a different `version` from your read as a conflict. Resend full `content` for a stored doc only when most of the body changes. Keep the same target throughout. If the server reports an unknown or expired `draft`, restart with the latest full inputs.
2. Read `rules`: it lists only what did not pass. Fix errors and mapping warnings (`table_label`, `column_label`) and recheck. Require `ok: true`. Treat style warnings as advice. Never force tables, split related facts or rename numbers to clear warnings.
3. Recheck with the latest `draft` instead of `content`. Send body changes as ordered `edits: [{ old, new }]`. Each `old` must match exactly once after earlier edits. For ledger changes send [`ledger_patch`](#ledger-patch) or the full `ledger` for a replacement. Resend `captures` only when they change.
4. Call `docs_save` with the latest `draft` instead of the body and ledger. Correct merged-state rejections, recheck and retry. Keep the saved version and body hash. Ledger-only edits advance only the version. On conflict reread the latest body and ledger, reapply and restart.

## Complete example

This example uses generic component `PriceSync` and omits optional 개발 참고:

```md
# PriceSync 단가 동기화

## 개요

예약 작업이 `PriceSync.run`을 호출해 공급사 파일로 단가를 갱신합니다.
실행 시각은 배포 서버 예약 설정에서 정합니다 (확인 필요).

## 입력

단가 파일 하나를 받습니다.

| 항목 | 이름 | 형식 | 필수 | 설명 |
|---|---|---|---|---|
| 경로 | `--file` | CSV | 예 | 공급사 단가 파일 |

## 동작

행마다 상품 코드로 단가를 찾아 `Apply`로 단가와 적용일을 바꿉니다.

- 코드가 없으면 건너뜁니다.
- 이전 단가는 보관하지 않습니다.
- 행별 커밋으로 앞선 변경은 남습니다.

데이터: 상품 단가 `PRICE`

## 결과

갱신 건수를 기록합니다.

| 결과 | 조건 | 내용 |
|---|---|---|
| 갱신 | 코드 있음 | 새 단가와 적용일 |
| 종료 코드 0 | 파일 끝 | 건수 로그 |

## 제한 및 오류

파일을 열기 전에는 변경이 없습니다.

| 상황 | 결과 | 조치 |
|---|---|---|
| 파일 없음 | 변경 없이 종료합니다 (추정). | 공급사 전송을 확인합니다. |

## 변경 이력

최초 작성: 2026-12-01, 근거: 소스와 제공 자료
```

```json
{ "scope": {
    "files": [{"path":"sync.py","hash":"51551fae9f637f955cfffd2cbaaadbd0889a39674c65e2b76cba53cf3e2bc888"}],
    "inputs": [{"name":"Apply","hash":"8931642eca5cf0dddb45041427e4719fbc676399943de49969bc72032b32999f"}],
    "not_read": ["배포 서버 예약 설정"] },
  "findings": [
    {"id":"1","section":"개요","kind":"observed","claim":"예약 작업이 PriceSync.run을 호출한다.",
     "evidence":[{"type":"entry","ref":"sync.py","where":"run"}]},
    {"id":"2","section":"개요","kind":"unknown","claim":"실행 시각 미상.","open":"배포 서버 예약 설정에서 시각 확인."},
    {"id":"3","section":"입력","kind":"observed","claim":"--file로 경로를 받는다.",
     "evidence":[{"type":"input","ref":"sync.py","where":"main 인자"}]},
    {"id":"4","section":"동작","kind":"observed","claim":"코드별 단가와 적용일을 갱신한다.",
     "evidence":[{"type":"data_flow","ref":"Apply","where":"UPDATE","quote":"SET COST = @cost"}]},
    {"id":"5","section":"동작","kind":"observed","claim":"이전 단가 미보관.","negative":true,"searched":"sync.py와 Apply 전체",
     "evidence":[{"type":"data_flow","ref":"Apply","where":"본문 전체"}]},
    {"id":"6","section":"동작","kind":"observed","claim":"코드가 있는 행마다 커밋한다.",
     "evidence":[{"type":"data_flow","ref":"sync.py","where":"run / commit"}]},
    {"id":"7","section":"결과","kind":"observed","claim":"건수 기록 후 0으로 끝난다.",
     "evidence":[{"type":"output","ref":"sync.py","where":"run 종료"}]},
    {"id":"8","section":"제한 및 오류","row":"파일 없음","kind":"inferred","claim":"변경 없이 종료한다.",
     "evidence":[{"type":"error","ref":"sync.py","where":"run 경로 검사"}],
     "reason":"즉시 반환하나 호출자 재시도는 미확인."}],
  "columns": [
    {"table":"PRICE","column":"*","label":"상품 단가","evidence":[{"type":"data_flow","ref":"Apply","where":"UPDATE"}]},
    {"table":"PRICE","column":"CODE","label":"상품 코드","evidence":[{"type":"data_flow","ref":"Apply","where":"조건"}]},
    {"table":"PRICE","column":"COST","label":"단가","evidence":[{"type":"data_flow","ref":"Apply","where":"SET"}]},
    {"table":"PRICE","column":"STAMP","label":"적용일","evidence":[{"type":"data_flow","ref":"Apply","where":"SET"}]}],
  "links": [
    {"from":{"kind":"param","name":"Apply.@cost"},"to":{"kind":"column","name":"PRICE.COST"},
     "evidence":[{"type":"data_flow","ref":"Apply","where":"SET"}]},
    {"from":{"kind":"param","name":"Apply"},"to":{"kind":"column","name":"PRICE.STAMP"},"via":"현재 시각",
     "evidence":[{"type":"data_flow","ref":"Apply","where":"SET"}]}]
}
```

Replace sample hashes with [scope](#scope) hashes. Expect `ok` with 개요 partial (one open), 제한 및 오류 partial (inferred only) and other sections answered.
