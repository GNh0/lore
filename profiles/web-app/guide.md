# Web app profile

For Vue or React use product `references/analysis.md` for registration order, traces and routine vs inline decisions.

## Selection

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Web view (`page`) | Vue router or Next.js registration; `docs_resolve_key` for Vue views/components, `pages`, segmented `app` routes | File rule ≠ URL; verify path and module | Agent |
| HTTP | Include router prefixes; force `server-route` for registered `pages/api` handlers | Broader `page` rule overlaps | Agent |
| `server-action` | Trace caller and export; use declared command name for manifest executable | Never invent method/path | Agent |
| Root App Router or unmatched file | Supply confirmed member or key | Separate IDs per registered method/action | Agent |
| Modes | Only `page` supports views; example includes ledger. Use `references/write.md` | 개요, 개발 참고, 변경 이력 once; no image: `SKILL.md#always` | Agent |

## Placement

Apply `references/contract.md#contract-items` and `references/ledger.md` (common evidence, markers and 상황 rows).

| Item | Section |
|---|---|
| Start | 개요, 1–2 sentences; web view path or HTTP method + path |
| Inputs | 화면 구성 (web view), 요청 (server route), else 입력 |
| Processing | 사용자 동작 / 처리 흐름; state in 상태 or relevant condition, changes in 상태 변경. Reads/calls in 호출 API or 처리 흐름; api-client mapping in 요청 |
| Effects | Writes/subscriber changes → 결과 or 상태 변경; transaction/rollback → 처리 흐름. Returns/display → 결과, 이벤트 및 결과 or web view 사용자 동작 |

1. `route_entry`: registration or declaration and caller. For store/component cite ≥2 subscribers/parents here, never `call_site`. `state`: initializer, subscription or assignment.
2. 호출 API 색 목록 불러오기 → `api/swatches#색 목록 불러오기`. Cite each binding: field 모음 → param `loadSwatches.collection`; result `loadSwatches.swatches` → field 색 목록.
