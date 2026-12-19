# WinForms ERP profile

Read this guide for WinForms ERP screens and routines.

1. Resolve a screen from `{key}.Designer.cs` with `docs_resolve_key`. Trace event wiring and bindings through handlers. If an override, handler or binding is missing, inspect the base form and other partial declarations.
2. Follow the actual mode parameter to the matching routine branch and the tables and columns read or written. Never assume identical writes across modes. Trace `RAISERROR`, `THROW` and catches to the visible message. Check the caller's transaction before claiming rollback.
3. In `references/analysis.md` use Doc units for routine eligibility and Key and member notation for modules with or without source paths. Verify `{key}.sql` defines the called routine before resolving it. Use the exact called name as the routine key.
4. Follow `references/ledger.md` (Scope) to submit supplied bodies as named inputs and copy the returned scope. Match the `routine_body` evidence `ref` to the supplied input name.

| Case | Do | Not / exception |
|---|---|---|
| Screen | Use the single template for one view. Keep 주의 사항 and `데이터:` before `### 화면 구성` under 개요 even without an image. | — |
| Tabs | Follow `references/write.md` for tab names and shared toolbar requests. When a shared action varies by view, give the toolbar one column per view name without the final ` 탭`. | No shortcuts in toolbar names. |
| Images | Follow `references/captures.md` (Numbered tables) for circled numbers, combined regions and first-view toolbar placement. Without an image follow `SKILL.md` (Always). | — |
| Tables | Use one sentence per cell. Keep 제한 및 오류 and its table header even without blocking rows. | No 필수: 예 without a matching blocking row. |
| Popups | Trace the wired handler to the dialog, passed values and fields filled after selection. List the opening action and dialog in 기능. Put 팝업 in the affected field's 입력 cell in 목록. Describe selection and cancellation in 입력 규칙. Cite the handler or binding. | No separate popup evidence type. |

Use `references/contract.md` (Contract items) for extraction and `references/ledger.md` (Findings) for markers in affected sections and exact 상황 row matches.

| Contract | Screen | Routine |
|---|---|---|
| Start, purpose and ID | 개요 | 개요 with caller and exact name |
| Inputs, defaults, named values and conditions | 목록 or 입력 항목, 입력 규칙 and 조회 조건 | 분기 with each named parameter and applicable branch |
| Events, calculations, assignments and loops | 기능 and 입력 규칙 | 분기 |
| Reads, filters, order, limits and exclusions | 조회 조건 and 조회 제외 조건 | 분기 with read targets on the 데이터: line |
| Writes and value origins | 저장 항목 with transaction scope in 개발 참고 | 쓰기 대상 including applicable commits and rollback |
| Returns and display | 목록 and 데이터 흐름 | 분기 or 쓰기 대상 for written records |
| Error conditions, messages and recovery | 제한 및 오류 | 검사와 오류 |
| Calls and setting names | 개발 참고 | Applicable branch in 분기 |

## Evidence and links

Use `references/ledger.md` (Evidence) for common types, `references/imports.md` for common columns and code groups, and `references/connections.md` for external operations and users.

| Type | What to cite |
|---|---|
| `designer` | Form control, column or event wiring declaration |
| `handler` | Wired handler or view action body |
| `data_binding` | Mapping from control or grid field to source |
| `routine_body` | Called branch, parameter use or result |
| `client_check` | Screen validation and message |
| `server_error` | Routine rejection condition and message |
| `write_target` | Write operation and target table or column |
| `common_code` | Shared or inherited behavior the screen uses |
| `config`, `resource` | Optional setting name and resource declaration respectively |

Label each read or written column with evidence in `ledger.columns`. Use Designer captions and bindings for `field` nodes. Follow `references/links.md` for write and display directions, nested members, filters and evidence per hop.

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
