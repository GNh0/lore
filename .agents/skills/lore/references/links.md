# Mappings

Use [kind traces](analysis.md#kinds), profile conventions and at least one [evidence](ledger.md#evidence) item per link.

## Columns

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Every DB table read or written | `column: "*"`, label what whole table stores | No values or single-list label for shared tables | Agent |
| Written/filter columns incl. system fields | Label by assigned value (`CREATED_AT` → 등록일시) or visible caption | If row-dependent use general meaning; never copy or guess | Agent |
| Stored codes set/tested here only | `values` per value: meaning here + kind; observed master/코드 규칙 name if applicable, else observed reason (stock shortage vs 보류) | Without name infer briefly from fixed assignment; mark inferred | Agent |
| Multiple DBs | Specify owning `db` even before import; column node `DB/TABLE.COLUMN` | Single DB: `TABLE.COLUMN`. Keep lookup evidence ledger-only | Agent |
| File/browser state | Findings where described | No columns or column links | Agent |

## Links

1. Field = visible caption, request name or option. Include source `control` ID or `binding` data name when known, consistently.
2. Param/result = reading or writing unit's exact doc key (include owner), dot, source input/output member (`OrderService.create.orderNo`, `@ORDER_NO`, `--out`). Stored keys match first, else split at last dot. Record in that unit or its documenting caller.
3. Write field→param→column; read column→result→field for displayed results. Use nested `saveLines.rows/qty`, never whole carriers for multiple columns. Put formula in `via` on column write. Self-set IDs, codes, timestamps: bare unit param (`via: "현재 시각"`). Filters aren't writes.
4. Link caller field/param→routine param even without columns for 관련; link bound fields→master `code_group` ID (주문 상태, binding `status` → `ORDER_STATUS`).
5. For external calls apply [ownership](connections.md#users). Operation = `kind/name#operation` (bare connection for unspecified use); e.g. option `--out` → `file/report-share#보고서 파일 쓰기`. Operation→project ID only for registered counterpart.
6. Update per [patch rules](ledger.md#ledger-patch).

## What the wiki derives

Don't author generated 저장 매핑/조회 매핑 by routine, 관련, operation users or schema table lists. Common columns appear with the connection, not separately. Table pages show usage and per-unit code meanings. Prefer schema then DB-level labels (overview/connection); conflicting component column labels yield to common columns, else appear by frequency.

## Order

[Batch](batch.md)

## Connection docs

[Boundaries and users](connections.md)

## Schema import

[Schema](imports.md#schema-import)

## Code master import

[Codes](imports.md#code-master-import)

## Common-columns doc

[Columns](imports.md#common-columns-doc)
