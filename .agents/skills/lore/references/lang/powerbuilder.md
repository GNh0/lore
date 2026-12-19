# PowerBuilder

For .pbw/.pbt/.pbl or exported .srw/.srd/.sru/.srm/.srf read below.

## Getting the source

1. Prefer existing .sr* or solution text. PBLs contain source beside compiled code. If only libraries exist copy the [reader](../../scripts/pbl-source.mjs) into a fresh temporary folder; Node only, no runtime/ORCA or library changes.
2. Export outside project to a new folder with existing parent. PB10+ UTF-16; earlier ANSI defaults to Korean 949 (override `--codepage windows-1252` or `shift_jis`).

```text
node <tmp>/pbl-source.mjs target <target.pbt>
node <tmp>/pbl-source.mjs list <library.pbl>
node <tmp>/pbl-source.mjs export <library.pbl> <new-folder>
node <tmp>/pbl-source.mjs datawindow <exported.srd>
```

3. Target gives application and LibList (order settles duplicate names); list shows objects, export yields UTF-8, datawindow gives columns, DB columns, keys, update table, retrieve SQL and arguments as JSON.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Unsupported PBL header | Use corresponding IDE/ORCA export | Still unread: no_source | Agent |
| U+FFFD warning | Use intact text | Don't quote replaced characters | Agent |
| (no compiled object) or export warning for missing compiled object | Exclude unreachable source | Not built behavior | Agent |

## Keys and the tree

1. Before first doc set [source tree and modules](../settings.md#project-settings). Resolve original PBL and object member (`approval/lib_001.pbl` + `w_request` → `lib_001/w_request`); wiki module → library → object.
2. For library objects cite PBL in files, object filename and event/function in where, not temporary exports. Called DB procedure: routine by name, no library file.

## Reading order

.pbt → application open → menu/launcher → windows/controls → DataWindows.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Menu/launcher/window opens window | observed generic 7 incl. controls/events/DataWindows | Title/alias from title, menu or caller, not ID | Agent |
| `global type w_x from w_base` | Read ancestor first; trace `call super::` order | Empty child can inherit script | Agent |
| Resolved dataobject | Run datawindow; link field→column for dbname table.column; trace update table/keys, retrieve params | No computed/external link; update=yes needs update table | Agent |
| Retrieve/Update, SetTransObject(SQLCA), COMMIT/ROLLBACK, embedded SQL, DECLARE ... PROCEDURE FOR, EXECUTE | observed event reads/writes, transaction boundaries and routine links | Verify reachable calls | Agent |
| OpenWithParm, Message.StringParm, CloseWithReturn | Confirm both sides' fields/order; one input per ordered token (`a%b%c`, f_get_token), by receiving column | Else StringParm[n], never local | Agent |
| f_... or branch | Check caller, body and .srd before returns, effects or errors | Exclude uncalled, absent CHOOSE CASE dwo.name column or commented Create | Agent |
| TriggerEvent, PostEvent, Dynamic, SetSQLSelect, Modify retrieve | Unresolved inferred; runtime-built targets unknown; changed SQL overrides declaration | POST after event, TRIGGER immediate | Agent |
