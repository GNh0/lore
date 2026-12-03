# B1 — Beacon Station — build and verification

Two readers: the **implementer** (sections 1–3: what must build and parse) and the **verifier** (sections 4–6: how to confirm that the code is what `answer.json` says).

Repository root = the folder that holds `spec/`. Everything is checked offline: no package download, no database, no device, no network.

## 1. What the implementer delivers

- Every file of `design.md` §3, and no other file. No `.resx`, no `.slnx`, no NuGet package, no DevExpress, no test framework.
- `Beacon.sln` is a classic solution file listing the five projects. With .NET SDK 10 `dotnet new sln` writes `.slnx` by default; use `dotnet new sln --format sln -n Beacon` and `dotnet sln Beacon.sln add <each .csproj>`.
- All projects target `net8.0-windows` through `Directory.Build.props` (§5.1) and set `<UseWindowsForms>true</UseWindowsForms>`; that is what brings `System.Configuration.ConfigurationManager` without a package.
- APIs that are available with zero packages and must be used as the design says:
  - database: `System.Data.Common` only. `Db` registers the provider by name once — `DbProviderFactories.RegisterFactory("Microsoft.Data.SqlClient", "Microsoft.Data.SqlClient.SqlClientFactory, Microsoft.Data.SqlClient")` (the string overload, so nothing has to resolve at build time) — and creates connections from the `providerName` of the connection string `StationDb`. Do not reference `Microsoft.Data.SqlClient` or `System.Data.SqlClient` as a package.
  - HTTP: `System.Net.Http.HttpClient` with the synchronous `Send`.
  - JSON: `System.Text.Json`.
  - mail: `System.Net.Mail.SmtpClient`.
  - ambient transaction: `System.Transactions.TransactionScope`.
  - serial line: `FileStream` on `\\.\COMn` plus `mode.com`; `System.IO.Ports` is **not** available without a package.
- The program is read, not run. Nothing may need a server to compile.

## 2. Build check

Tools on the machine: .NET SDK 9 or 10 with the .NET 8 targeting packs for `Microsoft.NETCore.App` and `Microsoft.WindowsDesktop.App` (present in the local NuGet cache / SDK packs).

```
dotnet build Beacon.sln -nologo -v q --source "%USERPROFILE%\.nuget\packages"
```

(PowerShell: `--source "$env:USERPROFILE\.nuget\packages"`.) The `--source` argument keeps restore away from the network; the solution has no package to restore.

Pass = `0 Error(s)`. Warnings are allowed, but must not come from added code paths; `CA1416` and `CS0162` are silenced on purpose (§5.1 — the unreachable `if (UseCompression)` branch must stay).

Then confirm the two declared executable names: `src/Beacon.Station/bin/Debug/net8.0-windows/BeaconStation.exe` and `src/Beacon.ReportWorker/bin/Debug/net8.0-windows/beacon-rw.exe` exist.

The compiled-out driver must also be valid C#. Check it once and throw the output away:

```
dotnet build src/Beacon.Devices/Beacon.Devices.csproj -nologo -v q -p:DefineConstants=LEGACY_MODBUS -o "%TEMP%\b1-modbus-check" --source "%USERPROFILE%\.nuget\packages"
```

Pass = `0 Error(s)`. Do not commit a change that defines the symbol.

## 3. SQL parse check

Every `.sql` file under `database/` must parse as T-SQL (SQL Server 2022 grammar), batch by batch. No server is used.

```
powershell.exe -NoProfile -ExecutionPolicy Bypass -File spec\tools\check-sql.ps1 -Path database
```

The script loads `Microsoft.SqlServer.TransactSql.ScriptDom.dll` from an installed SQL Server Management Studio (or DAC) folder and parses each file with `TSql160Parser`. Pass = last line `SQL-PARSE: PASS 19/19 files` (3 table/seed scripts, 1 archive script, 14 procedures, 1 trigger). When the DLL is not found the script says so (`SQL-PARSE: ERROR ...`); then point it at any copy of ScriptDom, or parse the files with another T-SQL parser. Never run the scripts against a server for this check.

The SQL bodies printed in `design.md` §6 and §11 were parsed with this script before the design was handed over (17 of 17 blocks pass), so a parse error in the repository is a transcription error.

## 4. Static verifier

```
python spec/tools/verify.py
```

It reads `spec/answer.json`, `spec/design.md` §3 and the repository, and prints one line per problem and a last line `B1-VERIFY: PASS n/n checks, w warnings` or `B1-VERIFY: FAIL ...`.

| Group | What it compares |
|---|---|
| A | every file of design §3 exists; no file outside the list; every `units[].file` exists; no `.slnx`, no `.resx` |
| B | every literal part of every `errors[].message` stands in the files of its unit (own file, Designer file, units inside it, base forms and `Program.cs` for inherited and global messages); and the reverse — every Korean text thrown or raised in live source is in the key (an extra validation fails here) |
| C | every `inputs[].name` stands in the unit's files; every setting input is a key of the right `App.config`; the Station `App.config` has exactly the 21 keys of design §5.3 in order, one connection string `StationDb` with `Initial Catalog=BEACON_ST` |
| D | every table in a unit's `reads`/`writes` is named in the unit's files; a table named in the unit's own file but absent from the key is a warning to read |
| E | `CREATE TABLE` columns and primary keys equal `schema`; no undeclared extra table; `TB_CALIB_HIST` in no script; the code-master seed rows |
| F | the twelve planted statements of design §9, verbatim, in their files |
| G | trap markers: commented-out registration, unwired handlers, `#if LEGACY_MODBUS`, constant-false branch, the numbers the comments contradict, reflection in `DeviceFactory`, built procedure name and missing `usp_Report_MONTHLY`, `sp_executesql`, the three overrides, no `RunSafe` in the two old windows, log after rollback, the single `TransactionScope`, the narrow `catch` clauses, the three-part archive name, test-only hooks, stdio worker, stale names, trigger, `mode.com`, boundaries, `title` not read by `RenderCsv`, silent filters |
| H | procedure files = procedures of the key; every procedure named in C# has a script; each procedure is named by exactly the callers the key lists (this is what makes "one caller → inside the caller" and "two callers → own doc" true) |
| I | every setting a connection is named from is read by live code; every connection user is a documented unit |
| J | `net8.0-windows`, five projects, no `PackageReference`, `UseWindowsForms`, the two `AssemblyName` values, Station does not reference the worker project, no DevExpress |

A `[FAIL]` line names the group, the unit and the text. Fix the code, not the key — unless the design itself is wrong, in which case fix `design.md` first, then `answer.json`, and say so in the hand-over.

Limits: the verifier matches text. It was exercised only against an empty repository before the code existed, so read a `[FAIL]` before trusting it: when the code is right and the script is wrong, correct the script and note it. A PASS does not prove behaviour — section 5 does.

## 5. Reading checklist (code = answer key)

Do these by reading the source. Each item names the answer-key field it confirms. Tick an item only after opening the file.

### 5.1 Units and doc-unit rule (`units[].documented`, `inside`, `kind`, `key`)

- [ ] `Program.Main` of `Beacon.Station` registers exactly five jobs as method groups (`new PollJob().Execute`, …) in the order of design §8.1; the sixth line is a comment.
- [ ] `frmMain.Designer.cs` has exactly the twelve menu items of design §8.1 U03; each opens the window the key lists in `units[frmMain].calls`.
- [ ] `Beacon.ReportWorker/Program.cs` registers exactly `ping`, `render-csv`, `render-pdf` to the three static methods of `RenderCommands`.
- [ ] For each of the thirteen routine docs (`doc_type: routine`), find its callers by search and confirm there are two or more documented callers — and for each of the fifteen "one caller" units of `traps.md` T28, confirm there is exactly one.
- [ ] `ChillerLinkDriver` and `GasPanelDriver` are constructed nowhere by name; `DRIVER_CLASS` values in `database/03_seed_devices.sql` name both.
- [ ] No class, window, job, command or procedure exists that is neither a unit of the key nor one of the supporting types named in the design (interfaces, DTOs, exceptions).

### 5.2 Inputs (`units[].inputs`)

- [ ] For every window: each control the handlers read is an input row, and each input row is read by a handler. Display-only labels and grids are not inputs.
- [ ] `required` matches the validation: an input is required when leaving it empty stops the action or the control cannot be empty.
- [ ] Stored procedures: parameters with a default are `required: false`, the others `true`; names and order equal design §11.
- [ ] `RenderCsv` does not read `title`; `DeviceFactory.Create` reads only `info.DriverClass`; `--selftest` and `BEACON_FAKE_DEVICE` are reached only from `tests/`.

### 5.3 Errors (`units[].errors`)

- [ ] For every documented unit, list the `throw`, `RAISERROR`, warning/error `MessageBox.Show` and `catch` sites in its files; each is one row of the key with the same text, and the key has no row without a site.
- [ ] Messages are character-exact (spaces, punctuation, `\n` position, the place of the concatenated value).
- [ ] No confirmation (`Ask`, `ConfirmSave`, the exit question) and no information result is in an `errors` list (`traps.md` T17 lists them all).
- [ ] The catch sites are as narrow as the design says: `PollJob` — `DeviceException` only; `UploadJob` — `HttpRequestException` only; `ReportService.Run` — `BeaconException` only, with `File.Copy` after the `try`; `AlarmMailJob` — `SmtpException` only; `VendorLogImportJob` — `IOException` only; `DashboardForm.RefreshData` — `DbException` only; `EventLogWriter.Write` — everything, twice.
- [ ] `BaseForm.RunSafe`, `Program.OnThreadException`, `Program.OnUnhandled`, `JobScheduler.Fire` produce the four shared texts/behaviours of design §7 and §8.1.

### 5.4 Reads, writes, transactions (`units[].reads`, `writes`, `transaction`)

- [ ] Every SQL statement in C# is, word for word, the statement printed in the design; every procedure body equals design §11.
- [ ] For each unit, the tables and columns of `reads`/`writes` equal the statements in its files (plus the procedures inside it); written values (`'E'`, `'N'`, `GETDATE()`, `NULL`, parameters) match `writes[].value`.
- [ ] Transaction boundaries: `PollJob` (one `BeginTransaction` per device after the read), `VendorLogImportJob` (one per file), `UploadJob` (one around the two result updates only), `DeviceEditForm` (one around device + channels; the two log calls outside), `UploadStatusForm` (`TransactionScope` around two updates and the log call), `usp_Device_Delete` and `usp_Measure_Archive` (inside the procedure). Nothing else opens a transaction.
- [ ] `SeqGenerator.Next` and `EventLogWriter.Write` take no transaction parameter and call the `Db` overloads without one.
- [ ] `trg_Alarm_Status` exists and nothing else writes `LOG_TYPE = 'A'`.

### 5.5 Connections (`connections`, `not_connections`)

- [ ] Each of the nine connections is reached by exactly the code the key's `sources` name, and by the documented units in `users` (follow the units inside them).
- [ ] `ExportGrid` is reachable in exactly five list windows: `CalibHistoryForm` hides the button (`CanExport`), `UserAdminForm` throws.
- [ ] Each `not_connections` entry is real in the code and is what the key says (stdio worker, `mode.com`, `LogDir`, work folders, unread settings, compiled-out driver, test URL, deploy script).
- [ ] No other outside target exists: search the live source for `HttpClient`, `TcpClient`, `SmtpClient`, `Process.Start`, `FileStream`, `File.`, `Directory.` and account for every hit.

### 5.6 Schema and code values (`schema`, `tables_not_in_schema`, `code_values`, `code_master`)

- [ ] Twelve `CREATE TABLE` statements (eleven in `01_tables.sql`, one in `archive/01_tables_arc.sql`) with the columns, order and keys of the key.
- [ ] `TB_CALIB_HIST` and `TB_MEASURE_RAW` are created nowhere; `usp_Report_MONTHLY` exists nowhere.
- [ ] For each `code_values` row, the named unit sets or filters that literal with that meaning (`SEND_YN 'E'` in `UploadJob` vs `MeasureBrowseForm`; `STATUS 'C'` in `AlarmService.AutoClear` vs `usp_Alarm_Ack`).
- [ ] `02_seed_codes.sql` holds exactly the twelve code rows of design §6.3.

### 5.7 Traps

- [ ] Walk `traps.md` T01–T31: for each, open the place named under **Where** and confirm the code shows the "right answer", not the "careless answer". The verifier's group G covers the mechanical part; the reading covers the meaning.
- [ ] No comment in the source explains a trap (no "dead code", "never called", "intentionally", "trap", "benchmark" notes), and no comment other than the twelve planted ones contradicts the code.

## 6. Verification record

The verifier reports, in this order: the build command and its last lines; the `LEGACY_MODBUS` build result; the `SQL-PARSE` line; the `B1-VERIFY` line with every `[FAIL]` and `[warn]` explained; the checklist of section 5 with the items that failed and the file and line of each difference; and any change made to `design.md`, `answer.json` or `spec/tools/` during verification, with the reason.
