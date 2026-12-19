# Database imports

After project selection use read-only metadata or production declarations; LORE never connects. Without DB skip database steps. Keep connection docs even if schema unavailable.

## Schema import

1. Export metadata or read production DDL, migrations or model declarations. List files in `source` and connection scope. Include declared tables, columns, primary keys and every named index in column order. Use declaration defaults for implicit nullability/keys; no fixtures, query guesses or invented names. Absent description: empty string. Omit unsupported clustering.
2. Send parsed object to `docs_schema_put` per actual DB, including cross-DB references (name owning DB in each doc even before import). For declarations state once in 확인 방법: not deployment proof. Reimport when export available; later changes generate history per table.
3. Try metadata access; when unavailable record safe reason via `docs_project_set` (`schema_unavailable` with db and reason), not just a marker.
4. After export inspect each `wiki.projects` entry's `schema_pending`. Import or record failure until no `not_checked` remains. Report `unavailable` reasons. For `not_in_catalog` reread declarations; import if declared, else report used but undeclared.
5. Pending checks ledger columns and column links only, not deployment or all references. Wiki table pages require import and usage; evidence refs and body lines like ``데이터: 주문 기본 정보 `ORDER_HEAD` `` also identify tables (label supplies missing description). Never substitute body column lists.

```json
{ "format": "lore-schema/1", "source": "Orders metadata export",
  "tables": [{ "name": "ORDER_HEAD", "description": "",
    "columns": [{ "name": "ORDER_NO", "type": "varchar(20)", "nullable": false, "pk": true, "description": "" }],
    "indexes": [{ "name": "PK_ORDER_HEAD", "columns": ["ORDER_NO"], "unique": true, "primary": true, "clustered": true }] }] }
```

## Code master import

Send exported groups and values via `docs_codes_put` once and after changes (history per changed group). Duplicate group IDs, duplicate values within a group or secrets reject everything. Without stored master keep source-defined names in overview 코드 규칙.

```json
{ "format": "lore-codes/1", "source": "code master export",
  "groups": [{ "id": "ORDER_STATUS", "name": "주문 상태", "codes": [{ "value": "N", "name": "접수" }, { "value": "C", "name": "확정" }] }] }
```

## Common-columns doc

1. Only for columns with one meaning across ≥2 tables. Per DB follow [write](write.md) (`columns`, `Orders/common-columns` using DB connection name, module `_`); branch on `exists`.
2. 개요: one sentence naming applicable tables in backticks. Omit names only for database-wide applicability.
3. 공통 컬럼: opening sentence then `컬럼 | 설명`, one column per row.
