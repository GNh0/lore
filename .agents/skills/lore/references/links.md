# Mappings

Use [kind traces](analysis.md#kinds), profile conventions and at least one [evidence](ledger.md#evidence) item per link.

## Columns

| Case | Do | Not / exception |
|---|---|---|
| Every DB table read or written | Set `column: "*"` and label what the whole table stores | No `values` or single-list label |
| Written or filter columns including system fields | Read assignments to label columns (`CREATED_AT` set to current time → 등록일시). Prefer the visible caption when present. Use general meaning if another column determines meaning | Never copy labels or code meanings from another doc or guess from names |
| Each stored code this unit sets or tests | Add `values` entries only for these codes, each `{ "value": "N", "meaning": "대기", "kind": "observed" }`: the stored code, this unit’s meaning and `observed` or `inferred`. Mark a matching master or overview 코드 규칙 name observed. If the unit sets the code for another reason, record that observed reason (stock shortage rather than 보류) | Except without a name infer a short meaning from the fixed assignment and mark inferred |
| DB columns | Name column nodes `TABLE.COLUMN`. With multiple DBs set the owning `db` on every entry, including `*`, even before import and use `DB/TABLE.COLUMN`. Keep lookup evidence in the ledger only | No data rows |
| File or browser state | Record findings where described | No column entries or column links |

## Links

1. Name each `field` by visible caption, request field or option. Put the source identifier in `control` or the bound data name in `binding` when known, consistently across links.
2. Name `param` and `result` with exact unit key including owner, dot and source-spelled input or output member (`OrderService.create.orderNo`, `@ORDER_NO`, `--out`). For column links use the reading or writing unit's key, never its caller's. Record column links in that unit’s doc if present, otherwise in the caller doc describing the unit. Stored keys match before last-dot fallback.
3. Link each write field→param→column and each displayed read column→result→field. For records or row sets use nested members (`saveLines.rows/qty`), never the carrier. Put the value rule in `via` on the column write. For self-set IDs, codes or timestamps use the bare unit key as param (`via: "현재 시각"`). Filters and lookups alone are not writes.
4. Link caller field or param to routine param even without columns for 관련. Link fields bound to a master list to the `code_group` ID (주문 상태 with binding `status` → `ORDER_STATUS`).
5. Apply [ownership](connections.md#users) to external calls. Name `operation` as `kind/name#operation` using the connection doc’s exact operation name (e.g. option `--out` → `file/report-share#보고서 파일 쓰기`). Use `kind/name` alone for unspecified use. Link operation to a `project` ID only for a registered counterpart.
6. Update per [patch rules](ledger.md#ledger-patch).

## What the wiki derives

Never author the at-a-glance block or the relation diagram.

Never author generated 저장 매핑 and 조회 매핑 by routine, 관련, operation users or schema table lists. Common columns appear with the connection, not separately. Table pages show usage and per-unit code meanings. Descriptions prefer schema, then agreed DB-level labels from overview and connection, then unit labels. Conflicts appear by frequency unless common columns resolve conflicting column labels.

## Order

Follow [batch order](batch.md).

## Connection docs

[Classify boundaries and identify users](connections.md).

## Schema import

[Import each schema](imports.md#schema-import).

## Code master import

[Import code groups](imports.md#code-master-import).

## Common-columns doc

[Write common columns](imports.md#common-columns-doc).
