# Connections

1. Find external runtime targets from configuration loaders and calls. Classify by access, not payload. Write one doc per counterpart, not environment, deployment or call site. Evaluate switched targets separately.
2. Follow [write](write.md) with type `connection`, key `kind/name` and module `_`. Include loaders and call sites in scope. Keep the returned key.
3. Even without access write the doc and [mark unread parts unknown](contract.md#confirmed-or-candidate). Give setting name or source identifier under 확인 방법. Apply [sensitive data rules](../SKILL.md#always) even to URLs, mail addresses and share paths in keys, titles and evidence.
4. Under 입력 및 결과 write one row per named operation across call sites (client method, route, procedure or persistence method per record type). Reuse a short Korean action name (승인 요청 보내기) unchanged across tables and after `#` in links. Cite source identifier in evidence.
5. For databases add [table entries](links.md#columns) wherever code or schema shows database-wide purpose, plus columns with invariant meanings.
6. Keep only the template opener in 사용처 and supply [users](#users) via ledger.

## Boundaries

| Case | Do | Not / exception |
|---|---|---|
| Database including private embedded driver file | Write one `db` doc per database | Except group backends interchangeable under one setting in one doc and list in 개요 |
| Independently served network target including local service, broker or file host | Write one `api` doc per service behind one client or setting. Also document same-repository service routes as components | — |
| Program's own served routes | Link directly to each route’s component doc even for relative UI calls | No connection |
| Pipe, socket, IPC or device protocol frames | Name an `api` from pipe, device or client | — |
| Mail protocol delivering to people | Write one `mail` doc per gateway | — |
| External program started for input and output, or remote shell | Write one `process` doc per program including bundled third parties and OS-launched apps | Except describe own standard-stream worker in overview 구성 |
| Filesystem handoff, share, granted folder or another program's files | Write one `file` doc per role only if code, settings or deployment show another party using the files. If neither handoff nor own output is proven mark missing evidence unknown | Never per chosen path |
| Own data, logs, browser storage or output even if relocated | Record unit findings and describe own output in 결과 or 개발 참고 | — |
| One upload or one-off file argument, download or caller-supplied output folder | Put incoming files in 입력 and downloads or output folders in 결과 | No connection |
| Shipped assets or paths and implementations selected only by tests or examples | Exclude from connections | No test-only backends, users or remedies. No seed or test operations |
| Filesystem or OS helper including port or path setup | Record a finding under unit 동작 | No process connection |
| Uncalled front proxy, unnamed outbound target or transport to caller-supplied or row address | Describe in overview 구성. Mark unnamed targets unknown | Except treat a configured target list as a connection |
| Build or deployment only | Record a row in overview 빌드·배포 | No runtime doc |

## Names

1. Name a database connection after the database its connection setting points at, spelled as the settings spell it (`db/Orders`), never after the setting that holds the connection string. When that setting is read from an environment variable, take the database name from a sample settings file in the repository; host and credentials never reach a doc. If the only names are generic (`database`, `db`, an environment variable name, a data source alias) or there is none, use the database file name without its extension (`state.sqlite` → `db/state`). If there is no file, or its name names only an environment, use the project ID.
2. For other connections, try the address setting or constant, then the client identifier, then the counterpart noun. For dynamic addresses use the literal prefix (`ORDERS-` → orders). Never use hostnames. Drop trailing words yourself when they only identify the kind of counterpart, such as `endpoint`, `service`, `gateway`, `client`, `url`, `directory`, `dir`, `path`, `file`, `home` or `exe`. Keep a trailing word that contributes to the name's meaning and never leave the name empty. If only generic words like connection, config, data or output remain, try the next candidate. For example, use `api/approval` for `ApprovalClient`, `api/image` for `IMAGE_ENDPOINT_URL` and `process/report-converter` for `ReportConverterExe`. LORE strips only the file extensions listed in rule 3 and keeps the rest of the name you choose.
3. Join lowercase words with hyphens outside databases. LORE keeps DB case and underscores, replaces unsafe runs with hyphens and trims outer hyphens and underscores. LORE strips sqlite, sqlite3, db, json, yaml, yml, toml and ini extensions.

## Users

1. Identify the reachable [doc unit](analysis.md#doc-units) making the call, including calls through uniquely wired adapters. A helper or client wrapper with one caller is that caller. One that qualifies for its own doc under [doc units](analysis.md#doc-units) rule 3 is itself the user, also when the request does not name it. Exclude upstream-only entries, units beyond a network hop or callback and subclasses whose overrides replace the call.
2. In the calling unit's ledger link each carried field, param, result or column to the operation, or link the bare unit key as param to the operation for usage alone. Any operation link counts as usage. Never assign usage to mere producers or callers of shared routines even before the routine doc exists.
3. In the connection ledger link each operation to a param named by the executing unit's exact doc key alone, even before documentation or outside the request. Link carried values separately.
