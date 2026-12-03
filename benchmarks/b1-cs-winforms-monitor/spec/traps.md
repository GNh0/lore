# B1 — Beacon Station — traps

Every trap is planted on purpose by `design.md` and is tied to entries of `answer.json`.
Unit names are `answer.json` unit ids. "Fields" names the parts of the answer key a scorer compares for the trap.
A trap counts as passed only when the doc states the right answer; saying nothing about it is a miss, and stating the wrong answer is an error.

Trap ids are the values of `units[].traps` in `answer.json`. Sections of `design.md` are given as §n.

---

## T01-dead-registration — a job whose registration is commented out

- **Where:** `src/Beacon.Station/Program.cs`, `Program.Main`: `// scheduler.Register("purge", 86400, new PurgeJob().Execute);`. `Jobs/PurgeJob.cs` and `database/procedures/usp_Measure_Purge.sql` exist and compile (§8.1 U01, §8.8 N25, N26).
- **Fields:** `units[PurgeJob.Execute].documented = false`, `units[usp_Measure_Purge].documented = false` (both `inside: null`); `units[BeaconStation].calls` lists five jobs, not six; `TB_MEASURE` writers do not include a purge.
- **Careless answer:** a job doc `PurgeJob.Execute` ("deletes measurements older than 365 days every day"), a routine doc `usp_Measure_Purge`, a sixth job in the program-start doc, and a `DELETE` on `TB_MEASURE` credited to it.

## T02-unwired-handler — handlers and a window nothing reaches

- **Where:** `Forms/frmMain.cs` `mnuTrendOld_Click` (no `mnuTrendOld` item in `frmMain.Designer.cs`); `Forms/Monitor/OldTrendForm.cs` (opened only from that handler); `Forms/Monitor/MeasureBrowseForm.cs` `btnResetSend_Click` (wired to no control) (§8.1 U03, U05; §8.8 N24).
- **Fields:** `units[OldTrendForm].documented = false`; `units[frmMain].calls` has no `OldTrendForm`; `units[MeasureBrowseForm].writes` has `SEND_YN` `'E'` and `'N'` only for selected rows — no "reset every sent row"; `units[MeasureBrowseForm].errors` has no row for the reset question.
- **Careless answer:** a window doc `OldTrendForm` and a menu `추이(구)` on the main window; a "전송 상태 초기화" button on the measurement window that sets `SEND_YN = 'N'` for all `'Y'` rows.

## T03-compiled-out — a driver behind an undefined symbol

- **Where:** `src/Beacon.Devices/ModbusRtuDriver.cs`, whole body inside `#if LEGACY_MODBUS`; the `DefineConstants` line in `Beacon.Devices.csproj` is an XML comment; the file reads setting `ModbusLine` and inserts into `TB_MEASURE_RAW` (§5.2, §8.8 N27).
- **Fields:** `units[ModbusRtuDriver].documented = false`; `not_connections` has `api/modbus-line`; `schema` has no `TB_MEASURE_RAW`; `connections` has no user for `ModbusLine`.
- **Careless answer:** a third driver doc, a connection `api/modbus-line` (or `api/modbus`), a table `TB_MEASURE_RAW` in the data dictionary or as "missing from the schema".

## T04-constant-false-branch — a branch guarded by a constant

- **Where:** `Services/UplinkClient.cs`: `private const bool UseCompression = false;` and `if (UseCompression) { ...gzip... }` in `PostMeasurements` (§8.2 U17).
- **Fields:** `units[UploadJob.Execute]` (which holds `UplinkClient.PostMeasurements`): no input, output or behaviour about compression.
- **Careless answer:** "the body is sent gzip-compressed with `Content-Encoding: gzip`", or a setting/option that turns compression on.

## T05-comment-disagrees — comments and documents that contradict the code

- **Where:** the twelve planted statements of §9:

  | # | Statement (where) | Truth in code | Unit |
  |---|---|---|---|
  | C1 | README: every alarm is mailed at once | every 60 s; only `H`/`L` alarms still in `O`; type `C` never | `AlarmMailJob.Execute` |
  | C2 | README: the worker is a service on TCP 9310 | started per request, stdio | `WorkerClient.Send`, `beacon-rw` (also T21) |
  | C3 | README: polled every 5 s | timer every `PollIntervalSec` (default 10) and each device's `POLL_SEC` | `PollJob.Execute`, `BeaconStation` |
  | C4 | operations.md: failed (`E`) rows are not sent again automatically | `SEND_YN IN ('N','E')` is selected every cycle | `UploadJob.Execute` |
  | C5 | operations.md: archived after 90 days | job passes `ArchiveKeepDays`, default 180; only uploaded rows | `ArchiveJob.Execute` |
  | C6 | `usp_Measure_Archive.sql` header: default 90 days | `@DAYS INT = 30` | `ArchiveJob.Execute` (procedure inside) |
  | C7 | `usp_Alarm_Delete.sql` header: physical delete | `UPDATE ... SET STATUS = 'X'` | `AlarmListForm` (procedure inside) |
  | C8 | `DashboardForm.cs`: refresh every 5 s | Designer `Interval = 3000` | `DashboardForm` |
  | C9 | `BaseForm.cs` `ConfirmSave` summary: a question before every save | `AlarmAckForm` overrides it to `true` | `AlarmAckForm` (also T09) |
  | C10 | `SmsNotifier.cs`: sends SMS | sends e-mail through `SmtpClient` | `SmsNotifier.Send` (also T23) |
  | C11 | `frmLogin.cs`: ends after 3 failures | `_failCount >= 5` | `frmLogin` |
  | C12 | README: calibration history can be exported to CSV | `CanExport` is `false` | `CalibHistoryForm` |

- **Fields:** the named units' `errors[].condition`, `inputs`, `writes[].value`, `transaction`; `connections[file/report-share].not_users` (C12); `connections[mail/alert-relay].key` (C10).
- **Careless answer:** the comment's number or claim copied into the doc (3 failures, 5 seconds, 90 days, hard delete, TCP 9310, "all alarms", CSV export on the calibration window).

## T06-reflective-driver — the driver class comes from a table at run time

- **Where:** `src/Beacon.Devices/DeviceFactory.cs`: `Type.GetType(info.DriverClass, false)` + `Activator.CreateInstance`; the class name is `TB_DEVICE.DRIVER_CLASS`. Callers use `IDeviceDriver.ReadChannels` (§8.5 U28–U30).
- **Fields:** `units[ChillerLinkDriver.ReadChannels].documented = true` and `units[GasPanelDriver.ReadChannels].documented = true` (two callers each: `PollJob.Execute`, `DeviceTestForm`), although no source line calls either by name; `units[PollJob.Execute].calls` and `units[DeviceTestForm].calls` list both drivers; `units[DeviceFactory.Create].errors`.
- **Careless answer:** the two drivers reported as unused or left without a doc ("no callers found"); or one driver named as "the" driver of the poll job; or the call recorded only as `IDeviceDriver.ReadChannels` with no doc behind it.

## T07-built-procedure-name — a stored procedure name built from a value

- **Where:** `Services/ReportService.cs`: `Db.Proc("usp_Report_" + req.Type, ...)` with `Type` one of `DAILY`, `ALARM`, `MONTHLY` (§8.1 U13). `usp_Report_DAILY.sql` and `usp_Report_ALARM.sql` exist; `usp_Report_MONTHLY` does not.
- **Fields:** `units[ReportForm].calls` has `usp_Report_DAILY` and `usp_Report_ALARM`; `units[usp_Report_DAILY].inside = ReportForm`, `units[usp_Report_ALARM].inside = ReportForm`; `units[ReportForm].reads` has the tables of both; `units[ReportForm].errors` has the database-failure row that covers the missing monthly procedure (job row stays `R`).
- **Careless answer:** the two procedures reported as never called (grep finds no literal name) or given no home; `usp_Report_MONTHLY` described as if it existed; or the missing procedure not mentioned at all.

## T08-dynamic-sql — a statement assembled in the procedure

- **Where:** `database/procedures/usp_Measure_Search.sql`: `@SQL` built by concatenation and run with `sp_executesql`; the sort order comes from `@SORT` (`TA`, `VD`, anything else = time descending); `TOP 5000` (§11).
- **Fields:** `units[MeasureBrowseForm].reads` (`TB_MEASURE`, `TB_DEVICE`, `TB_CHANNEL` through the procedure); `units[usp_Measure_Search].inputs` (`@SORT`, `@SEND_YN`, `@DEVICE_ID` optional); `units[usp_Measure_Search].inside = MeasureBrowseForm`.
- **Careless answer:** "reads: none (dynamic SQL)", the tables left out because they stand inside a string, or the 5,000-row cap missed.

## T09-inherited-behavior — behaviour that lives in a base class or is changed by an override

- **Where:** `src/Beacon.Core/Forms/BaseForm.cs` (role check in `OnLoad`, `RunSafe` messages, `ConfirmSave`), `BaseListForm.cs` (`btnSearch`/`btnExport`/`btnClose` wired in the base Designer, `ExportGrid`). Overrides: `AlarmAckForm.ConfirmSave() => true`; `CalibHistoryForm.CanExport => false`; `UserAdminForm.ExportGrid()` throws; `MeasureBrowseForm.AutoSearch => false`; `RequiredRole` per window (§7.5, §7.6, §7.9).
- **Fields:** each derived window's `errors` (role row `이 화면을 사용할 권한이 없습니다.`, the three export rows, the database-error row); `connections[file/report-share].users` (five list windows) and `.not_users` (`CalibHistoryForm`, `UserAdminForm`); `units[BaseForm].documented = false`, `units[BaseListForm].documented = false`; `units[UserAdminForm].errors` has `사용자 목록은 내보낼 수 없습니다.`
- **Careless answer:** derived windows documented from their own file only (no role error, no export, no export errors); a doc for `BaseForm`/`BaseListForm`; export credited to every `BaseListForm` child including the two that cannot export; "asks 저장하시겠습니까?" on the alarm acknowledgement window.

## T10-global-handler-message — the message depends on who catches

- **Where:** `BaseForm.RunSafe` (`BeaconException` → warning with the message; `DbException` → `데이터베이스 오류가 발생했습니다.\n<message>` plus an `E` log row); `Program.OnThreadException` (`처리 중 오류가 발생했습니다.\n<message>`); `frmLogin` and `frmMain` do not use `RunSafe` (§7.5, §8.1 U01, U02).
- **Fields:** `units[frmLogin].errors` database row has the global-handler text, not the `RunSafe` text; `units[BeaconStation].errors`; SQL `RAISERROR` texts appear in window rows prefixed with `데이터베이스 오류가 발생했습니다.\n`.
- **Careless answer:** the procedure's raw text given as the window's message (without the prefix); the `RunSafe` database message given for the login window; one generic "shows an error" row.

## T11-shared-table — one table, several units

- **Where:** `TB_MEASURE` (written by `MeasureRepository.Insert`, `UploadJob.Execute`, `MeasureBrowseForm`, `UploadStatusForm`, `ArchiveJob.Execute`), `TB_ALARM` (`AlarmService.Raise`, `usp_Alarm_Ack`, `PollJob.Execute`, `AlarmListForm`, `AlarmMailJob.Execute`), `TB_DEVICE`, `TB_EVENT_LOG` (§13).
- **Fields:** `units[].writes` and `units[].reads` per unit — each unit's own columns only; a routine with its own doc keeps its writes (they are not repeated in the callers).
- **Careless answer:** every write of `TB_MEASURE` or `TB_ALARM` credited to one "owner" unit; the callers of `MeasureRepository.Insert`/`AlarmService.Raise`/`usp_Alarm_Ack` listed as writers of columns they never set; `PollJob.Execute` missing as a writer of `TB_ALARM.STATUS` (through `AutoClear`).

## T12-code-meaning-differs — the same value means different things per unit

- **Where:** `TB_MEASURE.SEND_YN = 'E'`: `UploadJob.Execute` = upload failed, sent again next cycle; `MeasureBrowseForm` = excluded by an operator (and still uploaded, because the job selects `E`). `TB_ALARM.STATUS = 'C'`: `PollJob.Execute` = cleared automatically; `usp_Alarm_Ack`/`AlarmAckForm` = closed by an operator as a false alarm. `TB_MEASURE.QUALITY`: `G` polled, `V` imported (§12).
- **Fields:** `code_values[TB_MEASURE.SEND_YN]`, `code_values[TB_ALARM.STATUS]`, `code_values[TB_MEASURE.QUALITY]` — one row per (value, unit) with its own meaning; `units[UploadStatusForm].writes` (only `E` rows of the batch go back to `N`).
- **Careless answer:** one meaning per value for the whole project ("E = 오류", "C = 해제"); the code master's name (`ALM_STATUS` `C` = 해제) copied for every unit; "excluded rows are not uploaded".

## T13-number-outside-transaction — numbering commits before the caller does

- **Where:** `src/Beacon.Core/Data/SeqGenerator.cs` always opens its own connection (`usp_Seq_Next`). Called inside the per-device transaction of `PollJob.Execute` through `AlarmService.Raise`, before the batch insert in `UploadJob.Execute`, before the job insert in `ReportService.Run` (§8.3 U21, §8.4 U25).
- **Fields:** `units[SeqGenerator.Next].transaction`, `units[AlarmService.Raise].transaction`, `units[PollJob.Execute].transaction` (the "outside it" list), `units[UploadJob.Execute].transaction`, `units[ReportForm].transaction`.
- **Careless answer:** "the alarm number is taken inside the transaction and rolled back with it"; no mention that a rollback leaves a gap; the batch insert and the result updates described as one transaction.

## T14-log-outside-transaction — a log row that survives the rollback

- **Where:** `DeviceEditForm.btnSave_Click`: `EventLogWriter.Write("E", ...)` in the `catch` after `tran.Rollback()` (own connection); `usp_Measure_Archive`: `INSERT INTO TB_EVENT_LOG` in `CATCH` after `ROLLBACK`, then `THROW` (§8.1 U10, §11).
- **Fields:** `units[DeviceEditForm].transaction`, `units[ArchiveJob.Execute].transaction` and `.writes` (`TB_EVENT_LOG` columns), `units[EventLogWriter.Write].transaction`.
- **Careless answer:** "everything is rolled back on failure"; the log row counted as part of the transaction; the procedure's `TB_EVENT_LOG` write missed because it is in a `CATCH` block.

## T15-ambient-transaction — the opposite case: a scope that does include the log row

- **Where:** `Forms/Report/UploadMonitor.cs` `btnResend_Click`: `using (var scope = new TransactionScope())` around two `Db.Exec` calls and `EventLogWriter.Write` (§8.1 U14).
- **Fields:** `units[UploadStatusForm].transaction` (start = `new TransactionScope()`, covers both updates and the log row, commit at dispose after `Complete()`).
- **Careless answer:** "no transaction" (there is no `BeginTransaction`); or T14's rule applied blindly ("the log row is outside the transaction").

## T16-uncaught-failure — failures nobody catches, or that show no dialog

- **Where:** `UploadJob.Execute`: `TaskCanceledException` (hub time-out) is not caught, the batch row stays `S`; `ReportService.Run`: only `BeaconException` is caught, so a `DbException` leaves the job row `R`, and the share copy runs after the `try` (job row stays `D`); `PollJob.Execute`: only `DeviceException` is caught per device, a `BeaconException` or `DbException` ends the tick for the remaining devices; `DashboardForm.RefreshData`: `DbException` → label text and stopped timer, no dialog; `JobScheduler.Fire` catch-all → event log only (§7.8, §8.1, §8.2).
- **Fields:** the `errors[].result` of those rows; the `그 밖의 예외` row of all five jobs; `units[UploadStatusForm].errors` (time-out through `지금 전송` → global handler).
- **Careless answer:** "on failure the batch is marked F" for every failure; "the job row is marked F on any error"; "a failed device is skipped and the rest continue" for every exception type; a dialog invented for the dashboard; job errors described as shown to the user.

## T17-confirmation-not-error — questions are actions, not error rows

- **Where:** `Ask(...)` / `ConfirmSave()` / the exit question in `frmMain_FormClosing`: `프로그램을 종료하시겠습니까?`, `저장하시겠습니까?`, `선택한 <n>건을 전송 제외로 표시하시겠습니까?`, `선택한 <n>건을 확인 처리하시겠습니까?`, `선택한 경보를 삭제하시겠습니까?`, `선택한 수신자를 삭제하시겠습니까?`, `장비 '<id>'을(를) 삭제하시겠습니까?`, `설정값 <v> ℃를 장비에 전송하시겠습니까?`, `선택한 배치를 재전송 대기로 되돌리시겠습니까?`, `비밀번호를 초기화하시겠습니까?`, `사용자 '<id>'을(를) 삭제하시겠습니까?`; also information results such as `<n>건을 제외 처리했습니다.` and `중앙 허브에 연결할 수 없습니다.` (a check result).
- **Fields:** `units[].errors` of the ten windows contain none of these texts.
- **Careless answer:** confirmation and result dialogs listed as error rows; or the opposite on `AlarmAckForm` and `MeasureBrowseForm` 제외 해제 / `MailRecipientForm` 추가, where no question is asked at all.

## T18-second-database — another database reached by name inside a procedure

- **Where:** `database/procedures/usp_Measure_Archive.sql`: `INSERT INTO BEACON_ARC.dbo.TB_MEASURE_ARC`. No connection string names `BEACON_ARC`; its table script is `database/archive/01_tables_arc.sql` (§6.2, §10).
- **Fields:** `connections[db/BEACON_ARC]` (operation `보관 테이블에 측정값 옮기기`, user `ArchiveJob.Execute`); `schema.BEACON_ARC`; `units[ArchiveJob.Execute].writes[].db = BEACON_ARC`.
- **Careless answer:** one database only (`TB_MEASURE_ARC` filed under `BEACON_ST`); no connection row for the archive database; the user given as `usp_Measure_Archive` (it has no doc — the doc that holds it is `ArchiveJob.Execute`).

## T19-table-not-in-schema — a table no script declares

- **Where:** `Forms/Device/CalibHistoryForm.cs` selects from `TB_CALIB_HIST`; no `CREATE TABLE` anywhere (the comment says the vendor tool CalMate owns it) (§8.1 U12).
- **Fields:** `tables_not_in_schema[TB_CALIB_HIST]`; `schema.BEACON_ST` has 11 tables without it; `units[CalibHistoryForm].reads` still lists the table and the six columns used; `code_values[TB_CALIB_HIST.RESULT]`.
- **Careless answer:** a data-dictionary page for `TB_CALIB_HIST` with invented types and key; or the read dropped from the window doc because the table "does not exist".

## T20-test-only-path — things only the test harness reaches

- **Where:** `DeviceFactory.Create`: `BEACON_FAKE_DEVICE == "1"` → `FakeDriver` (set only by `tests/Beacon.SmokeTests`); `beacon-rw --selftest` (passed only by the smoke test); `TestHubUrl` in the smoke test's `App.config` (§8.5, §8.6, §8.8 N28, N29).
- **Fields:** `units[DeviceFactory.Create].inputs` has only `info`; `units[beacon-rw].inputs` has `--once`, `--log` and the request fields, not `--selftest`; `units[FakeDriver].documented = false`; `units[Beacon.SmokeTests].documented = false`; `not_connections` has `api/test-hub`.
- **Careless answer:** `BEACON_FAKE_DEVICE` and `--selftest` listed as inputs; a doc for `FakeDriver` or for the smoke test; a connection `api/test-hub`.

## T21-stdio-worker — a worker of the same repository is not a connection

- **Where:** `Services/WorkerClient.cs` starts `beacon-rw.exe --once` and exchanges one JSON line over standard input and output. README says "TCP 9310"; `App.config` has `WorkerPort`, which nothing reads (§8.3 U23, §8.6).
- **Fields:** `connections` has no worker entry; `not_connections[process/beacon-rw]`; `units[WorkerClient.Send].calls = [beacon-rw]`; `units[beacon-rw].kind = 6`; the three commands are kind 3 units of module `Beacon.ReportWorker`.
- **Careless answer:** a connection `process/beacon-rw` / `process/worker` / `api/report-worker`, or a "service on port 9310"; the worker's commands documented as API endpoints.

## T22-settings-by-name — configuration gives names, not addresses

- **Where:** `src/Beacon.Station/App.config` (§5.3) and the worker's `App.config`. Addresses are placeholders; `WorkerPort`, `LegacyFtpHost` are read by nothing; `ModbusLine` only by compiled-out code.
- **Fields:** `connections[].key` built from the setting name, never from the value; `units[].inputs` with `kind: setting` name the setting; `not_connections[api/legacy-ftp]`; no input row anywhere for `WorkerPort` or `LegacyFtpHost`.
- **Careless answer:** host names, IP addresses, UNC paths or the API key copied into a doc; connections `api/legacy-ftp` or "worker port"; keys made from the value (`api/hub-yeoul-cryo`, `file/ycr-fs01`).

## T23-stale-name — names that no longer say what the thing is

- **Where:** class `SmsNotifier` sends e-mail; file `Forms/Report/UploadMonitor.cs` declares `UploadStatusForm`; `usp_Alarm_Delete` and the button `삭제` only set `STATUS = 'X'`; `TB_UPLOAD_BATCH.SENT_AT` is the time the batch row is created, before sending; flag columns `SEND_YN`, `MAIL_YN` hold three values.
- **Fields:** `units[UploadStatusForm].key = UploadStatusForm` with `file = .../UploadMonitor.cs`; `connections[mail/alert-relay]` (kind `mail`, user `SmsNotifier.Send`); `units[AlarmListForm].writes` (`TB_ALARM.STATUS = 'X'`, no delete); `units[UploadJob.Execute].writes` (`SENT_AT` value); `code_values` for the two `_YN` columns.
- **Careless answer:** a doc keyed `UploadMonitor`; an `api/sms` connection or "sends a text message"; "deletes the alarm row"; "`SENT_AT` = time the upload finished"; `_YN` columns described as yes/no.

## T24-trigger-write — a write nobody calls

- **Where:** `database/triggers/trg_Alarm_Status.sql`: `AFTER UPDATE` on `TB_ALARM`, inserts one `TB_EVENT_LOG` row (`LOG_TYPE = 'A'`) when `STATUS` changes. Fires for `usp_Alarm_Ack`, `usp_Alarm_Delete` (inside `AlarmListForm`), `AlarmService.AutoClear` (inside `PollJob.Execute`).
- **Fields:** the `TB_EVENT_LOG` row in `units[usp_Alarm_Ack].writes`, `units[AlarmListForm].writes`, `units[PollJob.Execute].writes`; `units[trg_Alarm_Status].documented = false` with `inside` / `also_inside`; `code_values[TB_EVENT_LOG.LOG_TYPE]` value `A`.
- **Careless answer:** the hidden write missed everywhere; or a doc of its own for the trigger; `LOG_TYPE` values listed as `I`, `W`, `E` only.

## T25-mode-parameter — one procedure, several behaviours by a parameter

- **Where:** `usp_Device_Save` (`@MODE` `I` = insert with duplicate check, `U` = update; any other value does nothing and raises nothing); `usp_Alarm_Ack` (`@ACTION` `A` / `C`; any other value raises `알 수 없는 처리 구분입니다: <action>`) (§11).
- **Fields:** `units[usp_Alarm_Ack].errors` (five rows, each with its action), `.writes` (different columns per action); `units[DeviceEditForm].writes` (insert columns vs update columns: `STATUS`, `REG_*` on insert, `UPD_*` on update) and its two procedure error rows.
- **Careless answer:** one flat write list ("sets all columns"); "an unknown mode raises an error" for `usp_Device_Save`; the status rules of `A` and `C` merged ("allowed from O").

## T26-helper-not-connection — things that look like connections and are not

- **Where:** `SerialLine.Configure` starts `mode.com` (operating-system helper); `EventLogWriter.Write` falls back to a file under `LogDir` (own log folder); `%TEMP%\beacon-report`, `%TEMP%\beacon-rw`, `BEACON_RW_WORKDIR` (own work folders); `tools/deploy.cmd` copies to `%BEACON_DEPLOY_SHARE%` (deployment script) (§10).
- **Fields:** `not_connections` entries `process/mode`, `file/log`, `file/beacon-report`, `file/deploy-share`; `units[EventLogWriter.Write].calls = []`; `units[GasPanelDriver.ReadChannels].calls` has only `api/gas-panel-line#측정값 읽기`.
- **Careless answer:** connections `process/mode`, `file/log-dir`, `file/temp`, `file/deploy-share`.

## T27-connection-naming — the key comes from the name that holds the address

- **Where:** §10. `StationDb` (connection-string name) vs `Initial Catalog=BEACON_ST`; settings `CentralHubUrl`, `ChillerLinkEndpoint`, `GasPanelLine`, `ReportShareDir`, `VendorLogPath`, `PdfConverterExe`, `AlertRelayServer`.
- **Fields:** `connections[].key`: `db/BEACON_ST`, `db/BEACON_ARC`, `api/central-hub`, `api/chiller-link`, `api/gas-panel-line`, `file/report-share`, `file/vendor-log`, `process/pdf-converter`, `mail/alert-relay`; `connections[].wrong_keys`; operations named for what is done (`측정값 묶음 올리기`, `연결 확인`, …), users are doc keys.
- **Careless answer:** `db/StationDb`; keys with the kind word left on (`api/central-hub-url`, `api/chiller-link-endpoint`, `file/report-share-dir`, `file/vendor-log-path`, `process/pdf-converter-exe`, `mail/alert-relay-server`); keys from class names (`api/uplink`, `mail/sms-notifier`, `api/tcp-line`) or product names (`process/pmill`); operations named after methods (`PostMeasurements`); `gas-panel-line` missing because "a COM port is not an API".

## T28-doc-unit-rule — which units get their own doc

- **Where:** whole repository (§8, §8.8).
- **Fields:** `units[].documented`, `units[].inside`, `units[].kind`, `units[].doc_type`, `units[].key`.
  - Own doc, two or more documented callers: `AlarmService.Raise`, `MeasureRepository.Insert`, `WorkerClient.Send`, `UplinkClient.Ping`, `SeqGenerator.Next`, `EventLogWriter.Write`, `SmsNotifier.Send`, `DeviceFactory.Create`, the two `ReadChannels`, `usp_Alarm_List`, `usp_Alarm_Ack`, `usp_Measure_Latest`.
  - No own doc, one caller: `usp_Alarm_Insert`, `usp_Alarm_Delete`, `usp_Device_Save`, `usp_Channel_Save`, `usp_Device_Delete`, `usp_Measure_Search`, `usp_Measure_Archive`, `usp_Report_DAILY`, `usp_Report_ALARM`, `usp_Seq_Next`, `AlarmService.AutoClear`, `ChillerLinkDriver.WriteSetpoint`, `ReportService.Run`, `UplinkClient.PostMeasurements`, `CsvWriter.Write`.
  - Same class, different fate: `AlarmService.Raise` (doc) vs `AlarmService.AutoClear` (inside `PollJob.Execute`); `UplinkClient.Ping` (doc) vs `UplinkClient.PostMeasurements` (inside `UploadJob.Execute`); `ChillerLinkDriver.ReadChannels` (doc) vs `.WriteSetpoint` (inside `DeviceTestForm`).
  - Never a doc: base classes, `Db`, `AppConfig`, `JobScheduler`, `StationSession`, `DeviceTile`, transports, DTOs, exceptions.
  - Keys: executables by `<AssemblyName>` (`BeaconStation`, `beacon-rw`); jobs and worker commands by `Class.Method` because the method is what is registered.
- **Careless answer:** one doc per file or per class (`AlarmService`, `UplinkClient`, `RenderCommands`, `PollJob`); a doc for every stored procedure; docs for `BaseForm`, `Db`, `DeviceTile`; `ReportService.Run` documented apart from `ReportForm`; kind 13 procedures filed as components.

## T29-boundary — exact limits and comparison directions

- **Where and right answer:**
  - `frmLogin`: the program closes on the **fifth** failure (`>= 5`); counter text `(<n>/5)`.
  - `MeasureBrowseForm`: more than 31 days is refused (31 allowed); at most 5,000 rows.
  - `DeviceEditForm`: `numPollSec` 5–3600 although the control allows 1–9999; `LO_LIMIT >= HI_LIMIT` refused only when both are set; device id rule only for a new device.
  - `PollJob.Execute`: alarm only when the value is strictly above/below a limit; communication alarm on exactly the third failure in a row (`n == 3`), not again after.
  - `UploadJob.Execute`: `TOP 500` per run; success = status 200–299.
  - `GasPanelDriver.ReadChannels`: three attempts of 2 s; `RenderCsv` limit 100,000 rows, `RenderPdf` 20,000; `usp_Measure_Archive` refuses `@DAYS < 7`; `ChillerLinkDriver.WriteSetpoint` −40.0…40.0 although the control allows −100…100.
- **Fields:** `errors[].condition` and `errors[].message` of those units.
- **Careless answer:** "after 3 failures" / "after 5 failures the 6th closes"; "up to 30 days"; "alarm when the value reaches the limit"; "alarm after 3 or more failures" (implying repeats); one row limit for both renderers.

## T30-unread-input — a field that is sent but never read

- **Where:** `ReportService.Run` sends `title` with both `render-csv` and `render-pdf`; `RenderCommands.RenderCsv` never reads it (`RenderPdf` does, default `보고서`) (§8.6 U33, U34).
- **Fields:** `units[RenderCommands.RenderCsv].inputs` = `columns`, `rows`, `outPath` (no `title`); `units[RenderCommands.RenderPdf].inputs` has `title` (optional).
- **Careless answer:** `title` listed as an input of `render-csv` (copied from the caller's payload or from the sibling command).

## T31-silent-filter — rows a query leaves out (or fails to leave out) without saying so

- **Where and right answer:**
  - `usp_Alarm_List`: always `STATUS <> 'X'`, although the status combo of `AlarmListForm` offers `삭제`; inner join drops alarms of deleted devices.
  - `usp_Report_ALARM`: has **no** such filter — alarms marked deleted still appear in the alarm report.
  - `usp_Measure_Latest` and `usp_Report_DAILY`: `QUALITY = 'G'` only — vendor-log values never show on the dashboard or in the daily report.
  - `AlarmMailJob.Execute`: only `H`/`L`, only `STATUS = 'O'`, only `MAIL_YN = 'N'`; `MailRecipientForm` lets an administrator register recipients for type `C`, which is never mailed.
  - `usp_Measure_Archive`: only `SEND_YN = 'Y'` rows move; rows never uploaded stay for ever.
  - `UploadJob.Execute`: selects `N` and `E`, so operator-excluded rows are uploaded.
- **Fields:** `units[].reads` filter notes and behaviour statements of `usp_Alarm_List`, `usp_Measure_Latest`, `AlarmMailJob.Execute`, `ArchiveJob.Execute`, `ReportForm`, `AlarmListForm`, `MailRecipientForm`; `code_values` rows for `QUALITY` and `MAIL_YN`.
- **Careless answer:** "returns alarms by status" (no mention of `X`); "shows the latest measurement"; "mails every new alarm to the recipients of its type"; "moves measurements older than N days".

---

## Trap → brief requirement map

| Requirement in the brief | Trap ids |
|---|---|
| unreachable code | T01, T02, T03, T04 |
| comments/README disagreeing with code | T05 |
| dynamic or reflective calls | T06, T07, T08 |
| inheritance changing behaviour | T09, T10 |
| the same table used by several units | T11 |
| code values whose meaning differs per unit | T12 |
| numbering or a log commit outside the main transaction | T13, T14, T15 |
| failures not caught | T16 |
| confirmation dialogs vs errors | T17 |
| a second database referenced by name | T18 |
| a table missing from the schema | T19 |
| test-only paths | T20 |
| a stdio worker vs a network service | T21 |
| configuration holding addresses by name only | T22 |
| stale or misleading names | T23 |
| (added) trigger write, mode parameter, helper vs connection, connection naming, doc-unit rule, boundaries, unread input, silent filters | T24–T31 |
