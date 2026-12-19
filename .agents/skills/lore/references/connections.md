# Connections

1. Inventory runtime boundaries from loaders and calls. Classify by access, not payload; one doc per counterpart, not environment, deployment or call site. Evaluate switched targets separately.
2. Use [write](write.md) with `connection`, `kind/name`, module `_`. Scope loaders and call sites; keep returned key.
3. Even without remote access, write the doc; mark unread parts unknown. 확인 방법: setting name or source ID. No URLs, mail addresses, share paths or credentials even in keys, titles or evidence.
4. 입력 및 결과: one row per named call (client method, route, procedure, persistence method per record type). Reuse short Korean action (승인 요청 보내기) exactly across tables and after `#`; cite source ID.
5. For DBs add [table entries](links.md#columns) where code/schema shows DB-wide purpose, plus columns with invariant meanings.
6. Keep only template opener in 사용처; supply [users](#users) via ledger.

## Boundaries

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Database incl. private embedded driver file | db per DB | Swappable backends under one setting: one doc, list in 개요 | Agent |
| Independently served network target incl. same host/repo, broker or file host | api per service behind client/setting; own repo routes also get components | Own served routes incl. relative UI calls: component links only | Agent |
| Pipe/socket/IPC or device frames | api by pipe/device/client | — | Agent |
| Mail protocol delivering to people | mail per gateway | — | Agent |
| External program started for I/O or remote shell | process per program incl. bundled third party or OS-launched app | Own stdio worker → overview 구성 | Agent |
| Filesystem handoff, share, granted folder, another program's files | file per role, not chosen path; require party/use from code, settings or deployment | Neither handoff nor own output proven: mark missing evidence unknown | Agent |
| Own data/log/storage/output even relocated | Unit findings, 결과 or 개발 참고 | One upload/argument file → 입력; download/caller output folder → 결과 | Agent |
| Shipped assets, test/example-only paths or implementations | Exclude | No seed/test operations, users or remedies | Agent |
| Filesystem/OS helper incl. port/path setup | Unit 동작 | Not external program | Agent |
| Uncalled front proxy, unnamed outbound target or transport to caller/row address | Overview 구성; unknown for unnamed target | Configured list is a connection | Agent |
| Build/deploy only | Overview 빌드·배포 | No runtime doc | Agent |

## Names

1. DB: the database name as the settings spell it (`db/Orders`): the database the connection setting points at, never the setting's own name. A setting read from an environment variable takes the database name a sample settings file in the repository gives it; host and credentials never reach a doc. Only a generic name (`database`, `db`, an environment variable, a data source alias): the database file name without its extension (`state.sqlite` → `db/state`); a file name that names only an environment, or no file: the project ID.
2. Others: address setting/constant → client ID → counterpart noun. Skip generic connection/config/data/output. Dynamic: literal prefix (`ORDERS-` → orders). Never hostname. Drop trailing kind words yourself (endpoint, service, gateway, client, url, directory, path, file, home: `ApprovalClient` → `api/approval`, `IMAGE_ENDPOINT_URL` → `api/image`).
3. Expect kebab case outside DBs; DB preserves case/underscores, normalizes unsafe runs to hyphens, trims outer hyphens/underscores. Recognized extensions stripped: sqlite, sqlite3, db, json, yaml, yml, toml, ini.

## Users

1. Identify reachable doc unit actually calling, including uniquely wired adapters. Fold single-owner helpers and pure client wrappers into caller. Exclude upstream-only entries, units across network/callback boundaries and overriding subclasses replacing call.
2. Calling unit ledger: carried field/param/result/column → operation (or bare unit param → operation). Any operation link counts as usage; never put it on mere producers or callers of shared routines, even if routine still undocumented.
3. Connection ledger: operation → param named by exact executing doc key alone, even before written or outside request. Link carried values separately.
