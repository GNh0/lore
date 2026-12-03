# WinForms ERP profile

Read this guide to trace a WinForms ERP screen or routine and place its findings in the matching doc sections.

1. Resolve a screen from its `{key}.Designer.cs` file with `docs_resolve_key({cwd, file})`.
2. Trace the Designer's event wiring and field bindings through the handler to the routine branch, then to the tables and columns it reads or writes.
3. Use the single-screen template for one view.
4. Keep `### 화면 구성` under **개요** even without an image. Put the **주의 사항** block and the `데이터:` line before it.
5. For tabs, call `docs_checklist({project, type: "screen", key, module, view_names})`.
6. Add `common_toolbar: true` for a shared toolbar and keep it in the first view only.
7. If a shared action varies by view, give the toolbar a column for every view name without ` 탭`.
8. With a capture, use circled numbers in the `번호 | 이름 | 하는 일 | 관련` tables and combine related regions such as `⑫ ⑬` in one cell. Without a capture, follow rule 4 of the LORE skill's `references/captures.md`.
9. Keep shortcuts out of toolbar names.
10. Use one sentence per cell.
11. Use **필수: 예** only for a field with a matching blocking row.
12. Keep **제한 및 오류** and its table header even with no blocking rows.
13. Match each populated **상황** cell to its exact ledger `row`.

## Routine docs and links

1. Resolve a source file named `{key}.sql` with `docs_resolve_key({cwd, file})` only after checking that it defines the matching routine.
2. Use `type: "routine"` and the exact called routine name as `key` for `docs_checklist({project, type, key, module})`.
3. Use the resolved module for a file-backed routine or `"_"` for a routine without a source path.
4. For a supplied routine body, call `docs_ledger_get({project, type, key, module, scope_only: true, inputs: [{name: key, content: body}]})`.
5. Copy the returned `scope` and use the same input name as the routine evidence `ref`.
6. In `ledger.links`, connect the Designer caption and binding (`field`) to the routine's `param` or `result`, then to its `column`.
7. Use names such as `usp_SHIP_REQUEST_SAVE.@REQUEST_DATE` and `tbl_ShipRequest.REQUEST_DATE`.
8. Add a nonempty `evidence` array to each link at the location that establishes that hop.
9. Use `ledger.columns` for each read or written column's label and supporting evidence.
10. Use `profiles/generic/guide.md` for common columns, code groups, and external connections.

### WinForms link examples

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

### Popups

1. Follow the wired handler to the dialog call. Check which values the caller passes and which fields it fills after selection.
2. List the opening action and dialog under **기능**. Use `팝업` in the affected field's **입력** cell under **목록**.
3. Record selection and cancellation behavior under **입력 규칙**. Cite the handler or field binding instead of a separate popup evidence type.

## Contract and sections

| Contract item | Screen section | Routine section |
| --- | --- | --- |
| Start, purpose and identifier | **개요**, with **주의 사항** and **화면 구성** | **개요**, with the caller and exact routine name |
| Inputs, defaults, named values and conditions | **목록** / **입력 항목**, **입력 규칙**, **조회 조건** | **분기**, with each named parameter and applicable branch |
| Events, calculations, assignments and loops | **기능**, **입력 규칙** | **분기** |
| Reads, filters, order, limits and excluded records | **조회 조건**, **조회 제외 조건** | **분기**, with the read targets in the `데이터:` line |
| Writes, value origins and transaction boundaries | **저장 항목**, transaction scope in **개발 참고** | **쓰기 대상**, including commits and rollback when relevant |
| Returned fields and visible output | **목록**, **데이터 흐름** | **분기**, or **쓰기 대상** for written records |
| Error conditions, messages and recovery | **제한 및 오류**, with a finding for each **상황** row | **검사와 오류**, with a finding for each **상황** row |
| Calls, settings and open findings | Calls and setting names in **개발 참고**; markers in the affected section | Calls in the applicable branch; markers in the affected section |

Read the inherited form and other partial declarations when an override, binding or event handler is not in the screen file. Trace the actual mode parameter from the screen to the matching routine branch. Do not assume all modes write the same tables. Follow `RAISERROR`, `THROW` and catch paths to the visible message instead of treating every message declaration as an error the screen displays. Trace the caller's transaction before describing which writes roll back.

## Evidence types

| Type | What to cite |
| --- | --- |
| `designer` | Form control, column, or event wiring declaration |
| `handler` | Wired event handler or view action body |
| `data_binding` | Mapping from a control or grid field to its source |
| `routine_body` | Called routine's branch, parameter use, or returned result |
| `client_check` | Validation and message in the screen |
| `server_error` | Rejection condition and message in the routine |
| `write_target` | Write operation and target table or column |
| `common_code` | Shared or inherited behavior used by the screen |
| `config`, `resource` | Optional setting name or resource declaration |

Use the evidence table in `profiles/generic/guide.md` for the common types.
