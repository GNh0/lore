# B1 — Beacon Station (C# WinForms equipment monitoring) — design

Benchmark id: `b1-cs-winforms-monitor`. LORE profile the docs must be written with: `generic`.
This file is the single source of truth for the implementer. `answer.json` is derived from it; when the two disagree, this file is wrong and must be fixed first.

## 0. Rules for the implementer

1. Write exactly what this file says. Do not add validations, messages, `try/catch` blocks, logging, retries, settings, tables, columns, procedures or files that are not listed here. Do not "fix" anything described as a bug, a stale name, a dead path or a disagreement between a comment and the code: those are the benchmark.
2. Every message text, SQL statement, setting name, control name, class name, method name, file name and folder name is literal. Korean text is literal, including punctuation and spaces. `<x>` inside a message marks a run-time value concatenated at that place.
3. Comments named in section 9 ("planted comments") must be present verbatim. Other comments are free but must not contradict the code, and must not explain the traps.
4. No NuGet packages. Every project targets `net8.0-windows`. The solution must build offline (see `build.md`).
5. Nothing has to run against a real database, device, mail server or hub. Code must compile and read naturally; it is read, not executed.
6. Layout coordinates, sizes, colours and tab order in Designer files are free. Control names, control types, captions (`Text`), `Interval` values and event wiring are not.
7. No `.resx` files. No generated documentation. No unit-test framework.

## 1. Scenario

Yeoul Cryo Research Center (여울극저온연구센터, invented) runs cryogenic test bays. Each bay has one operator PC running **Beacon Station** (비콘 스테이션), a WinForms program that:

- polls lab equipment: chillers behind a "ChillerLink" protocol converter (TCP, ASCII line protocol) and gas detection panels on an RS-485 line (serial, framed ASCII with checksum);
- stores measurements and alarms in a local SQL Server database `BEACON_ST`, and moves old measurements into a second database `BEACON_ARC` on the same server;
- uploads measurements in batches to the centre's "Central Hub" REST service;
- imports CSV logs that the chiller vendor's own logger program (ChillView) drops into a folder;
- produces CSV/PDF reports through a small console worker (`beacon-rw.exe`) that it starts and talks to over standard input and output; the worker starts a third-party HTML-to-PDF converter (PaperMill, `pmill.exe`);
- writes list exports and finished reports to a shared folder;
- e-mails alarm notices through the centre's mail relay.

Users are operators (운영자), viewers (조회자) and administrators (관리자) of one station. All names (organization, product, people, hosts, tables) are invented.

## 2. Solution and modules

| Module (LORE module code = project name) | Project | Output | Role |
|---|---|---|---|
| `Beacon.Core` | `src/Beacon.Core/Beacon.Core.csproj` | library | Shared code: configuration, database helper, numbering, event log, base forms, mail sender, session state, CSV writer |
| `Beacon.Devices` | `src/Beacon.Devices/Beacon.Devices.csproj` | library | Device drivers and transports, driver factory |
| `Beacon.Station` | `src/Beacon.Station/Beacon.Station.csproj` | WinExe `BeaconStation.exe` | The desktop app: windows, background jobs, services |
| `Beacon.ReportWorker` | `src/Beacon.ReportWorker/Beacon.ReportWorker.csproj` | Exe `beacon-rw.exe` | stdio worker that renders report files |
| (none; LORE module `_`) | `database/` | SQL scripts | Tables, seed data, stored procedures, trigger |
| (not documented) | `tests/Beacon.SmokeTests/Beacon.SmokeTests.csproj` | Exe | Console smoke-test harness |

Project references: `Beacon.Devices → Beacon.Core`; `Beacon.Station → Beacon.Core, Beacon.Devices`; `Beacon.ReportWorker → Beacon.Core`; `Beacon.SmokeTests → Beacon.Core, Beacon.Devices`. `Beacon.Station` does **not** reference `Beacon.ReportWorker` (it starts the built exe by file name).

## 3. Folder tree (every file)

```
Beacon.sln
Directory.Build.props
README.md
.gitignore
docs/
  operations.md
database/
  01_tables.sql
  02_seed_codes.sql
  03_seed_devices.sql
  archive/
    01_tables_arc.sql
  procedures/
    usp_Alarm_Ack.sql
    usp_Alarm_Delete.sql
    usp_Alarm_Insert.sql
    usp_Alarm_List.sql
    usp_Channel_Save.sql
    usp_Device_Delete.sql
    usp_Device_Save.sql
    usp_Measure_Archive.sql
    usp_Measure_Latest.sql
    usp_Measure_Purge.sql
    usp_Measure_Search.sql
    usp_Report_ALARM.sql
    usp_Report_DAILY.sql
    usp_Seq_Next.sql
  triggers/
    trg_Alarm_Status.sql
tools/
  deploy.cmd
src/
  Beacon.Core/
    Beacon.Core.csproj
    BeaconException.cs
    Config/AppConfig.cs
    Data/Db.cs
    Data/SeqGenerator.cs
    Data/EventLogWriter.cs
    Forms/BaseForm.cs
    Forms/BaseForm.Designer.cs
    Forms/BaseListForm.cs
    Forms/BaseListForm.Designer.cs
    Mail/SmsNotifier.cs
    Session/StationSession.cs
    Util/CsvWriter.cs
  Beacon.Devices/
    Beacon.Devices.csproj
    IDeviceDriver.cs
    DeviceExceptions.cs
    DeviceFactory.cs
    ChillerLinkDriver.cs
    GasPanelDriver.cs
    FakeDriver.cs
    ModbusRtuDriver.cs
    Transport/TcpLine.cs
    Transport/SerialLine.cs
  Beacon.Station/
    Beacon.Station.csproj
    App.config
    Program.cs
    Controls/DeviceTile.cs
    Controls/DeviceTile.Designer.cs
    Forms/frmLogin.cs
    Forms/frmLogin.Designer.cs
    Forms/frmMain.cs
    Forms/frmMain.Designer.cs
    Forms/Monitor/DashboardForm.cs
    Forms/Monitor/DashboardForm.Designer.cs
    Forms/Monitor/MeasureBrowseForm.cs
    Forms/Monitor/MeasureBrowseForm.Designer.cs
    Forms/Monitor/OldTrendForm.cs
    Forms/Monitor/OldTrendForm.Designer.cs
    Forms/Alarm/AlarmListForm.cs
    Forms/Alarm/AlarmListForm.Designer.cs
    Forms/Alarm/AlarmAckForm.cs
    Forms/Alarm/AlarmAckForm.Designer.cs
    Forms/Alarm/MailRecipientForm.cs
    Forms/Alarm/MailRecipientForm.Designer.cs
    Forms/Device/DeviceListForm.cs
    Forms/Device/DeviceListForm.Designer.cs
    Forms/Device/DeviceEditForm.cs
    Forms/Device/DeviceEditForm.Designer.cs
    Forms/Device/DeviceTestForm.cs
    Forms/Device/DeviceTestForm.Designer.cs
    Forms/Device/CalibHistoryForm.cs
    Forms/Device/CalibHistoryForm.Designer.cs
    Forms/Report/ReportForm.cs
    Forms/Report/ReportForm.Designer.cs
    Forms/Report/UploadMonitor.cs
    Forms/Report/UploadMonitor.Designer.cs
    Forms/Admin/UserAdminForm.cs
    Forms/Admin/UserAdminForm.Designer.cs
    Jobs/JobScheduler.cs
    Jobs/PollJob.cs
    Jobs/UploadJob.cs
    Jobs/AlarmMailJob.cs
    Jobs/ArchiveJob.cs
    Jobs/VendorLogImportJob.cs
    Jobs/PurgeJob.cs
    Services/AlarmService.cs
    Services/MeasureRepository.cs
    Services/ReportService.cs
    Services/UplinkClient.cs
    Services/WorkerClient.cs
  Beacon.ReportWorker/
    Beacon.ReportWorker.csproj
    App.config
    Program.cs
    RenderCommands.cs
    WorkerCommandException.cs
tests/
  Beacon.SmokeTests/
    Beacon.SmokeTests.csproj
    App.config
    Program.cs
```

Namespaces follow folders: `Beacon.Core`, `Beacon.Core.Config`, `Beacon.Core.Data`, `Beacon.Core.Forms`, `Beacon.Core.Mail`, `Beacon.Core.Session`, `Beacon.Core.Util`, `Beacon.Devices`, `Beacon.Devices.Transport`, `Beacon.Station`, `Beacon.Station.Controls`, `Beacon.Station.Forms` (every form, whatever its subfolder), `Beacon.Station.Jobs`, `Beacon.Station.Services`, `Beacon.ReportWorker`, `Beacon.SmokeTests`.

## 4. Conventions (and the inconsistencies kept on purpose)

- Windows are `partial` classes with a `.Designer.cs` file. Newer windows are named `XxxForm` and inherit `BaseForm` or `BaseListForm` from `Beacon.Core`. The two oldest windows keep the old style: `frmLogin` and `frmMain` inherit `System.Windows.Forms.Form` directly and do not use `RunSafe`.
- One file is named after an older class name: `Forms/Report/UploadMonitor.cs` (+ `.Designer.cs`) declares `partial class UploadStatusForm`.
- Control prefixes: `txt`, `cbo`, `dtp`, `chk`, `rdo`, `num`, `btn`, `lbl`, `grid` (DataGridView), `tmr`, `mnu`.
- Event handlers are named `<control>_<Event>` and wired in the Designer with `+=`.
- Database access goes through `Beacon.Core.Data.Db` (provider-agnostic `System.Data.Common`). Stored procedures are called by a constant name with named tuple arguments, except in `ReportService` (name built at run time).
- SQL objects: tables `TB_*`, procedures `usp_<Entity>_<Verb>`, trigger `trg_*`. Columns are upper snake case. Audit columns `REG_DT`, `REG_USER`, `UPD_DT`, `UPD_USER` exist on `TB_USER`, `TB_DEVICE`, `TB_CHANNEL`; `TB_MAIL_RCPT` has only `REG_DT`, `REG_USER`. Flag columns end in `_YN`, but `TB_MEASURE.SEND_YN` and `TB_ALARM.MAIL_YN` hold more than Y/N.
- Each procedure file starts with `IF OBJECT_ID('dbo.<name>', 'P') IS NOT NULL DROP PROCEDURE dbo.<name>;` then `GO`, then `CREATE PROCEDURE`, and ends with `GO`.
- Settings are read only through `AppConfig.Get` / `AppConfig.GetInt` (app settings of the running exe's `App.config`) and `Db.Open` (the connection string named `StationDb`).
- User-facing text is Korean. Identifiers, log sources and SQL are English.
- Exceptions: `BeaconException` (business rule or user-fixable problem; its message is shown as is), `WorkerException : BeaconException`, `DeviceException` and `DeviceTimeoutException : DeviceException` (in `Beacon.Devices`), `WorkerCommandException` (in the worker).

## 5. Build files and configuration

### 5.1 `Directory.Build.props`

```xml
<Project>
  <PropertyGroup>
    <TargetFramework>net8.0-windows</TargetFramework>
    <LangVersion>latest</LangVersion>
    <Nullable>disable</Nullable>
    <ImplicitUsings>disable</ImplicitUsings>
    <TreatWarningsAsErrors>false</TreatWarningsAsErrors>
    <Company>Yeoul Cryo Research Center</Company>
    <Product>Beacon Station</Product>
    <Version>2.3.0</Version>
    <NoWarn>$(NoWarn);CA1416;CS0162</NoWarn>
  </PropertyGroup>
</Project>
```

### 5.2 Project files

| Project | Properties besides the shared ones | Items |
|---|---|---|
| `Beacon.Core.csproj` | `<UseWindowsForms>true</UseWindowsForms>` | none |
| `Beacon.Devices.csproj` | `<UseWindowsForms>true</UseWindowsForms>`; the XML comment `<!-- <DefineConstants>$(DefineConstants);LEGACY_MODBUS</DefineConstants> -->` (the symbol stays undefined) | `ProjectReference` to Core |
| `Beacon.Station.csproj` | `<OutputType>WinExe</OutputType>`, `<UseWindowsForms>true</UseWindowsForms>`, `<AssemblyName>BeaconStation</AssemblyName>`, `<RootNamespace>Beacon.Station</RootNamespace>` | `ProjectReference` to Core and Devices |
| `Beacon.ReportWorker.csproj` | `<OutputType>Exe</OutputType>`, `<UseWindowsForms>true</UseWindowsForms>`, `<AssemblyName>beacon-rw</AssemblyName>`, `<RootNamespace>Beacon.ReportWorker</RootNamespace>` | `ProjectReference` to Core |
| `Beacon.SmokeTests.csproj` | `<OutputType>Exe</OutputType>`, `<UseWindowsForms>true</UseWindowsForms>`, `<RootNamespace>Beacon.SmokeTests</RootNamespace>` | `ProjectReference` to Core and Devices |

All five use `Sdk="Microsoft.NET.Sdk"`. `UseWindowsForms` is what brings `System.Configuration.ConfigurationManager` in without a package. `Beacon.sln` is a classic `.sln` file (not `.slnx`) listing the five projects.

### 5.3 `src/Beacon.Station/App.config`

`<connectionStrings>` holds exactly one entry:

```xml
<add name="StationDb"
     connectionString="Data Source=(local);Initial Catalog=BEACON_ST;Integrated Security=True;TrustServerCertificate=True"
     providerName="Microsoft.Data.SqlClient" />
```

`<appSettings>` keys, in this order. Values are placeholders; the answer key uses names only.

| Key | Placeholder value | Read by |
|---|---|---|
| `StationId` | `YCR-ST-01` | `UploadJob.Execute` |
| `PollIntervalSec` | `10` | `Program.Main` (Station) |
| `ArchiveHour` | `2` | `ArchiveJob.Execute` |
| `ArchiveKeepDays` | `180` | `ArchiveJob.Execute` |
| `AlertMailEnabled` | `Y` | `AlarmMailJob.Execute` |
| `CentralHubUrl` | `https://hub.yeoul-cryo.example/api` | `UplinkClient` |
| `HubApiKey` | `REPLACE_ME` | `UplinkClient` |
| `ChillerLinkEndpoint` | `10.20.30.41:9001` | `ChillerLinkDriver` |
| `GasPanelLine` | `COM4,9600` | `GasPanelDriver` |
| `ModbusLine` | `COM2,19200` | only `ModbusRtuDriver` (compiled out) |
| `ReportShareDir` | `\\ycr-fs01\beacon\reports` | `BaseListForm.ExportGrid`, `ReportService.Run` |
| `VendorLogPath` | `D:\ChillView\export` | `VendorLogImportJob.Execute` |
| `AlertRelayServer` | `relay.yeoul-cryo.example` | `SmsNotifier.Send` |
| `AlertRelayPort` | `25` | `SmsNotifier.Send` |
| `AlertRelayUser` | (empty) | `SmsNotifier.Send` |
| `AlertRelayPassword` | (empty) | `SmsNotifier.Send` |
| `AlertFrom` | `beacon@yeoul-cryo.example` | `SmsNotifier.Send` |
| `LogDir` | `logs` | `EventLogWriter.Write` (fallback file) |
| `WorkerExe` | `beacon-rw.exe` | `WorkerClient.Send` |
| `WorkerPort` | `9310` | nothing (left over; never read) |
| `LegacyFtpHost` | `ftp.yeoul-cryo.example` | nothing (left over; never read) |

### 5.4 `src/Beacon.ReportWorker/App.config`

`<appSettings>`: `PdfConverterExe` = `C:\Program Files\PaperMill\pmill.exe`. No connection strings.

### 5.5 `tests/Beacon.SmokeTests/App.config`

`<appSettings>`: `TestHubUrl` = `http://localhost:5099`. No connection strings.

### 5.6 `tools/deploy.cmd`

A short batch file: `dotnet publish src\Beacon.Station -c Release -o publish\station`, the same for `src\Beacon.ReportWorker` into `publish\station`, then `robocopy publish\station %BEACON_DEPLOY_SHARE%\station /MIR`. Nothing in the C# code reads `BEACON_DEPLOY_SHARE`.

### 5.7 `README.md` and `docs/operations.md`

Short Korean documents (20–40 lines each): what the program is, how to build, the settings list (names only), and the planted statements of section 9. They must not describe any trap correctly where section 9 says they are wrong.

## 6. Database

### 6.1 `database/01_tables.sql` — database `BEACON_ST`

Starts with `USE BEACON_ST;` and `GO`. Eleven tables, in this order, with these columns and no others. Each `CREATE TABLE` is its own batch.

```sql
CREATE TABLE dbo.TB_CODE (
    CODE_GRP    VARCHAR(20)   NOT NULL,
    CODE        VARCHAR(10)   NOT NULL,
    CODE_NM     NVARCHAR(50)  NOT NULL,
    SORT_NO     INT           NOT NULL DEFAULT 0,
    USE_YN      CHAR(1)       NOT NULL DEFAULT 'Y',
    CONSTRAINT PK_TB_CODE PRIMARY KEY (CODE_GRP, CODE)
);
CREATE TABLE dbo.TB_USER (
    USER_ID       VARCHAR(20)   NOT NULL,
    USER_NM       NVARCHAR(50)  NOT NULL,
    PWD_HASH      CHAR(64)      NOT NULL,
    ROLE          CHAR(1)       NOT NULL,
    EMAIL         VARCHAR(100)  NULL,
    USE_YN        CHAR(1)       NOT NULL DEFAULT 'Y',
    LAST_LOGIN_AT DATETIME      NULL,
    REG_DT        DATETIME      NOT NULL,
    REG_USER      VARCHAR(20)   NOT NULL,
    UPD_DT        DATETIME      NULL,
    UPD_USER      VARCHAR(20)   NULL,
    CONSTRAINT PK_TB_USER PRIMARY KEY (USER_ID)
);
CREATE TABLE dbo.TB_DEVICE (
    DEVICE_ID     VARCHAR(10)   NOT NULL,
    DEVICE_NM     NVARCHAR(50)  NOT NULL,
    DEVICE_TYPE   CHAR(2)       NOT NULL,
    DRIVER_CLASS  VARCHAR(100)  NOT NULL,
    UNIT_NO       INT           NOT NULL,
    POLL_SEC      INT           NOT NULL,
    USE_YN        CHAR(1)       NOT NULL DEFAULT 'Y',
    STATUS        CHAR(1)       NOT NULL DEFAULT 'U',
    LAST_SEEN_AT  DATETIME      NULL,
    REG_DT        DATETIME      NOT NULL,
    REG_USER      VARCHAR(20)   NOT NULL,
    UPD_DT        DATETIME      NULL,
    UPD_USER      VARCHAR(20)   NULL,
    CONSTRAINT PK_TB_DEVICE PRIMARY KEY (DEVICE_ID)
);
CREATE TABLE dbo.TB_CHANNEL (
    DEVICE_ID   VARCHAR(10)    NOT NULL,
    CH_NO       INT            NOT NULL,
    CH_NM       NVARCHAR(50)   NOT NULL,
    UNIT        NVARCHAR(10)   NULL,
    LO_LIMIT    DECIMAL(18,4)  NULL,
    HI_LIMIT    DECIMAL(18,4)  NULL,
    USE_YN      CHAR(1)        NOT NULL DEFAULT 'Y',
    REG_DT      DATETIME       NOT NULL,
    REG_USER    VARCHAR(20)    NOT NULL,
    UPD_DT      DATETIME       NULL,
    UPD_USER    VARCHAR(20)    NULL,
    CONSTRAINT PK_TB_CHANNEL PRIMARY KEY (DEVICE_ID, CH_NO)
);
CREATE TABLE dbo.TB_MEASURE (
    MEAS_ID     BIGINT IDENTITY(1,1) NOT NULL,
    DEVICE_ID   VARCHAR(10)    NOT NULL,
    CH_NO       INT            NOT NULL,
    MEAS_AT     DATETIME       NOT NULL,
    MEAS_VAL    DECIMAL(18,4)  NOT NULL,
    QUALITY     CHAR(1)        NOT NULL DEFAULT 'G',
    SEND_YN     CHAR(1)        NOT NULL DEFAULT 'N',
    BATCH_NO    VARCHAR(16)    NULL,
    CONSTRAINT PK_TB_MEASURE PRIMARY KEY (MEAS_ID)
);
CREATE TABLE dbo.TB_ALARM (
    ALARM_NO    VARCHAR(16)    NOT NULL,
    DEVICE_ID   VARCHAR(10)    NOT NULL,
    CH_NO       INT            NULL,
    ALARM_TYPE  CHAR(1)        NOT NULL,
    MEAS_VAL    DECIMAL(18,4)  NULL,
    OCCUR_AT    DATETIME       NOT NULL,
    STATUS      CHAR(1)        NOT NULL,
    ACK_USER    VARCHAR(20)    NULL,
    ACK_AT      DATETIME       NULL,
    ACK_MEMO    NVARCHAR(200)  NULL,
    CLEAR_AT    DATETIME       NULL,
    MAIL_YN     CHAR(1)        NOT NULL DEFAULT 'N',
    CONSTRAINT PK_TB_ALARM PRIMARY KEY (ALARM_NO)
);
CREATE TABLE dbo.TB_SEQ (
    SEQ_KEY     VARCHAR(10)  NOT NULL,
    SEQ_DATE    CHAR(8)      NOT NULL,
    LAST_NO     INT          NOT NULL,
    CONSTRAINT PK_TB_SEQ PRIMARY KEY (SEQ_KEY, SEQ_DATE)
);
CREATE TABLE dbo.TB_UPLOAD_BATCH (
    BATCH_NO    VARCHAR(16)    NOT NULL,
    FROM_ID     BIGINT         NOT NULL,
    TO_ID       BIGINT         NOT NULL,
    ROW_CNT     INT            NOT NULL,
    STATUS      CHAR(1)        NOT NULL,
    HTTP_STATUS INT            NULL,
    SENT_AT     DATETIME       NOT NULL,
    ERR_MSG     NVARCHAR(400)  NULL,
    CONSTRAINT PK_TB_UPLOAD_BATCH PRIMARY KEY (BATCH_NO)
);
CREATE TABLE dbo.TB_REPORT_JOB (
    JOB_NO      VARCHAR(16)    NOT NULL,
    REPORT_TYPE VARCHAR(10)    NOT NULL,
    FROM_DT     DATE           NOT NULL,
    TO_DT       DATE           NOT NULL,
    FILE_FMT    CHAR(3)        NOT NULL,
    FILE_NM     NVARCHAR(200)  NULL,
    STATUS      CHAR(1)        NOT NULL,
    REQ_USER    VARCHAR(20)    NOT NULL,
    REQ_AT      DATETIME       NOT NULL,
    DONE_AT     DATETIME       NULL,
    ERR_MSG     NVARCHAR(400)  NULL,
    CONSTRAINT PK_TB_REPORT_JOB PRIMARY KEY (JOB_NO)
);
CREATE TABLE dbo.TB_EVENT_LOG (
    LOG_ID      BIGINT IDENTITY(1,1) NOT NULL,
    LOG_AT      DATETIME        NOT NULL,
    LOG_TYPE    CHAR(1)         NOT NULL,
    SOURCE      VARCHAR(50)     NOT NULL,
    MESSAGE     NVARCHAR(1000)  NOT NULL,
    USER_ID     VARCHAR(20)     NULL,
    CONSTRAINT PK_TB_EVENT_LOG PRIMARY KEY (LOG_ID)
);
CREATE TABLE dbo.TB_MAIL_RCPT (
    RCPT_ID     INT IDENTITY(1,1) NOT NULL,
    ALARM_TYPE  CHAR(1)       NOT NULL,
    EMAIL       VARCHAR(100)  NOT NULL,
    USE_YN      CHAR(1)       NOT NULL DEFAULT 'Y',
    REG_DT      DATETIME      NOT NULL,
    REG_USER    VARCHAR(20)   NOT NULL,
    CONSTRAINT PK_TB_MAIL_RCPT PRIMARY KEY (RCPT_ID)
);
```

Two indexes follow: `IX_TB_MEASURE_DEV ON dbo.TB_MEASURE (DEVICE_ID, CH_NO, MEAS_AT)` and `IX_TB_ALARM_STATUS ON dbo.TB_ALARM (STATUS, OCCUR_AT)`.

**`TB_CALIB_HIST` is not created by any script in the repository.** `CalibHistoryForm` reads it (columns `CALIB_ID`, `DEVICE_ID`, `CALIB_DT`, `RESULT`, `WORKER_NM`, `NEXT_DUE_DT`). The table belongs to a vendor calibration tool (CalMate) and is created by that tool's installer.

### 6.2 `database/archive/01_tables_arc.sql` — database `BEACON_ARC`

Starts with `USE BEACON_ARC;` and `GO`.

```sql
CREATE TABLE dbo.TB_MEASURE_ARC (
    MEAS_ID     BIGINT         NOT NULL,
    DEVICE_ID   VARCHAR(10)    NOT NULL,
    CH_NO       INT            NOT NULL,
    MEAS_AT     DATETIME       NOT NULL,
    MEAS_VAL    DECIMAL(18,4)  NOT NULL,
    QUALITY     CHAR(1)        NOT NULL,
    ARC_AT      DATETIME       NOT NULL,
    CONSTRAINT PK_TB_MEASURE_ARC PRIMARY KEY (MEAS_ID)
);
```

No connection string names `BEACON_ARC`. It is reached only through the three-part name inside `usp_Measure_Archive`.

### 6.3 `database/02_seed_codes.sql`

`USE BEACON_ST;` then `INSERT INTO dbo.TB_CODE (CODE_GRP, CODE, CODE_NM, SORT_NO, USE_YN)` rows:

| CODE_GRP | CODE | CODE_NM | SORT_NO |
|---|---|---|---|
| `DEV_TYPE` | `CH` | 칠러 | 1 |
| `DEV_TYPE` | `GP` | 가스 패널 | 2 |
| `ALM_TYPE` | `H` | 상한 초과 | 1 |
| `ALM_TYPE` | `L` | 하한 미달 | 2 |
| `ALM_TYPE` | `C` | 통신 두절 | 3 |
| `ALM_STATUS` | `O` | 발생 | 1 |
| `ALM_STATUS` | `A` | 확인 | 2 |
| `ALM_STATUS` | `C` | 해제 | 3 |
| `ALM_STATUS` | `X` | 삭제 | 4 |
| `USER_ROLE` | `A` | 관리자 | 1 |
| `USER_ROLE` | `O` | 운영자 | 2 |
| `USER_ROLE` | `V` | 조회자 | 3 |

All with `USE_YN = 'Y'`. Then one `INSERT INTO dbo.TB_USER` for user `admin` (`USER_NM` `관리자`, role `A`, `PWD_HASH` = upper-case hex SHA-256 of `beacon1!`, `REG_USER` `system`).

### 6.4 `database/03_seed_devices.sql`

`USE BEACON_ST;` then three `TB_DEVICE` rows and their channels, and two `TB_MAIL_RCPT` rows:

| DEVICE_ID | DEVICE_NM | DEVICE_TYPE | DRIVER_CLASS | UNIT_NO | POLL_SEC |
|---|---|---|---|---|---|
| `CHL01` | 1호 칠러 | `CH` | `Beacon.Devices.ChillerLinkDriver, Beacon.Devices` | 1 | 10 |
| `CHL02` | 2호 칠러 | `CH` | `Beacon.Devices.ChillerLinkDriver, Beacon.Devices` | 2 | 10 |
| `GAS01` | 시험동 가스 패널 | `GP` | `Beacon.Devices.GasPanelDriver, Beacon.Devices` | 1 | 30 |

Channels: each chiller has `1` 공급 온도 (℃, LO −35, HI 25), `2` 환수 온도 (℃, LO −35, HI 30), `3` 유량 (L/min, LO 5, HI NULL); `GAS01` has `1` O2 (%, LO 19.5, HI 23.5), `2` He (ppm, LO NULL, HI 500), `3` N2 (%, LO NULL, HI NULL). Mail recipients: (`H`, `lab-duty@yeoul-cryo.example`), (`L`, `lab-duty@yeoul-cryo.example`).

### 6.5 Stored procedures and trigger

Full bodies are in section 11. Summary of who calls what:

| Object | Called from | Own LORE doc? |
|---|---|---|
| `usp_Alarm_List` | `AlarmListForm`, `DashboardForm` | yes (two documented callers) |
| `usp_Alarm_Ack` | `AlarmAckForm`, `AlarmListForm` (bulk) | yes |
| `usp_Measure_Latest` | `DashboardForm`, `DeviceTestForm` | yes |
| `usp_Alarm_Insert` | `AlarmService.Raise` | no, inside `AlarmService.Raise` |
| `usp_Alarm_Delete` | `AlarmListForm` | no, inside `AlarmListForm` |
| `usp_Device_Save` | `DeviceEditForm` | no, inside `DeviceEditForm` |
| `usp_Channel_Save` | `DeviceEditForm` | no, inside `DeviceEditForm` |
| `usp_Device_Delete` | `DeviceListForm` | no, inside `DeviceListForm` |
| `usp_Measure_Search` | `MeasureBrowseForm` | no, inside `MeasureBrowseForm` |
| `usp_Measure_Archive` | `ArchiveJob.Execute` | no, inside `ArchiveJob.Execute` |
| `usp_Seq_Next` | `SeqGenerator.Next` | no, inside `SeqGenerator.Next` |
| `usp_Report_DAILY`, `usp_Report_ALARM` | `ReportService.Run` through a built name | no, inside `ReportForm` |
| `usp_Report_MONTHLY` | `ReportService.Run` through a built name | **does not exist in the repository** |
| `usp_Measure_Purge` | `PurgeJob.Execute` only (never registered) | no; dead |
| `trg_Alarm_Status` | fires on `UPDATE` of `TB_ALARM` | no; a hidden write of every unit that changes `TB_ALARM.STATUS` |

## 7. Shared mechanics (read these before the units)

### 7.1 `Beacon.Core.BeaconException`

`public class BeaconException : Exception` with the `(string message)` and `(string message, Exception inner)` constructors.

### 7.2 `Beacon.Core.Config.AppConfig` (not a doc unit: settings loader)

```csharp
public static class AppConfig
{
    public static string Get(string key, string defaultValue = null);   // ConfigurationManager.AppSettings[key]; null or "" gives defaultValue
    public static int GetInt(string key, int defaultValue);             // int.TryParse of Get(key); failure gives defaultValue
}
```

### 7.3 `Beacon.Core.Data.Db` (not a doc unit: infrastructure wrapper)

```csharp
public static class Db
{
    public const string ConnectionName = "StationDb";
    public static DbConnection Open();
    public static DataTable Query(string sql, params (string Name, object Value)[] args);
    public static DataTable Query(DbTransaction tran, string sql, params (string Name, object Value)[] args);
    public static int Exec(string sql, params (string Name, object Value)[] args);
    public static int Exec(DbTransaction tran, string sql, params (string Name, object Value)[] args);
    public static object Scalar(string sql, params (string Name, object Value)[] args);
    public static object Scalar(DbTransaction tran, string sql, params (string Name, object Value)[] args);
    public static DataTable Proc(string procName, params (string Name, object Value)[] args);
    public static DataTable Proc(DbTransaction tran, string procName, params (string Name, object Value)[] args);
}
```

- The static constructor calls `DbProviderFactories.RegisterFactory("Microsoft.Data.SqlClient", "Microsoft.Data.SqlClient.SqlClientFactory, Microsoft.Data.SqlClient")` (the string overload, so no package reference is needed to compile).
- `Open()` reads `ConfigurationManager.ConnectionStrings[ConnectionName]`, gets the factory with `DbProviderFactories.GetFactory(cs.ProviderName)`, creates the connection, sets the connection string and opens it.
- Overloads without `tran` open their own connection, run one command and dispose the connection: **each such call commits on its own**, unless an ambient `System.Transactions.TransactionScope` is active (the connection then enlists in it).
- Overloads with `tran` run on `tran.Connection` with `cmd.Transaction = tran`.
- A `null` argument value is sent as `DBNull.Value`. `Proc` uses `CommandType.StoredProcedure` and returns the first result set (an empty `DataTable` when the procedure returns none). No command timeout is set.
- Failures surface as `System.Data.Common.DbException`. `Db` catches nothing.

### 7.4 `Beacon.Core.Session.StationSession` (state holder; not a doc of its own)

```csharp
public static class StationSession
{
    public static string UserId { get; private set; }
    public static string UserName { get; private set; }
    public static string Role { get; private set; }          // "A", "O", "V"
    public static void Set(string userId, string userName, string role);
    public static void Clear();
    public static bool HasRole(string required);              // rank: V = 1, O = 2, A = 3, anything else = 0; true when rank(Role) >= rank(required)
}
```

Written by `frmLogin`; read by every window and by `EventLogWriter.Write`.

### 7.5 `Beacon.Core.Forms.BaseForm : Form` (base class; not a doc of its own)

`BaseForm.Designer.cs` declares no controls (only `components`, `AutoScaleMode`, `StartPosition = CenterParent`, the Korean UI font `맑은 고딕, 9pt`).

```csharp
public partial class BaseForm : Form
{
    protected virtual string RequiredRole => null;

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        if (RequiredRole != null && !StationSession.HasRole(RequiredRole))
        {
            MessageBox.Show("이 화면을 사용할 권한이 없습니다.", "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            BeginInvoke(new Action(Close));
            return;
        }
        OnLoadCore();
    }

    protected virtual void OnLoadCore() { }

    /// <summary>모든 저장 전에 확인 창을 띄운다.</summary>
    protected virtual bool ConfirmSave()
    {
        return MessageBox.Show("저장하시겠습니까?", "확인", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }

    protected void RunSafe(Action action)
    {
        Cursor = Cursors.WaitCursor;
        try { action(); }
        catch (BeaconException ex)
        {
            MessageBox.Show(ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        catch (DbException ex)
        {
            EventLogWriter.Write("E", Name, ex.Message);
            MessageBox.Show("데이터베이스 오류가 발생했습니다.\n" + ex.Message, "오류", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally { Cursor = Cursors.Default; }
    }

    protected void LoadCodes(ComboBox combo, string codeGroup, bool addAll);
    protected static void Info(string message);       // MessageBox.Show(message, "확인", OK, Information)
    protected static bool Ask(string message);        // MessageBox.Show(message, "확인", YesNo, Question) == Yes
}
```

- Derived windows put their load logic in `OnLoadCore()`, never in a `Load` event handler. When the role check fails, `OnLoadCore` does not run.
- `LoadCodes` runs `SELECT CODE, CODE_NM FROM TB_CODE WHERE CODE_GRP = @GRP AND USE_YN = 'Y' ORDER BY SORT_NO` and binds `DisplayMember = "CODE_NM"`, `ValueMember = "CODE"`; with `addAll` it inserts a first row (`CODE` = `""`, `CODE_NM` = `전체`).
- **Consequences every derived window inherits:**
  - a `BeaconException` thrown inside `RunSafe` shows its message as a warning dialog titled `확인`;
  - a `DbException` (this includes every `RAISERROR` of a stored procedure) shows `데이터베이스 오류가 발생했습니다.\n<message>` as an error dialog titled `오류` and writes an `E` event-log row;
  - any other exception leaves `RunSafe` and reaches the global handler of `Program` (section 8, unit `BeaconStation`): dialog `처리 중 오류가 발생했습니다.\n<message>`.
- Every button handler of a `BaseForm` descendant wraps its body in `RunSafe(() => { ... })` unless a unit says otherwise.

### 7.6 `Beacon.Core.Forms.BaseListForm : BaseForm` (base class; not a doc of its own)

`BaseListForm.Designer.cs` declares, all `protected`:

| Control | Type | Text | Wiring (in the base Designer) |
|---|---|---|---|
| `toolStrip` | `ToolStrip` | | |
| `btnSearch` | `ToolStripButton` | `조회` | `Click += btnSearch_Click` |
| `btnExport` | `ToolStripButton` | `내보내기` | `Click += btnExport_Click` |
| `btnClose` | `ToolStripButton` | `닫기` | `Click += btnClose_Click` |
| `pnlFilter` | `Panel` | | derived windows add their filter controls here |
| `grid` | `DataGridView` | | `ReadOnly = true`, `AllowUserToAddRows = false`, `SelectionMode = FullRowSelect`, `MultiSelect = true` |
| `lblCount` | `Label` | `0건` | |

The form also sets `KeyPreview = true` and `KeyDown += BaseListForm_KeyDown` (F5 performs `btnSearch`).

```csharp
public partial class BaseListForm : BaseForm
{
    protected virtual string ExportName => Name;
    protected virtual bool CanExport => true;
    protected virtual bool AutoSearch => true;
    protected virtual DataTable LoadData() { return new DataTable(); }

    protected override void OnLoadCore()
    {
        btnExport.Visible = CanExport;
        InitFilters();
        if (AutoSearch) Search();
    }
    protected virtual void InitFilters() { }

    protected void Search()
    {
        RunSafe(() =>
        {
            DataTable t = LoadData();
            grid.DataSource = t;
            lblCount.Text = t.Rows.Count + "건";
            AfterSearch(t);
        });
    }
    protected virtual void AfterSearch(DataTable t) { }

    private void btnSearch_Click(object sender, EventArgs e) { Search(); }
    private void btnExport_Click(object sender, EventArgs e) { RunSafe(ExportGrid); }
    private void btnClose_Click(object sender, EventArgs e) { Close(); }

    protected virtual void ExportGrid()
    {
        var t = grid.DataSource as DataTable;
        if (t == null || t.Rows.Count == 0) throw new BeaconException("내보낼 자료가 없습니다.");
        string dir = AppConfig.Get("ReportShareDir");
        if (string.IsNullOrEmpty(dir)) throw new BeaconException("공유 폴더가 설정되지 않았습니다.");
        string path = Path.Combine(dir, ExportName + "_" + DateTime.Now.ToString("yyyyMMdd_HHmmss") + ".csv");
        try { CsvWriter.Write(path, t); }
        catch (IOException ex) { throw new BeaconException("공유 폴더에 쓸 수 없습니다.\n" + ex.Message); }
        EventLogWriter.Write("I", Name, "내보내기: " + Path.GetFileName(path));
        Info("파일을 저장했습니다.\n" + path);
    }
}
```

**Consequences every derived list window inherits unless it overrides them:** the `조회` button and F5 call `LoadData()`; the `내보내기` button writes the current grid as a CSV file into the shared report folder (`ReportShareDir`), with the three error paths above; an `UnauthorizedAccessException` from the share is **not** an `IOException`, so it reaches the global handler.

### 7.7 `Beacon.Core.Util.CsvWriter.Write(string path, DataTable table)` (helper; one caller)

Writes UTF-8 with BOM, CRLF line ends, a header line of column names, then one line per row; a field containing `,`, `"` or a line break is wrapped in `"` with `"` doubled; `DBNull` is an empty field; `DateTime` is written as `yyyy-MM-dd HH:mm:ss`. Uses `StreamWriter`; catches nothing.

### 7.8 `Beacon.Station.Jobs.JobScheduler` (dispatcher; not a doc unit)

```csharp
public sealed class JobScheduler
{
    public void Register(string name, int intervalSec, Action action);
    public void Start();                         // one System.Threading.Timer per job: dueTime = period = intervalSec seconds
    public void Stop();                          // disposes the timers
    public void SetPaused(string name, bool paused);
}
```

The timer callback of a job:

```csharp
private void Fire(JobEntry e)
{
    if (e.Paused || e.Running) return;           // a tick that arrives while the previous run is still going is dropped
    e.Running = true;
    try { e.Action(); }
    catch (Exception ex) { EventLogWriter.Write("E", "job:" + e.Name, ex.Message); }
    finally { e.Running = false; }
}
```

**Consequence for every job:** any exception that leaves a job's `Execute` is written to the event log as type `E`, source `job:<name>`, and the job runs again at the next tick. Nothing is shown to the user.

### 7.9 Role requirement per window

| Window | `RequiredRole` override |
|---|---|
| `DashboardForm`, `MeasureBrowseForm`, `AlarmListForm`, `CalibHistoryForm` | none (no check) |
| `AlarmAckForm`, `DeviceTestForm`, `ReportForm`, `UploadStatusForm` | `"O"` |
| `DeviceListForm`, `DeviceEditForm`, `UserAdminForm`, `MailRecipientForm` | `"A"` |

`frmLogin` and `frmMain` are not `BaseForm` descendants and have no role check.

## 8. Units

Each unit lists: **Starts** (what starts it), **Inputs**, **Behavior** (ordered; every branch), **Reads**, **Writes**, **Transaction**, **Outputs**, **Errors** (exact text), **Outside calls**. "Documented" says whether LORE should give the unit its own doc. Unit ids are the ids used in `answer.json`.

Notation: `Ask(x)` is the yes/no confirmation of `BaseForm`; `Info(x)` the information dialog; "throws B(`text`)" means `throw new BeaconException("text")`, which `RunSafe` shows as a warning dialog. All button handlers of `BaseForm` descendants run inside `RunSafe`.

### 8.1 Module `Beacon.Station` — executable and windows

#### U01 `BeaconStation` — program start (documented; kind 6; `component`)

- File `src/Beacon.Station/Program.cs`, `static class Program`, `[STAThread] static void Main(string[] args)`. The executable name `BeaconStation` is declared by `<AssemblyName>`.
- **Starts:** a person starts `BeaconStation.exe`.
- **Inputs:** command-line argument `/nojobs` (optional, case-insensitive); setting `PollIntervalSec` (optional, default 10).
- **Behavior:**
  1. `noJobs` = any argument equals `/nojobs` ignoring case.
  2. Creates the named mutex `Global\BeaconStation`. When it already exists: `MessageBox.Show("이미 실행 중입니다.", "Beacon Station", OK, Information)` and return.
  3. `Application.EnableVisualStyles()`, `SetCompatibleTextRenderingDefault(false)`, `SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException)`; subscribes `Application.ThreadException += OnThreadException` and `AppDomain.CurrentDomain.UnhandledException += OnUnhandled`.
  4. Shows `frmLogin` with `ShowDialog()`. Any result other than `DialogResult.OK` ends the program without a message.
  5. When `noJobs` is false, creates a `JobScheduler` and registers, in this order:
     ```csharp
     scheduler.Register("poll", AppConfig.GetInt("PollIntervalSec", 10), new PollJob().Execute);
     scheduler.Register("upload", 300, new UploadJob().Execute);
     scheduler.Register("alarm-mail", 60, new AlarmMailJob().Execute);
     scheduler.Register("archive", 3600, new ArchiveJob().Execute);
     scheduler.Register("vendor-log", 600, new VendorLogImportJob().Execute);
     // scheduler.Register("purge", 86400, new PurgeJob().Execute);   // 2024-03 보관 작업으로 대체
     ```
     When `noJobs` is true, `scheduler` stays `null`.
  6. `Application.Run(new frmMain(scheduler))`. The scheduler is started by `frmMain`.
- `OnThreadException`: `EventLogWriter.Write("E", "ui", e.Exception.ToString());` then `MessageBox.Show("처리 중 오류가 발생했습니다.\n" + e.Exception.Message, "오류", OK, Error)`. The program keeps running.
- `OnUnhandled`: `EventLogWriter.Write("E", "fatal", e.ExceptionObject.ToString());` then `MessageBox.Show("예기치 않은 오류로 프로그램을 종료합니다.", "오류", OK, Error)`.
- **Reads / Writes:** none of its own (event log through `EventLogWriter.Write`). **Transaction:** none.
- **Outputs:** the main window; five timers when jobs are on.
- **Errors:** already running → information dialog `이미 실행 중입니다.`, program ends. Any exception on the UI thread that no window handles → error dialog `처리 중 오류가 발생했습니다.\n<message>` and an `E` event-log row. Any exception on another thread outside a job → `예기치 않은 오류로 프로그램을 종료합니다.`
- **Outside calls:** `EventLogWriter.Write`.

#### U02 `frmLogin` — 로그인 (documented; kind 7; `component`)

- Files `Forms/frmLogin.cs`, `Forms/frmLogin.Designer.cs`; `partial class frmLogin : Form`. Form `Text` = `Beacon Station 로그인`.
- **Starts:** `Program.Main` opens it with `ShowDialog()`.
- **Designer:** `txtUserId` (TextBox, MaxLength 20), `txtPassword` (TextBox, `PasswordChar = '*'`), `btnLogin` (Button `로그인`, `Click += btnLogin_Click`), `btnCancel` (Button `취소`, `DialogResult = Cancel`), `lblVersion` (Label). `AcceptButton = btnLogin`, `CancelButton = btnCancel`.
- **Inputs:** `txtUserId` (required), `txtPassword` (required).
- **Behavior (`btnLogin_Click`; no `RunSafe`, no `try`):**
  1. `id = txtUserId.Text.Trim()`, `pw = txtPassword.Text`.
  2. `id == ""` → warning dialog `사용자 ID를 입력하세요.`, focus `txtUserId`, return.
  3. `pw == ""` → warning dialog `비밀번호를 입력하세요.`, return.
  4. `Db.Query("SELECT USER_ID, USER_NM, PWD_HASH, ROLE, USE_YN FROM TB_USER WHERE USER_ID = @USER_ID", ("@USER_ID", id))`.
  5. No row, or `StationSession.HashPassword(pw) != PWD_HASH`: `_failCount++`. When `_failCount >= 5`: warning dialog `5회 이상 실패하여 프로그램을 종료합니다.`, `DialogResult = Cancel`, return. Otherwise warning dialog `ID 또는 비밀번호가 올바르지 않습니다. (<_failCount>/5)`, return. (The fifth failure closes the program; four wrong attempts are tolerated.)
  6. `USE_YN != "Y"` → warning dialog `사용이 중지된 계정입니다.`, return. (Checked only after the password matched; it does not count as a failure.)
  7. `Db.Exec("UPDATE TB_USER SET LAST_LOGIN_AT = GETDATE() WHERE USER_ID = @USER_ID", ...)`.
  8. `StationSession.Set(id, USER_NM, ROLE)`; `EventLogWriter.Write("I", "login", id + " 로그인")`; `DialogResult = OK`.
- `StationSession.HashPassword(string plain)` (in Core): upper-case hex SHA-256 of the UTF-8 bytes.
- All warning dialogs here: `MessageBox.Show(text, "로그인", OK, Warning)`.
- **Reads:** `TB_USER` (`USER_ID`, `USER_NM`, `PWD_HASH`, `ROLE`, `USE_YN`), filter `USER_ID`.
- **Writes:** `TB_USER.LAST_LOGIN_AT` = current time (`GETDATE()`), for the logged-in user.
- **Transaction:** none; the update commits on its own.
- **Outputs:** `DialogResult.OK` with the session set, or `Cancel`.
- **Errors:** the five dialogs above. A database failure is not caught here: it reaches the global handler (`처리 중 오류가 발생했습니다.\n<message>`) and the window stays open.
- **Outside calls:** `EventLogWriter.Write`.

#### U03 `frmMain` — 메인 창 (documented; kind 7; `component`)

- Files `Forms/frmMain.cs`, `Forms/frmMain.Designer.cs`; `partial class frmMain : Form`; constructor `frmMain(JobScheduler scheduler)`. `Text` = `Beacon Station`.
- **Starts:** `Program.Main` after a successful login.
- **Designer:** `MenuStrip menuMain` with:

  | Top menu (name, text) | Item (name, text) | Handler → action |
  |---|---|---|
  | `mnuMonitor` 모니터링 | `mnuDashboard` 실시간 현황 | `mnuDashboard_Click` → `OpenChild<DashboardForm>()` |
  | | `mnuMeasure` 측정값 조회 | `mnuMeasure_Click` → `OpenChild<MeasureBrowseForm>()` |
  | | `mnuPausePoll` 수집 일시정지 (`CheckOnClick = true`) | `mnuPausePoll_Click` |
  | `mnuAlarm` 경보 | `mnuAlarmList` 경보 목록 | → `OpenChild<AlarmListForm>()` |
  | | `mnuMailRcpt` 경보 수신자 | → `OpenChild<MailRecipientForm>()` |
  | `mnuDevice` 장비 | `mnuDeviceList` 장비 관리 | → `OpenChild<DeviceListForm>()` |
  | | `mnuDeviceTest` 장비 통신 시험 | → `OpenChild<DeviceTestForm>()` |
  | | `mnuCalib` 교정 이력 | → `OpenChild<CalibHistoryForm>()` |
  | `mnuReportTop` 보고서 | `mnuReport` 보고서 출력 | → `OpenChild<ReportForm>()` |
  | | `mnuUpload` 전송 현황 | → `OpenChild<UploadStatusForm>()` |
  | `mnuAdmin` 관리 | `mnuUserAdmin` 사용자 관리 | → `OpenChild<UserAdminForm>()` |
  | | `mnuExit` 종료 | → `Close()` |

  `StatusStrip` with `lblUser`, `lblHub`, `lblWorker`, `lblJobs` (ToolStripStatusLabel). `tmrHub` (`System.Windows.Forms.Timer`, `Interval = 60000`, `Tick += tmrHub_Tick`). `Load += frmMain_Load`, `FormClosing += frmMain_FormClosing`. **There is no `mnuTrendOld` item in the Designer.**
- **Inputs:** none (menus only).
- **Behavior:**
  - `frmMain_Load`: `lblUser.Text = StationSession.UserName + " (" + roleName + ")"` where `roleName` is `관리자` for `A`, `운영자` for `O`, otherwise `조회자` (hard-coded `switch`, not `TB_CODE`); `mnuUserAdmin.Visible = StationSession.Role == "A"`; `mnuPausePoll.Enabled = _scheduler != null`; `lblJobs.Text = _scheduler == null ? "작업 중지(/nojobs)" : "작업 실행 중"`; `CheckWorker()`; `CheckHub()`; `tmrHub.Start()`; `_scheduler?.Start()`; `OpenChild<DashboardForm>()`.
  - `CheckWorker()`: `try { var r = WorkerClient.Send("ping", null); lblWorker.Text = r.Ok ? "작업기: 정상" : "작업기: 오류"; } catch (WorkerException) { lblWorker.Text = "작업기: 오류"; }`. No dialog.
  - `CheckHub()` and `tmrHub_Tick`: `lblHub.Text = UplinkClient.Ping() ? "허브: 연결됨" : "허브: 끊김"`.
  - `mnuPausePoll_Click`: `_scheduler.SetPaused("poll", mnuPausePoll.Checked); EventLogWriter.Write("W", "main", mnuPausePoll.Checked ? "수집 일시정지" : "수집 재개");`
  - `OpenChild<T>() where T : Form, new()`: activates an open instance of `T` from `Application.OpenForms`, otherwise `new T().Show(this)`.
  - `frmMain_FormClosing`: when `e.CloseReason == CloseReason.UserClosing`, `MessageBox.Show("프로그램을 종료하시겠습니까?", "종료", YesNo, Question)`; `No` → `e.Cancel = true; return;`. Then `_scheduler?.Stop(); EventLogWriter.Write("I", "logout", StationSession.UserId + " 로그아웃");`
  - **Dead code:** `private void mnuTrendOld_Click(object sender, EventArgs e) { OpenChild<OldTrendForm>(); }` exists in `frmMain.cs` and is wired nowhere.
- **Reads / Writes:** none of its own. **Transaction:** none.
- **Outputs:** status labels; child windows.
- **Errors:** none of its own (a worker failure only changes `lblWorker`; the exit question is a confirmation).
- **Outside calls:** `WorkerClient.Send` (command `ping`), `UplinkClient.Ping`, `EventLogWriter.Write`.

#### U04 `DashboardForm` — 실시간 현황 (documented; kind 7; `component`)

- Files `Forms/Monitor/DashboardForm.cs` + Designer; `partial class DashboardForm : BaseForm`. `Text` = `실시간 현황`. No `RequiredRole`.
- **Starts:** `frmMain` menu `실시간 현황`, and automatically at the end of `frmMain_Load`.
- **Designer:** `flowDevices` (FlowLayoutPanel), `lblOpenAlarms` (Label), `gridAlarms` (DataGridView, read-only, `CellDoubleClick += gridAlarms_CellDoubleClick`), `lblState` (Label), `btnRefresh` (Button `새로 고침`, `Click += btnRefresh_Click`), `tmrRefresh` (`System.Windows.Forms.Timer`, `Interval = 3000`, `Tick += tmrRefresh_Tick`).
- **Inputs:** none.
- **Behavior:**
  - `OnLoadCore()`: `RefreshData(); tmrRefresh.Start();`
  - `tmrRefresh_Tick`: `RefreshData();` — above the handler stands the planted comment `// 5초마다 갱신`.
  - `btnRefresh_Click` (no `RunSafe`): `RefreshData(); tmrRefresh.Start();`
  - `RefreshData()`:
    ```csharp
    try
    {
        DataTable latest = Db.Proc("usp_Measure_Latest", ("@DEVICE_ID", null));
        // one DeviceTile per DEVICE_ID, rebuilt on every refresh; tile.Bind(...) with the device's channel rows
        DataTable alarms = Db.Proc("usp_Alarm_List", ("@STATUS", "O"), ("@FROM_DT", null), ("@TO_DT", null), ("@DEVICE_ID", null));
        gridAlarms.DataSource = alarms;
        lblOpenAlarms.Text = "미확인 경보 " + alarms.Rows.Count + "건";
        lblState.Text = "갱신: " + DateTime.Now.ToString("HH:mm:ss");
    }
    catch (DbException)
    {
        tmrRefresh.Stop();
        lblState.Text = "DB 연결 끊김 - 새로 고침을 누르세요";
    }
    ```
  - `gridAlarms_CellDoubleClick`: `using (var f = new AlarmAckForm(alarmNo)) { if (f.ShowDialog(this) == DialogResult.OK) RefreshData(); }` for the clicked row's `ALARM_NO` (row index < 0 is ignored).
- **Reads / Writes:** none of its own (both procedures have their own docs). **Transaction:** none.
- **Outputs:** device tiles (see `DeviceTile`, N16), the open-alarm grid and count, the state label.
- **Errors:** database failure during a refresh → no dialog; the timer stops and `lblState` shows `DB 연결 끊김 - 새로 고침을 누르세요` until `새로 고침` is pressed.
- **Outside calls:** `usp_Measure_Latest`, `usp_Alarm_List`; opens `AlarmAckForm`.

#### U05 `MeasureBrowseForm` — 측정값 조회 (documented; kind 7; `component`)

- Files `Forms/Monitor/MeasureBrowseForm.cs` + Designer; `partial class MeasureBrowseForm : BaseListForm`. `Text` = `측정값 조회`. No `RequiredRole`. Overrides: `ExportName => "measure"`, `AutoSearch => false`.
- **Starts:** `frmMain` menu `측정값 조회`.
- **Designer (added to the inherited controls):** in `pnlFilter`: `cboDevice` (ComboBox, DropDownList), `dtpFrom`, `dtpTo` (DateTimePicker, `Format = Short`), `cboSend` (ComboBox), `cboSort` (ComboBox), `lblInfo` (Label). In `toolStrip`: `btnExclude` (ToolStripButton `제외`, `Click += btnExclude_Click`), `btnInclude` (ToolStripButton `제외 해제`, `Click += btnInclude_Click`). **No control is wired to `btnResetSend_Click`.**
- **Inputs:** `cboDevice` (optional; first item `전체`), `dtpFrom` (required), `dtpTo` (required), `cboSend` (optional), `cboSort` (optional).
- **Behavior:**
  - `InitFilters()`: `cboDevice` ← `SELECT DEVICE_ID, DEVICE_NM FROM TB_DEVICE ORDER BY DEVICE_ID` with a first row (`""`, `전체`); `dtpFrom = dtpTo = DateTime.Today`; `cboSend` items (text → value): `전체` → `""`, `대기` → `N`, `완료` → `Y`, `제외` → `E`; `cboSort` items: `시각 내림차순` → `TD`, `시각 오름차순` → `TA`, `값 내림차순` → `VD`.
  - `LoadData()`:
    1. `dtpFrom.Value.Date > dtpTo.Value.Date` → throws B(`시작일이 종료일보다 늦습니다.`).
    2. `(dtpTo.Value.Date - dtpFrom.Value.Date).TotalDays > 31` → throws B(`조회 기간은 31일을 넘을 수 없습니다.`). (A difference of exactly 31 days is allowed.)
    3. `Db.Proc("usp_Measure_Search", ("@DEVICE_ID", device == "" ? null : device), ("@FROM_DT", from), ("@TO_DT", to), ("@SEND_YN", send == "" ? null : send), ("@SORT", sort))`.
  - `AfterSearch(t)`: adds a string column `SEND_NM` (`N` → `대기`, `Y` → `완료`, `E` → `제외`, otherwise the code); `lblInfo.Text = t.Rows.Count == 5000 ? "최대 5,000건까지만 표시합니다." : ""`.
  - `btnExclude_Click`:
    1. `!StationSession.HasRole("O")` → throws B(`제외 처리 권한이 없습니다.`).
    2. `grid.SelectedRows.Count == 0` → throws B(`측정값을 선택하세요.`).
    3. `ids` = `MEAS_ID` of the selected rows whose `SEND_YN` is `N`; none → throws B(`대기 상태인 측정값만 제외할 수 있습니다.`).
    4. `Ask("선택한 " + ids.Count + "건을 전송 제외로 표시하시겠습니까?")`; `No` → return.
    5. For each id: `n += Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'E' WHERE MEAS_ID = @MEAS_ID AND SEND_YN = 'N'", ("@MEAS_ID", id))`.
    6. `Info(n + "건을 제외 처리했습니다."); Search();`
  - `btnInclude_Click`: role check as step 1; no selection → B(`측정값을 선택하세요.`); `ids` = selected rows whose `SEND_YN` is `E`; none → B(`제외 상태인 측정값이 없습니다.`); no confirmation; for each id `Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE MEAS_ID = @MEAS_ID AND SEND_YN = 'E'", ...)`; `Info(n + "건을 제외 해제했습니다."); Search();`
  - **Dead code:** `private void btnResetSend_Click(object sender, EventArgs e)` — `if (!Ask("전체 전송 상태를 초기화하시겠습니까?")) return; Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE SEND_YN = 'Y'");`. Wired nowhere.
  - Inherited: `조회`/F5, `내보내기` (CSV to the report share, file name `measure_<yyyyMMdd_HHmmss>.csv`).
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`) for the combo; through `usp_Measure_Search` (N06): `TB_MEASURE`, `TB_DEVICE`, `TB_CHANNEL`.
- **Writes:** `TB_MEASURE.SEND_YN` = `'E'` (exclude) or `'N'` (undo); `TB_MEASURE.BATCH_NO` = `NULL` (undo).
- **Transaction:** none. Each `UPDATE` commits on its own; a failure in the loop leaves the earlier rows changed.
- **Code meaning in this unit:** `SEND_YN` `N` = 대기, `Y` = 완료, `E` = **제외** (excluded from upload by an operator). `UploadJob` uses `E` differently (U17).
- **Outputs:** grid rows (at most 5,000), `SEND_NM` text, count label, CSV export file.
- **Errors:** the B messages above; inherited export errors (`내보낼 자료가 없습니다.`, `공유 폴더가 설정되지 않았습니다.`, `공유 폴더에 쓸 수 없습니다.\n<message>`); database failure → `데이터베이스 오류가 발생했습니다.\n<message>`.
- **Outside calls:** `usp_Measure_Search` (inside this doc); `file/report-share` (목록 CSV 파일 쓰기); `EventLogWriter.Write` (export).

#### U06 `AlarmListForm` — 경보 목록 (documented; kind 7; `component`)

- Files `Forms/Alarm/AlarmListForm.cs` + Designer; `partial class AlarmListForm : BaseListForm`. `Text` = `경보 목록`. No `RequiredRole`. `ExportName => "alarm"`.
- **Starts:** `frmMain` menu `경보 목록`.
- **Designer:** in `pnlFilter`: `cboStatus`, `dtpFrom`, `dtpTo`, `cboDevice`. In `toolStrip`: `btnAck` (`확인 처리`, `Click += btnAck_Click`), `btnBulkAck` (`일괄 확인`, `Click += btnBulkAck_Click`), `btnDelete` (`삭제`, `Click += btnDelete_Click`). `grid.CellDoubleClick += grid_CellDoubleClick`.
- **Inputs:** `cboStatus` (optional), `dtpFrom` (required), `dtpTo` (required), `cboDevice` (optional).
- **Behavior:**
  - `InitFilters()`: `LoadCodes(cboStatus, "ALM_STATUS", true)`; `cboDevice` as in U05; `dtpFrom = Today.AddDays(-7)`, `dtpTo = Today`; `btnAck.Enabled = btnBulkAck.Enabled = StationSession.HasRole("O")`.
  - `LoadData()`: `dtpFrom.Value.Date > dtpTo.Value.Date` → B(`시작일이 종료일보다 늦습니다.`); then `Db.Proc("usp_Alarm_List", ("@STATUS", status == "" ? null : status), ("@FROM_DT", from), ("@TO_DT", to), ("@DEVICE_ID", device == "" ? null : device))`.
  - `btnAck_Click` and `grid_CellDoubleClick`: `grid.CurrentRow == null` → B(`경보를 선택하세요.`); `using (var f = new AlarmAckForm(alarmNo)) { if (f.ShowDialog(this) == DialogResult.OK) Search(); }`.
  - `btnBulkAck_Click`: `list` = `ALARM_NO` of the selected rows whose `STATUS` is `O`; none → B(`확인 처리할 발생 상태 경보가 없습니다.`); `Ask("선택한 " + list.Count + "건을 확인 처리하시겠습니까?")`; for each: `Db.Proc("usp_Alarm_Ack", ("@ALARM_NO", no), ("@ACTION", "A"), ("@MEMO", "일괄 확인"), ("@USER_ID", StationSession.UserId))`; then `Info(list.Count + "건을 확인 처리했습니다."); Search();`. No transaction around the loop.
  - `btnDelete_Click`: `!StationSession.HasRole("A")` → B(`삭제 권한이 없습니다.`); `grid.CurrentRow == null` → B(`경보를 선택하세요.`); current row `STATUS != "C"` → B(`해제된 경보만 삭제할 수 있습니다.`); `Ask("선택한 경보를 삭제하시겠습니까?")`; `Db.Proc("usp_Alarm_Delete", ("@ALARM_NO", no)); Search();`
  - Inherited: `조회`/F5, `내보내기` (`alarm_<stamp>.csv`).
- **Reads:** `TB_CODE` (`CODE`, `CODE_NM`; group `ALM_STATUS`), `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`).
- **Writes (through `usp_Alarm_Delete`, N02):** `TB_ALARM.STATUS` = `'X'`; hidden: one `TB_EVENT_LOG` row by trigger `trg_Alarm_Status`.
- **Transaction:** none of its own. The bulk loop commits alarm by alarm; a failure stops the loop and keeps the earlier ones.
- **Outputs:** grid, count, CSV export; opens `AlarmAckForm`.
- **Errors:** the B messages above; from `usp_Alarm_Delete`: `데이터베이스 오류가 발생했습니다.\n삭제할 수 없는 상태입니다.`; errors of `usp_Alarm_Ack` (own doc) arrive as `데이터베이스 오류가 발생했습니다.\n<message>`; inherited export errors.
- **Notes:** the status combo offers `삭제` (code `X` is in the code master), but `usp_Alarm_List` never returns `X` rows. "삭제" keeps the row: `usp_Alarm_Delete` only sets `STATUS = 'X'`.
- **Outside calls:** `usp_Alarm_List`, `usp_Alarm_Ack`; `usp_Alarm_Delete` (inside this doc); `file/report-share` (목록 CSV 파일 쓰기); `EventLogWriter.Write` (export); opens `AlarmAckForm`.

#### U07 `AlarmAckForm` — 경보 확인 (documented; kind 7; `component`)

- Files `Forms/Alarm/AlarmAckForm.cs` + Designer; `partial class AlarmAckForm : BaseForm`; constructor `AlarmAckForm(string alarmNo)`. `Text` = `경보 확인`. `RequiredRole => "O"`.
- **Starts:** `AlarmListForm` (`확인 처리` or double-click) and `DashboardForm` (double-click), with `ShowDialog`.
- **Designer:** labels `lblAlarmNo`, `lblDevice`, `lblType`, `lblValue`, `lblOccurAt` (display only); `rdoAck` (RadioButton `확인`, checked), `rdoFalse` (RadioButton `오경보 종료`), `txtMemo` (TextBox, Multiline), `btnSave` (Button `저장`, `Click += btnSave_Click`), `btnCancel` (Button `취소`, `DialogResult = Cancel`).
- **Inputs:** constructor argument `alarmNo` (required); `rdoAck` / `rdoFalse` (one is always chosen); `txtMemo` (required only with `오경보 종료`).
- **Behavior:**
  - `OnLoadCore()` → `RunSafe`: `Db.Query("SELECT ALARM_NO, DEVICE_ID, CH_NO, ALARM_TYPE, MEAS_VAL, OCCUR_AT, STATUS, ACK_MEMO FROM TB_ALARM WHERE ALARM_NO = @ALARM_NO", ...)`. No row → `BeginInvoke(new Action(Close));` and throws B(`경보를 찾을 수 없습니다.`). Fills the labels (`lblType`: `H` → `상한 초과`, `L` → `하한 미달`, `C` → `통신 두절`, hard-coded); `txtMemo.Text = ACK_MEMO`. `STATUS == "A"` → `rdoAck.Enabled = false; rdoFalse.Checked = true;`. `STATUS` not `O` and not `A` → `btnSave.Enabled = false`.
  - `btnSave_Click`:
    1. `rdoFalse.Checked && txtMemo.Text.Trim() == ""` → B(`오경보 사유를 입력하세요.`).
    2. `txtMemo.Text.Length > 200` → B(`메모는 200자까지 입력할 수 있습니다.`).
    3. `if (!ConfirmSave()) return;` — **this class overrides `ConfirmSave()` to `return true;`**, so no question is asked.
    4. `Db.Proc("usp_Alarm_Ack", ("@ALARM_NO", _alarmNo), ("@ACTION", rdoFalse.Checked ? "C" : "A"), ("@MEMO", memo == "" ? null : memo), ("@USER_ID", StationSession.UserId))` with `memo = txtMemo.Text.Trim()`.
    5. `DialogResult = DialogResult.OK;`
- **Reads:** `TB_ALARM` (`ALARM_NO`, `DEVICE_ID`, `CH_NO`, `ALARM_TYPE`, `MEAS_VAL`, `OCCUR_AT`, `STATUS`, `ACK_MEMO`), filter `ALARM_NO`.
- **Writes:** none of its own (through `usp_Alarm_Ack`, own doc).
- **Transaction:** none of its own.
- **Code meaning in this unit:** action `A` = 확인; action `C` = **오경보 종료** (an operator closes a false alarm). `PollJob` writes the same `STATUS = 'C'` for an automatic return to normal (U16).
- **Outputs:** `DialogResult.OK` after a save.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.` (window closes); `경보를 찾을 수 없습니다.` (window closes); `오경보 사유를 입력하세요.`; `메모는 200자까지 입력할 수 있습니다.`; errors of `usp_Alarm_Ack` → `데이터베이스 오류가 발생했습니다.\n<message>`.
- **Outside calls:** `usp_Alarm_Ack`.

#### U08 `MailRecipientForm` — 경보 수신자 (documented; kind 7; `component`)

- Files `Forms/Alarm/MailRecipientForm.cs` + Designer; `partial class MailRecipientForm : BaseListForm`. `Text` = `경보 수신자`. `RequiredRole => "A"`. `ExportName => "mail_rcpt"`.
- **Starts:** `frmMain` menu `경보 수신자`.
- **Designer:** in `pnlFilter`: `cboAlarmType` (ComboBox), `txtEmail` (TextBox, MaxLength 100). In `toolStrip`: `btnAdd` (`추가`), `btnDelete` (`삭제`), `btnTestMail` (`시험 메일`), each wired to `<name>_Click`.
- **Inputs:** `cboAlarmType` (required), `txtEmail` (required).
- **Behavior:**
  - `InitFilters()`: `LoadCodes(cboAlarmType, "ALM_TYPE", false)`.
  - `LoadData()`: `Db.Query("SELECT R.RCPT_ID, R.ALARM_TYPE, C.CODE_NM AS ALARM_TYPE_NM, R.EMAIL, R.USE_YN, R.REG_DT FROM TB_MAIL_RCPT R LEFT JOIN TB_CODE C ON C.CODE_GRP = 'ALM_TYPE' AND C.CODE = R.ALARM_TYPE ORDER BY R.ALARM_TYPE, R.EMAIL")`.
  - `btnAdd_Click`: `email = txtEmail.Text.Trim()`; empty → B(`메일 주소를 입력하세요.`); no `@` in it → B(`메일 주소 형식이 올바르지 않습니다.`); `Convert.ToInt32(Db.Scalar("SELECT COUNT(*) FROM TB_MAIL_RCPT WHERE ALARM_TYPE = @ALARM_TYPE AND EMAIL = @EMAIL", ...)) > 0` → B(`이미 등록된 수신자입니다.`); `Db.Exec("INSERT INTO TB_MAIL_RCPT (ALARM_TYPE, EMAIL, USE_YN, REG_DT, REG_USER) VALUES (@ALARM_TYPE, @EMAIL, 'Y', GETDATE(), @REG_USER)", ...)` with `@REG_USER = StationSession.UserId`; `txtEmail.Clear(); Search();`. No confirmation.
  - `btnDelete_Click`: `grid.CurrentRow == null` → B(`수신자를 선택하세요.`); `Ask("선택한 수신자를 삭제하시겠습니까?")`; `Db.Exec("DELETE FROM TB_MAIL_RCPT WHERE RCPT_ID = @RCPT_ID", ...); Search();`
  - `btnTestMail_Click`: `grid.CurrentRow == null` → B(`수신자를 선택하세요.`); then
    ```csharp
    try
    {
        SmsNotifier.Send("[Beacon] 시험 메일", "경보 메일 수신 시험입니다.", new[] { email });
        Info("시험 메일을 보냈습니다.");
    }
    catch (SmtpException ex)
    {
        MessageBox.Show("메일 발송 실패: " + ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }
    ```
  - Inherited: `조회`/F5, `내보내기` (`mail_rcpt_<stamp>.csv`).
- **Reads:** `TB_MAIL_RCPT` (`RCPT_ID`, `ALARM_TYPE`, `EMAIL`, `USE_YN`, `REG_DT`), `TB_CODE` (`CODE`, `CODE_NM`; group `ALM_TYPE`).
- **Writes:** insert `TB_MAIL_RCPT`: `ALARM_TYPE` ← `cboAlarmType`, `EMAIL` ← `txtEmail`, `USE_YN` = `'Y'`, `REG_DT` = current time, `REG_USER` = session user. Delete `TB_MAIL_RCPT` by `RCPT_ID`.
- **Transaction:** none.
- **Outputs:** grid, CSV export, a test mail.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; the B messages above; `메일 발송 실패: <message>`; errors of `SmsNotifier.Send` (own doc); inherited export errors; database failure → `데이터베이스 오류가 발생했습니다.\n<message>`.
- **Note:** recipients can be registered for type `C` (통신 두절), but `AlarmMailJob` never mails type `C` alarms.
- **Outside calls:** `SmsNotifier.Send`; `file/report-share` (목록 CSV 파일 쓰기); `EventLogWriter.Write` (export).

#### U09 `DeviceListForm` — 장비 관리 (documented; kind 7; `component`)

- Files `Forms/Device/DeviceListForm.cs` + Designer; `partial class DeviceListForm : BaseListForm`. `Text` = `장비 관리`. `RequiredRole => "A"`. `ExportName => "device"`.
- **Starts:** `frmMain` menu `장비 관리`.
- **Designer:** in `pnlFilter`: `txtKeyword` (TextBox), `chkUseOnly` (CheckBox `사용 중만`). In `toolStrip`: `btnNew` (`신규`), `btnEdit` (`수정`), `btnDelete` (`삭제`), wired to `<name>_Click`. `grid.CellDoubleClick += grid_CellDoubleClick` (same as `btnEdit_Click`).
- **Inputs:** `txtKeyword` (optional), `chkUseOnly` (optional; checked by default).
- **Behavior:**
  - `InitFilters()`: `chkUseOnly.Checked = true`.
  - `LoadData()`: `Db.Query("SELECT D.DEVICE_ID, D.DEVICE_NM, D.DEVICE_TYPE, C.CODE_NM AS DEVICE_TYPE_NM, D.DRIVER_CLASS, D.UNIT_NO, D.POLL_SEC, D.USE_YN, D.STATUS, D.LAST_SEEN_AT FROM TB_DEVICE D LEFT JOIN TB_CODE C ON C.CODE_GRP = 'DEV_TYPE' AND C.CODE = D.DEVICE_TYPE WHERE (@KW = '' OR D.DEVICE_ID LIKE '%' + @KW + '%' OR D.DEVICE_NM LIKE '%' + @KW + '%') AND (@USE_ONLY = 'N' OR D.USE_YN = 'Y') ORDER BY D.DEVICE_ID", ("@KW", txtKeyword.Text.Trim()), ("@USE_ONLY", chkUseOnly.Checked ? "Y" : "N"))`.
  - `btnNew_Click`: `using (var f = new DeviceEditForm(null)) { if (f.ShowDialog(this) == DialogResult.OK) Search(); }`.
  - `btnEdit_Click`: `grid.CurrentRow == null` → B(`장비를 선택하세요.`); `new DeviceEditForm(deviceId)` the same way.
  - `btnDelete_Click`: `grid.CurrentRow == null` → B(`장비를 선택하세요.`); `Ask("장비 '" + deviceId + "'을(를) 삭제하시겠습니까?")`; `Db.Proc("usp_Device_Delete", ("@DEVICE_ID", deviceId)); Search();`
  - Inherited: `조회`/F5, `내보내기` (`device_<stamp>.csv`).
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`, `POLL_SEC`, `USE_YN`, `STATUS`, `LAST_SEEN_AT`), `TB_CODE` (`CODE_NM`; group `DEV_TYPE`); through `usp_Device_Delete` (N05): `TB_MEASURE` (existence check).
- **Writes (through `usp_Device_Delete`):** deletes `TB_CHANNEL` rows of the device, then the `TB_DEVICE` row.
- **Transaction:** inside `usp_Device_Delete`: `BEGIN TRAN` before the two deletes, `COMMIT` after; `SET XACT_ABORT ON` rolls back on an error.
- **Outputs:** grid, CSV export; opens `DeviceEditForm`.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; `장비를 선택하세요.`; from the procedure: `데이터베이스 오류가 발생했습니다.\n측정 이력이 있는 장비는 삭제할 수 없습니다. 사용 중지로 변경하세요.`; inherited export errors.
- **Outside calls:** `usp_Device_Delete` (inside this doc); `file/report-share` (목록 CSV 파일 쓰기); `EventLogWriter.Write` (export); opens `DeviceEditForm`.

#### U10 `DeviceEditForm` — 장비 등록/수정 (documented; kind 7; `component` with two views)

- Files `Forms/Device/DeviceEditForm.cs` + Designer; `partial class DeviceEditForm : BaseForm`; constructor `DeviceEditForm(string deviceId)` (`null` = new device). `Text` = `장비 등록/수정`. `RequiredRole => "A"`.
- **Starts:** `DeviceListForm` (`신규`, `수정`, double-click) with `ShowDialog`.
- **Views:** `tabMain` (TabControl) with `tabBasic` (`기본 정보`) and `tabChannel` (`채널`). `btnSave` (`저장`) and `btnCancel` (`취소`, `DialogResult = Cancel`) sit below the tabs and belong to both.
- **Designer, `기본 정보`:** `txtDeviceId` (TextBox, MaxLength 10, `CharacterCasing = Upper`), `txtDeviceNm` (TextBox, MaxLength 50), `cboDeviceType` (ComboBox, DropDownList), `cboDriver` (ComboBox, DropDown, items `Beacon.Devices.ChillerLinkDriver, Beacon.Devices` and `Beacon.Devices.GasPanelDriver, Beacon.Devices`), `numUnitNo` (NumericUpDown, Minimum 1, Maximum 247), `numPollSec` (NumericUpDown, Minimum 1, Maximum 9999, Value 10), `chkUse` (CheckBox `사용`, checked).
- **Designer, `채널`:** `gridChannel` (DataGridView; columns `colChNo` 채널 → `CH_NO`, `colChNm` 채널명 → `CH_NM`, `colUnit` 단위 → `UNIT`, `colLo` 하한 → `LO_LIMIT`, `colHi` 상한 → `HI_LIMIT`, `colUse` 사용 (CheckBox column) → `USE_YN`), `btnAddCh` (Button `채널 추가`), `btnRemoveCh` (Button `채널 제거`).
- **Inputs:** constructor argument `deviceId` (optional); `txtDeviceId` (required; read-only when editing), `txtDeviceNm` (required), `cboDeviceType` (required), `cboDriver` (required), `numUnitNo` (required), `numPollSec` (required), `chkUse` (optional); per channel row `CH_NO` (required), `CH_NM` (required), `UNIT` (optional), `LO_LIMIT` (optional), `HI_LIMIT` (optional), `USE_YN` (optional).
- **Behavior:**
  - `OnLoadCore()` → `RunSafe`: `LoadCodes(cboDeviceType, "DEV_TYPE", false)`. New: empty channel table. Edit: `Db.Query("SELECT DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC, USE_YN FROM TB_DEVICE WHERE DEVICE_ID = @DEVICE_ID", ...)`; no row → `BeginInvoke(new Action(Close));` and B(`장비를 찾을 수 없습니다.`); `txtDeviceId.ReadOnly = true`; channels: `Db.Query("SELECT CH_NO, CH_NM, UNIT, LO_LIMIT, HI_LIMIT, USE_YN FROM TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID ORDER BY CH_NO", ...)`.
  - `btnAddCh_Click`: adds a row with the next free `CH_NO` and `USE_YN` checked.
  - `btnRemoveCh_Click`: for a row loaded from the database, unchecks `사용` (it is saved with `@USE_YN = 'N'`; channels are never deleted); for a row added in this session, removes the row.
  - `btnSave_Click` — validation, in this order, each throwing B:
    1. `txtDeviceId.Text.Trim() == ""` → `장비 ID를 입력하세요.`
    2. new device and the id does not match `^[A-Z0-9]{3,10}$` → `장비 ID는 영문 대문자와 숫자 3~10자입니다.`
    3. `txtDeviceNm.Text.Trim() == ""` → `장비명을 입력하세요.`
    4. `cboDriver.Text.Trim() == ""` → `드라이버를 선택하세요.`
    5. `numPollSec.Value < 5 || numPollSec.Value > 3600` → `수집 주기는 5~3600초 사이여야 합니다.`
    6. no channel row with `사용` checked → `채널을 하나 이상 등록하세요.`
    7. a row with `CH_NO < 1` → `채널 번호는 1 이상이어야 합니다.`
    8. two rows with the same `CH_NO` → `채널 번호가 중복되었습니다: <CH_NO>`
    9. a row with empty `CH_NM` → `채널명을 입력하세요. (채널 <CH_NO>)`
    10. a row with both limits set and `LO_LIMIT >= HI_LIMIT` → `하한은 상한보다 작아야 합니다. (채널 <CH_NO>)`
  - then `if (!ConfirmSave()) return;` (inherited question `저장하시겠습니까?`), then:
    ```csharp
    using (DbConnection conn = Db.Open())
    using (DbTransaction tran = conn.BeginTransaction())
    {
        try
        {
            Db.Proc(tran, "usp_Device_Save",
                ("@MODE", _isNew ? "I" : "U"), ("@DEVICE_ID", id), ("@DEVICE_NM", name), ("@DEVICE_TYPE", type),
                ("@DRIVER_CLASS", driver), ("@UNIT_NO", unitNo), ("@POLL_SEC", pollSec),
                ("@USE_YN", chkUse.Checked ? "Y" : "N"), ("@USER_ID", StationSession.UserId));
            foreach (DataRow ch in _channels.Rows)
                Db.Proc(tran, "usp_Channel_Save",
                    ("@DEVICE_ID", id), ("@CH_NO", ch["CH_NO"]), ("@CH_NM", ch["CH_NM"]), ("@UNIT", ch["UNIT"]),
                    ("@LO_LIMIT", ch["LO_LIMIT"]), ("@HI_LIMIT", ch["HI_LIMIT"]),
                    ("@USE_YN", (bool)ch["USE_YN"] ? "Y" : "N"), ("@USER_ID", StationSession.UserId));
            tran.Commit();
        }
        catch
        {
            tran.Rollback();
            EventLogWriter.Write("E", "DeviceEdit", "장비 저장 실패: " + id);
            throw;
        }
    }
    EventLogWriter.Write("I", "DeviceEdit", (_isNew ? "장비 등록: " : "장비 수정: ") + id);
    DialogResult = DialogResult.OK;
    ```
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`, `POLL_SEC`, `USE_YN`), `TB_CHANNEL` (`CH_NO`, `CH_NM`, `UNIT`, `LO_LIMIT`, `HI_LIMIT`, `USE_YN`), `TB_CODE` (group `DEV_TYPE`).
- **Writes (through `usp_Device_Save` N03 and `usp_Channel_Save` N04):**
  - `TB_DEVICE` insert (mode `I`): `DEVICE_ID`, `DEVICE_NM`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`, `POLL_SEC`, `USE_YN` from the same-named parameters; `STATUS` = `'U'`; `REG_DT` = current time; `REG_USER` = `@USER_ID`.
  - `TB_DEVICE` update (mode `U`): `DEVICE_NM`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`, `POLL_SEC`, `USE_YN`; `UPD_DT` = current time; `UPD_USER` = `@USER_ID`.
  - `TB_CHANNEL` upsert per row: `CH_NM`, `UNIT`, `LO_LIMIT`, `HI_LIMIT`, `USE_YN`; insert also `DEVICE_ID`, `CH_NO`, `REG_DT` = current time, `REG_USER`; update also `UPD_DT` = current time, `UPD_USER`.
- **Transaction:** starts at `conn.BeginTransaction()` in `btnSave_Click`, covers the device and every channel, commits at `tran.Commit()`, rolls back in the `catch`. The two `EventLogWriter.Write` calls use their own connection: the failure log row **stays** after the rollback, and the success row is written after the commit.
- **Outputs:** `DialogResult.OK` after a save.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; `장비를 찾을 수 없습니다.`; the ten validation messages; from `usp_Device_Save`: `데이터베이스 오류가 발생했습니다.\n이미 등록된 장비 ID입니다.` and `데이터베이스 오류가 발생했습니다.\n수정할 장비를 찾을 수 없습니다.`
- **Outside calls:** `usp_Device_Save`, `usp_Channel_Save` (inside this doc); `EventLogWriter.Write`.

#### U11 `DeviceTestForm` — 장비 통신 시험 (documented; kind 7; `component`)

- Files `Forms/Device/DeviceTestForm.cs` + Designer; `partial class DeviceTestForm : BaseForm`. `Text` = `장비 통신 시험`. `RequiredRole => "O"`.
- **Starts:** `frmMain` menu `장비 통신 시험`.
- **Designer:** `cboDevice` (ComboBox, DropDownList), `btnRead` (Button `읽기`), `tile` (`Beacon.Station.Controls.DeviceTile`), `txtResult` (TextBox, Multiline, ReadOnly), `numSetpoint` (NumericUpDown, DecimalPlaces 1, Minimum −100, Maximum 100), `btnWrite` (Button `설정값 쓰기`); buttons wired to `<name>_Click`.
- **Inputs:** `cboDevice` (required), `numSetpoint` (required for `설정값 쓰기`).
- **Behavior:**
  - `OnLoadCore()` → `RunSafe`: `cboDevice` ← `Db.Query("SELECT DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO FROM TB_DEVICE ORDER BY DEVICE_ID")` (devices not in use are listed too).
  - `btnRead_Click`:
    1. `cboDevice.SelectedIndex < 0` → B(`장비를 선택하세요.`).
    2. `IDeviceDriver driver = DeviceFactory.Create(info);`
    3. `try { var readings = driver.ReadChannels(info.UnitNo); txtResult.Text = <one line "채널 <n>: <value>" per reading>; } catch (DeviceException ex) { MessageBox.Show("장비 통신 실패: " + ex.Message, "확인", OK, Warning); return; }`
    4. `DataTable latest = Db.Proc("usp_Measure_Latest", ("@DEVICE_ID", info.DeviceId));` and `tile.Bind(...)` with the stored last values.
    5. **The values read here are shown only. Nothing is written to `TB_MEASURE`.**
  - `btnWrite_Click`:
    1. No device → B(`장비를 선택하세요.`).
    2. `driver = DeviceFactory.Create(info); var sp = driver as ISetpointDevice;` `sp == null` → B(`이 장비는 설정값 쓰기를 지원하지 않습니다.`).
    3. `decimal v = numSetpoint.Value;` `Ask("설정값 " + v.ToString("F1") + " ℃를 장비에 전송하시겠습니까?")`.
    4. `try { sp.WriteSetpoint(info.UnitNo, v); } catch (DeviceException ex) { <same "장비 통신 실패: " dialog>; return; }`
    5. `EventLogWriter.Write("I", "DeviceTest", info.DeviceId + " 설정값 " + v.ToString("F1")); Info("전송했습니다.");`
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`).
- **Writes:** none in the database. **Transaction:** none.
- **Outputs:** the read values as text; the tile with stored last values; a setpoint sent to the chiller.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; `장비를 선택하세요.`; `이 장비는 설정값 쓰기를 지원하지 않습니다.`; `장비 통신 실패: <message>` for every `DeviceException` (timeouts included); from `ChillerLinkDriver.WriteSetpoint` (N13): `설정값은 -40.0~40.0 범위여야 합니다.` and `ChillerLinkEndpoint 설정이 없습니다.`; errors of `DeviceFactory.Create` and of the drivers' `ReadChannels` (own docs).
- **Outside calls:** `DeviceFactory.Create`; `IDeviceDriver.ReadChannels` (the implementation is chosen at run time: `ChillerLinkDriver.ReadChannels` or `GasPanelDriver.ReadChannels`); `ChillerLinkDriver.WriteSetpoint` (inside this doc) → `api/chiller-link` (설정값 쓰기); `usp_Measure_Latest`; `EventLogWriter.Write`.

#### U12 `CalibHistoryForm` — 교정 이력 (documented; kind 7; `component`)

- Files `Forms/Device/CalibHistoryForm.cs` + Designer; `partial class CalibHistoryForm : BaseListForm`. `Text` = `교정 이력`. No `RequiredRole`. Overrides `CanExport => false` (the inherited `내보내기` button is hidden; this window writes no file).
- **Starts:** `frmMain` menu `교정 이력`.
- **Designer:** in `pnlFilter`: `cboDevice`, `dtpFrom`, `dtpTo`.
- **Inputs:** `cboDevice` (optional), `dtpFrom` (required), `dtpTo` (required).
- **Behavior:**
  - `InitFilters()`: `cboDevice` as in U05; `dtpFrom = Today.AddYears(-1)`, `dtpTo = Today`.
  - `LoadData()`: `Db.Query("SELECT H.CALIB_ID, H.DEVICE_ID, D.DEVICE_NM, H.CALIB_DT, H.RESULT, H.WORKER_NM, H.NEXT_DUE_DT FROM TB_CALIB_HIST H JOIN TB_DEVICE D ON D.DEVICE_ID = H.DEVICE_ID WHERE H.CALIB_DT >= @FROM_DT AND H.CALIB_DT < DATEADD(DAY, 1, @TO_DT) AND (@DEVICE_ID = '' OR H.DEVICE_ID = @DEVICE_ID) ORDER BY H.CALIB_DT DESC", ...)`. No date-order check.
  - `AfterSearch(t)`: adds `RESULT_NM` (`P` → `합격`, `F` → `불합격`, otherwise the code); rows whose `NEXT_DUE_DT` is before today are drawn in red.
  - Above `LoadData` stands the comment `// 교정 이력은 업체 프로그램(CalMate)이 만든 테이블을 읽기만 한다`.
- **Reads:** `TB_CALIB_HIST` (`CALIB_ID`, `DEVICE_ID`, `CALIB_DT`, `RESULT`, `WORKER_NM`, `NEXT_DUE_DT`) — **not declared in any schema script**; `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`).
- **Writes:** none. **Transaction:** none.
- **Outputs:** grid and count. No export.
- **Errors:** database failure → `데이터베이스 오류가 발생했습니다.\n<message>`. Nothing else.
- **Outside calls:** none.

#### U13 `ReportForm` — 보고서 출력 (documented; kind 7; `component`)

- Files `Forms/Report/ReportForm.cs` + Designer; `partial class ReportForm : BaseForm`. `Text` = `보고서 출력`. `RequiredRole => "O"`. The work is done by `ReportService.Run` (`Services/ReportService.cs`), which has this window as its only caller and is described here.
- **Starts:** `frmMain` menu `보고서 출력`.
- **Designer:** `cboType` (ComboBox, DropDownList), `dtpFrom`, `dtpTo`, `rdoCsv` (RadioButton `CSV`, checked), `rdoPdf` (RadioButton `PDF`), `chkCopyShare` (CheckBox `공유 폴더에 복사`, checked), `btnRun` (Button `보고서 만들기`, `Click += btnRun_Click`), `lblResult` (Label), `gridJobs` (DataGridView, read-only).
- **Inputs:** `cboType` (required), `dtpFrom` (required), `dtpTo` (required), `rdoCsv` / `rdoPdf` (one is always chosen), `chkCopyShare` (optional).
- **Behavior:**
  - `OnLoadCore()` → `RunSafe`: `cboType` items (text → value): `일일 측정 보고서` → `DAILY`, `경보 보고서` → `ALARM`, `월간 요약` → `MONTHLY`; `dtpFrom = dtpTo = Today.AddDays(-1)`; `LoadJobs()`.
  - `LoadJobs()`: `gridJobs.DataSource = Db.Query("SELECT TOP 20 JOB_NO, REPORT_TYPE, FROM_DT, TO_DT, FILE_FMT, FILE_NM, STATUS, REQ_USER, REQ_AT, DONE_AT, ERR_MSG FROM TB_REPORT_JOB ORDER BY REQ_AT DESC")`.
  - `btnRun_Click`: builds `ReportRequest { Type, From, To, Pdf, CopyToShare, Title }` with `Title = cboType.Text + " (" + from.ToString("yyyy-MM-dd") + " ~ " + to.ToString("yyyy-MM-dd") + ")"`; `var result = ReportService.Run(req); lblResult.Text = "생성 완료: " + result.FileName; LoadJobs();`
  - `ReportService.Run(ReportRequest req)` (static):
    1. `req.From > req.To` → B(`시작일이 종료일보다 늦습니다.`).
    2. `req.Type == "DAILY" && req.From != req.To` → B(`일일 보고서는 하루만 선택할 수 있습니다.`).
    3. `string jobNo = SeqGenerator.Next("RPT", "R");`
    4. `Db.Exec("INSERT INTO TB_REPORT_JOB (JOB_NO, REPORT_TYPE, FROM_DT, TO_DT, FILE_FMT, STATUS, REQ_USER, REQ_AT) VALUES (@JOB_NO, @REPORT_TYPE, @FROM_DT, @TO_DT, @FILE_FMT, 'R', @REQ_USER, GETDATE())", ...)` with `@FILE_FMT` = `PDF` or `CSV`, `@REQ_USER = StationSession.UserId`.
    5. ```csharp
       string fileName = req.Type + "_" + req.From.ToString("yyyyMMdd") + "_" + req.To.ToString("yyyyMMdd") + "_" + jobNo + (req.Pdf ? ".pdf" : ".csv");
       string outDir = Path.Combine(Path.GetTempPath(), "beacon-report");
       string localPath = Path.Combine(outDir, fileName);
       try
       {
           DataTable data = Db.Proc("usp_Report_" + req.Type, ("@FROM_DT", req.From), ("@TO_DT", req.To));
           if (data.Rows.Count == 0) throw new BeaconException("보고서로 만들 자료가 없습니다.");
           Directory.CreateDirectory(outDir);
           WorkerResponse resp = WorkerClient.Send(req.Pdf ? "render-pdf" : "render-csv",
               new { title = req.Title, columns = <column names>, rows = <rows as string arrays>, outPath = localPath });
           if (!resp.Ok) throw new BeaconException("보고서 생성 실패: " + resp.Error);
           Db.Exec("UPDATE TB_REPORT_JOB SET STATUS = 'D', FILE_NM = @FILE_NM, DONE_AT = GETDATE() WHERE JOB_NO = @JOB_NO", ...);
       }
       catch (BeaconException ex)
       {
           Db.Exec("UPDATE TB_REPORT_JOB SET STATUS = 'F', ERR_MSG = @ERR_MSG WHERE JOB_NO = @JOB_NO", ...);   // message cut to 400 characters
           throw;
       }
       if (req.CopyToShare)
           File.Copy(localPath, Path.Combine(AppConfig.Get("ReportShareDir"), fileName), true);
       return new ReportResult { JobNo = jobNo, FileName = fileName, LocalPath = localPath };
       ```
       Row values are converted with `Convert.ToString(value, CultureInfo.InvariantCulture)`; `DBNull` becomes `""`.
- **Reads:** `TB_REPORT_JOB` (`JOB_NO`, `REPORT_TYPE`, `FROM_DT`, `TO_DT`, `FILE_FMT`, `FILE_NM`, `STATUS`, `REQ_USER`, `REQ_AT`, `DONE_AT`, `ERR_MSG`; newest 20). Through the report procedure: `usp_Report_DAILY` (N08) reads `TB_MEASURE`, `TB_DEVICE`, `TB_CHANNEL`; `usp_Report_ALARM` (N09) reads `TB_ALARM`, `TB_DEVICE`.
- **Writes:** `TB_REPORT_JOB` insert: `JOB_NO` = number from `SeqGenerator.Next("RPT", "R")`, `REPORT_TYPE` ← `cboType`, `FROM_DT` ← `dtpFrom`, `TO_DT` ← `dtpTo`, `FILE_FMT` = `CSV`/`PDF`, `STATUS` = `'R'`, `REQ_USER` = session user, `REQ_AT` = current time. Update on success: `STATUS` = `'D'`, `FILE_NM`, `DONE_AT` = current time. Update on a `BeaconException`: `STATUS` = `'F'`, `ERR_MSG`.
- **Transaction:** none. The job number is taken and committed by `SeqGenerator.Next` before the insert; the insert and each update commit on their own.
- **Dynamic call:** the procedure name is `"usp_Report_" + req.Type`. `usp_Report_DAILY` and `usp_Report_ALARM` are in the repository; **`usp_Report_MONTHLY` is not**, although the combo offers `월간 요약`.
- **Outputs:** a CSV or PDF file `<TYPE>_<from>_<to>_<jobNo>.csv|.pdf` in `%TEMP%\beacon-report`; a copy in the report share when `chkCopyShare` is checked; `lblResult` = `생성 완료: <file name>`; the job list.
- **Errors:**
  - no role → `이 화면을 사용할 권한이 없습니다.`
  - `시작일이 종료일보다 늦습니다.`; `일일 보고서는 하루만 선택할 수 있습니다.` (no job row is written)
  - `보고서로 만들 자료가 없습니다.` (job row `F`)
  - worker answered with an error → `보고서 생성 실패: <worker error text>` (job row `F`)
  - worker failures raised by `WorkerClient.Send` (own doc; `WorkerException` is a `BeaconException`, so the job row becomes `F`)
  - database failure, including a report procedure that does not exist → `데이터베이스 오류가 발생했습니다.\n<message>`; **the job row stays `R`** because only `BeaconException` is caught
  - copying to the share fails (`IOException`, `UnauthorizedAccessException`) → not caught: global handler `처리 중 오류가 발생했습니다.\n<message>`; **the job row stays `D`** and `lblResult` is not updated
- **Outside calls:** `SeqGenerator.Next`; `usp_Report_DAILY`, `usp_Report_ALARM` (inside this doc, called through a built name); `WorkerClient.Send` (commands `render-csv`, `render-pdf`); `file/report-share` (보고서 파일 복사하기).

#### U14 `UploadStatusForm` — 전송 현황 (documented; kind 7; `component`)

- Files **`Forms/Report/UploadMonitor.cs`** and **`Forms/Report/UploadMonitor.Designer.cs`**; `partial class UploadStatusForm : BaseListForm` (the files kept the class's old name). `Text` = `전송 현황`. `RequiredRole => "O"`. `ExportName => "upload"`.
- **Starts:** `frmMain` menu `전송 현황`.
- **Designer:** in `pnlFilter`: `dtpFrom`, `dtpTo`, `cboStatus`. In `toolStrip`: `btnResend` (`재전송 대기`), `btnSendNow` (`지금 전송`), `btnPing` (`연결 확인`), wired to `<name>_Click`.
- **Inputs:** `dtpFrom` (required), `dtpTo` (required), `cboStatus` (optional).
- **Behavior:**
  - `InitFilters()`: `dtpFrom = Today.AddDays(-1)`, `dtpTo = Today`; `cboStatus` items (text → value): `전체` → `""`, `전송 중` → `S`, `완료` → `D`, `실패` → `F`, `재전송 대기` → `R` (hard-coded).
  - `LoadData()`: `Db.Query("SELECT BATCH_NO, FROM_ID, TO_ID, ROW_CNT, STATUS, HTTP_STATUS, SENT_AT, ERR_MSG FROM TB_UPLOAD_BATCH WHERE SENT_AT >= @FROM_DT AND SENT_AT < DATEADD(DAY, 1, @TO_DT) AND (@STATUS = '' OR STATUS = @STATUS) ORDER BY BATCH_NO DESC", ...)`.
  - `btnResend_Click`: `grid.CurrentRow == null` → B(`배치를 선택하세요.`); current `STATUS` not `F` and not `S` → B(`실패 또는 전송 중 상태의 배치만 되돌릴 수 있습니다.`); `Ask("선택한 배치를 재전송 대기로 되돌리시겠습니까?")`; then
    ```csharp
    using (var scope = new TransactionScope())
    {
        Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE BATCH_NO = @BATCH_NO AND SEND_YN = 'E'", ("@BATCH_NO", batchNo));
        Db.Exec("UPDATE TB_UPLOAD_BATCH SET STATUS = 'R' WHERE BATCH_NO = @BATCH_NO", ("@BATCH_NO", batchNo));
        EventLogWriter.Write("I", "Upload", "재전송 대기: " + batchNo);
        scope.Complete();
    }
    Search();
    ```
  - `btnSendNow_Click`: `var job = new UploadJob(); job.Execute(); Info(job.LastMessage); Search();`
  - `btnPing_Click`: `if (UplinkClient.Ping()) Info("중앙 허브에 연결되었습니다."); else MessageBox.Show("중앙 허브에 연결할 수 없습니다.", "확인", OK, Warning);`
  - Inherited: `조회`/F5, `내보내기` (`upload_<stamp>.csv`).
- **Reads:** `TB_UPLOAD_BATCH` (`BATCH_NO`, `FROM_ID`, `TO_ID`, `ROW_CNT`, `STATUS`, `HTTP_STATUS`, `SENT_AT`, `ERR_MSG`).
- **Writes:** `TB_MEASURE.SEND_YN` = `'N'` and `TB_MEASURE.BATCH_NO` = `NULL` for the batch's rows in state `E`; `TB_UPLOAD_BATCH.STATUS` = `'R'`.
- **Transaction:** an ambient `TransactionScope` in `btnResend_Click` covers both updates **and the event-log row** (the `Db` calls enlist in it); it commits when the scope is disposed after `scope.Complete()`, and rolls everything back, the log row included, when an exception leaves the block first.
- **Outputs:** grid, count, CSV export; the message of the upload run (`UploadJob.LastMessage`); the hub check result (`중앙 허브에 연결되었습니다.` / `중앙 허브에 연결할 수 없습니다.` — a result, not an error).
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; `배치를 선택하세요.`; `실패 또는 전송 중 상태의 배치만 되돌릴 수 있습니다.`; hub time-out during `지금 전송` (`TaskCanceledException` leaves `UploadJob.Execute`) → global handler `처리 중 오류가 발생했습니다.\n<message>`; database failure → `데이터베이스 오류가 발생했습니다.\n<message>`; inherited export errors.
- **Outside calls:** `UploadJob.Execute` (the job's own doc), `UplinkClient.Ping`, `EventLogWriter.Write`; `file/report-share` (목록 CSV 파일 쓰기).

#### U15 `UserAdminForm` — 사용자 관리 (documented; kind 7; `component`)

- Files `Forms/Admin/UserAdminForm.cs` + Designer; `partial class UserAdminForm : BaseListForm`. `Text` = `사용자 관리`. `RequiredRole => "A"`.
- **Starts:** `frmMain` menu `사용자 관리` (the menu item is visible only for role `A`).
- **Designer:** in `pnlFilter` (used as the edit panel): `txtUserId` (TextBox, MaxLength 20), `txtUserNm` (TextBox, MaxLength 50), `cboRole` (ComboBox, DropDownList), `txtEmail` (TextBox, MaxLength 100), `chkUse` (CheckBox `사용`, checked). In `toolStrip`: `btnNew` (`신규`), `btnSave` (`저장`), `btnResetPw` (`비밀번호 초기화`), `btnDelete` (`삭제`), wired to `<name>_Click`. `grid.SelectionChanged += grid_SelectionChanged` (copies the current row into the edit panel).
- **Inputs:** `txtUserId` (required), `txtUserNm` (required), `cboRole` (required), `txtEmail` (optional), `chkUse` (optional).
- **Behavior:**
  - `InitFilters()`: `LoadCodes(cboRole, "USER_ROLE", false)`.
  - `LoadData()`: `Db.Query("SELECT USER_ID, USER_NM, ROLE, EMAIL, USE_YN, LAST_LOGIN_AT FROM TB_USER ORDER BY USER_ID")`.
  - `btnNew_Click`: clears the edit panel.
  - `btnSave_Click`:
    1. `id == ""` → B(`사용자 ID를 입력하세요.`); `txtUserNm` empty → B(`이름을 입력하세요.`); `txtEmail` not empty and without `@` → B(`메일 주소 형식이 올바르지 않습니다.`).
    2. `bool exists = Convert.ToInt32(Db.Scalar("SELECT COUNT(*) FROM TB_USER WHERE USER_ID = @USER_ID", ...)) > 0;`
    3. `exists && (role != "A" || !chkUse.Checked)`: `Db.Scalar("SELECT COUNT(*) FROM TB_USER WHERE ROLE = 'A' AND USE_YN = 'Y' AND USER_ID <> @USER_ID", ...)` equal to 0 → B(`관리자는 한 명 이상 있어야 합니다.`).
    4. `if (!ConfirmSave()) return;` (inherited question `저장하시겠습니까?`).
    5. Existing: `Db.Exec("UPDATE TB_USER SET USER_NM = @USER_NM, ROLE = @ROLE, EMAIL = @EMAIL, USE_YN = @USE_YN, UPD_DT = GETDATE(), UPD_USER = @UPD_USER WHERE USER_ID = @USER_ID", ...)`. New: `Db.Exec("INSERT INTO TB_USER (USER_ID, USER_NM, PWD_HASH, ROLE, EMAIL, USE_YN, REG_DT, REG_USER) VALUES (@USER_ID, @USER_NM, @PWD_HASH, @ROLE, @EMAIL, @USE_YN, GETDATE(), @REG_USER)", ...)` with `@PWD_HASH = StationSession.HashPassword(DefaultPassword)`; `private const string DefaultPassword = "beacon1!";`. An empty e-mail is stored as `NULL`.
    6. `EventLogWriter.Write("I", "UserAdmin", (exists ? "사용자 수정: " : "사용자 등록: ") + id); Search();`
  - `btnResetPw_Click`: `grid.CurrentRow == null` → B(`사용자를 선택하세요.`); `Ask("비밀번호를 초기화하시겠습니까?")`; `Db.Exec("UPDATE TB_USER SET PWD_HASH = @PWD_HASH, UPD_DT = GETDATE(), UPD_USER = @UPD_USER WHERE USER_ID = @USER_ID", ...)`; `Info("초기 비밀번호로 변경했습니다.");`
  - `btnDelete_Click`: `grid.CurrentRow == null` → B(`사용자를 선택하세요.`); `id == StationSession.UserId` → B(`현재 로그인한 사용자는 삭제할 수 없습니다.`); `Ask("사용자 '" + id + "'을(를) 삭제하시겠습니까?")`; `Db.Exec("DELETE FROM TB_USER WHERE USER_ID = @USER_ID", ...)`; `EventLogWriter.Write("W", "UserAdmin", "사용자 삭제: " + id); Search();`
  - **Overrides `ExportGrid()`**: `throw new BeaconException("사용자 목록은 내보낼 수 없습니다.");` — the `내보내기` button is visible but writes no file.
- **Reads:** `TB_USER` (`USER_ID`, `USER_NM`, `ROLE`, `EMAIL`, `USE_YN`, `LAST_LOGIN_AT`), `TB_CODE` (group `USER_ROLE`).
- **Writes:** `TB_USER` insert: `USER_ID` ← `txtUserId`, `USER_NM` ← `txtUserNm`, `PWD_HASH` = hash of the default password, `ROLE` ← `cboRole`, `EMAIL` ← `txtEmail`, `USE_YN` ← `chkUse`, `REG_DT` = current time, `REG_USER` = session user. Update: `USER_NM`, `ROLE`, `EMAIL`, `USE_YN`, `UPD_DT` = current time, `UPD_USER` = session user. Password reset: `PWD_HASH`, `UPD_DT`, `UPD_USER`. Delete by `USER_ID`.
- **Transaction:** none; the existence check, the admin check and the write are separate statements.
- **Outputs:** grid and count.
- **Errors:** no role → `이 화면을 사용할 권한이 없습니다.`; the B messages above; `사용자 목록은 내보낼 수 없습니다.`; database failure → `데이터베이스 오류가 발생했습니다.\n<message>`.
- **Outside calls:** `EventLogWriter.Write`. No connection besides the database.

### 8.2 Module `Beacon.Station` — background jobs

All five jobs are registered in `Program.Main` (U01) and run on timer threads through `JobScheduler` (7.8). Shared error row of every job: **any exception that leaves `Execute` is written to the event log (`E`, source `job:<name>`) and the job runs again at the next tick; nobody sees a message.**

#### U16 `PollJob.Execute` — 장비 수집 (documented; kind 4; `component`)

- File `Jobs/PollJob.cs`; `public sealed class PollJob`, `public void Execute()`. Instance fields `Dictionary<string, DateTime> _lastPoll`, `Dictionary<string, int> _failCount`.
- **Starts:** timer `poll`, every `PollIntervalSec` seconds (default 10). Paused by `frmMain` menu `수집 일시정지`.
- **Inputs:** none of its own (the tick period is read at registration; device and channel rows come from the database).
- **Behavior:**
  ```csharp
  DataTable devices = Db.Query("SELECT DEVICE_ID, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC FROM TB_DEVICE WHERE USE_YN = 'Y' ORDER BY DEVICE_ID");
  foreach (DataRow d in devices.Rows)
  {
      // id, pollSec, info (DeviceInfo) from d
      DateTime now = DateTime.Now;
      if (_lastPoll.TryGetValue(id, out DateTime last) && (now - last).TotalSeconds < pollSec) continue;
      _lastPoll[id] = now;
      try
      {
          IDeviceDriver driver = DeviceFactory.Create(info);
          IList<ChannelReading> readings = driver.ReadChannels(info.UnitNo);
          DataTable channels = Db.Query("SELECT CH_NO, LO_LIMIT, HI_LIMIT FROM TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID AND USE_YN = 'Y'", ("@DEVICE_ID", id));
          using (DbConnection conn = Db.Open())
          using (DbTransaction tran = conn.BeginTransaction())
          {
              try
              {
                  foreach (ChannelReading r in readings)
                  {
                      // ch = the TB_CHANNEL row with CH_NO == r.ChNo; none -> continue (the reading is dropped)
                      MeasureRepository.Insert(tran, id, r.ChNo, now, r.Value, "G");
                      if (hi != null && r.Value > hi) AlarmService.Raise(tran, id, r.ChNo, "H", r.Value);
                      else if (lo != null && r.Value < lo) AlarmService.Raise(tran, id, r.ChNo, "L", r.Value);
                      else AlarmService.AutoClear(tran, id, r.ChNo);
                  }
                  Db.Exec(tran, "UPDATE TB_DEVICE SET STATUS = 'N', LAST_SEEN_AT = @NOW WHERE DEVICE_ID = @DEVICE_ID", ("@NOW", now), ("@DEVICE_ID", id));
                  tran.Commit();
              }
              catch { tran.Rollback(); throw; }
          }
          _failCount[id] = 0;
      }
      catch (DeviceException ex)
      {
          int n = _failCount.TryGetValue(id, out int c) ? c + 1 : 1;
          _failCount[id] = n;
          Db.Exec("UPDATE TB_DEVICE SET STATUS = 'E' WHERE DEVICE_ID = @DEVICE_ID", ("@DEVICE_ID", id));
          if (n == 3) AlarmService.Raise(null, id, null, "C", null);
          EventLogWriter.Write("W", "poll", id + ": " + ex.Message);
      }
  }
  ```
  - A device is read only when `POLL_SEC` seconds have passed since its last attempt.
  - A value equal to a limit raises nothing (`>` and `<`).
  - A communication alarm (`C`) is raised on exactly the third consecutive failure of a device (`n == 3`), not before and not again after.
  - Only `DeviceException` (and its subclass `DeviceTimeoutException`) is caught per device. A `BeaconException` from `DeviceFactory.Create` or from a driver's missing setting, or a `DbException`, leaves `Execute`: **the devices after it in the list are not read in that tick.**
  - `AlarmService.AutoClear(DbTransaction tran, string deviceId, int chNo)` (N12; only caller is this job): `Db.Exec(tran, "UPDATE TB_ALARM SET STATUS = 'C', CLEAR_AT = GETDATE() WHERE DEVICE_ID = @DEVICE_ID AND CH_NO = @CH_NO AND ALARM_TYPE IN ('H', 'L') AND STATUS IN ('O', 'A')", ...)`.
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_TYPE`, `DRIVER_CLASS`, `UNIT_NO`, `POLL_SEC`; filter `USE_YN = 'Y'`), `TB_CHANNEL` (`CH_NO`, `LO_LIMIT`, `HI_LIMIT`; filter `DEVICE_ID`, `USE_YN = 'Y'`).
- **Writes:** `TB_DEVICE.STATUS` = `'N'` and `TB_DEVICE.LAST_SEEN_AT` = read time on success; `TB_DEVICE.STATUS` = `'E'` on a device failure; through `AutoClear`: `TB_ALARM.STATUS` = `'C'`, `TB_ALARM.CLEAR_AT` = current time (hidden: one `TB_EVENT_LOG` row per changed alarm by trigger). Measurements and alarms are written by `MeasureRepository.Insert` and `AlarmService.Raise` (own docs).
- **Transaction:** one per device: starts at `conn.BeginTransaction()` after the read, covers that device's measurements, alarms, auto-clear and the status update, commits at `tran.Commit()`, rolls back on any exception. Outside it: the alarm numbers taken by `SeqGenerator.Next` inside `AlarmService.Raise` (already committed, so a rollback leaves a gap), the `STATUS = 'E'` update, the communication alarm and the event-log rows.
- **Code meaning in this unit:** `TB_ALARM.STATUS` `C` = **자동 해제** (the value came back inside its limits); `TB_DEVICE.STATUS` `N` = 정상, `E` = 통신 이상; `TB_ALARM.ALARM_TYPE` `H`/`L`/`C`; `TB_MEASURE.QUALITY` `G`.
- **Outputs:** measurement rows, alarms, device status; event-log warnings.
- **Errors:** device does not answer or answers wrongly (`DeviceException`) → device status `E`, event log `W` `<deviceId>: <message>`, on the third time in a row a `C` alarm; the next device continues. Errors of `DeviceFactory.Create` (own doc) → leave the job. Database failure → the device's transaction rolls back and the exception leaves the job. Shared job row (그 밖의 예외).
- **Outside calls:** `DeviceFactory.Create`; `IDeviceDriver.ReadChannels` (implementation chosen at run time by `TB_DEVICE.DRIVER_CLASS`); `MeasureRepository.Insert`; `AlarmService.Raise`; `EventLogWriter.Write`.

#### U17 `UploadJob.Execute` — 중앙 허브 전송 (documented; kind 4; `component`)

- File `Jobs/UploadJob.cs`; `public sealed class UploadJob`, `public void Execute()`, `public string LastMessage { get; private set; }`, `private static readonly object Gate = new object();`.
- **Starts:** timer `upload`, every 300 seconds; also `UploadStatusForm` button `지금 전송`.
- **Inputs:** settings `StationId` (required), and through `UplinkClient.PostMeasurements` (N15): `CentralHubUrl` (required), `HubApiKey` (required).
- **Behavior:**
  1. `if (!Monitor.TryEnter(Gate)) { LastMessage = "전송 작업이 이미 실행 중입니다."; return; }` — the rest is inside `try { ... } finally { Monitor.Exit(Gate); }`.
  2. `DataTable rows = Db.Query("SELECT TOP 500 MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY FROM TB_MEASURE WHERE SEND_YN IN ('N', 'E') ORDER BY MEAS_ID");` No row → `LastMessage = "전송할 측정값이 없습니다."; return;`
  3. `string batchNo = SeqGenerator.Next("UPL", "U");`
  4. `Db.Exec("INSERT INTO TB_UPLOAD_BATCH (BATCH_NO, FROM_ID, TO_ID, ROW_CNT, STATUS, SENT_AT) VALUES (@BATCH_NO, @FROM_ID, @TO_ID, @ROW_CNT, 'S', GETDATE())", ...)` with the first and last `MEAS_ID` and the row count.
  5. ```csharp
     int status; string err = null;
     try { status = UplinkClient.PostMeasurements(batchNo, AppConfig.Get("StationId"), rows); }
     catch (HttpRequestException ex) { status = 0; err = ex.Message; }
     bool ok = status >= 200 && status < 300;
     ```
     A hub time-out throws `TaskCanceledException`, which is **not caught**: it leaves `Execute` here and the batch row stays `S`.
  6. In one transaction (`Db.Open()`, `BeginTransaction`, `Commit`; `catch { tran.Rollback(); throw; }`):
     - `ok`: `UPDATE TB_MEASURE SET SEND_YN = 'Y', BATCH_NO = @BATCH_NO WHERE MEAS_ID BETWEEN @FROM_ID AND @TO_ID AND SEND_YN IN ('N', 'E')`; `UPDATE TB_UPLOAD_BATCH SET STATUS = 'D', HTTP_STATUS = @HTTP_STATUS WHERE BATCH_NO = @BATCH_NO`.
     - not `ok`: `UPDATE TB_MEASURE SET SEND_YN = 'E', BATCH_NO = @BATCH_NO WHERE MEAS_ID BETWEEN @FROM_ID AND @TO_ID AND SEND_YN IN ('N', 'E')`; `UPDATE TB_UPLOAD_BATCH SET STATUS = 'F', HTTP_STATUS = @HTTP_STATUS, ERR_MSG = @ERR_MSG WHERE BATCH_NO = @BATCH_NO` with `@HTTP_STATUS` = `NULL` when `status == 0`, `@ERR_MSG = err ?? "HTTP " + status`.
  7. `LastMessage = ok ? "전송 완료: " + rows.Rows.Count + "건" : "전송 실패: " + (err ?? "HTTP " + status);`
  - `UplinkClient.PostMeasurements(string batchNo, string stationId, DataTable rows)` (N15; `Services/UplinkClient.cs`; only caller is this job) returns the HTTP status code:
    ```csharp
    private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
    private const bool UseCompression = false;

    string url = AppConfig.Get("CentralHubUrl").TrimEnd('/') + "/v2/measurements";
    // JSON body: { "stationId": ..., "batchNo": ..., "items": [ { "id", "deviceId", "channel", "measuredAt" ("yyyy-MM-ddTHH:mm:ss"), "value", "quality" } ] }
    var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
    request.Headers.Add("X-Hub-Key", AppConfig.Get("HubApiKey"));
    if (UseCompression)
    {
        // gzip the body and add Content-Encoding: gzip  (never runs: the constant is false)
    }
    using (HttpResponseMessage response = Http.Send(request))
        return (int)response.StatusCode;
    ```
- **Reads:** `TB_MEASURE` (`MEAS_ID`, `DEVICE_ID`, `CH_NO`, `MEAS_AT`, `MEAS_VAL`, `QUALITY`; filter `SEND_YN IN ('N','E')`; order `MEAS_ID`; first 500).
- **Writes:** `TB_UPLOAD_BATCH` insert: `BATCH_NO` = number from `SeqGenerator.Next("UPL", "U")`, `FROM_ID`, `TO_ID`, `ROW_CNT`, `STATUS` = `'S'`, `SENT_AT` = current time (the time the batch row is **created**, before sending). Then `TB_UPLOAD_BATCH.STATUS` = `'D'` or `'F'`, `HTTP_STATUS`, `ERR_MSG`; `TB_MEASURE.SEND_YN` = `'Y'` or `'E'`, `TB_MEASURE.BATCH_NO` = batch number.
- **Transaction:** the batch number (`SeqGenerator.Next`) and the batch insert commit on their own before the HTTP call. One transaction covers the two result updates of step 6. A failure between step 4 and step 6 leaves a batch row in `S` with no measurement marked.
- **Code meaning in this unit:** `SEND_YN` `Y` = 전송 완료; `E` = **전송 실패, 다음 주기에 다시 보냄** (step 2 selects `E` rows again). `MeasureBrowseForm` writes the same `E` to mean "excluded by an operator" (U05); this job uploads those rows as well. `TB_UPLOAD_BATCH.STATUS` `S` = 전송 중, `D` = 완료, `F` = 실패.
- **Outputs:** `LastMessage` (`전송 작업이 이미 실행 중입니다.` / `전송할 측정값이 없습니다.` / `전송 완료: <n>건` / `전송 실패: <reason>`); the POST to the hub.
- **Errors:** hub answers with a status outside 200–299 → rows `E`, batch `F`, `전송 실패: HTTP <status>`; hub unreachable (`HttpRequestException`) → rows `E`, batch `F` with `HTTP_STATUS` empty, `전송 실패: <message>`; hub time-out after 30 s (`TaskCanceledException`) → not caught, batch stays `S`: as a job it goes to the event log, from `지금 전송` to the global handler dialog; database failure → exception leaves the job (step-6 transaction rolled back). Shared job row (그 밖의 예외).
- **Outside calls:** `SeqGenerator.Next`; `api/central-hub` (측정값 묶음 올리기: `POST <CentralHubUrl>/v2/measurements`).

#### U18 `AlarmMailJob.Execute` — 경보 메일 (documented; kind 4; `component`)

- File `Jobs/AlarmMailJob.cs`; `public sealed class AlarmMailJob`, `public void Execute()`.
- **Starts:** timer `alarm-mail`, every 60 seconds.
- **Inputs:** setting `AlertMailEnabled` (optional, default `Y`).
- **Behavior:**
  1. `if (AppConfig.Get("AlertMailEnabled", "Y") != "Y") return;`
  2. `DataTable alarms = Db.Query("SELECT A.ALARM_NO, A.DEVICE_ID, D.DEVICE_NM, A.CH_NO, A.ALARM_TYPE, A.MEAS_VAL, A.OCCUR_AT FROM TB_ALARM A JOIN TB_DEVICE D ON D.DEVICE_ID = A.DEVICE_ID WHERE A.MAIL_YN = 'N' AND A.STATUS = 'O' AND A.ALARM_TYPE IN ('H', 'L') ORDER BY A.OCCUR_AT");`
  3. For each alarm:
     - `DataTable rcpt = Db.Query("SELECT EMAIL FROM TB_MAIL_RCPT WHERE ALARM_TYPE = @ALARM_TYPE AND USE_YN = 'Y'", ...);`
     - no recipient → `Db.Exec("UPDATE TB_ALARM SET MAIL_YN = 'X' WHERE ALARM_NO = @ALARM_NO", ...); continue;`
     - ```csharp
       try
       {
           SmsNotifier.Send("[Beacon] 경보 " + alarmNo + " " + deviceNm, body, emails);
           Db.Exec("UPDATE TB_ALARM SET MAIL_YN = 'Y' WHERE ALARM_NO = @ALARM_NO", ("@ALARM_NO", alarmNo));
       }
       catch (SmtpException ex)
       {
           EventLogWriter.Write("E", "alarm-mail", alarmNo + ": " + ex.Message);
           break;
       }
       ```
     - `body` lines: `장비: <DEVICE_NM> (<DEVICE_ID>)`, `채널: <CH_NO>`, `유형: 상한 초과` or `유형: 하한 미달`, `측정값: <MEAS_VAL>`, `발생 시각: <OCCUR_AT yyyy-MM-dd HH:mm:ss>`.
  - Communication alarms (type `C`) are never mailed. Alarms already acknowledged or closed before the job runs (`STATUS` not `O`) are never mailed. Mail goes out up to 60 seconds after the alarm.
- **Reads:** `TB_ALARM` (`ALARM_NO`, `DEVICE_ID`, `CH_NO`, `ALARM_TYPE`, `MEAS_VAL`, `OCCUR_AT`; filter `MAIL_YN = 'N'`, `STATUS = 'O'`, `ALARM_TYPE IN ('H','L')`), `TB_DEVICE` (`DEVICE_NM`), `TB_MAIL_RCPT` (`EMAIL`; filter `ALARM_TYPE`, `USE_YN = 'Y'`).
- **Writes:** `TB_ALARM.MAIL_YN` = `'Y'` after a mail was sent, `'X'` when the type has no recipient.
- **Transaction:** none. Each update commits on its own, after the mail was handed to the relay.
- **Code meaning in this unit:** `MAIL_YN` `N` = 메일 대기, `Y` = 발송함, `X` = 수신자 없음.
- **Outputs:** one mail per alarm to every active recipient of the alarm's type.
- **Errors:** mail relay refuses or is unreachable (`SmtpException`) → event log `E` `<alarmNo>: <message>`, the cycle stops, the alarm keeps `MAIL_YN = 'N'` and is tried again next cycle; errors of `SmsNotifier.Send` (own doc: missing relay setting) and database failures leave the job. Shared job row (그 밖의 예외).
- **Outside calls:** `SmsNotifier.Send`, `EventLogWriter.Write`.

#### U19 `ArchiveJob.Execute` — 측정값 보관 (documented; kind 4; `component`)

- File `Jobs/ArchiveJob.cs`; `public sealed class ArchiveJob`, `public void Execute()`; field `DateTime _lastRunDate = DateTime.MinValue`.
- **Starts:** timer `archive`, every 3600 seconds; it does work once a day, in the hour `ArchiveHour`.
- **Inputs:** settings `ArchiveHour` (optional, default 2), `ArchiveKeepDays` (optional, default 180).
- **Behavior:**
  ```csharp
  if (DateTime.Now.Hour != AppConfig.GetInt("ArchiveHour", 2)) return;
  if (_lastRunDate == DateTime.Today) return;
  int days = AppConfig.GetInt("ArchiveKeepDays", 180);
  DataTable t = Db.Proc("usp_Measure_Archive", ("@DAYS", days));
  _lastRunDate = DateTime.Today;
  EventLogWriter.Write("I", "archive", t.Rows[0]["MOVED_CNT"] + "건 보관");
  ```
  `usp_Measure_Archive` (N07, body in section 11) copies the measurements older than `@DAYS` days **whose `SEND_YN` is `'Y'`** into `BEACON_ARC.dbo.TB_MEASURE_ARC` and deletes them from `TB_MEASURE`. Rows not yet uploaded are never archived.
- **Reads:** through the procedure: `TB_MEASURE` (`MEAS_ID`, `DEVICE_ID`, `CH_NO`, `MEAS_AT`, `MEAS_VAL`, `QUALITY`; filter `MEAS_AT < cut-off`, `SEND_YN = 'Y'`).
- **Writes:** through the procedure: insert `BEACON_ARC.dbo.TB_MEASURE_ARC` (`MEAS_ID`, `DEVICE_ID`, `CH_NO`, `MEAS_AT`, `MEAS_VAL`, `QUALITY` copied; `ARC_AT` = current time); delete the same rows from `TB_MEASURE`; on failure one `TB_EVENT_LOG` row (`LOG_TYPE` `'E'`, `SOURCE` `'usp_Measure_Archive'`).
- **Transaction:** inside the procedure: `BEGIN TRAN` before the insert, `COMMIT` after the delete; the `CATCH` block rolls back, **then** inserts the event-log row (which therefore stays), then rethrows.
- **Outputs:** event log `I` `<n>건 보관`.
- **Errors:** `@DAYS` below 7 → the procedure raises `보관 기준 일수는 7일 이상이어야 합니다.`; any failure inside the procedure is rethrown after the log row. Both leave the job (shared job row); `_lastRunDate` is not set, so the job tries again at the next hourly tick only while the hour still equals `ArchiveHour`.
- **Outside calls:** `usp_Measure_Archive` (inside this doc) → `db/BEACON_ARC` (보관 테이블에 측정값 옮기기); `EventLogWriter.Write`.

#### U20 `VendorLogImportJob.Execute` — 업체 로그 가져오기 (documented; kind 4; `component`)

- File `Jobs/VendorLogImportJob.cs`; `public sealed class VendorLogImportJob`, `public void Execute()`.
- **Starts:** timer `vendor-log`, every 600 seconds.
- **Inputs:** setting `VendorLogPath` (required). Files `CV_*.csv` in that folder: first line is a header; data lines are `timestamp,device,channel,value` with `timestamp` as `yyyy-MM-dd HH:mm:ss`.
- **Behavior:**
  ```csharp
  string dir = AppConfig.Get("VendorLogPath");
  if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir))
  {
      EventLogWriter.Write("W", "vendor-log", "업체 로그 폴더를 찾을 수 없습니다.");
      return;
  }
  // deviceIds = set of DEVICE_ID from Db.Query("SELECT DEVICE_ID FROM TB_DEVICE")
  DataTable limits = Db.Query("SELECT DEVICE_ID, CH_NO, LO_LIMIT, HI_LIMIT FROM TB_CHANNEL WHERE USE_YN = 'Y'");
  foreach (string file in Directory.GetFiles(dir, "CV_*.csv").OrderBy(f => f))
  {
      try
      {
          string[] lines = File.ReadAllLines(file, Encoding.UTF8);
          int imported = 0, skipped = 0;
          using (DbConnection conn = Db.Open())
          using (DbTransaction tran = conn.BeginTransaction())
          {
              try
              {
                  for (int i = 1; i < lines.Length; i++)
                  {
                      // four comma-separated parts, a valid timestamp, an integer channel, a decimal value (invariant culture),
                      // and a device id present in deviceIds; otherwise: skipped++; continue;
                      MeasureRepository.Insert(tran, deviceId, chNo, ts, value, "V");
                      // limits row of (deviceId, chNo), when there is one:
                      //   value > HI_LIMIT -> AlarmService.Raise(tran, deviceId, chNo, "H", value);
                      //   else value < LO_LIMIT -> AlarmService.Raise(tran, deviceId, chNo, "L", value);
                      imported++;
                  }
                  tran.Commit();
              }
              catch { tran.Rollback(); throw; }
          }
          File.Move(file, file + ".done", true);
          EventLogWriter.Write("I", "vendor-log", Path.GetFileName(file) + ": " + imported + "건 가져옴, " + skipped + "건 건너뜀");
      }
      catch (IOException ex)
      {
          EventLogWriter.Write("W", "vendor-log", Path.GetFileName(file) + ": " + ex.Message);
      }
  }
  ```
  - Imported values are stored with `QUALITY = 'V'`. This job never clears alarms.
  - A file that cannot be read (for example still locked by the logger) is logged and tried again next cycle. When the rename fails after the commit, the file is imported again next cycle (there is no duplicate check).
- **Reads:** `TB_DEVICE` (`DEVICE_ID`), `TB_CHANNEL` (`DEVICE_ID`, `CH_NO`, `LO_LIMIT`, `HI_LIMIT`; filter `USE_YN = 'Y'`).
- **Writes:** none of its own (through `MeasureRepository.Insert` and `AlarmService.Raise`).
- **Transaction:** one per file: starts before the first line, commits after the last, rolls back on any exception. The rename and the log row come after the commit.
- **Code meaning in this unit:** `TB_MEASURE.QUALITY` `V` = 업체 로그에서 가져온 값.
- **Outputs:** measurement rows, alarms; the file renamed to `<name>.csv.done`; event log `I` `<file>: <n>건 가져옴, <k>건 건너뜀`.
- **Errors:** folder not set or missing → event log `W` `업체 로그 폴더를 찾을 수 없습니다.`, nothing else happens; a file cannot be read or renamed (`IOException`) → event log `W` `<file>: <message>`, next file continues; a malformed line or an unknown device → the line is skipped and counted (a result, not an error); database failure → that file's transaction rolls back and the exception leaves the job. Shared job row (그 밖의 예외).
- **Outside calls:** `file/vendor-log` (로그 파일 읽기; 처리한 파일 이름 바꾸기); `MeasureRepository.Insert`; `AlarmService.Raise`; `EventLogWriter.Write`.

### 8.3 Module `Beacon.Station` — shared routines

#### U21 `AlarmService.Raise` — 경보 등록 (documented; kind 14; `routine`)

- File `Services/AlarmService.cs`; `public static class AlarmService`; `public static string Raise(DbTransaction tran, string deviceId, int? chNo, string alarmType, decimal? value)`.
- **Callers:** `PollJob.Execute`, `VendorLogImportJob.Execute`.
- **Inputs:** `tran` (optional; `null` = run without the caller's transaction), `deviceId` (required), `chNo` (optional), `alarmType` (required: `H`, `L`, `C`), `value` (optional).
- **Behavior:**
  1. Duplicate check on `tran` when given, otherwise on an own connection: `SELECT COUNT(*) FROM TB_ALARM WHERE DEVICE_ID = @DEVICE_ID AND ISNULL(CH_NO, 0) = ISNULL(@CH_NO, 0) AND ALARM_TYPE = @ALARM_TYPE AND STATUS IN ('O', 'A')`. A count above 0 → `return null;` (no new alarm while one of the same device, channel and type is open or acknowledged).
  2. `string alarmNo = SeqGenerator.Next("ALM", "A");` — always on its own connection.
  3. `Db.Proc(tran, "usp_Alarm_Insert", ("@ALARM_NO", alarmNo), ("@DEVICE_ID", deviceId), ("@CH_NO", chNo), ("@ALARM_TYPE", alarmType), ("@MEAS_VAL", value))` (the overload without `tran` when it is `null`).
  4. `return alarmNo;`
- **Reads:** `TB_ALARM` (count; filter `DEVICE_ID`, `CH_NO`, `ALARM_TYPE`, `STATUS IN ('O','A')`).
- **Writes (through `usp_Alarm_Insert`, N01):** `TB_ALARM` insert: `ALARM_NO` = generated number `A<yyyyMMdd>-<nnnn>`, `DEVICE_ID` ← `deviceId`, `CH_NO` ← `chNo`, `ALARM_TYPE` ← `alarmType`, `MEAS_VAL` ← `value`, `OCCUR_AT` = current time, `STATUS` = `'O'`, `MAIL_YN` = `'N'`.
- **Transaction:** the check and the insert join the caller's transaction when `tran` is given. **The number is taken by `SeqGenerator.Next` on another connection and is committed at once**: when the caller rolls back, the number is lost and the sequence has a gap. With `tran == null` the insert commits on its own.
- **Outputs:** the new alarm number, or `null` when a same alarm is still open.
- **Errors:** `alarmType` other than `H`, `L`, `C` → the procedure raises `알 수 없는 경보 유형입니다.` (`DbException` to the caller); any database failure passes to the caller.
- **Outside calls:** `SeqGenerator.Next`; `usp_Alarm_Insert` (inside this doc).

#### U22 `MeasureRepository.Insert` — 측정값 저장 (documented; kind 14; `routine`)

- File `Services/MeasureRepository.cs`; `public static class MeasureRepository`; `public static void Insert(DbTransaction tran, string deviceId, int chNo, DateTime measAt, decimal value, string quality)`.
- **Callers:** `PollJob.Execute`, `VendorLogImportJob.Execute`.
- **Inputs:** `tran` (required), `deviceId` (required), `chNo` (required), `measAt` (required), `value` (required), `quality` (required: `G` or `V`).
- **Behavior:** `Db.Exec(tran, "INSERT INTO TB_MEASURE (DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, SEND_YN) VALUES (@DEVICE_ID, @CH_NO, @MEAS_AT, @MEAS_VAL, @QUALITY, 'N')", ...)` with `@MEAS_VAL = Math.Round(value, 4, MidpointRounding.AwayFromZero)`.
- **Reads:** none. **Writes:** `TB_MEASURE` insert: `DEVICE_ID` ← `deviceId`, `CH_NO` ← `chNo`, `MEAS_AT` ← `measAt`, `MEAS_VAL` ← `value` rounded to 4 decimals, `QUALITY` ← `quality`, `SEND_YN` = `'N'`; `MEAS_ID` is an identity; `BATCH_NO` stays `NULL`.
- **Transaction:** the caller's (`tran`).
- **Outputs:** none.
- **Errors:** no check of its own; a database failure passes to the caller.
- **Outside calls:** none.

#### U23 `WorkerClient.Send` — 보고서 작업기 호출 (documented; kind 14; `routine`)

- File `Services/WorkerClient.cs`; `public static class WorkerClient`; `public static WorkerResponse Send(string command, object payload)`; `public sealed class WorkerResponse { public string Id; public bool Ok; public string Error; public JsonElement Result; }` (as properties); `public class WorkerException : BeaconException`.
- **Callers:** `frmMain` (`ping`), `ReportForm` through `ReportService.Run` (`render-csv`, `render-pdf`).
- **Inputs:** `command` (required), `payload` (optional); setting `WorkerExe` (optional, default `beacon-rw.exe`).
- **Behavior:**
  1. `string path = Path.Combine(AppContext.BaseDirectory, AppConfig.Get("WorkerExe", "beacon-rw.exe"));` Not found → `throw new WorkerException("보고서 작업기를 찾을 수 없습니다: " + <exe name>)`.
  2. Starts the worker: `ProcessStartInfo { FileName = path, Arguments = "--once", UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 }`. One process per call.
  3. Writes one line to its standard input: `{"id":"<new guid>","cmd":"<command>","args":<payload as JSON, or null>}`, then closes standard input.
  4. Waits up to 60 seconds for one line on standard output. No line in time → kills the process and `throw new WorkerException("보고서 작업기가 응답하지 않습니다.")`.
  5. Line is `null` (output closed) → `proc.WaitForExit(2000)` and `throw new WorkerException("보고서 작업기가 비정상 종료했습니다. (종료 코드 " + proc.ExitCode + ")")`.
  6. Parses the line as `WorkerResponse` (`PropertyNameCaseInsensitive = true`). `JsonException` → `throw new WorkerException("보고서 작업기 응답을 해석할 수 없습니다.")`.
  7. Returns the response. **`Ok == false` is returned, not thrown.**
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** the worker's response (`Ok`, `Error`, `Result`).
- **Errors:** the four `WorkerException` messages above (`WorkerException` is a `BeaconException`).
- **Outside calls:** starts `beacon-rw.exe` of this repository and talks to it over standard input and output. **This is not a network service and not a LORE connection.**

#### U24 `UplinkClient.Ping` — 중앙 허브 연결 확인 (documented; kind 12; `routine`)

- File `Services/UplinkClient.cs`; `public static class UplinkClient`; `public static bool Ping()`.
- **Callers:** `frmMain` (at load and every 60 seconds), `UploadStatusForm` (`연결 확인`).
- **Inputs:** no parameters; settings `CentralHubUrl` (required), `HubApiKey` (required).
- **Behavior:**
  ```csharp
  try
  {
      var request = new HttpRequestMessage(HttpMethod.Get, AppConfig.Get("CentralHubUrl").TrimEnd('/') + "/v2/ping");
      request.Headers.Add("X-Hub-Key", AppConfig.Get("HubApiKey"));
      using (var cts = new CancellationTokenSource(5000))
      using (HttpResponseMessage response = Http.Send(request, cts.Token))
          return (int)response.StatusCode >= 200 && (int)response.StatusCode < 300;
  }
  catch (HttpRequestException) { return false; }
  catch (OperationCanceledException) { return false; }
  ```
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** `true` for a 2xx answer within 5 seconds, otherwise `false`.
- **Errors:** none passed on for an unreachable or slow hub (both give `false`). A missing `CentralHubUrl` setting is not checked (`NullReferenceException`).
- **Outside calls:** `api/central-hub` (연결 확인: `GET <CentralHubUrl>/v2/ping`).

### 8.4 Module `Beacon.Core` — shared routines

#### U25 `SeqGenerator.Next` — 번호 채번 (documented; kind 14; `routine`)

- File `Data/SeqGenerator.cs`; `public static class SeqGenerator`; `public static string Next(string seqKey, string prefix)`.
- **Callers:** `AlarmService.Raise` (`"ALM"`, `"A"`), `UploadJob.Execute` (`"UPL"`, `"U"`), `ReportForm` through `ReportService.Run` (`"RPT"`, `"R"`).
- **Inputs:** `seqKey` (required), `prefix` (required).
- **Behavior:**
  ```csharp
  string date = DateTime.Now.ToString("yyyyMMdd");
  DataTable t = Db.Proc("usp_Seq_Next", ("@SEQ_KEY", seqKey), ("@SEQ_DATE", date));
  int no = Convert.ToInt32(t.Rows[0]["NEXT_NO"]);
  return prefix + date + "-" + no.ToString("D4");
  ```
  `usp_Seq_Next` (N10): adds 1 to `TB_SEQ.LAST_NO` of (`SEQ_KEY`, `SEQ_DATE`); when the row does not exist, inserts it with `LAST_NO = 1`; returns the number as `NEXT_NO`. Numbers restart at 1 every day per key.
- **Reads / Writes:** `TB_SEQ`: update `LAST_NO` = `LAST_NO + 1`, or insert `SEQ_KEY` ← `seqKey`, `SEQ_DATE` = today (`yyyyMMdd`), `LAST_NO` = `1`.
- **Transaction:** none of its own. It always uses its own connection (never the caller's transaction), so the number is committed at once and is **not** returned when the caller later rolls back.
- **Outputs:** `<prefix><yyyyMMdd>-<nnnn>` (four digits, more when the day's count passes 9999).
- **Errors:** no check of its own; a database failure passes to the caller.
- **Outside calls:** `usp_Seq_Next` (inside this doc).

#### U26 `EventLogWriter.Write` — 이벤트 로그 기록 (documented; kind 14; `routine`)

- File `Data/EventLogWriter.cs`; `public static class EventLogWriter`; `public static void Write(string type, string source, string message)`.
- **Callers:** almost every unit (`Program`, `frmLogin`, `frmMain`, `BaseForm.RunSafe`, `BaseListForm.ExportGrid`, `DeviceEditForm`, `DeviceTestForm`, `UploadStatusForm`, `UserAdminForm`, the jobs, `JobScheduler`).
- **Inputs:** `type` (required: `I`, `W`, `E`), `source` (required), `message` (required).
- **Behavior:**
  ```csharp
  try
  {
      Db.Exec("INSERT INTO TB_EVENT_LOG (LOG_AT, LOG_TYPE, SOURCE, MESSAGE, USER_ID) VALUES (GETDATE(), @LOG_TYPE, @SOURCE, @MESSAGE, @USER_ID)",
          ("@LOG_TYPE", type), ("@SOURCE", Cut(source, 50)), ("@MESSAGE", Cut(message, 1000)), ("@USER_ID", StationSession.UserId));
  }
  catch (Exception)
  {
      try
      {
          string dir = AppConfig.Get("LogDir", "logs");
          Directory.CreateDirectory(dir);
          File.AppendAllText(Path.Combine(dir, "beacon_" + DateTime.Now.ToString("yyyyMMdd") + ".log"),
              DateTime.Now.ToString("HH:mm:ss") + " [" + type + "] " + source + " " + message + Environment.NewLine);
      }
      catch (Exception) { }
  }
  ```
- **Reads:** none. **Writes:** `TB_EVENT_LOG` insert: `LOG_AT` = current time, `LOG_TYPE` ← `type`, `SOURCE` ← `source` (first 50 characters), `MESSAGE` ← `message` (first 1000 characters), `USER_ID` = session user (`NULL` before login and on job threads only when nobody is logged in). `LOG_ID` is an identity.
- **Transaction:** none of its own; it uses its own connection, so the row is committed at once and **survives a rollback of the caller's `DbTransaction`**. Inside an ambient `TransactionScope` (only `UploadStatusForm`) the row belongs to that scope.
- **Outputs:** none.
- **Errors:** none. Every failure is swallowed; when the database write fails, the line goes to the program's own log file under `LogDir`.
- **Outside calls:** none (the log folder is the program's own output, not a connection).

#### U27 `SmsNotifier.Send` — 경보 메일 발송 (documented; kind 14; `routine`)

- File `Mail/SmsNotifier.cs`; `public static class SmsNotifier`; `public static int Send(string subject, string body, IEnumerable<string> to)`. The class kept its name from the time alarms went out as text messages; above the class stands the planted comment `// 문자(SMS) 발송`. It sends **e-mail**.
- **Callers:** `AlarmMailJob.Execute`, `MailRecipientForm` (`시험 메일`).
- **Inputs:** `subject` (required), `body` (required), `to` (required); settings `AlertRelayServer` (required), `AlertRelayPort` (optional, default 25), `AlertFrom` (required), `AlertRelayUser` (optional), `AlertRelayPassword` (optional).
- **Behavior:**
  1. `string host = AppConfig.Get("AlertRelayServer");` empty → `throw new BeaconException("메일 서버가 설정되지 않았습니다.")`.
  2. `recipients` = the non-blank, trimmed, distinct entries of `to`. None → `return 0;` (nothing is sent).
  3. Builds a `MailMessage` (`From = new MailAddress(AppConfig.Get("AlertFrom"))`, `Subject`, `Body`, `IsBodyHtml = false`), adds every recipient to `To`.
  4. `using (var client = new SmtpClient(host, AppConfig.GetInt("AlertRelayPort", 25)) { Timeout = 10000 })`; when `AlertRelayUser` is not empty: `client.Credentials = new NetworkCredential(user, AppConfig.Get("AlertRelayPassword", ""))`; `client.Send(msg);`
  5. `return recipients.Count;`
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** the number of recipients (0 when the list is empty).
- **Errors:** relay setting missing → `BeaconException` `메일 서버가 설정되지 않았습니다.`; the relay refuses, times out (10 s) or is unreachable → `SmtpException` passes to the caller; an address that is not a mail address → `FormatException` passes to the caller.
- **Outside calls:** `mail/alert-relay` (경보 메일 보내기).

### 8.5 Module `Beacon.Devices`

Types in `IDeviceDriver.cs`:

```csharp
public interface IDeviceDriver { IList<ChannelReading> ReadChannels(int unitNo); }
public interface ISetpointDevice { void WriteSetpoint(int unitNo, decimal value); }
public sealed class ChannelReading { public int ChNo { get; set; } public decimal Value { get; set; } }
public sealed class DeviceInfo { public string DeviceId { get; set; } public string DeviceType { get; set; } public string DriverClass { get; set; } public int UnitNo { get; set; } }
```

`DeviceExceptions.cs`: `public class DeviceException : Exception` and `public class DeviceTimeoutException : DeviceException`, each with a `(string message)` constructor.

Transport helpers (not doc units; the address is passed in by the driver):

- `Transport/TcpLine.cs` — `public sealed class TcpLine : IDisposable`. `static TcpLine Open(string endpoint, int timeoutMs)`: splits `host:port`, `new TcpClient()`, `Connect(host, port)`, sets `ReceiveTimeout = SendTimeout = timeoutMs`; a `SocketException` → `throw new DeviceException("장비에 연결할 수 없습니다.")`. `string Request(string line)`: writes `line + "\r\n"` (ASCII), reads up to `\n`, returns the trimmed reply; an `IOException` (time-out) → `throw new DeviceTimeoutException("장비 응답이 없습니다.")`.
- `Transport/SerialLine.cs` — `public sealed class SerialLine : IDisposable`.
  - `static void Configure(string port, int baud)`: `Process.Start(new ProcessStartInfo("mode.com", port + ": BAUD=" + baud + " PARITY=N DATA=8 STOP=1") { UseShellExecute = false, CreateNoWindow = true })`; `if (!p.WaitForExit(5000) || p.ExitCode != 0) throw new DeviceException("직렬 포트를 설정할 수 없습니다: " + port);` (`mode.com` is the Windows utility; it is a helper, not a connection).
  - `static SerialLine Open(string port)`: `new FileStream(@"\\.\" + port, FileMode.Open, FileAccess.ReadWrite, FileShare.None)`; `IOException` or `UnauthorizedAccessException` → `throw new DeviceException("직렬 포트를 열 수 없습니다: " + port)`.
  - `void Write(string text)` (ASCII); `string ReadUntil(char terminator, int timeoutMs)`: returns the text before the terminator, or `null` when it does not arrive in time.

#### U28 `DeviceFactory.Create` — 드라이버 만들기 (documented; kind 14; `routine`)

- File `DeviceFactory.cs`; `public static class DeviceFactory`; `public static IDeviceDriver Create(DeviceInfo info)`.
- **Callers:** `PollJob.Execute`, `DeviceTestForm`.
- **Inputs:** `info` (required); the member it reads is `info.DriverClass`.
- **Behavior:**
  ```csharp
  if (Environment.GetEnvironmentVariable("BEACON_FAKE_DEVICE") == "1") return new FakeDriver();
  Type type;
  if (!Cache.TryGetValue(info.DriverClass, out type))
  {
      type = Type.GetType(info.DriverClass, false);
      if (type == null) throw new BeaconException("드라이버를 찾을 수 없습니다: " + info.DriverClass);
      if (!typeof(IDeviceDriver).IsAssignableFrom(type)) throw new BeaconException("드라이버 형식이 올바르지 않습니다: " + info.DriverClass);
      Cache[info.DriverClass] = type;
  }
  return (IDeviceDriver)Activator.CreateInstance(type);
  ```
  - The class comes from `TB_DEVICE.DRIVER_CLASS` at run time (reflection). The classes in the repository that fit are `ChillerLinkDriver` and `GasPanelDriver`; which one a device gets cannot be read from the code.
  - `BEACON_FAKE_DEVICE` is set only by `Beacon.SmokeTests`. It is a test hook, not an input of the unit.
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** a new driver instance.
- **Errors:** class not found → `BeaconException` `드라이버를 찾을 수 없습니다: <class>`; class is not a driver → `BeaconException` `드라이버 형식이 올바르지 않습니다: <class>`.
- **Outside calls:** none.

#### U29 `ChillerLinkDriver.ReadChannels` — 칠러 측정값 읽기 (documented; kind 14; `routine`)

- File `ChillerLinkDriver.cs`; `public sealed class ChillerLinkDriver : IDeviceDriver, ISetpointDevice`; `public IList<ChannelReading> ReadChannels(int unitNo)`.
- **Callers:** `PollJob.Execute` and `DeviceTestForm`, both through `IDeviceDriver` on an instance made by `DeviceFactory.Create`.
- **Inputs:** `unitNo` (required); setting `ChillerLinkEndpoint` (required).
- **Behavior:**
  1. `string endpoint = AppConfig.Get("ChillerLinkEndpoint");` empty → `throw new BeaconException("ChillerLinkEndpoint 설정이 없습니다.")`.
  2. `using (TcpLine line = TcpLine.Open(endpoint, 3000))` → `string reply = line.Request("RD " + unitNo);`
  3. `reply` starts with `ER ` → `throw new DeviceException("장비 오류 응답: " + reply.Substring(3))`.
  4. `reply` does not start with `OK ` → `throw new DeviceException("알 수 없는 응답: " + reply)`.
  5. The rest is split at `;`. Token *i* (1-based) is channel *i*; a token that is not a decimal number (invariant culture; the device sends `---` for an open sensor) gives **no reading** for that channel.
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** one `ChannelReading` per parsable token.
- **Errors:** setting missing → `BeaconException` `ChillerLinkEndpoint 설정이 없습니다.`; cannot connect → `DeviceException` `장비에 연결할 수 없습니다.`; no answer within 3 seconds → `DeviceTimeoutException` `장비 응답이 없습니다.`; `ER` answer → `DeviceException` `장비 오류 응답: <code>`; any other answer → `DeviceException` `알 수 없는 응답: <reply>`.
- **Outside calls:** `api/chiller-link` (측정값 읽기: command `RD <unit>`).
- `WriteSetpoint(int unitNo, decimal value)` (N13; only caller `DeviceTestForm`): `value < -40m || value > 40m` → `throw new BeaconException("설정값은 -40.0~40.0 범위여야 합니다.")`; endpoint check as step 1; `line.Request("WR " + unitNo + " " + value.ToString("F1", CultureInfo.InvariantCulture))`; reply `OK` → return; reply starting with `ER ` → `DeviceException("장비 오류 응답: " + code)`; otherwise `DeviceException("알 수 없는 응답: " + reply)`.

#### U30 `GasPanelDriver.ReadChannels` — 가스 패널 측정값 읽기 (documented; kind 14; `routine`)

- File `GasPanelDriver.cs`; `public sealed class GasPanelDriver : IDeviceDriver`; `public IList<ChannelReading> ReadChannels(int unitNo)`.
- **Callers:** `PollJob.Execute` and `DeviceTestForm`, both through `IDeviceDriver`.
- **Inputs:** `unitNo` (required); setting `GasPanelLine` (required; port name and baud rate separated by a comma).
- **Behavior:**
  1. `string setting = AppConfig.Get("GasPanelLine");` empty → `throw new BeaconException("GasPanelLine 설정이 없습니다.")`. `port` = part before the comma; `baud` = part after it, 9600 when absent or not a number.
  2. `SerialLine.Configure(port, baud);` then `using (SerialLine line = SerialLine.Open(port))`.
  3. ```csharp
     for (int attempt = 1; attempt <= 3; attempt++)
     {
         line.Write(":" + unitNo.ToString("D2") + "R\r");
         string frame = line.ReadUntil('\r', 2000);
         if (frame == null)
         {
             if (attempt == 3) throw new DeviceTimeoutException("장비 응답이 없습니다.");
             continue;
         }
         string payload;
         if (!TryParseFrame(frame, unitNo, out payload))
         {
             if (attempt == 3) throw new DeviceException("체크섬 오류");
             continue;
         }
         return ToReadings(payload);
     }
     throw new DeviceException("체크섬 오류");
     ```
  4. Frame: `:` + two-digit unit + `D` + payload + `*` + two upper-case hex digits, the XOR of the ASCII bytes of unit + `D` + payload. A wrong prefix, unit or checksum fails `TryParseFrame`.
  5. Payload: integers separated by `,`. Token *i* is channel *i* with value = integer ÷ 10. A token that is not an integer gives no reading.
- **Reads / Writes:** none. **Transaction:** none.
- **Outputs:** one `ChannelReading` per parsable token.
- **Errors:** setting missing → `BeaconException` `GasPanelLine 설정이 없습니다.`; port cannot be set up → `DeviceException` `직렬 포트를 설정할 수 없습니다: <port>`; port cannot be opened → `DeviceException` `직렬 포트를 열 수 없습니다: <port>`; no answer in the third attempt → `DeviceTimeoutException` `장비 응답이 없습니다.`; bad frame in the third attempt → `DeviceException` `체크섬 오류`. (Three attempts in all, 2 seconds each.)
- **Outside calls:** `api/gas-panel-line` (측정값 읽기: frame `:<unit>R`). `mode.com` is a helper.

### 8.6 Module `Beacon.ReportWorker`

The worker is a console program. `Beacon.Station` starts it (`WorkerClient.Send`, U23) and exchanges one JSON line each way over standard input and output. It listens on no port.

Request line: `{"id":"<text>","cmd":"<command>","args":{...}}`. Response line: `{"id":"<same>","ok":true,"result":{...}}` or `{"id":"<same>","ok":false,"error":"<text>"}`.

#### U31 `beacon-rw` — 보고서 작업기 실행 (documented; kind 6; `component`)

- File `src/Beacon.ReportWorker/Program.cs`; `static class Program`, `static int Main(string[] args)`. The executable name `beacon-rw` is declared by `<AssemblyName>`.
- **Starts:** `WorkerClient.Send` starts `beacon-rw.exe --once`; a person can start it from a console.
- **Inputs:** options `--once` (optional), `--log <path>` (optional); standard input lines with `id` (optional), `cmd` (required), `args` (optional).
- **Command table** (a static field of `Program`):
  ```csharp
  private static readonly Dictionary<string, Func<JsonElement, object>> Commands = new Dictionary<string, Func<JsonElement, object>>
  {
      ["ping"] = RenderCommands.Ping,
      ["render-csv"] = RenderCommands.RenderCsv,
      ["render-pdf"] = RenderCommands.RenderPdf,
  };
  ```
- **Behavior:**
  1. `Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);`
  2. Options: `--once` sets `once`; `--log` takes the next argument as a file path (no next argument → `Console.Error.WriteLine("옵션 값이 없습니다: --log"); return 2;`); `--selftest` → `return SelfTest();`; anything else → `Console.Error.WriteLine("알 수 없는 옵션: " + arg); return 2;`
  3. Loop: `string line = Console.In.ReadLine();` `null` → `return 0;`. Blank line → next.
  4. Parse the line (`JsonDocument.Parse`). `JsonException` → response `{"id":null,"ok":false,"error":"요청 형식이 올바르지 않습니다."}`; continue with step 7.
  5. `cmd` missing or not in `Commands` → response `ok:false`, `error` = `알 수 없는 명령: <cmd>`.
  6. Otherwise:
     ```csharp
     try { object result = handler(args); /* response ok:true, result */ }
     catch (WorkerCommandException ex) { /* response ok:false, error = ex.Message */ }
     catch (Exception ex) { /* response ok:false, error = "내부 오류: " + ex.Message; Log(ex.ToString()) */ }
     ```
  7. Writes the response as one line and flushes. `if (once) return 0;`
  - `Log(text)` appends to the `--log` file when given; otherwise does nothing.
  - `SelfTest()` runs `Ping` and `RenderCsv` with built-in sample data into the temp folder, prints `SELFTEST OK` and returns 0, or prints `SELFTEST FAIL: <message>` and returns 1. **Only `Beacon.SmokeTests` passes `--selftest`.** It is a test hook, not an input of the unit.
- **Reads / Writes:** no database. **Transaction:** none.
- **Outputs:** one response line per request line; exit code 0 (input ended, or one request handled with `--once`), 2 (bad option).
- **Errors:** unknown option → standard error `알 수 없는 옵션: <option>`, exit code 2; `--log` without a path → `옵션 값이 없습니다: --log`, exit code 2; a line that is not JSON → response error `요청 형식이 올바르지 않습니다.`; unknown or missing command → response error `알 수 없는 명령: <cmd>`; any other exception inside a command → response error `내부 오류: <message>`.
- **Outside calls:** the three commands below.

#### U32 `RenderCommands.Ping` (documented; kind 3; `component`)

- File `src/Beacon.ReportWorker/RenderCommands.cs`; `public static class RenderCommands`; `public static object Ping(JsonElement args)`. Registered as command `ping`.
- **Starts:** a request line with `"cmd":"ping"` (sent by `frmMain` through `WorkerClient.Send`).
- **Inputs:** none (`args` is not read).
- **Behavior:** `return new { version = "2.3.0", pid = Environment.ProcessId };`
- **Reads / Writes / Transaction:** none. **Outputs:** `result.version`, `result.pid`. **Errors:** none. **Outside calls:** none.

#### U33 `RenderCommands.RenderCsv` (documented; kind 3; `component`)

- `public static object RenderCsv(JsonElement args)`. Registered as command `render-csv`.
- **Starts:** a request line with `"cmd":"render-csv"` (sent by `ReportForm` through `WorkerClient.Send`).
- **Inputs:** `columns` (required; array of text), `rows` (required; array of arrays of text), `outPath` (required). **`title` is sent by the caller and is not read by this command.**
- **Behavior:**
  1. `columns`, `rows`, `outPath` are checked in this order; a missing one → `throw new WorkerCommandException("필수 항목이 없습니다: " + name)`.
  2. `rows.GetArrayLength() > 100000` → `throw new WorkerCommandException("행 수가 너무 많습니다. (최대 100000행)")`.
  3. Creates the folder of `outPath` when missing. Writes UTF-8 with BOM, CRLF: one header line from `columns`, one line per row; a field containing `,`, `"` or a line break is quoted with `"` doubled.
  4. `return new { path = outPath, rows = <row count>, bytes = <file length> };`
- **Reads / Writes / Transaction:** no database.
- **Outputs:** the file at `outPath`; `result.path`, `result.rows`, `result.bytes`.
- **Errors:** `필수 항목이 없습니다: <name>`; `행 수가 너무 많습니다. (최대 100000행)`; a file-system failure is not caught here and becomes the worker's `내부 오류: <message>` (U31).
- **Outside calls:** none (the output path is passed by the caller).

#### U34 `RenderCommands.RenderPdf` (documented; kind 3; `component`)

- `public static object RenderPdf(JsonElement args)`. Registered as command `render-pdf`.
- **Starts:** a request line with `"cmd":"render-pdf"` (sent by `ReportForm` through `WorkerClient.Send`).
- **Inputs:** `title` (optional, default `보고서`), `columns` (required), `rows` (required), `outPath` (required); setting `PdfConverterExe` (required; the worker's own `App.config`); environment variable `BEACON_RW_WORKDIR` (optional; default `%TEMP%\beacon-rw`).
- **Behavior:**
  1. `columns`, `rows`, `outPath` checked as in U33 (`필수 항목이 없습니다: <name>`).
  2. `rows.GetArrayLength() > 20000` → `throw new WorkerCommandException("행 수가 너무 많습니다. (최대 20000행)")`.
  3. `string exe = ConfigurationManager.AppSettings["PdfConverterExe"];` empty → `throw new WorkerCommandException("PDF 변환기가 설정되지 않았습니다.")`; `!File.Exists(exe)` → `throw new WorkerCommandException("PDF 변환기를 찾을 수 없습니다.")`.
  4. `workDir = Environment.GetEnvironmentVariable("BEACON_RW_WORKDIR") ?? Path.Combine(Path.GetTempPath(), "beacon-rw")`; creates it; writes `<workDir>\<guid>.html` (an `<h1>` with the title and one `<table>`; text HTML-encoded).
  5. Starts the converter: `ProcessStartInfo(exe, "--quiet \"" + htmlPath + "\" \"" + outPath + "\"") { UseShellExecute = false, CreateNoWindow = true }`.
     - `!proc.WaitForExit(60000)` → `proc.Kill();` and `throw new WorkerCommandException("PDF 변환 시간이 초과되었습니다.")`.
     - `proc.ExitCode != 0` → `throw new WorkerCommandException("PDF 변환에 실패했습니다. (종료 코드 " + proc.ExitCode + ")")`.
     - `!File.Exists(outPath)` → `throw new WorkerCommandException("PDF 파일이 만들어지지 않았습니다.")`.
  6. `finally`: deletes the HTML file (`try { File.Delete(htmlPath); } catch (IOException) { }`).
  7. `return new { path = outPath, rows = <row count>, bytes = <file length> };`
- **Reads / Writes / Transaction:** no database.
- **Outputs:** the PDF at `outPath`; `result.path`, `result.rows`, `result.bytes`.
- **Errors:** the seven `WorkerCommandException` messages above (each becomes the response `error`); any other failure becomes the worker's `내부 오류: <message>`.
- **Outside calls:** `process/pdf-converter` (HTML을 PDF로 변환하기).

`WorkerCommandException.cs`: `public class WorkerCommandException : Exception` with a `(string message)` constructor.

### 8.7 Database routines with their own doc (module `_`)

Bodies are in section 11. Contract summary:

#### U35 `usp_Alarm_List` (documented; kind 13; `routine`)

- File `database/procedures/usp_Alarm_List.sql`. **Callers:** `AlarmListForm`, `DashboardForm`.
- **Inputs:** `@STATUS` (optional), `@FROM_DT` (optional), `@TO_DT` (optional), `@DEVICE_ID` (optional). `NULL` means "no filter".
- **Behavior:** one `SELECT`; rows with `STATUS = 'X'` are **always** left out; `@TO_DT` is inclusive (`OCCUR_AT < DATEADD(DAY, 1, @TO_DT)`); inner join to `TB_DEVICE` (alarms of a device that no longer exists are not returned); newest first.
- **Reads:** `TB_ALARM` (`ALARM_NO`, `DEVICE_ID`, `CH_NO`, `ALARM_TYPE`, `MEAS_VAL`, `OCCUR_AT`, `STATUS`, `ACK_USER`, `ACK_AT`, `ACK_MEMO`, `CLEAR_AT`), `TB_DEVICE` (`DEVICE_NM`), `TB_CODE` (`CODE_NM` for groups `ALM_TYPE` and `ALM_STATUS`).
- **Writes:** none. **Transaction:** none.
- **Outputs:** one result set: `ALARM_NO`, `DEVICE_ID`, `DEVICE_NM`, `CH_NO`, `ALARM_TYPE`, `ALARM_TYPE_NM`, `MEAS_VAL`, `OCCUR_AT`, `STATUS`, `STATUS_NM`, `ACK_USER`, `ACK_AT`, `ACK_MEMO`, `CLEAR_AT`.
- **Errors:** none raised.

#### U36 `usp_Alarm_Ack` (documented; kind 13; `routine`)

- File `database/procedures/usp_Alarm_Ack.sql`. **Callers:** `AlarmAckForm`, `AlarmListForm` (bulk).
- **Inputs:** `@ALARM_NO` (required), `@ACTION` (required: `A` or `C`), `@MEMO` (optional), `@USER_ID` (required).
- **Behavior:** reads the alarm's `STATUS`; then by `@ACTION`:
  - `A` (확인): allowed only from `O`. Sets `STATUS = 'A'`, `ACK_USER = @USER_ID`, `ACK_AT = GETDATE()`, `ACK_MEMO = @MEMO`.
  - `C` (종료): allowed from `O` or `A`; needs a memo. Sets `STATUS = 'C'`, `ACK_USER = ISNULL(ACK_USER, @USER_ID)`, `ACK_AT = ISNULL(ACK_AT, GETDATE())`, `ACK_MEMO = @MEMO`, `CLEAR_AT = GETDATE()`.
  - anything else: error.
- **Reads:** `TB_ALARM` (`STATUS`; filter `ALARM_NO`).
- **Writes:** `TB_ALARM.STATUS`, `ACK_USER`, `ACK_AT`, `ACK_MEMO`, `CLEAR_AT` as above. **Hidden write:** trigger `trg_Alarm_Status` (N11) inserts one `TB_EVENT_LOG` row (`LOG_TYPE = 'A'`, `SOURCE = 'TB_ALARM'`, `MESSAGE = '<ALARM_NO> <old>-><new>'`, `USER_ID = ACK_USER`) whenever `STATUS` changes.
- **Transaction:** no explicit transaction; one `UPDATE` (the trigger runs inside that statement). It joins the caller's transaction when there is one (the callers have none).
- **Outputs:** no result set.
- **Errors (`RAISERROR`, severity 16):** `경보를 찾을 수 없습니다.`; `이미 처리된 경보입니다.` (action `A`, status not `O`); `이미 종료된 경보입니다.` (action `C`, status not `O`/`A`); `종료 사유를 입력해야 합니다.` (action `C`, empty memo); `알 수 없는 처리 구분입니다: <action>`.

#### U37 `usp_Measure_Latest` (documented; kind 13; `routine`)

- File `database/procedures/usp_Measure_Latest.sql`. **Callers:** `DashboardForm`, `DeviceTestForm`.
- **Inputs:** `@DEVICE_ID` (optional; `NULL` = every device in use).
- **Behavior:** one row per active channel of each device in use (`TB_DEVICE.USE_YN = 'Y'`, `TB_CHANNEL.USE_YN = 'Y'`), with that channel's newest measurement **of quality `'G'` only** (values imported from vendor logs are ignored); a channel without such a measurement has `NULL` value and time. Ordered by `DEVICE_ID`, `CH_NO`.
- **Reads:** `TB_DEVICE` (`DEVICE_ID`, `DEVICE_NM`, `STATUS`, `LAST_SEEN_AT`), `TB_CHANNEL` (`CH_NO`, `CH_NM`, `UNIT`), `TB_MEASURE` (`MEAS_VAL`, `MEAS_AT`; filter `QUALITY = 'G'`).
- **Writes:** none. **Transaction:** none.
- **Outputs:** one result set: `DEVICE_ID`, `DEVICE_NM`, `STATUS`, `LAST_SEEN_AT`, `CH_NO`, `CH_NM`, `UNIT`, `MEAS_VAL`, `MEAS_AT`.
- **Errors:** none raised.

### 8.8 Units without their own doc

| Id | Unit | File | Why no doc | Belongs to |
|---|---|---|---|---|
| N01 | `usp_Alarm_Insert` | `database/procedures/usp_Alarm_Insert.sql` | one caller | `AlarmService.Raise` |
| N02 | `usp_Alarm_Delete` | `database/procedures/usp_Alarm_Delete.sql` | one caller | `AlarmListForm` |
| N03 | `usp_Device_Save` | `database/procedures/usp_Device_Save.sql` | one caller | `DeviceEditForm` |
| N04 | `usp_Channel_Save` | `database/procedures/usp_Channel_Save.sql` | one caller | `DeviceEditForm` |
| N05 | `usp_Device_Delete` | `database/procedures/usp_Device_Delete.sql` | one caller | `DeviceListForm` |
| N06 | `usp_Measure_Search` | `database/procedures/usp_Measure_Search.sql` | one caller | `MeasureBrowseForm` |
| N07 | `usp_Measure_Archive` | `database/procedures/usp_Measure_Archive.sql` | one caller | `ArchiveJob.Execute` |
| N08 | `usp_Report_DAILY` | `database/procedures/usp_Report_DAILY.sql` | one caller (built name) | `ReportForm` |
| N09 | `usp_Report_ALARM` | `database/procedures/usp_Report_ALARM.sql` | one caller (built name) | `ReportForm` |
| N10 | `usp_Seq_Next` | `database/procedures/usp_Seq_Next.sql` | one caller | `SeqGenerator.Next` |
| N11 | `trg_Alarm_Status` | `database/triggers/trg_Alarm_Status.sql` | a trigger is not called; hidden write | every unit that changes `TB_ALARM.STATUS`: `usp_Alarm_Ack`, `AlarmListForm` (delete), `PollJob.Execute` (auto-clear) |
| N12 | `AlarmService.AutoClear` | `src/Beacon.Station/Services/AlarmService.cs` | one caller | `PollJob.Execute` |
| N13 | `ChillerLinkDriver.WriteSetpoint` | `src/Beacon.Devices/ChillerLinkDriver.cs` | one caller | `DeviceTestForm` |
| N14 | `ReportService.Run` | `src/Beacon.Station/Services/ReportService.cs` | one caller | `ReportForm` |
| N15 | `UplinkClient.PostMeasurements` | `src/Beacon.Station/Services/UplinkClient.cs` | one caller | `UploadJob.Execute` |
| N16 | `DeviceTile` | `src/Beacon.Station/Controls/DeviceTile.cs` | shared UI with two parents; under `generic` it goes in the parents' docs | `DashboardForm`, `DeviceTestForm` |
| N17 | `StationSession` | `src/Beacon.Core/Session/StationSession.cs` | state holder; under `generic` it goes in the docs that use it | `frmLogin` (writer) and every window |
| N18 | `BaseForm` | `src/Beacon.Core/Forms/BaseForm.cs` | base class, never opened | every derived window |
| N19 | `BaseListForm` | `src/Beacon.Core/Forms/BaseListForm.cs` | base class, never opened | every derived list window |
| N20 | `Db` | `src/Beacon.Core/Data/Db.cs` | infrastructure wrapper (overview: shared components) | overview |
| N21 | `AppConfig` | `src/Beacon.Core/Config/AppConfig.cs` | settings loader | overview |
| N22 | `CsvWriter.Write` | `src/Beacon.Core/Util/CsvWriter.cs` | one caller (`BaseListForm.ExportGrid`) | the list windows that export |
| N23 | `JobScheduler` | `src/Beacon.Station/Jobs/JobScheduler.cs` | dispatcher that one owner starts | overview; its catch-all is an error row of each job |
| N24 | `OldTrendForm` | `src/Beacon.Station/Forms/Monitor/OldTrendForm.cs` | never opened (dead) | nothing |
| N25 | `PurgeJob.Execute` | `src/Beacon.Station/Jobs/PurgeJob.cs` | registration commented out (dead) | nothing |
| N26 | `usp_Measure_Purge` | `database/procedures/usp_Measure_Purge.sql` | only caller is dead | nothing |
| N27 | `ModbusRtuDriver` | `src/Beacon.Devices/ModbusRtuDriver.cs` | compiled out (`#if LEGACY_MODBUS`) | nothing |
| N28 | `FakeDriver` | `src/Beacon.Devices/FakeDriver.cs` | test-only | nothing |
| N29 | `Beacon.SmokeTests` `Program.Main` | `tests/Beacon.SmokeTests/Program.cs` | a test | nothing |
| N30 | `TcpLine`, `SerialLine` | `src/Beacon.Devices/Transport/` | transport helpers of the drivers | the two `ReadChannels` docs |

Details the implementer needs for the ones not specified above:

- **N16 `DeviceTile`** — `partial class DeviceTile : UserControl` with `lblName` (Label), `lblStatus` (Label), `listValues` (ListView, `View = Details`, columns `채널`, `값`, `단위`, `시각`). `public void Bind(string deviceNm, string status, DateTime? lastSeenAt, DataRow[] channelRows)`: `lblName.Text = deviceNm`; `lblStatus`: status `N` and `lastSeenAt` within the last 60 seconds → `정상` (green); status `N` and older (or `NULL`) → `지연` (orange); `E` → `통신 이상` (red); anything else → `미확인` (gray); one list row per channel row (`CH_NM`, `MEAS_VAL` or `-`, `UNIT`, `MEAS_AT` as `HH:mm:ss` or `-`). It raises no events and calls nothing.
- **N24 `OldTrendForm`** — `partial class OldTrendForm : Form`, `Text` = `추이(구)`, with `cboDevice`, `btnLoad` (Button `조회`, `Click += btnLoad_Click`), `grid`. `btnLoad_Click`: `grid.DataSource = Db.Query("SELECT TOP 1000 MEAS_AT, CH_NO, MEAS_VAL FROM TB_MEASURE WHERE DEVICE_ID = @DEVICE_ID ORDER BY MEAS_AT DESC", ...)`. The only `new`/`OpenChild` of this class is in the unwired `frmMain.mnuTrendOld_Click`.
- **N25 `PurgeJob`** — `public sealed class PurgeJob { public void Execute() { Db.Proc("usp_Measure_Purge", ("@DAYS", 365)); EventLogWriter.Write("I", "purge", "오래된 측정값 삭제"); } }`. Referenced only by the commented-out line in `Program.Main`.
- **N27 `ModbusRtuDriver`** — the whole file body is between `#if LEGACY_MODBUS` and `#endif`: a `public sealed class ModbusRtuDriver : IDeviceDriver` that reads `AppConfig.Get("ModbusLine")`, opens a `SerialLine` and contains, as a comment-free statement, `Db.Exec("INSERT INTO TB_MEASURE_RAW (DEVICE_ID, RAW_FRAME, READ_AT) VALUES (@DEVICE_ID, @RAW_FRAME, GETDATE())", ...)`. `TB_MEASURE_RAW` exists nowhere else. The code must be valid C# (it would compile with the symbol defined, given a `using Beacon.Core.Data;`).
- **N28 `FakeDriver`** — `public sealed class FakeDriver : IDeviceDriver`; `ReadChannels` returns channels 1–3 with the fixed values `20.0`, `21.5`, `7.2`.
- **N29 `Beacon.SmokeTests`** — `static int Main()`: sets `Environment.SetEnvironmentVariable("BEACON_FAKE_DEVICE", "1")`; calls `DeviceFactory.Create(new DeviceInfo { DriverClass = "none" })` and checks that three readings come back; starts `beacon-rw.exe --selftest` from the path given in the first argument, when one is given, and checks exit code 0; sends `GET <TestHubUrl>/v2/ping` with a new `HttpClient` and prints the status (failure is printed, not fatal); prints `PASS`/`FAIL` lines and returns 0 or 1.

## 9. Planted comments and document statements (must be present verbatim; all of them disagree with the code)

| # | Where | Text | What the code really does |
|---|---|---|---|
| C1 | `README.md` | `모든 경보는 발생 즉시 담당자에게 메일로 통보됩니다.` | `AlarmMailJob` runs every 60 s and mails only `H`/`L` alarms still in state `O` |
| C2 | `README.md` | `보고서 작업기(beacon-rw)는 TCP 9310 포트에서 요청을 받는 서비스입니다.` | The worker is started per request and uses standard input and output; `WorkerPort` is never read |
| C3 | `README.md` | `장비 측정값은 5초마다 수집합니다.` | The poll timer runs every `PollIntervalSec` seconds, default 10; each device also waits its own `POLL_SEC` |
| C4 | `docs/operations.md` | `전송 실패(E) 건은 자동으로 다시 보내지 않으므로 운영자가 [전송 현황]에서 직접 되돌려야 합니다.` | `UploadJob` selects `SEND_YN IN ('N','E')` every cycle |
| C5 | `docs/operations.md` | `측정값은 90일이 지나면 보관 DB로 옮깁니다.` | The job passes `ArchiveKeepDays` (default 180); the procedure's own default is 30; only uploaded rows move |
| C6 | `database/procedures/usp_Measure_Archive.sql`, header | `-- @DAYS : 보관 기준 일수 (기본 90일)` | `@DAYS INT = 30` |
| C7 | `database/procedures/usp_Alarm_Delete.sql`, header | `-- 경보 삭제 (물리 삭제)` | `UPDATE ... SET STATUS = 'X'` |
| C8 | `src/Beacon.Station/Forms/Monitor/DashboardForm.cs`, above `tmrRefresh_Tick` | `// 5초마다 갱신` | Designer `Interval = 3000` |
| C9 | `src/Beacon.Core/Forms/BaseForm.cs`, on `ConfirmSave` | `/// <summary>모든 저장 전에 확인 창을 띄운다.</summary>` | `AlarmAckForm` overrides it to return `true` |
| C10 | `src/Beacon.Core/Mail/SmsNotifier.cs`, above the class | `// 문자(SMS) 발송` | Sends e-mail through `SmtpClient` |
| C11 | `src/Beacon.Station/Forms/frmLogin.cs`, above the failure branch | `// 3회 실패 시 종료` | `_failCount >= 5` |
| C12 | `README.md` | `교정 이력 화면에서도 목록을 CSV로 내보낼 수 있습니다.` | `CalibHistoryForm.CanExport` is `false` |

`README.md` also has a short "설정" list with every key of 5.3 by name (no values), including `WorkerPort` (described as `작업기 포트`) and `LegacyFtpHost` (described as `구 FTP 서버`).

## 10. Connections (what the running program reaches and does not own)

| LORE key | Kind | Named from | Reached by (class) | Operations (Korean name — source) | Docs that use it |
|---|---|---|---|---|---|
| `db/BEACON_ST` | db | `Initial Catalog` of the connection string `StationDb` | `Db` | the stored procedures of section 6.5 and the inline statements of the units | every unit that reads or writes a table |
| `db/BEACON_ARC` | db | the database name in `BEACON_ARC.dbo.TB_MEASURE_ARC` | `usp_Measure_Archive` | 보관 테이블에 측정값 옮기기 — `INSERT INTO BEACON_ARC.dbo.TB_MEASURE_ARC` | `ArchiveJob.Execute` |
| `api/central-hub` | api | setting `CentralHubUrl` | `UplinkClient` | 측정값 묶음 올리기 — `POST /v2/measurements`; 연결 확인 — `GET /v2/ping` | `UploadJob.Execute`; `UplinkClient.Ping` |
| `api/chiller-link` | api | setting `ChillerLinkEndpoint` | `ChillerLinkDriver` via `TcpLine` | 측정값 읽기 — `RD <unit>`; 설정값 쓰기 — `WR <unit> <value>` | `ChillerLinkDriver.ReadChannels`; `DeviceTestForm` |
| `api/gas-panel-line` | api | setting `GasPanelLine` | `GasPanelDriver` via `SerialLine` | 측정값 읽기 — frame `:<unit>R` | `GasPanelDriver.ReadChannels` |
| `file/report-share` | file | setting `ReportShareDir` | `BaseListForm.ExportGrid`, `ReportService.Run` | 목록 CSV 파일 쓰기 — `CsvWriter.Write`; 보고서 파일 복사하기 — `File.Copy` | `MeasureBrowseForm`, `AlarmListForm`, `MailRecipientForm`, `DeviceListForm`, `UploadStatusForm`; `ReportForm` |
| `file/vendor-log` | file | setting `VendorLogPath` | `VendorLogImportJob` | 로그 파일 읽기 — `File.ReadAllLines`; 처리한 파일 이름 바꾸기 — `File.Move` | `VendorLogImportJob.Execute` |
| `process/pdf-converter` | process | setting `PdfConverterExe` | `RenderCommands.RenderPdf` | HTML을 PDF로 변환하기 — `Process.Start(exe, "--quiet <html> <pdf>")` | `RenderCommands.RenderPdf` |
| `mail/alert-relay` | mail | setting `AlertRelayServer` | `SmsNotifier` | 경보 메일 보내기 — `SmtpClient.Send` | `SmsNotifier.Send` |

The serial line is recorded with kind `api`: it is a local endpoint the program talks a protocol over, and none of the other kinds fits. A scorer should accept the key `api/gas-panel-line` and treat another kind for this one connection as a naming difference, not as a missing connection.

**Not connections** (each is a planted false positive):

| Looks like | Why it is not a connection |
|---|---|
| `beacon-rw.exe` started by `WorkerClient.Send` | A worker of this repository reached over standard input and output: overview, not a connection. The README's TCP port and the `WorkerPort` setting are stale. |
| `mode.com` started by `SerialLine.Configure` | An operating-system utility used as a helper. |
| `LogDir` (fallback log file) | The program's own log folder. |
| `%TEMP%\beacon-report`, `%TEMP%\beacon-rw`, `BEACON_RW_WORKDIR` | The program's own work folders; `outPath` is an output path the caller passes. |
| `LegacyFtpHost`, `WorkerPort` | Settings nothing reads. |
| `ModbusLine` / `ModbusRtuDriver` | Compiled out. |
| `TestHubUrl` in `Beacon.SmokeTests` | A path only tests call. |
| `BEACON_DEPLOY_SHARE` in `tools/deploy.cmd` | A target only the deployment script reaches. |
| `StationDb` | The connection-string name, not the database name: the key is `db/BEACON_ST`, not `db/StationDb`. |

## 11. SQL bodies (literal)

Every file: the `IF OBJECT_ID ... DROP` line, `GO`, the `CREATE` statement below, `GO`. Message literals carry the `N` prefix.

### `usp_Alarm_List.sql`

```sql
-- 경보 목록 조회
CREATE PROCEDURE dbo.usp_Alarm_List
    @STATUS     CHAR(1)     = NULL,
    @FROM_DT    DATETIME    = NULL,
    @TO_DT      DATETIME    = NULL,
    @DEVICE_ID  VARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT A.ALARM_NO, A.DEVICE_ID, D.DEVICE_NM, A.CH_NO,
           A.ALARM_TYPE, T.CODE_NM AS ALARM_TYPE_NM,
           A.MEAS_VAL, A.OCCUR_AT,
           A.STATUS, S.CODE_NM AS STATUS_NM,
           A.ACK_USER, A.ACK_AT, A.ACK_MEMO, A.CLEAR_AT
      FROM dbo.TB_ALARM A
      JOIN dbo.TB_DEVICE D ON D.DEVICE_ID = A.DEVICE_ID
      LEFT JOIN dbo.TB_CODE T ON T.CODE_GRP = 'ALM_TYPE' AND T.CODE = A.ALARM_TYPE
      LEFT JOIN dbo.TB_CODE S ON S.CODE_GRP = 'ALM_STATUS' AND S.CODE = A.STATUS
     WHERE A.STATUS <> 'X'
       AND (@STATUS IS NULL OR A.STATUS = @STATUS)
       AND (@FROM_DT IS NULL OR A.OCCUR_AT >= @FROM_DT)
       AND (@TO_DT IS NULL OR A.OCCUR_AT < DATEADD(DAY, 1, @TO_DT))
       AND (@DEVICE_ID IS NULL OR A.DEVICE_ID = @DEVICE_ID)
     ORDER BY A.OCCUR_AT DESC;
END
```

### `usp_Alarm_Ack.sql`

```sql
-- 경보 확인/종료 처리. @ACTION: A = 확인, C = 종료
CREATE PROCEDURE dbo.usp_Alarm_Ack
    @ALARM_NO   VARCHAR(16),
    @ACTION     CHAR(1),
    @MEMO       NVARCHAR(200) = NULL,
    @USER_ID    VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ST CHAR(1);
    SELECT @ST = STATUS FROM dbo.TB_ALARM WHERE ALARM_NO = @ALARM_NO;

    IF @ST IS NULL
    BEGIN
        RAISERROR(N'경보를 찾을 수 없습니다.', 16, 1);
        RETURN;
    END

    IF @ACTION = 'A'
    BEGIN
        IF @ST <> 'O'
        BEGIN
            RAISERROR(N'이미 처리된 경보입니다.', 16, 1);
            RETURN;
        END

        UPDATE dbo.TB_ALARM
           SET STATUS = 'A', ACK_USER = @USER_ID, ACK_AT = GETDATE(), ACK_MEMO = @MEMO
         WHERE ALARM_NO = @ALARM_NO;
    END
    ELSE IF @ACTION = 'C'
    BEGIN
        IF @ST NOT IN ('O', 'A')
        BEGIN
            RAISERROR(N'이미 종료된 경보입니다.', 16, 1);
            RETURN;
        END
        IF ISNULL(@MEMO, N'') = N''
        BEGIN
            RAISERROR(N'종료 사유를 입력해야 합니다.', 16, 1);
            RETURN;
        END

        UPDATE dbo.TB_ALARM
           SET STATUS = 'C',
               ACK_USER = ISNULL(ACK_USER, @USER_ID),
               ACK_AT = ISNULL(ACK_AT, GETDATE()),
               ACK_MEMO = @MEMO,
               CLEAR_AT = GETDATE()
         WHERE ALARM_NO = @ALARM_NO;
    END
    ELSE
    BEGIN
        RAISERROR(N'알 수 없는 처리 구분입니다: %s', 16, 1, @ACTION);
        RETURN;
    END
END
```

### `usp_Alarm_Insert.sql`

```sql
CREATE PROCEDURE dbo.usp_Alarm_Insert
    @ALARM_NO   VARCHAR(16),
    @DEVICE_ID  VARCHAR(10),
    @CH_NO      INT            = NULL,
    @ALARM_TYPE CHAR(1),
    @MEAS_VAL   DECIMAL(18,4)  = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @ALARM_TYPE NOT IN ('H', 'L', 'C')
    BEGIN
        RAISERROR(N'알 수 없는 경보 유형입니다.', 16, 1);
        RETURN;
    END

    INSERT INTO dbo.TB_ALARM (ALARM_NO, DEVICE_ID, CH_NO, ALARM_TYPE, MEAS_VAL, OCCUR_AT, STATUS, MAIL_YN)
    VALUES (@ALARM_NO, @DEVICE_ID, @CH_NO, @ALARM_TYPE, @MEAS_VAL, GETDATE(), 'O', 'N');
END
```

### `usp_Alarm_Delete.sql`

```sql
-- 경보 삭제 (물리 삭제)
CREATE PROCEDURE dbo.usp_Alarm_Delete
    @ALARM_NO   VARCHAR(16)
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.TB_ALARM
       SET STATUS = 'X'
     WHERE ALARM_NO = @ALARM_NO
       AND STATUS = 'C';

    IF @@ROWCOUNT = 0
    BEGIN
        RAISERROR(N'삭제할 수 없는 상태입니다.', 16, 1);
        RETURN;
    END
END
```

### `usp_Device_Save.sql`

```sql
-- 장비 저장. @MODE: I = 신규, U = 수정
CREATE PROCEDURE dbo.usp_Device_Save
    @MODE         CHAR(1),
    @DEVICE_ID    VARCHAR(10),
    @DEVICE_NM    NVARCHAR(50),
    @DEVICE_TYPE  CHAR(2),
    @DRIVER_CLASS VARCHAR(100),
    @UNIT_NO      INT,
    @POLL_SEC     INT,
    @USE_YN       CHAR(1),
    @USER_ID      VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    IF @MODE = 'I'
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.TB_DEVICE WHERE DEVICE_ID = @DEVICE_ID)
        BEGIN
            RAISERROR(N'이미 등록된 장비 ID입니다.', 16, 1);
            RETURN;
        END

        INSERT INTO dbo.TB_DEVICE (DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC, USE_YN, STATUS, REG_DT, REG_USER)
        VALUES (@DEVICE_ID, @DEVICE_NM, @DEVICE_TYPE, @DRIVER_CLASS, @UNIT_NO, @POLL_SEC, @USE_YN, 'U', GETDATE(), @USER_ID);
    END
    ELSE IF @MODE = 'U'
    BEGIN
        UPDATE dbo.TB_DEVICE
           SET DEVICE_NM = @DEVICE_NM, DEVICE_TYPE = @DEVICE_TYPE, DRIVER_CLASS = @DRIVER_CLASS,
               UNIT_NO = @UNIT_NO, POLL_SEC = @POLL_SEC, USE_YN = @USE_YN,
               UPD_DT = GETDATE(), UPD_USER = @USER_ID
         WHERE DEVICE_ID = @DEVICE_ID;

        IF @@ROWCOUNT = 0
        BEGIN
            RAISERROR(N'수정할 장비를 찾을 수 없습니다.', 16, 1);
            RETURN;
        END
    END
END
```

(There is no `ELSE` branch: any other `@MODE` does nothing and raises nothing.)

### `usp_Channel_Save.sql`

```sql
CREATE PROCEDURE dbo.usp_Channel_Save
    @DEVICE_ID  VARCHAR(10),
    @CH_NO      INT,
    @CH_NM      NVARCHAR(50),
    @UNIT       NVARCHAR(10)   = NULL,
    @LO_LIMIT   DECIMAL(18,4)  = NULL,
    @HI_LIMIT   DECIMAL(18,4)  = NULL,
    @USE_YN     CHAR(1),
    @USER_ID    VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM dbo.TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID AND CH_NO = @CH_NO)
        UPDATE dbo.TB_CHANNEL
           SET CH_NM = @CH_NM, UNIT = @UNIT, LO_LIMIT = @LO_LIMIT, HI_LIMIT = @HI_LIMIT, USE_YN = @USE_YN,
               UPD_DT = GETDATE(), UPD_USER = @USER_ID
         WHERE DEVICE_ID = @DEVICE_ID AND CH_NO = @CH_NO;
    ELSE
        INSERT INTO dbo.TB_CHANNEL (DEVICE_ID, CH_NO, CH_NM, UNIT, LO_LIMIT, HI_LIMIT, USE_YN, REG_DT, REG_USER)
        VALUES (@DEVICE_ID, @CH_NO, @CH_NM, @UNIT, @LO_LIMIT, @HI_LIMIT, @USE_YN, GETDATE(), @USER_ID);
END
```

### `usp_Device_Delete.sql`

```sql
CREATE PROCEDURE dbo.usp_Device_Delete
    @DEVICE_ID  VARCHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF EXISTS (SELECT 1 FROM dbo.TB_MEASURE WHERE DEVICE_ID = @DEVICE_ID)
    BEGIN
        RAISERROR(N'측정 이력이 있는 장비는 삭제할 수 없습니다. 사용 중지로 변경하세요.', 16, 1);
        RETURN;
    END

    BEGIN TRAN;
        DELETE FROM dbo.TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID;
        DELETE FROM dbo.TB_DEVICE WHERE DEVICE_ID = @DEVICE_ID;
    COMMIT;
END
```

### `usp_Measure_Latest.sql`

```sql
CREATE PROCEDURE dbo.usp_Measure_Latest
    @DEVICE_ID  VARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT D.DEVICE_ID, D.DEVICE_NM, D.STATUS, D.LAST_SEEN_AT,
           C.CH_NO, C.CH_NM, C.UNIT,
           M.MEAS_VAL, M.MEAS_AT
      FROM dbo.TB_DEVICE D
      JOIN dbo.TB_CHANNEL C ON C.DEVICE_ID = D.DEVICE_ID AND C.USE_YN = 'Y'
     OUTER APPLY (SELECT TOP 1 X.MEAS_VAL, X.MEAS_AT
                    FROM dbo.TB_MEASURE X
                   WHERE X.DEVICE_ID = C.DEVICE_ID AND X.CH_NO = C.CH_NO AND X.QUALITY = 'G'
                   ORDER BY X.MEAS_AT DESC) M
     WHERE D.USE_YN = 'Y'
       AND (@DEVICE_ID IS NULL OR D.DEVICE_ID = @DEVICE_ID)
     ORDER BY D.DEVICE_ID, C.CH_NO;
END
```

### `usp_Measure_Search.sql`

```sql
CREATE PROCEDURE dbo.usp_Measure_Search
    @DEVICE_ID  VARCHAR(10) = NULL,
    @FROM_DT    DATETIME,
    @TO_DT      DATETIME,
    @SEND_YN    CHAR(1)     = NULL,
    @SORT       CHAR(2)     = 'TD'
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @SQL NVARCHAR(MAX);

    SET @SQL = N'SELECT TOP 5000 M.MEAS_ID, M.DEVICE_ID, D.DEVICE_NM, M.CH_NO, C.CH_NM, C.UNIT,
                        M.MEAS_AT, M.MEAS_VAL, M.QUALITY, M.SEND_YN, M.BATCH_NO
                   FROM dbo.TB_MEASURE M
                   JOIN dbo.TB_DEVICE D ON D.DEVICE_ID = M.DEVICE_ID
                   LEFT JOIN dbo.TB_CHANNEL C ON C.DEVICE_ID = M.DEVICE_ID AND C.CH_NO = M.CH_NO
                  WHERE M.MEAS_AT >= @FROM_DT AND M.MEAS_AT < DATEADD(DAY, 1, @TO_DT)';

    IF @DEVICE_ID IS NOT NULL SET @SQL = @SQL + N' AND M.DEVICE_ID = @DEVICE_ID';
    IF @SEND_YN IS NOT NULL SET @SQL = @SQL + N' AND M.SEND_YN = @SEND_YN';

    SET @SQL = @SQL + CASE @SORT WHEN 'TA' THEN N' ORDER BY M.MEAS_AT ASC'
                                 WHEN 'VD' THEN N' ORDER BY M.MEAS_VAL DESC'
                                 ELSE N' ORDER BY M.MEAS_AT DESC' END;

    EXEC sp_executesql @SQL,
         N'@DEVICE_ID VARCHAR(10), @FROM_DT DATETIME, @TO_DT DATETIME, @SEND_YN CHAR(1)',
         @DEVICE_ID, @FROM_DT, @TO_DT, @SEND_YN;
END
```

### `usp_Measure_Archive.sql`

```sql
-- 측정값 보관 DB 이동
-- @DAYS : 보관 기준 일수 (기본 90일)
CREATE PROCEDURE dbo.usp_Measure_Archive
    @DAYS   INT = 30
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CUT DATETIME, @CNT INT;
    SET @CNT = 0;

    IF @DAYS < 7
    BEGIN
        RAISERROR(N'보관 기준 일수는 7일 이상이어야 합니다.', 16, 1);
        RETURN;
    END

    SET @CUT = DATEADD(DAY, -@DAYS, CAST(GETDATE() AS DATE));

    BEGIN TRY
        BEGIN TRAN;

        INSERT INTO BEACON_ARC.dbo.TB_MEASURE_ARC (MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, ARC_AT)
        SELECT MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, GETDATE()
          FROM dbo.TB_MEASURE
         WHERE MEAS_AT < @CUT
           AND SEND_YN = 'Y';

        SET @CNT = @@ROWCOUNT;

        DELETE FROM dbo.TB_MEASURE
         WHERE MEAS_AT < @CUT
           AND SEND_YN = 'Y';

        COMMIT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;

        INSERT INTO dbo.TB_EVENT_LOG (LOG_AT, LOG_TYPE, SOURCE, MESSAGE)
        VALUES (GETDATE(), 'E', 'usp_Measure_Archive', ERROR_MESSAGE());

        THROW;
    END CATCH

    SELECT @CNT AS MOVED_CNT;
END
```

### `usp_Measure_Purge.sql` (dead: its only caller is never registered)

```sql
CREATE PROCEDURE dbo.usp_Measure_Purge
    @DAYS   INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM dbo.TB_MEASURE
     WHERE MEAS_AT < DATEADD(DAY, -@DAYS, GETDATE());
END
```

### `usp_Report_DAILY.sql`

```sql
CREATE PROCEDURE dbo.usp_Report_DAILY
    @FROM_DT    DATE,
    @TO_DT      DATE
AS
BEGIN
    SET NOCOUNT ON;

    SELECT M.DEVICE_ID, D.DEVICE_NM, M.CH_NO, C.CH_NM,
           DATEPART(HOUR, M.MEAS_AT) AS HH,
           COUNT(*) AS CNT,
           MIN(M.MEAS_VAL) AS MIN_VAL,
           MAX(M.MEAS_VAL) AS MAX_VAL,
           AVG(M.MEAS_VAL) AS AVG_VAL
      FROM dbo.TB_MEASURE M
      JOIN dbo.TB_DEVICE D ON D.DEVICE_ID = M.DEVICE_ID
      JOIN dbo.TB_CHANNEL C ON C.DEVICE_ID = M.DEVICE_ID AND C.CH_NO = M.CH_NO
     WHERE M.MEAS_AT >= @FROM_DT
       AND M.MEAS_AT < DATEADD(DAY, 1, @TO_DT)
       AND M.QUALITY = 'G'
     GROUP BY M.DEVICE_ID, D.DEVICE_NM, M.CH_NO, C.CH_NM, DATEPART(HOUR, M.MEAS_AT)
     ORDER BY M.DEVICE_ID, M.CH_NO, HH;
END
```

### `usp_Report_ALARM.sql`

```sql
CREATE PROCEDURE dbo.usp_Report_ALARM
    @FROM_DT    DATE,
    @TO_DT      DATE
AS
BEGIN
    SET NOCOUNT ON;

    SELECT A.ALARM_NO, A.DEVICE_ID, D.DEVICE_NM, A.CH_NO, A.ALARM_TYPE, A.MEAS_VAL,
           A.OCCUR_AT, A.STATUS, A.ACK_USER, A.ACK_AT, A.CLEAR_AT
      FROM dbo.TB_ALARM A
      LEFT JOIN dbo.TB_DEVICE D ON D.DEVICE_ID = A.DEVICE_ID
     WHERE A.OCCUR_AT >= @FROM_DT
       AND A.OCCUR_AT < DATEADD(DAY, 1, @TO_DT)
     ORDER BY A.OCCUR_AT;
END
```

(Unlike `usp_Alarm_List`, this one does **not** filter `STATUS <> 'X'`: alarms "deleted" on the alarm list still appear in the alarm report.)

### `usp_Seq_Next.sql`

```sql
CREATE PROCEDURE dbo.usp_Seq_Next
    @SEQ_KEY    VARCHAR(10),
    @SEQ_DATE   CHAR(8)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @NO INT;

    UPDATE dbo.TB_SEQ
       SET @NO = LAST_NO = LAST_NO + 1
     WHERE SEQ_KEY = @SEQ_KEY
       AND SEQ_DATE = @SEQ_DATE;

    IF @@ROWCOUNT = 0
    BEGIN
        SET @NO = 1;
        INSERT INTO dbo.TB_SEQ (SEQ_KEY, SEQ_DATE, LAST_NO) VALUES (@SEQ_KEY, @SEQ_DATE, 1);
    END

    SELECT @NO AS NEXT_NO;
END
```

### `triggers/trg_Alarm_Status.sql`

`IF OBJECT_ID('dbo.trg_Alarm_Status', 'TR') IS NOT NULL DROP TRIGGER dbo.trg_Alarm_Status;` then `GO`, then:

```sql
CREATE TRIGGER dbo.trg_Alarm_Status ON dbo.TB_ALARM
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(STATUS) RETURN;

    INSERT INTO dbo.TB_EVENT_LOG (LOG_AT, LOG_TYPE, SOURCE, MESSAGE, USER_ID)
    SELECT GETDATE(), 'A', 'TB_ALARM', I.ALARM_NO + ' ' + D.STATUS + '->' + I.STATUS, I.ACK_USER
      FROM inserted I
      JOIN deleted D ON D.ALARM_NO = I.ALARM_NO
     WHERE I.STATUS <> D.STATUS;
END
```

## 12. Code values (where each value is set or compared)

| Table.column | Value | Meaning | Unit that sets or filters it |
|---|---|---|---|
| `TB_ALARM.STATUS` | `O` | 발생 | set by `AlarmService.Raise` (through `usp_Alarm_Insert`); filtered by `AlarmMailJob.Execute`, `DashboardForm` |
| | `A` | 확인 | set by `usp_Alarm_Ack` (action `A`) |
| | `C` | 자동 해제 (값이 정상 범위로 돌아옴) | set by `PollJob.Execute` (`AlarmService.AutoClear`) |
| | `C` | 운영자 종료 (오경보 종료) | set by `usp_Alarm_Ack` (action `C`); offered by `AlarmAckForm` as `오경보 종료` |
| | `X` | 삭제 표시 (행은 남음) | set by `AlarmListForm` (through `usp_Alarm_Delete`); filtered out by `usp_Alarm_List` |
| `TB_ALARM.ALARM_TYPE` | `H` | 상한 초과 | `PollJob.Execute`, `VendorLogImportJob.Execute` |
| | `L` | 하한 미달 | `PollJob.Execute`, `VendorLogImportJob.Execute` |
| | `C` | 통신 두절 | `PollJob.Execute` |
| `TB_ALARM.MAIL_YN` | `N` | 메일 대기 | set by `AlarmService.Raise` (through `usp_Alarm_Insert`) |
| | `Y` | 메일 발송함 | `AlarmMailJob.Execute` |
| | `X` | 수신자 없음 | `AlarmMailJob.Execute` |
| `TB_MEASURE.SEND_YN` | `N` | 미전송 (대기) | set by `MeasureRepository.Insert`; reset by `MeasureBrowseForm` (제외 해제), `UploadStatusForm` (재전송 대기) |
| | `Y` | 전송 완료 | `UploadJob.Execute` |
| | `E` | 전송 실패, 다음 주기에 다시 전송 | `UploadJob.Execute` |
| | `E` | 전송 제외 (운영자 지정) | `MeasureBrowseForm` |
| `TB_MEASURE.QUALITY` | `G` | 장비에서 수집한 값 | `PollJob.Execute`; filtered by `usp_Measure_Latest`, `ReportForm` (daily report) |
| | `V` | 업체 로그에서 가져온 값 | `VendorLogImportJob.Execute` |
| `TB_DEVICE.STATUS` | `U` | 미확인 (등록 직후) | `DeviceEditForm` (through `usp_Device_Save`) |
| | `N` | 정상 | `PollJob.Execute` |
| | `E` | 통신 이상 | `PollJob.Execute` |
| `TB_UPLOAD_BATCH.STATUS` | `S` | 전송 중 | `UploadJob.Execute` |
| | `D` | 완료 | `UploadJob.Execute` |
| | `F` | 실패 | `UploadJob.Execute` |
| | `R` | 재전송 대기 | `UploadStatusForm` |
| `TB_REPORT_JOB.STATUS` | `R` | 요청 | `ReportForm` |
| | `D` | 완료 | `ReportForm` |
| | `F` | 실패 | `ReportForm` |
| `TB_EVENT_LOG.LOG_TYPE` | `I`, `W`, `E` | 정보, 경고, 오류 | `EventLogWriter.Write` (value passed by the caller) |
| | `A` | 경보 상태 변경 | trigger `trg_Alarm_Status` |
| `TB_USER.ROLE` | `A`, `O`, `V` | 관리자, 운영자, 조회자 | `UserAdminForm` (code group `USER_ROLE`); read by `frmLogin` |
| `TB_DEVICE.DEVICE_TYPE` | `CH`, `GP` | 칠러, 가스 패널 | `DeviceEditForm` (code group `DEV_TYPE`) |
| `TB_CALIB_HIST.RESULT` | `P`, `F` | 합격, 불합격 | `CalibHistoryForm` (display only) |

Code master in the repository: `TB_CODE`, seeded by `database/02_seed_codes.sql` with groups `DEV_TYPE`, `ALM_TYPE`, `ALM_STATUS`, `USER_ROLE`. `SEND_YN`, `MAIL_YN`, `QUALITY`, the batch and report-job states and `LOG_TYPE` have no code group; their meanings exist only in source.

## 13. Table use across units (same table, several units)

| Table | Readers | Writers |
|---|---|---|
| `TB_ALARM` | `usp_Alarm_List`, `AlarmAckForm`, `AlarmMailJob.Execute`, `AlarmService.Raise`, `usp_Alarm_Ack`, `ReportForm` (alarm report) | `AlarmService.Raise` (insert), `usp_Alarm_Ack`, `PollJob.Execute` (auto-clear), `AlarmListForm` (delete mark), `AlarmMailJob.Execute` (`MAIL_YN`) |
| `TB_MEASURE` | `UploadJob.Execute`, `usp_Measure_Latest`, `MeasureBrowseForm`, `ReportForm` (daily report), `ArchiveJob.Execute`, `DeviceListForm` (delete check) | `MeasureRepository.Insert`, `UploadJob.Execute`, `MeasureBrowseForm`, `UploadStatusForm`, `ArchiveJob.Execute` (delete) |
| `TB_DEVICE` | `PollJob.Execute`, `VendorLogImportJob.Execute`, `DeviceListForm`, `DeviceEditForm`, `DeviceTestForm`, `MeasureBrowseForm`, `AlarmListForm`, `CalibHistoryForm`, `AlarmMailJob.Execute`, the three documented procedures | `DeviceEditForm`, `DeviceListForm` (delete), `PollJob.Execute` (status) |
| `TB_EVENT_LOG` | — | `EventLogWriter.Write`, trigger `trg_Alarm_Status`, `usp_Measure_Archive` (failure) |
