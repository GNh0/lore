# Evidence ledger

The ledger is one JSON object per doc version: `{scope, findings, columns?, links?}`. Read this when you build a ledger ([New doc](../SKILL.md#new-doc) step 5) or a `ledger_patch` ([Change work](../SKILL.md#change-work) step 8).
LORE checks the form of the ledger, never whether the evidence is true. Unknown fields are rejected.

## scope

| Field | Content |
|---|---|
| `files: [{path, hash}]` | Project-relative path with forward slashes. `hash` is the SHA-256 of the raw file bytes. |
| `inputs: [{name, hash}]` | Text that is not a project file, such as a routine body. `name` is the routine name. `hash` is the SHA-256 of the normalized text. |
| `not_read: [text]` | Scope you did not read. |
| `resolved_not_read: [text]` | `ledger_patch` only. Entries to remove from the stored `not_read`. |

Copy `scope` from the `docs_ledger_get` reply with `scope_only: true`: it repeats the file hashes you sent and adds the input hashes. Never hash an input yourself.
Input normalization: CRLF and lone CR become LF, trailing spaces and tabs on each line are removed, a final LF is kept, and the UTF-8 bytes are hashed.

## findings

| Field | Required | Content |
|---|---|---|
| `id` | yes | Unique within the doc. |
| `section` | yes | A section `id` from `docs_checklist`. Inside a view it is `<view heading> / <section title>`: a call with `view_names` returns each `id` in that form. |
| `row` | for a table named by `row_evidence` | The first cell of the table row, without backticks: LORE drops backticks from the cell before it compares. Every row of that table needs a finding. |
| `claim` | yes | What the finding states, in one sentence. |
| `kind` | yes | `observed`, `inferred`, `unknown` or `needs_runtime`. |
| `also` | no | `needs_runtime` only: a claim that is observed or inferred and still needs a run. |
| `evidence` | `observed`, `inferred` | One or more items. A `negative` finding may have none. |
| `reason` | `inferred` | Why the evidence does not settle the claim. |
| `open` | `unknown`, `needs_runtime`, `also` | One sentence: what to check, where, and who or what can answer it. A finding with `open` counts as open: leave it out of a settled finding. An `inferred` finding needs none. Add `open` to it only to name one check that would settle the claim: the finding then counts as open. |
| `negative`, `searched` | "none" findings | `negative: true` and one string naming the scope searched. Cite that scope as evidence: a negative finding without evidence does not make its section `answered`. |
| `satisfies` | no | `needs` names of this section that the finding covers without evidence of that type. Allowed only on a `negative` finding or one with `tool` or `human` evidence. |

The body and the ledger must agree per section and per `row`: a marker needs a finding of that kind, and a finding of that kind needs its marker.

## evidence

| Field | Content |
|---|---|
| `type` | A name from `needs` or `optional_needs` of this doc type, or `tool`, `runtime`, `human`. |
| `ref` | The file `path` or input `name` exactly as in `scope`. For `tool` the tool name, for `human` who answered. |
| `where` | Function, branch or declaration. No line numbers. |
| `quote` | Optional short quote. The secret guard scans it. |
| `hash` | Leave it out. LORE pins it when a patch is saved. `null` marks evidence that is never reusable. |

For `library_snapshot` evidence, `ref` is one manifest that `docs_libs_put` read, listed in `scope.files`, and `where` is `snapshot_id <id>` followed by the declaration: `snapshot_id 3 / dependencies`.

## Status

LORE computes each section's status from its findings. Send no status of your own.

- `answered`: no open finding, every `needs` type is covered by settled `observed` findings, and one such finding exists. A negative finding counts when it has evidence and `searched`. A section with `requires_finding: false` and empty `needs` is answered without findings.
- `partial`: an `observed` or `inferred` finding exists and the section is not answered.
- `unresolved`: neither.
- Doc status: `완료` when all sections are answered, `미완` when all are unresolved, `부분` otherwise, `근거없음` without a ledger.

Missing evidence never blocks a save. `docs_check` lists it under `ledger_status` and `docs_save` under `section_issues`.
An open finding keeps its section `partial`, in an optional section too. An `inferred` finding never covers a `needs` type: a section whose needs only inferred findings cover stays `partial`, and an inferred finding next to enough observed ones leaves it `answered`, with the body marker carrying the doubt. Never drop a marker, a finding or a useful sentence to raise a status.

## columns

Each entry is `{db?, table, column, label, values?, evidence}`.

1. Add one entry per table the component reads or writes: `column: "*"`, `label` set to a short description of what the table stores, no `values`. Describe the table, not this component's use of it: a table that keeps several lists apart by a key column (a shared code table, a settings table) gets the description of the whole table, never the one list this component reads.
2. Add one entry per column the component writes or filters by. System columns count: read the assigned value to name them (`CREATED_AT = <current time>` → 등록일시).
3. Use the caption a person sees as `label` when the column feeds a captioned field. When the column's meaning depends on another column of the row (the name column of a shared code table), write that general meaning instead of the caption of the one kind this component shows.
4. Fill `values: [{value, meaning, kind}]` for each code value the component writes or filters by, and for no other. `meaning` says what this unit does with the value. Use the name in the code master or the project's **코드 규칙** when it says that; when the unit sets the value for another reason (the master says `보류`, the unit sets it when stock runs short), write that reason. Both are `kind: "observed"`. Without a name, infer a short meaning from the code that writes the fixed value and set `kind: "inferred"`. Every value needs `kind`.
5. Set `db` to the database that holds the table when the project has more than one, imported or not.
6. Keep lookup evidence in the ledger only. Record aggregates, never data rows.
7. Record only database tables here. For state kept in a file or in browser storage, such as a JSON file or a `localStorage` key, write findings in the section that describes it, and add no `columns` entry and no `column` link.

## links

`links: [{from, to, via?, evidence}]` records what connects to what: field, routine input or output member, stored column, code group, connection operation. Field rules and examples: [links](links.md).

## ledger_patch

`ledger_patch: {sections, scope?, findings?, columns?, links?}` updates the stored ledger. Send `ledger` or `ledger_patch`, never both.

1. List in `sections` each section you edited. Send all findings of each listed section: stored findings of a listed section that you leave out are deleted.
2. Send in `scope` the files and inputs you re-read, with new hashes from `scope_only`. Entries merge by `path` or `name`.
3. `columns` replaces entries with the same `db`, `table` and `column`. `links` replaces entries with the same `from` and `to`. Send `sections: []` when the patch holds only columns or links.
4. To delete a column or a link, send the full `ledger` without it.
5. The `docs_ledger_get` reply holds the ledger under `ledger`. Before sending it back, remove `reusable` from each finding and the top-level `open`.
6. A save that changes only the ledger raises `version` and keeps `hash`. Use `version` to tell that it was stored.

## Reuse

`docs_ledger_get({..., hashes, inputs})` returns `reuse_checked: true` and `reusable` per finding. Add `sections: [ids]` to read only those sections; that reply leaves out `columns` and `links`, so send changes based on it as `ledger_patch`, never as a full `ledger`.

- `reusable: true`: every evidence `ref` is in `scope` and its hash equals the file or input you sent. Keep the finding without re-reading.
- `reusable: false` with file or input evidence: the source changed or was not sent. Re-read that place.
- `reusable: false` with only `tool`, `runtime` or `human` evidence: LORE cannot judge it. Keep it unless the change touches that claim.

## Answers from people

When the user answers a `(확인 필요)` or `(실행 확인 필요)`:

1. Rewrite the finding as `kind: "observed"` with `evidence: [{type: "human", ref: <who answered>, where: <date and the question asked>}]`. Remove `open`. Use `type: "runtime"` when the user reports a run result.
2. Add `satisfies` when the answer covers a `needs` type that no source can show.
3. Remove the marker from the body sentence.
4. Save with `base_hash` and a `ledger_patch` for that section. Send no `history_id`.

```json
{ "id": "F2", "section": "개요", "claim": "매일 02:00에 실행한다.", "kind": "observed",
  "evidence": [{ "type": "human", "ref": "운영 담당자", "where": "2026-12-03 실행 시각 문의에 대한 답변" }] }
```

## Complete example

Body (`generic` profile, type `component`, key `PriceSync`). It leaves out the optional **개발 참고** section:

```md
# PriceSync 단가 동기화

## 개요

매일 새벽 공급사 단가 파일을 읽어 상품 단가를 갱신합니다.

- 예약 작업이 `PriceSync.run`을 호출합니다.
- 실행 시각은 배포 서버의 예약 설정에서 정합니다 (확인 필요).

## 입력

공급사가 보낸 단가 파일 한 개를 받습니다.

| 항목 | 이름 | 형식 | 필수 | 설명 |
| --- | --- | --- | --- | --- |
| 단가 파일 경로 | `--file` | 쉼표로 구분한 텍스트 파일 | 예 | 공급사가 보낸 파일입니다. |

## 동작

단가 파일의 행마다 상품 코드로 단가를 찾아 새 단가와 적용일을 기록합니다.

- 상품 코드가 없는 행은 건너뜁니다.
- 바꾸기 전 단가는 따로 보관하지 않습니다.
- 행마다 따로 커밋하므로 중간에 멈춰도 앞 행의 갱신은 남습니다.

데이터: 상품 단가 `ITEM_PRICE`

## 결과

갱신한 행 수를 로그에 남기고 종료 코드 0으로 끝납니다.

| 결과 | 조건 | 내용 |
| --- | --- | --- |
| 단가 갱신 | 상품 코드가 있는 행 | 새 단가와 적용일을 기록합니다. |
| 종료 코드 0 | 파일을 끝까지 읽음 | 갱신한 행 수를 로그에 남깁니다. |

## 제한 및 오류

단가 파일을 읽지 못하면 단가를 바꾸지 않습니다.

| 상황 | 결과 | 조치 |
| --- | --- | --- |
| 단가 파일이 없음 | 아무것도 바꾸지 않고 끝납니다 (추정). | 공급사의 파일 전송 여부를 확인합니다. |

## 변경 이력

최초 작성: 2026-12-01, 근거: 소스와 제공 자료
```

Ledger for that body:

```json
{
  "scope": {
    "files": [{ "path": "batch/PriceSync.py", "hash": "51551fae9f637f955cfffd2cbaaadbd0889a39674c65e2b76cba53cf3e2bc888" }],
    "inputs": [{ "name": "ITEM_PRICE_APPLY", "hash": "8931642eca5cf0dddb45041427e4719fbc676399943de49969bc72032b32999f" }],
    "not_read": ["배포 서버의 예약 설정"]
  },
  "findings": [
    { "id": "F1", "section": "개요", "claim": "예약 작업이 PriceSync.run을 호출해 단가 파일을 읽는다.", "kind": "observed",
      "evidence": [{ "type": "entry", "ref": "batch/PriceSync.py", "where": "run / 파일 열기" }] },
    { "id": "F2", "section": "개요", "claim": "실행 시각은 소스에 없다.", "kind": "unknown", "evidence": [],
      "open": "배포 서버의 예약 설정에서 PriceSync 실행 시각을 확인한다." },
    { "id": "F3", "section": "입력", "claim": "단가 파일 경로를 --file 옵션으로 받는다.", "kind": "observed",
      "evidence": [{ "type": "input", "ref": "batch/PriceSync.py", "where": "main / 인자 선언" }] },
    { "id": "F4", "section": "동작", "claim": "행마다 상품 코드로 단가를 찾아 새 단가와 적용일을 기록한다.", "kind": "observed",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기", "quote": "SET UNIT_PRICE = @UNIT_PRICE" }] },
    { "id": "F5", "section": "동작", "claim": "바꾸기 전 단가를 보관하는 처리는 없다.", "kind": "observed", "negative": true,
      "searched": "batch/PriceSync.py 전체와 ITEM_PRICE_APPLY 본문",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "본문 전체" }] },
    { "id": "F8", "section": "동작", "claim": "행마다 프로시저를 호출한 뒤 커밋한다.", "kind": "observed",
      "evidence": [{ "type": "data_flow", "ref": "batch/PriceSync.py", "where": "run / 행 반복의 commit" }] },
    { "id": "F6", "section": "결과", "claim": "갱신한 행 수를 로그에 남기고 종료 코드 0으로 끝난다.", "kind": "observed",
      "evidence": [{ "type": "output", "ref": "batch/PriceSync.py", "where": "run / 종료" }] },
    { "id": "F7", "section": "제한 및 오류", "row": "단가 파일이 없음", "claim": "파일이 없으면 변경 없이 끝난다.", "kind": "inferred",
      "evidence": [{ "type": "error", "ref": "batch/PriceSync.py", "where": "run / 파일 존재 검사" }],
      "reason": "검사 뒤 바로 반환하지만 호출하는 쪽의 재시도는 읽지 못했다." }
  ],
  "columns": [
    { "table": "ITEM_PRICE", "column": "*", "label": "상품 단가",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기" }] },
    { "table": "ITEM_PRICE", "column": "ITEM_CODE", "label": "상품 코드",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기 / 조건" }] },
    { "table": "ITEM_PRICE", "column": "UNIT_PRICE", "label": "단가",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기 / SET" }] },
    { "table": "ITEM_PRICE", "column": "APPLIED_AT", "label": "적용일",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기 / SET" }] }
  ],
  "links": [
    { "from": { "kind": "param", "name": "ITEM_PRICE_APPLY.@UNIT_PRICE" }, "to": { "kind": "column", "name": "ITEM_PRICE.UNIT_PRICE" },
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기" }] },
    { "from": { "kind": "param", "name": "ITEM_PRICE_APPLY" }, "to": { "kind": "column", "name": "ITEM_PRICE.APPLIED_AT" }, "via": "현재 시각",
      "evidence": [{ "type": "data_flow", "ref": "ITEM_PRICE_APPLY", "where": "UPDATE 분기" }] }
  ]
}
```

`docs_check` returns `ok: true` for this pair. **개요** is `partial` with one open finding, **제한 및 오류** is `partial` because its only finding is inferred, so its `error` need is not covered, and the other sections are `answered`. The hashes are sample values: use the ones `scope_only` returns.
