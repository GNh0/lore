# Web app profile

Read this guide for Vue or React apps. In `references/analysis.md` use Kinds for registration order and traces and Doc units for inherited routines versus inline calls.

## Selection

1. Read the registration before choosing a type. For a `page`, check the Vue router or Next.js registration. For a `server-route`, include the method and all router prefixes. For a `server-action`, check caller and export without inventing an HTTP method or path. Use `server-action` and the declared command name for a manifest executable.
2. Follow `references/analysis.md` (Key and member notation) for `docs_resolve_key` with the file and selected type. Rules cover Vue views and components, App Router `page` and `route` files below a route segment, and Pages Router `pages` files. For registered `pages/api` handlers pass `type: "server-route"` because `page` also matches.
3. Confirm the path and module from registration and project settings. File rules propose IDs, not URLs. For unmatched files including root App Router entries, supply the confirmed `member` or `key`. Give each registered method or action in one file a distinct ID.
4. Follow `references/write.md` for checklist and example requests. Request the paired example and ledger for `page`. Only `page` supports `view_names`. Use views only when controls or actions differ by mode. Keep 개요, 개발 참고 and 변경 이력 outside views. For missing images follow `SKILL.md` (Always).

## Placement

Use `references/contract.md` (Contract items) for extraction and row granularity. Follow `references/ledger.md` (Findings) for markers, open findings and exact 상황 row matches.

| Item | Section |
|---|---|
| Start, purpose and source ID | Use one or two sentences in 개요 with the registered `page` path or HTTP method and path. |
| Inputs, origins, types, requirements and defaults | Use 화면 구성 for `page`, 요청 for `server-route` and 입력 otherwise. |
| Conditions, branches, calculations, assignments and loops | Use 사용자 동작 for `page` and shared UI, and 처리 흐름 for server types. Put store action conditions in 상태 변경 and wrapper argument mappings in 요청. |
| Initial state, value lists and comparisons | Use 상태 where present. Otherwise include values in the relevant processing condition. |
| Reads, filters, order, limits and calls | Use 호출 API for `page` requests, actions and routines. For server types put calls in 호출 API and processing in 처리 흐름. Show wrapper request fields and filters in 요청. |
| Writes, targets, origins and subscriber updates | Use 상태 변경 for stores and 결과 for server types and wrappers. Put server transaction bounds and rollback conditions in 처리 흐름. |
| Status, body, events and display | Use 사용자 동작 for `page`, 이벤트 및 결과 for shared UI and 결과 for server types and wrappers. |
| Errors, conditions, responses and cleanup | Use 제한 및 오류. |
| Settings and uncertainty | Put setting names in 입력 or 개발 참고 and markers in the affected section. |

| Type | What to cite |
|---|---|
| `route_entry` | Cite the registration or identifying declaration and caller. For `store` cite at least two subscribers. For shared `component` cite at least two parents. Never use `call_site` for `store` or `component`. |
| `state` | Cite the initializer, subscription or assignment establishing the value. |

Use `references/ledger.md` (Evidence) for common types. Follow `references/connections.md` for operation names: 호출 API 색 목록 불러오기 becomes `api/swatches#색 목록 불러오기`. Follow `references/links.md` for direction and evidence per hop: route or form field 모음 → param `loadSwatches.collection`, result `loadSwatches.swatches` → display field 색 목록.
