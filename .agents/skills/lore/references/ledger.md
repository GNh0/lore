# Evidence ledger

One strict JSON ledger per version. LORE checks form; you check truth.

## Scope

1. Call `docs_ledger_get` with `scope_only: true`. Send `hashes` (path and SHA-256 of raw bytes, e.g. `Get-FileHash -Algorithm SHA256`) for every file read, including manifests. Send non-file bodies as `inputs` (routine name and definition); use read-only access, mark inaccessible definitions unknown.
2. Copy returned `scope`; repeat with complete list if reading expands. Never hash inputs yourself (normalized UTF-8, LF, line-end spaces/tabs stripped, final LF retained). Add unread scope to `not_read`.

## Findings

Give each claim a unique ID, one-sentence claim, [kind](contract.md#confirmed-or-candidate) and checklist section ID (views: `heading / title`). Verify marker↔finding per claim; guards compare sections and required rows, not sentence meaning.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| `row_evidence` | Finding per row: `row` = the row's cell under the column headed by the `row_evidence` name, without backticks or emphasis | First cell only for caption/heading-only matches | Guard |
| observed/inferred | Cite evidence; inferred needs `reason` (missing step) | Negative may omit evidence but cite search for credit | Guard |
| Negative | `negative: true`, `searched` naming whole scope | Not assumed absence | Guard + agent |
| unknown, needs_runtime or `also: "needs_runtime"` on observed/inferred | `open`: one sentence naming check, location and respondent/action | Else omit unless specifying a settling check for inference; any open counts | Guard + agent |
| Substitute for unmet section needs | `satisfies` only for negative or tool/human-backed findings | Never runtime alone | Guard |

## Evidence

Use doc-type `needs`/`optional_needs` or tool/runtime/human. `ref` = exact scope path/name or tool/respondent; `where` = function, branch or declaration, never line number. Optional short safe quote. Omit hash on new evidence; patches pin hashes where possible.

| Common type | Cite |
|---|---|
|entry / input / data_flow / output / error|registration / parser or schema / transform or mutation / return, emission or write / rejection and response|
|project_purpose / project_manifest / concept_source|declared user and purpose / runtime, reference or shared module / scoped construct|
|config_loader / module_map / build_definition|declaration and reader / registered code and path / build output or deployment task|
|call_site / source|operation, input or result / declaration, binding or shared use|
|library_snapshot|scanned manifest in scope; `where` e.g. `snapshot_id 3 / dependencies`|

## Status

Don't send status. With ledger, answered requires no open finding, in an optional section too; every need covered by settled `observed` findings; one such finding unless `requires_finding: false`. Negative counts as that observation with evidence and searched scope. Else partial if observed or inferred, unresolved otherwise. Inference alone neither meets needs nor blocks answered unless open.
All answered → 완료, all unresolved → 미완, mixed/partial → 부분, no ledger → 근거없음. Missing coverage (`ledger_status`, `section_issues`) can save; missing required ledger or malformed findings cannot. Never cut doubts or useful text for status.

## Columns

For columns and links use [mappings](links.md).

## Ledger patch

Send `ledger_patch` or `ledger`, never both.

1. Send all findings for each edited section in `sections`; omissions there delete. Refresh reread scope as [above](#scope); paths/names merge. Clear old gaps with `resolved_not_read`.
2. Columns merge by db/table/column, links by from/to; use `sections: []` for just these. To delete either send full ledger instead. Body alone: send neither.
3. On reuse strip `ledger.open` and finding `reusable`, never finding `open`.

## Reuse

1. Supply current hashes and inputs to `docs_ledger_get`. With `sections`, patch only: no columns/links returned.
2. When `reuse_checked`, keep `reusable: true` findings. For false reread file/input evidence; null hashes, absent evidence and missing inputs cannot establish reuse. Keep tool/runtime/human-only claims unless touched.

## Answers from people

For a settled answer switch to observed, remove open state and marker; cite human (ref 운영 담당자, where 2026-12-03 실행 시각 문의에 대한 답변) or runtime for run results. Add `satisfies` for each need of the section that the answer covers and no source can show (limits above). [Doc-only](change.md).

## Check and save

1. Run `docs_check` on final content with full resulting ledger when available. Content alone doesn't check stored ledger or patch. Fix every error until `ok`; heed warnings only for poor writing, never force tables, split related facts or rename numbers.
2. `docs_save` checks merged state; correct rejections and recheck. Keep version and body hash; ledger-only edits advance version only. On conflict reread latest body and ledger, reapply and recheck.

## Complete example

Generic component `PriceSync`, optional 개발 참고 omitted:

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

Sample hashes only. Expect `ok`; 개요 partial (one open), 제한 및 오류 partial (inferred only), others answered.
