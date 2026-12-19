# WinForms ERP profile

1. WinForms screen: `docs_resolve_key` on `{key}.Designer.cs`. Trace wiring and bindings through handlers (check base forms and partials), actual mode, routine branch and columns. Writes may vary by mode.
2. Use product `references/analysis.md` for units (actual doc-unit callers, not just documented screens) and modules. Verify `{key}.sql` defines the called routine before resolving. Use exact routine name; supplied bodies: `references/ledger.md#scope`.
3. Trace RAISERROR, THROW and catches to display; check caller transaction before claiming rollback.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Screen | Single template for one view. Even without images keep 주의 사항 and 데이터: before `### 화면 구성` under 개요 | Images: `references/captures.md`; without: `SKILL.md#always` | Agent |
| Tabs | `references/write.md`; varying toolbar actions: column per view (strip final ` 탭`) | No shortcuts in names | Agent |
| Tables | Use one sentence per cell; 필수: 예 only with matching blocking row | No blocking rows: keep 제한 및 오류 and table headers with negative evidence | Agent |
| Popup | Trace passed values and returned fields. Opening action/dialog → 기능; 목록 입력 = 팝업; selection/cancellation → 입력 규칙 | Cite handler or binding, no popup type | Agent |

| Contract | Screen | Routine |
|---|---|---|
| 개요 | Start and ID | Caller and exact name |
| Inputs and processing | 목록/입력 항목, 입력 규칙, 조회 조건; events in 기능 | 분기 by parameter |
| Reads | 조회 조건, 조회 제외 조건 | 분기 + 데이터: targets |
| Writes | 저장 항목; transaction in 개발 참고 | 쓰기 대상 incl. commit/rollback |
| Results | 목록, 데이터 흐름 | 분기 or 쓰기 대상 |
| 상황 rows | 제한 및 오류 | 검사와 오류 |
| Calls/settings | 개발 참고 | Relevant branch |

## Evidence and links

Product references: `references/ledger.md` (common types, markers, rows), `references/imports.md` (shared columns/codes), `references/connections.md`.

| Type | Cite |
|---|---|
| designer / handler / data_binding | Control, column or wiring / wired action / control or grid mapping |
| routine_body / write_target | Branch, parameter use or result / write and target table or column |
| client_check / server_error | Screen check / routine rejection, each with message |
| common_code / config / resource | Shared or inherited behavior / setting name / resource declaration |

Follow `references/links.md`. Label read/written columns with evidence. Split carriers (`items/qty`); WHERE filters aren't writes.

```json
{
  "links": [
    { "from": { "kind": "field", "name": "주문 번호", "control": "txtOrderNo" }, "to": { "kind": "param", "name": "usp_ORDER_SAVE.@ORDER_NO" },
      "evidence": [{ "type": "call_site", "ref": "Orders/OrderForm.cs", "where": "Save_Click / parameter binding" }] },
    { "from": { "kind": "param", "name": "usp_ORDER_SAVE.@ORDER_NO" }, "to": { "kind": "column", "name": "ORDER_HEAD.ORDER_NO" },
      "evidence": [{ "type": "write_target", "ref": "usp_ORDER_SAVE", "where": "SAVE / INSERT" }] },
    { "from": { "kind": "field", "name": "주문 상태", "control": "cboStatus" }, "to": { "kind": "code_group", "name": "ORDER_STATUS" },
      "evidence": [{ "type": "handler", "ref": "Orders/OrderForm.cs", "where": "Form_Load / code binding" }] },
    { "from": { "kind": "field", "name": "승인 요청", "control": "btnApprove" }, "to": { "kind": "operation", "name": "api/approval#승인 요청 보내기" },
      "evidence": [{ "type": "call_site", "ref": "Orders/OrderForm.cs", "where": "Approve_Click / approval request" }] }
  ]
}
```
