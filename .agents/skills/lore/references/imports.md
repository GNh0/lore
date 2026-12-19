# Database imports

After project selection skip database steps if no DB exists. Supply metadata yourself because LORE never connects. Keep connection docs even without schema access.

## Schema import

1. Use a read-only metadata export or production-applied declarations (DDL, migrations or models). If neither exists skip import for that DB. List declaration files in `source` and connection scope. Copy only declared tables, columns, primary keys and every named index in defined column order. Use declaration-language defaults for implicit nullability and keys. Never use fixtures, queries or invented names. Give absent descriptions as empty strings and omit `clustered` for databases without clustered indexes.
2. Send the parsed object to `docs_schema_put` for each owning database including cross-database references. Name that database in every using doc even before import. For declarations state once in connection 확인 방법 that source does not prove deployment. Reimport from metadata when available. Later imports record history per changed table, also when the import only corrects a wrong first extraction: say in your report which entries are corrections.
3. Attempt metadata access before reporting failure, unless the user forbids connecting or you have no read-only tool: then use the production declarations and record `schema_unavailable` with that reason for a database that has none. If the database is reachable but metadata cannot be read record a safe reason via `docs_project_set` (`schema_unavailable` with `db` and `reason`), not just a marker.
4. After `docs_export` inspect `schema_pending` for each project under `wiki.projects`. For `not_checked` import or record failure until none remain unchecked. Report recorded `unavailable` reasons. For `not_in_catalog` (table missing from imported schema) reread declarations and import if declared, otherwise report used but undeclared. `schema_pending` covers tables only: track a routine whose body you could not read as an open finding.
5. Interpret an empty pending list only for ledger columns and column links, not deployment or all references. Wiki table pages need import and usage. Evidence refs and body lines like ``데이터: 주문 기본 정보 `ORDER_HEAD` `` also identify tables. The preceding label can supply a missing description. Never substitute body column lists for import.

```json
{ "format": "lore-schema/1", "source": "Orders metadata export",
  "tables": [{ "name": "ORDER_HEAD", "description": "",
    "columns": [{ "name": "ORDER_NO", "type": "varchar(20)", "nullable": false, "pk": true, "description": "" }],
    "indexes": [{ "name": "PK_ORDER_HEAD", "columns": ["ORDER_NO"], "unique": true, "primary": true, "clustered": true }] }] }
```

## Code master import

Without a stored master skip import and keep source-defined names in overview 코드 규칙. Otherwise send exported groups and values via `docs_codes_put` once and after changes. Later imports record history per changed group. Duplicate group IDs, duplicate values within a group or secrets reject the whole import.

```json
{ "format": "lore-codes/1", "source": "code master export",
  "groups": [{ "id": "ORDER_STATUS", "name": "주문 상태", "codes": [{ "value": "N", "name": "접수" }, { "value": "C", "name": "확정" }] }] }
```

## Common-columns doc

1. Per database include only columns with one meaning across at least two tables. If none qualify write no doc. Otherwise follow [write](write.md) with type `columns`, DB connection name plus `/common-columns` (`Orders/common-columns`) and module `_`.
2. In 개요 name applicable tables in backticks in one sentence. Omit names only if meanings hold in every table containing those columns.
3. Start 공통 컬럼 with one sentence then write a `컬럼 | 설명` table with one column name per row.
