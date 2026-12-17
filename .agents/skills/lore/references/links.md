# Connections, databases and links

How to record a project's connections, databases, code master and the links between fields, routine members and stored columns. Read this for the connections and DB flow, and when a component doc needs `ledger.links`.
LORE never connects to a database: you pass in metadata that you exported with a read-only tool or read from the schema declarations in source. Resolve the project first ([Always](../SKILL.md#always) rule 1).
Which links each kind of unit records: the [kind table](analysis.md#kinds).

## Order

This section alone sets the order of the connection and database steps. Run them after the project overview and before the component docs.

1. Write the [connection docs](#connection-docs).
2. [Import the schema](#schema-import) of each `db` connection.
3. [Import the code master](#code-master-import) once, and again after it changes.
4. Write the [common-columns doc](#common-columns-doc) of each database.
5. Record `ledger.links` in each component doc as you write it.

Skip the steps that have no source:

| The project has | Skip |
|---|---|
| No `db` connection | Steps 2–4. |
| A database with no metadata export and no schema declaration in source | Step 2 for that database. Keep its connection doc. |
| A database where no column keeps one meaning across two or more tables | Step 4 for that database. |
| No stored code master | Step 3. Values named only in source belong in the overview's **코드 규칙**. |

## Connection docs

A connection is something the running program reaches and does not own. Decide what gets a doc before you write one.
Pick the `kind` by how the program reaches the other side, never by what the other side carries.
A file or folder is a connection only when the source shows another program or party using it: a consumer that a setting or a deployment definition names, or a handoff the code makes. Record proven own output as a result of the unit that writes it, even when a setting moves it. When the source neither proves own output nor shows a consumer, name the missing evidence with `(확인 필요)`; never invent a share. When one setting switches between targets, classify each target by itself.

| `kind` | The other side | One doc per |
|---|---|---|
| `db` | A database: a server, or an embedded database file opened through a driver or an ORM. A database that only this program uses is still `db`. | Database. Backends that one setting swaps are one doc: name them under **개요**. |
| `api` | Anything the program calls over a network protocol, remote or on the same host: a service, a message broker, a host of files fetched by address. | Service: the operations behind one client or one setting. |
| `process` | A separately installed program the component starts and exchanges input and output with, or a remote shell it opens. | Program. |
| `file` | Files reached through the file system and outside the program's own state: a share, a folder the user grants, a file another program reads or writes. | Role. A folder the user picks at run time is one doc per role, not per folder. |
| `mail` | A mail or message gateway that delivers to people, reached over a mail protocol. | Gateway. |

These get no connection doc:

| The source shows | Record it as |
|---|---|
| An API the program itself serves, also when its own pages call it by a relative path | A component per route. A caller in the same project links to that route's doc as a call, never through a connection. |
| The program's own state: a data or log file, browser storage | Findings in the component doc, per [ledger](ledger.md#columns) rule 7. |
| Assets shipped with the program | Nothing. |
| A file a person picks for one upload, or a file the program hands back as a download | **입력** or **결과** of the component doc. |
| A file-system call or an operating-system utility used as a helper, also one that only prepares a connection's port or path | A finding under **동작** of the component doc. |
| A proxy or gateway in front of the program that the program never calls | A line under the overview's **구성**. |
| An outbound call whose target no source or setting names | A line under the overview's **구성**, ending with `(확인 필요)`. |
| A target that only a build or deployment script reaches | A row under the overview's **빌드·배포**. |
| The program's own output, data or log folder | **결과** or **개발 참고** of the component doc that writes it. |
| A path, backend or implementation that only tests or examples select | Nothing: it is never a backend, a user or a remedy. |
| A file read once from a command argument; an output folder the caller passes | **입력**; **결과** of the component doc. |
| Seed or test scripts that call the database | Nothing: they add no operation. |
| A transport helper whose address the caller passes in, or reads from a data row (an address each customer or record stores) | A line under the overview's **구성**. A target list that a setting declares is a connection doc. |

These are connections:

| The source shows | `kind` |
|---|---|
| A local pipe, socket or IPC endpoint; a device port the program exchanges protocol frames with | `api`, named from the pipe, device or client identifier |
| A third-party executable shipped with the program, or an application the OS opens for it | `process` |
| Files another installed program owns, read or changed | `file` |
| One adapter behind an interface, wired in one place in the repository | Its connection, with `operation` links from the component docs that call through the interface |

- Count one connection per other side, never per call site, per environment or per deployed target.
- Another part of the same repository: a service the program reaches over a network protocol (even on the same host) is an `api` connection, and each of its routes is also a component. A worker it starts and talks to over standard input and output is not a connection: write it under the overview's **구성**.
- Name a `db` connection with the database name as the settings spell it: `db/Orders`. A setting read from an environment variable takes the value a sample settings file in the repository gives it (an example env file, a sample config): its database name counts, while its host and credentials never reach a doc. When the settings and samples hold only a generic name (`database`, `db`, an environment variable, a data source alias), use the database file name without its extension (`state.sqlite` gives `db/state`). When the file name names only an environment, or there is neither, use the project ID.
- Name any other connection from the first of these that exists: the setting or constant that holds its address, the client identifier that reaches it, the noun for what is on the other side. Drop the words that only say its kind, in lower-case words joined with `-`: `ApprovalClient` gives `api/approval`, `IMAGE_ENDPOINT_URL` gives `api/image`. Never use a host name. Drop trailing kind words such as `endpoint`, `service`, `gateway`, `client`, `url`, `directory`, `path`, `file` and `home` yourself: LORE strips only file extensions on save and keeps the rest of the name you chose.
- When a candidate leaves only a generic word (`connection`, `config`, `data`, `output`), use the next candidate. An address assembled at run time is named from its literal prefix (`ORDERS-` gives `orders`).
- An operation is one named call the source makes on the connection: a client method, a remote route, a procedure, or an ORM method on one record type. Call sites of the same operation share one row.
- Name each operation with a short Korean phrase for what it does, for example `승인 요청 보내기`. Use that phrase unchanged in every table of the doc and after `#` in every link. Put the call's source identifier in the evidence.

1. List the connections from the config loaders and call sites. Give each the key `kind/name` and module `_`. Do not call `docs_resolve_key`.
2. Call `docs_checklist({project, type: "connection", key: "db/Orders", module: "_", include: ["guide", "template"]})`. When `exists` is true, update the doc with [Change work](../SKILL.md#change-work) steps 6–8.
3. Call `docs_ledger_get({project, key, type: "connection", module: "_", scope_only: true, hashes})` with the config loaders and call-site files you read. Copy the returned `scope` into the ledger.
4. Write the body from `template`. Fill **확인 방법** with the setting name or the source identifier, and **입력 및 결과** with one row per operation. For a `db` connection, add a `columns` entry with `column: "*"` to the ledger for each table whose purpose the schema or the code shows for the whole database, and an entry per column whose meaning does not change from one use to another. The wiki takes these labels before any component's.
5. Write the doc even when you cannot read the other side. End each part you could not read with `(확인 필요)` and record an `unknown` finding.
6. Keep only the template's opening sentence under **사용처**. LORE fills the list from saved links on wiki export. The user of an operation is the unit whose body makes the call, sized by [doc units](analysis.md#doc-units) rule 3: a helper with one caller is that caller. Link it by its key even when the request does not name it. Never link the entry point that only reaches it, a unit beyond a network hop or a callback, an unreachable unit (one that nothing registers, starts or calls), or a subclass whose override replaces the call.
7. Build the ledger, check and save as in [New doc](../SKILL.md#new-doc) steps 5–7 and 9.

Never write an address, URL, mail address, share path or credential in the key, title, body or ledger. LORE rejects them.

## Schema import

1. Build tables, columns, primary keys and indexes as `lore-schema/1` from one of two sources. Read metadata only, never data rows or credentials.
   - A metadata export of the database, made with a read-only tool you have.
   - The schema declarations that production applies, in source: DDL statements, migrations, or an ORM's schema and model declarations. Name the files you read in `source`, and list them in the connection doc's `scope`.
   - Copy only what that source declares: every declared index, and no column, key or name it does not spell (an unnamed constraint gets no index entry). Where it does not state nullability or a key, use the declaration language's default, never a fixture's. A test fixture's schema and the columns a query reads are not a source.
2. Call `docs_schema_put({project, db, content})` with the parsed object.
3. Import the database that actually holds each table. A name qualified with another database (`OTHER_DB.TABLE`) belongs to that database's connection: import it too, and name that database in every doc that uses the table, imported or not.
4. When you can reach a database but cannot read its metadata, record why: `docs_project_set({project, schema_unavailable: {db, reason}})`, without addresses or credentials. Never leave a bare `(확인 필요)` for a database you did not try.
5. After `docs_export({project})`, read `schema_pending` for each project under `wiki.projects` in its result. Each row is a table a doc names that no imported schema holds, with `reason`: `not_checked` (no import and no recorded failure), `unavailable` (recorded failure), `not_in_catalog` (imported, but the table is not there). Import or record until no `not_checked` row is left. For a `not_in_catalog` row, re-read the declarations: import the table when they declare it, otherwise report it as used but not declared, never built from the queries that use it. An empty list means every table the saved docs link matched an import; it checks neither the deployed database nor tables no doc links.

```json
{ "format": "lore-schema/1", "source": "Orders metadata export",
  "tables": [{ "name": "ORDER_HEAD", "description": "",
    "columns": [{ "name": "ORDER_NO", "type": "varchar(20)", "nullable": false, "pk": true, "description": "" }],
    "indexes": [{ "name": "PK_ORDER_HEAD", "columns": ["ORDER_NO"], "unique": true, "primary": true, "clustered": true }] }] }
```

- `description` is an empty string when the database has none. `indexes` is optional; keep index columns in defined order. `clustered` is optional: leave it out for a database without clustered indexes.
- A schema built from source declarations states what the source declares, not what is deployed. Write that once under the connection doc's **확인 방법**, and import again from an export when one becomes available.
- A later import of the same `db` records one history entry per changed table. The response gives `snapshot_id`, `table_count`, `column_count` and `changed_tables`.
- The wiki builds table pages only from an imported schema, and only for tables a saved doc refers to. Never write a table's column list into a doc body to stand in for a missing schema.
- A doc refers to a table through `ledger.columns`, `ledger.links`, an evidence `ref`, or a body line such as ``데이터: 주문 기본 정보 `ORDER_HEAD` ``. The label before the backticked name becomes the table's description when the schema has none.

## Code master import

1. Export the code groups and their values as `lore-codes/1`.
2. Call `docs_codes_put({project, content})`.

```json
{ "format": "lore-codes/1", "source": "code master export",
  "groups": [{ "id": "ORDER_STATUS", "name": "주문 상태", "codes": [{ "value": "N", "name": "접수" }, { "value": "C", "name": "확정" }] }] }
```

Duplicate group IDs, duplicate values in a group and secrets reject the whole import. A later import records history for each changed group.

## Common-columns doc

1. Call `docs_checklist({project, type: "columns", key: "Orders/common-columns", module: "_"})`: the key is the `db` connection's name, then `/common-columns`.
2. Under **개요**, state in one sentence which tables the columns apply to, each table name in backticks. The wiki applies the descriptions only to the tables named there; name no table only when the columns keep their meaning in every table of the database that has them.
3. Under **공통 컬럼**, write one opening sentence and a `컬럼 | 설명` table with one column name per row. List only columns that keep one meaning across two or more tables. When the database has none, write no common-columns doc.
4. Call `docs_ledger_get` with `scope_only: true` and the files you read, then build the ledger, check and save as in [New doc](../SKILL.md#new-doc) steps 5–7 and 9.

## Links

Each link is `{from, to, via?, evidence}`. `evidence` needs one item or more. A node is `{kind, name, control?, binding?}`.

| `kind` | `name` |
|---|---|
| `field` | The name a person or caller sees: a caption, a request field, a command option. Add `control` (the source identifier) or `binding` (the bound data name) when the source shows them. |
| `param` | `<unit>.<input member>`, for example `createOrder.orderNo`. `<unit>` is the doc key of a routine or a component. The key alone means a value the unit sets itself, or the unit as the caller of an operation. |
| `result` | `<unit>.<output member>`, for example `listOrders.orderNo`. |
| `column` | A field of a stored record in a database: `TABLE.COLUMN`, or `DB/TABLE.COLUMN` when the project has more than one database. State kept in a file or in browser storage gets no `column` node. |
| `code_group` | A group `id` from the code master: a named list of values. |
| `operation` | `kind/name#operation`, with the operation's name as the connection doc writes it. `kind/name` alone records that the doc uses the connection and names no operation. |
| `project` | The LORE project ID that documents the other side of a connection. |

1. Write a member as the source spells it: `orderNo`, `@ORDER_NO`, `--out`.
2. Spell `<unit>` exactly as the doc key, owner included: `OrderService.create.orderNo`. LORE matches the name against the stored doc keys first and splits any other name at its last dot. Write a nested member with `/`: `createOrder.items/qty`.
3. Write path: link each `field` to the `param` it fills, and each `param` to the `column` it is written to. A field sent inside a member that carries a whole record or a set of rows links to its nested member (`saveLines.rows/qty`), never to the carrying member: a member that reaches several columns names none of them, and the wiki gives the field no column through it.
4. Read path: link each `column` to the `result` it feeds, and each `result` to the `field` that shows it.
5. Put the value rule in `via` on the link to the column, for example `"via": "현재 시각"`.
6. Link a `field` to its `code_group` when the source binds the field to that group, as the overview's **코드 규칙** describes.
7. Link an `operation` to the fields, routine members or columns it carries, written from the field, member or column to the `operation`. Record the link in the ledger of the unit that makes the call, never in the doc of a unit that only produced the value. Any `operation` link in a unit's ledger lists that unit under the connection's **사용처**. Decide by whether the unit making the call is a doc unit ([doc units](analysis.md#doc-units) rule 3), not by whether its doc is written yet. A shared routine with two or more doc-unit callers keeps the operation even before its doc exists: keep it out of each caller's ledger, let rule 11 name the routine in the connection doc, and link the caller's `field` or `param` to the routine's `param` (rule 8). A helper with one caller, or a client method that only wraps the outside call (`StorageClient.put` inside an upload handler), is part of its caller: the caller's ledger records the operation, and the caller is the user. Link the operation to a `project` node only when that project is registered in LORE.
8. A `param` or `result` linked to a column carries the key of the unit whose body reads or writes that column, never its caller's. Record those links in that unit's doc when it has one (`type: "routine"`, key equal to the routine name), otherwise in the calling component's doc. A caller links its `field` to the routine's `param` even when no column is involved: the wiki then lists the two docs under each other's **관련**.
9. Use the same `control` or `binding` for one field in every link, so LORE treats the links as one field.
10. Use the evidence types of the doc's profile. The examples below use `generic` types.
11. In a connection doc's own ledger, link each operation to the unit that runs it, as [connection docs](#connection-docs) step 6 decides: a `param` node named with that unit's exact doc key alone. **사용처** then names the unit even before it has a doc. Record a value the call carries as its own link, never inside the user's name.

A page field filled into a server handler, which writes a column:

```json
"links": [
  { "from": { "kind": "field", "name": "주문번호", "binding": "orderNo" }, "to": { "kind": "param", "name": "createOrder.orderNo" },
    "evidence": [{ "type": "input", "ref": "web/orders/order-page.ts", "where": "submit / 요청 본문 구성" }] },
  { "from": { "kind": "param", "name": "createOrder.orderNo" }, "to": { "kind": "column", "name": "ORDER_HEAD.ORDER_NO" },
    "evidence": [{ "type": "output", "ref": "server/orders/create-order.ts", "where": "createOrder / insert" }] },
  { "from": { "kind": "field", "name": "주문 상태", "binding": "status" }, "to": { "kind": "code_group", "name": "ORDER_STATUS" },
    "evidence": [{ "type": "input", "ref": "web/orders/order-page.ts", "where": "load / 선택 목록 구성" }] }
]
```

A command option carried by a connection operation:

```json
"links": [
  { "from": { "kind": "field", "name": "--out" }, "to": { "kind": "operation", "name": "file/report-share#보고서 파일 쓰기" },
    "evidence": [{ "type": "output", "ref": "cli/export-report.ts", "where": "run / 파일 쓰기" }] }
]
```

A DB procedure passed in as an input, with one parameter it writes and one value it sets itself:

```json
"links": [
  { "from": { "kind": "param", "name": "ORDER_CLOSE.@ORDER_NO" }, "to": { "kind": "column", "name": "ORDER_HEAD.ORDER_NO" },
    "evidence": [{ "type": "data_flow", "ref": "ORDER_CLOSE", "where": "UPDATE / 조건" }] },
  { "from": { "kind": "param", "name": "ORDER_CLOSE" }, "to": { "kind": "column", "name": "ORDER_HEAD.CLOSED_AT" }, "via": "현재 시각",
    "evidence": [{ "type": "output", "ref": "ORDER_CLOSE", "where": "UPDATE / SET" }] }
]
```

The profile's `guide` holds the link examples of its own stack.

To add links to a saved doc, send `ledger_patch: {sections: [], links: [...]}` with `base_hash`. A link with the same `from` and `to` is replaced. To delete a link, send the full `ledger` without it.

## What the wiki derives

`docs_export` builds these from the stored links and snapshots. Do not write them into a doc body.

- Per component: **저장 매핑** and **조회 매핑** tables per routine (field, input or output member, stored column, `via`) from the links that reach a `column`, and **관련** with the docs its links name.
- Per table: every schema column with a description, the components and routines that use it, and code values with the component that records each meaning. A table or column description comes from the schema, then the database-level labels (overview and connection docs), then the label every component gives it. When components label it differently, the page lists their labels, the most used first, and never picks one.
- Per connection: its operations, the docs that use it under **사용처** (every doc with an `operation` link to it, `field`→`operation` included), the table list when a schema exists, and its database's common-columns doc, which gets no page of its own.
