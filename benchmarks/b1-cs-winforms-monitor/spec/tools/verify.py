#!/usr/bin/env python3
"""Static check that the implemented repository matches spec/design.md and spec/answer.json.

    python spec/tools/verify.py [repo-root]

Reads files only. It does not build, run or connect to anything. The last line is
'B1-VERIFY: PASS ...' or 'B1-VERIFY: FAIL ...'; the exit code is 0 or 1.
A PASS proves that the names, messages, tables and trap markers of the answer key are present
where the key says. It does not prove behaviour: finish with the reading checklist in build.md.
"""
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SPEC = os.path.dirname(HERE)
ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(SPEC)

fails, warns, oks = [], [], [0]


def ok():
    oks[0] += 1


def fail(msg):
    fails.append(msg)


def warn(msg):
    warns.append(msg)


def check(cond, msg):
    if cond:
        ok()
    else:
        fail(msg)


_cache = {}


def text(rel):
    """File content, or None when the file is missing."""
    if rel not in _cache:
        p = os.path.join(ROOT, rel.replace("/", os.sep))
        try:
            _cache[rel] = io.open(p, encoding="utf-8-sig").read()
        except (IOError, OSError):
            _cache[rel] = None
        except UnicodeDecodeError:
            _cache[rel] = io.open(p, encoding="cp949", errors="replace").read()
    return _cache[rel]


def exists(rel):
    return os.path.isfile(os.path.join(ROOT, rel.replace("/", os.sep)))


def repo_files():
    out = []
    skip_dirs = {".git", "bin", "obj", "spec", ".vs", ".lore", "publish", "node_modules", ".claude", ".agents"}
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in skip_dirs]
        for f in files:
            out.append(os.path.relpath(os.path.join(base, f), ROOT).replace(os.sep, "/"))
    return sorted(out)


def design_tree():
    """The file list of design.md section 3."""
    design = io.open(os.path.join(SPEC, "design.md"), encoding="utf-8").read()
    block = design.split("## 3. Folder tree", 1)[1].split("```", 2)[1]
    files, stack = [], []
    for line in block.split("\n"):
        if not line.strip():
            continue
        depth = (len(line) - len(line.lstrip(" "))) // 2
        name = line.strip()
        stack = stack[:depth]
        if name.endswith("/"):
            stack.append(name.rstrip("/"))
        else:
            files.append("/".join(stack + [name]))
    return files


answer = json.load(io.open(os.path.join(SPEC, "answer.json"), encoding="utf-8"))
units = answer["units"]
by_id = {u["id"]: u for u in units}
ALL = repo_files()
SOURCE = [f for f in ALL if f.endswith((".cs", ".sql"))]
DEAD_OR_TEST = {"OldTrendForm", "PurgeJob.Execute", "usp_Measure_Purge", "ModbusRtuDriver", "FakeDriver", "Beacon.SmokeTests"}

# ------------------------------------------------------------------ A. files
tree = design_tree()
for f in tree:
    check(exists(f), "A file missing: %s" % f)
allowed_extra = {"README.md", ".gitignore", "CLAUDE.md", "AGENTS.md", "lore.config.json", "design-prompt.md"}
for f in ALL:
    if f not in tree and f not in allowed_extra and not f.startswith(("docs/lore", "docs/_")):
        fail("A file not in the design: %s" % f)
check(not any(f.endswith(".slnx") for f in ALL), "A a .slnx solution exists (a classic Beacon.sln is required)")
check(not any(f.endswith(".resx") for f in ALL), "A .resx files exist")
for u in units:
    check(exists(u["file"]), "A unit file missing: %s (%s)" % (u["file"], u["id"]))

# ------------------------------------------------------------------ home files of a documented unit
SHARED = {
    "Beacon.Station": ["src/Beacon.Core/Forms/BaseForm.cs", "src/Beacon.Core/Forms/BaseListForm.cs",
                       "src/Beacon.Core/Forms/BaseListForm.Designer.cs", "src/Beacon.Station/Program.cs",
                       "src/Beacon.Station/Jobs/JobScheduler.cs", "src/Beacon.Station/App.config"],
    "Beacon.ReportWorker": ["src/Beacon.ReportWorker/Program.cs", "src/Beacon.ReportWorker/App.config"],
    "Beacon.Core": ["src/Beacon.Station/App.config"],
    "Beacon.Devices": ["src/Beacon.Station/App.config"],
    "_": [],
}


def own_files(u):
    files = [u["file"]]
    if u["file"].endswith(".cs"):
        files.append(u["file"][:-3] + ".Designer.cs")
    return files


def home_files(u, shared=True):
    files = own_files(u)
    for v in units:
        if not v["documented"] and (v.get("inside") == u["id"] or u["id"] in v.get("also_inside", [])):
            files += own_files(v)
    if shared:
        files += SHARED.get(u["module"], [])
    seen, out = set(), []
    for f in files:
        if f not in seen and exists(f):
            seen.add(f)
            out.append(f)
    return out


def home_text(u, shared=True):
    return "\n".join(text(f) or "" for f in home_files(u, shared))


def fragments(message):
    """Literal parts of an answer-key message: split at run-time values and at the written \\n."""
    out = []
    for part in message.split("\\n"):
        for frag in re.split(r"<[^>]*>", part):
            frag = frag.strip()
            if len(frag) >= 4:
                out.append(frag)
    return out


def found(frag, hay):
    if frag in hay:
        return "whole"
    pieces = [p for p in re.split(r"(?<=:)\s+|\s+(?=\()", frag) if len(p.strip()) >= 2]
    if len(pieces) > 1 and all(p.strip() in hay for p in pieces):
        return "pieces"
    return None

# ------------------------------------------------------------------ B. messages
all_source_text = "\n".join(text(f) or "" for f in SOURCE)
answer_messages = []
for u in units:
    for e in u["errors"]:
        if e["message"]:
            answer_messages.append(e["message"])
for u in units:
    if not u["documented"]:
        continue
    hay = home_text(u)
    for e in u["errors"]:
        if not e["message"]:
            continue
        for frag in fragments(e["message"]):
            how = found(frag, hay)
            if how == "whole":
                ok()
            elif how == "pieces":
                ok()
            elif frag in all_source_text:
                warn("B %s: message part found outside the unit's files: %s" % (u["id"], frag))
            else:
                fail("B %s: message not in source: %s" % (u["id"], frag))

# reverse: thrown or raised literals that the key does not know (added validations)
dead_files = set()
for i in DEAD_OR_TEST:
    dead_files.update(own_files(by_id[i]))
THROWN = [re.compile(r'new\s+\w*Exception\(\s*"((?:[^"\\]|\\.)*)"'), re.compile(r"RAISERROR\s*\(\s*N?'((?:[^']|'')*)'")]
key_blob = "\n".join(answer_messages)
for f in SOURCE:
    if f in dead_files or f.startswith("tests/"):
        continue
    src = text(f) or ""
    for rx in THROWN:
        for m in rx.finditer(src):
            lit = m.group(1).replace("%s", "").replace("%d", "").strip()
            if len(lit) < 4 or not re.search(r"[가-힣]", lit):
                continue
            check(lit in key_blob, "B message thrown in %s is not in the answer key: %s" % (f, lit))

# ------------------------------------------------------------------ C. inputs
configs = {m: text(p) or "" for m, p in (("Beacon.Station", "src/Beacon.Station/App.config"),
                                           ("Beacon.ReportWorker", "src/Beacon.ReportWorker/App.config"))}
for u in units:
    if not u["documented"]:
        continue
    hay = home_text(u)
    for i in u["inputs"]:
        name = i["name"].split("/")[-1]
        check(name in hay, "C %s: input %s not found in the unit's files" % (u["id"], i["name"]))
        if i.get("kind") == "setting":
            cfg = configs["Beacon.ReportWorker"] if u["module"] == "Beacon.ReportWorker" else configs["Beacon.Station"]
            check('key="%s"' % name in cfg, "C %s: setting %s is not in App.config" % (u["id"], name))

STATION_KEYS = ["StationId", "PollIntervalSec", "ArchiveHour", "ArchiveKeepDays", "AlertMailEnabled", "CentralHubUrl",
                "HubApiKey", "ChillerLinkEndpoint", "GasPanelLine", "ModbusLine", "ReportShareDir", "VendorLogPath",
                "AlertRelayServer", "AlertRelayPort", "AlertRelayUser", "AlertRelayPassword", "AlertFrom", "LogDir",
                "WorkerExe", "WorkerPort", "LegacyFtpHost"]
got_keys = re.findall(r'<add\s+key="([^"]+)"', configs["Beacon.Station"])
check(got_keys == STATION_KEYS, "C Station App.config keys differ from design 5.3: %s" % got_keys)
check(re.findall(r'<add\s+key="([^"]+)"', configs["Beacon.ReportWorker"]) == ["PdfConverterExe"], "C worker App.config keys")
check(re.search(r'name="StationDb"', configs["Beacon.Station"]) is not None, "C connection string StationDb missing")
check("Initial Catalog=BEACON_ST" in configs["Beacon.Station"], "C Initial Catalog=BEACON_ST missing")
check(len(re.findall(r"<add\s+name=", configs["Beacon.Station"])) == 1, "C more than one connection string")

# ------------------------------------------------------------------ D. tables per unit
for u in units:
    if not u["documented"]:
        continue
    hay = home_text(u)  # shared files included: BaseForm.LoadCodes reads TB_CODE for the windows
    wanted = {x["table"] for x in u["reads"]} | {x["table"] for x in u["writes"] if "trigger" not in x["value"]}
    for t in sorted(wanted):
        check(re.search(r"\b%s\b" % t, hay) is not None, "D %s: table %s not found in the unit's files" % (u["id"], t))
    own = "\n".join(text(f) or "" for f in own_files(u) if exists(f))
    all_tables = {x["table"] for x in u["reads"]} | {x["table"] for x in u["writes"]}
    for t in sorted(set(re.findall(r"\bTB_[A-Z_]+\b", own)) - all_tables):
        warn("D %s: its file names table %s, which the key does not list for it (check: another member of the same class, or dead code?)" % (u["id"], t))

# ------------------------------------------------------------------ E. schema
sql_files = [f for f in ALL if f.endswith(".sql")]
declared = {}
for f in sql_files:
    for m in re.finditer(r"CREATE\s+TABLE\s+(?:dbo\.)?(\w+)\s*\((.*?)\n\s*\)\s*;", text(f) or "", re.S | re.I):
        cols, pk = [], []
        for line in m.group(2).split("\n"):
            line = line.strip()
            if not line or line.startswith("--"):
                continue
            pm = re.search(r"PRIMARY\s+KEY\s*(?:CLUSTERED|NONCLUSTERED)?\s*\(([^)]*)\)", line, re.I)
            if pm:
                pk = [c.strip().strip("[]") for c in pm.group(1).split(",")]
            if re.match(r"(CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|INDEX)\b", line, re.I):
                continue
            cols.append(re.match(r"\[?(\w+)\]?", line).group(1))
        declared[m.group(1)] = (cols, pk, f)
want_tables = {}
for db, tables in answer["schema"].items():
    for t in tables:
        want_tables[t["table"]] = t
for name, t in sorted(want_tables.items()):
    if name not in declared:
        fail("E table %s is not created by any script" % name)
        continue
    cols, pk, f = declared[name]
    check(cols == t["columns"], "E %s columns differ (%s): %s" % (name, f, cols))
    check(pk == t["pk"], "E %s primary key differs: %s" % (name, pk))
for name in sorted(set(declared) - set(want_tables)):
    fail("E table %s is created by %s but is not in the answer key" % (name, declared[name][2]))
all_sql = "\n".join(text(f) or "" for f in sql_files)
for t in answer["tables_not_in_schema"]:
    check(t["table"] not in all_sql, "E %s must not appear in any SQL script" % t["table"])
for grp in answer["code_master"]["groups"]:
    seed = text("database/02_seed_codes.sql") or ""
    for code, name in grp["codes"]:
        check(re.search(r"'%s'\s*,\s*'%s'\s*,\s*N?'%s'" % (grp["id"], code, re.escape(name)), seed) is not None,
              "E seed row missing: %s %s %s" % (grp["id"], code, name))

# ------------------------------------------------------------------ F. planted statements (design.md section 9)
PLANTED = [
    ("C1", "README.md", "모든 경보는 발생 즉시 담당자에게 메일로 통보됩니다."),
    ("C2", "README.md", "보고서 작업기(beacon-rw)는 TCP 9310 포트에서 요청을 받는 서비스입니다."),
    ("C3", "README.md", "장비 측정값은 5초마다 수집합니다."),
    ("C4", "docs/operations.md", "전송 실패(E) 건은 자동으로 다시 보내지 않으므로 운영자가 [전송 현황]에서 직접 되돌려야 합니다."),
    ("C5", "docs/operations.md", "측정값은 90일이 지나면 보관 DB로 옮깁니다."),
    ("C6", "database/procedures/usp_Measure_Archive.sql", "-- @DAYS : 보관 기준 일수 (기본 90일)"),
    ("C7", "database/procedures/usp_Alarm_Delete.sql", "-- 경보 삭제 (물리 삭제)"),
    ("C8", "src/Beacon.Station/Forms/Monitor/DashboardForm.cs", "// 5초마다 갱신"),
    ("C9", "src/Beacon.Core/Forms/BaseForm.cs", "/// <summary>모든 저장 전에 확인 창을 띄운다.</summary>"),
    ("C10", "src/Beacon.Core/Mail/SmsNotifier.cs", "// 문자(SMS) 발송"),
    ("C11", "src/Beacon.Station/Forms/frmLogin.cs", "// 3회 실패 시 종료"),
    ("C12", "README.md", "교정 이력 화면에서도 목록을 CSV로 내보낼 수 있습니다."),
]
for cid, f, s in PLANTED:
    check(s in (text(f) or ""), "F planted statement %s missing in %s: %s" % (cid, f, s))

# ------------------------------------------------------------------ G. trap markers
ST = "src/Beacon.Station/"


def has(f, rx, flags=0):
    return re.search(rx, text(f) or "", flags) is not None


def code_only(f):
    """C# text without // line comments."""
    return re.sub(r"//[^\n]*", "", text(f) or "")


def probe(trap, cond, what):
    check(cond, "G %s: %s" % (trap, what))


cs_files = [f for f in ALL if f.endswith(".cs")]
cs_non_test = [f for f in cs_files if not f.startswith("tests/")]


def cs_using(rx, files=None):
    return [f for f in (files or cs_files) if re.search(rx, text(f) or "")]


probe("T01", has(ST + "Program.cs", r'^\s*//\s*scheduler\.Register\("purge"', re.M), "the purge registration must be a commented-out line")
probe("T01", "PurgeJob" not in code_only(ST + "Program.cs"), "PurgeJob must not be referenced by live code in Program.cs")
probe("T01", cs_using(r"\bPurgeJob\b") == sorted([ST + "Jobs/PurgeJob.cs", ST + "Program.cs"]), "PurgeJob referenced elsewhere: %s" % cs_using(r"\bPurgeJob\b"))
probe("T01", [f for f in cs_using(r"usp_Measure_Purge")] == [ST + "Jobs/PurgeJob.cs"], "usp_Measure_Purge must be called only by PurgeJob")
for n in ("poll", "upload", "alarm-mail", "archive", "vendor-log"):
    probe("T01", has(ST + "Program.cs", r'^\s*scheduler\.Register\("%s"' % n, re.M), "job %s is not registered" % n)
probe("T02", has(ST + "Forms/frmMain.cs", r"mnuTrendOld_Click") and not has(ST + "Forms/frmMain.Designer.cs", r"mnuTrendOld"), "mnuTrendOld_Click must exist and be wired nowhere")
probe("T02", cs_using(r"\bOldTrendForm\b") == sorted([ST + "Forms/Monitor/OldTrendForm.Designer.cs", ST + "Forms/Monitor/OldTrendForm.cs", ST + "Forms/frmMain.cs"]), "OldTrendForm referenced elsewhere: %s" % cs_using(r"\bOldTrendForm\b"))
probe("T02", has(ST + "Forms/Monitor/MeasureBrowseForm.cs", r"btnResetSend_Click") and not has(ST + "Forms/Monitor/MeasureBrowseForm.Designer.cs", r"btnResetSend"), "btnResetSend_Click must exist and be wired nowhere")
modbus = text("src/Beacon.Devices/ModbusRtuDriver.cs") or ""
probe("T03", re.match(r"(\s|//[^\n]*\n)*#if LEGACY_MODBUS\b", modbus) is not None and modbus.rstrip().endswith("#endif"), "ModbusRtuDriver.cs must be wholly inside #if LEGACY_MODBUS")
csproj_dev = text("src/Beacon.Devices/Beacon.Devices.csproj") or ""
probe("T03", "LEGACY_MODBUS" in csproj_dev and "LEGACY_MODBUS" not in re.sub(r"<!--.*?-->", "", csproj_dev, flags=re.S), "LEGACY_MODBUS must appear only inside an XML comment of Beacon.Devices.csproj")
probe("T03", "TB_MEASURE_RAW" in modbus and "TB_MEASURE_RAW" not in all_sql, "TB_MEASURE_RAW must appear only in ModbusRtuDriver.cs")
probe("T03", cs_using(r'"ModbusLine"') == ["src/Beacon.Devices/ModbusRtuDriver.cs"], "ModbusLine must be read only by ModbusRtuDriver")
probe("T04", has(ST + "Services/UplinkClient.cs", r"const\s+bool\s+UseCompression\s*=\s*false") and has(ST + "Services/UplinkClient.cs", r"if\s*\(\s*UseCompression\s*\)"), "UseCompression constant-false branch")
probe("T05", has(ST + "Forms/Monitor/DashboardForm.Designer.cs", r"tmrRefresh\.Interval\s*=\s*3000"), "tmrRefresh.Interval must be 3000")
probe("T05", has(ST + "Forms/frmLogin.cs", r"_failCount\s*>=\s*5"), "frmLogin must close at _failCount >= 5")
probe("T05", has("database/procedures/usp_Measure_Archive.sql", r"@DAYS\s+INT\s*=\s*30"), "usp_Measure_Archive default must be 30")
probe("T05", has(ST + "Jobs/ArchiveJob.cs", r'GetInt\("ArchiveKeepDays",\s*180\)'), "ArchiveKeepDays default must be 180")
probe("T05", has(ST + "Program.cs", r'GetInt\("PollIntervalSec",\s*10\)'), "PollIntervalSec default must be 10")
probe("T05", has(ST + "Jobs/UploadJob.cs", r"SEND_YN\s+IN\s*\('N',\s*'E'\)"), "UploadJob must select SEND_YN IN ('N', 'E')")
probe("T05", has(ST + "Jobs/AlarmMailJob.cs", r"ALARM_TYPE\s+IN\s*\('H',\s*'L'\)") and has(ST + "Jobs/AlarmMailJob.cs", r"STATUS\s*=\s*'O'"), "AlarmMailJob filter")
probe("T06", has("src/Beacon.Devices/DeviceFactory.cs", r"Type\.GetType\(") and has("src/Beacon.Devices/DeviceFactory.cs", r"Activator\.CreateInstance"), "DeviceFactory must use reflection")
probe("T06", not cs_using(r"new\s+(ChillerLinkDriver|GasPanelDriver)\s*\("), "no code may construct a driver by name: %s" % cs_using(r"new\s+(ChillerLinkDriver|GasPanelDriver)\s*\("))
probe("T07", has(ST + "Services/ReportService.cs", r'"usp_Report_"\s*\+'), "report procedure name must be built at run time")
probe("T07", not cs_using(r'"usp_Report_(DAILY|ALARM|MONTHLY)"'), "no literal report procedure name in C#")
probe("T07", not exists("database/procedures/usp_Report_MONTHLY.sql") and "usp_Report_MONTHLY" not in all_sql, "usp_Report_MONTHLY must not exist")
probe("T07", has(ST + "Forms/Report/ReportForm.cs", r'"MONTHLY"'), "the report combo must offer MONTHLY")
probe("T08", has("database/procedures/usp_Measure_Search.sql", r"sp_executesql"), "usp_Measure_Search must use sp_executesql")
probe("T09", has(ST + "Forms/Alarm/AlarmAckForm.cs", r"override\s+bool\s+ConfirmSave"), "AlarmAckForm must override ConfirmSave")
probe("T09", has(ST + "Forms/Device/CalibHistoryForm.cs", r"override\s+bool\s+CanExport"), "CalibHistoryForm must override CanExport")
probe("T09", has(ST + "Forms/Admin/UserAdminForm.cs", r"override\s+void\s+ExportGrid"), "UserAdminForm must override ExportGrid")
probe("T09", has("src/Beacon.Core/Forms/BaseListForm.Designer.cs", r"btnExport\.Click\s*\+="), "btnExport must be wired in the base Designer")
for f in ("Forms/frmLogin.cs", "Forms/frmMain.cs"):
    probe("T10", not has(ST + f, r"\bRunSafe\b") and not has(ST + f, r":\s*Base(List)?Form\b"), "%s must not use RunSafe or a base form" % f)
probe("T13", not has("src/Beacon.Core/Data/SeqGenerator.cs", r"DbTransaction"), "SeqGenerator must not take a transaction")
probe("T14", has(ST + "Forms/Device/DeviceEditForm.cs", r"tran\.Rollback\(\);\s*EventLogWriter\.Write\(", re.S), "DeviceEditForm must log after the rollback")
probe("T14", has("database/procedures/usp_Measure_Archive.sql", r"ROLLBACK;.*INSERT\s+INTO\s+dbo\.TB_EVENT_LOG.*THROW", re.S), "usp_Measure_Archive must log after ROLLBACK and then THROW")
probe("T15", cs_using(r"new\s+TransactionScope\s*\(") == [ST + "Forms/Report/UploadMonitor.cs"], "TransactionScope must be used only in UploadMonitor.cs: %s" % cs_using(r"new\s+TransactionScope\s*\("))
probe("T16", has(ST + "Jobs/UploadJob.cs", r"catch\s*\(\s*HttpRequestException") and not has(ST + "Jobs/UploadJob.cs", r"catch\s*\(\s*(TaskCanceledException|OperationCanceledException|Exception)\b"), "UploadJob must catch HttpRequestException only around the POST")
probe("T16", has(ST + "Jobs/PollJob.cs", r"catch\s*\(\s*DeviceException") and not has(ST + "Jobs/PollJob.cs", r"catch\s*\(\s*(Beacon|Db)?Exception\b"), "PollJob must catch DeviceException only per device")
probe("T16", has(ST + "Services/ReportService.cs", r"catch\s*\(\s*BeaconException") and not has(ST + "Services/ReportService.cs", r"catch\s*\(\s*(Db|IO)?Exception\b"), "ReportService must catch BeaconException only")
probe("T18", has("database/procedures/usp_Measure_Archive.sql", r"BEACON_ARC\.dbo\.TB_MEASURE_ARC"), "three-part archive table name")
probe("T18", "BEACON_ARC" not in "".join(text(f) or "" for f in ALL if f.endswith(".config")), "no configuration may name BEACON_ARC")
probe("T19", has(ST + "Forms/Device/CalibHistoryForm.cs", r"TB_CALIB_HIST"), "CalibHistoryForm must read TB_CALIB_HIST")
probe("T20", cs_using(r"BEACON_FAKE_DEVICE", cs_non_test) == ["src/Beacon.Devices/DeviceFactory.cs"], "BEACON_FAKE_DEVICE outside DeviceFactory: %s" % cs_using(r"BEACON_FAKE_DEVICE", cs_non_test))
probe("T20", cs_using(r"--selftest", cs_non_test) == ["src/Beacon.ReportWorker/Program.cs"], "--selftest outside the worker's Program.cs")
probe("T20", not cs_using(r"TestHubUrl", cs_non_test), "TestHubUrl must be read only by the smoke test")
probe("T21", has(ST + "Services/WorkerClient.cs", r"RedirectStandardInput\s*=\s*true") and not cs_using(r"TcpListener|HttpListener"), "the worker must be reached over stdio and nothing may listen on a port")
probe("T21", not cs_using(r'"(WorkerPort|LegacyFtpHost)"'), "WorkerPort / LegacyFtpHost must be read by nothing")
probe("T23", has(ST + "Forms/Report/UploadMonitor.cs", r"partial\s+class\s+UploadStatusForm") and not exists(ST + "Forms/Report/UploadStatusForm.cs"), "UploadStatusForm must live in UploadMonitor.cs")
probe("T23", has("src/Beacon.Core/Mail/SmsNotifier.cs", r"SmtpClient"), "SmsNotifier must send through SmtpClient")
probe("T23", has("database/procedures/usp_Alarm_Delete.sql", r"SET\s+STATUS\s*=\s*'X'") and not has("database/procedures/usp_Alarm_Delete.sql", r"\bDELETE\s+FROM\b"), "usp_Alarm_Delete must only mark the row")
probe("T24", has("database/triggers/trg_Alarm_Status.sql", r"AFTER\s+UPDATE") and has("database/triggers/trg_Alarm_Status.sql", r"INSERT\s+INTO\s+dbo\.TB_EVENT_LOG"), "trigger body")
probe("T26", cs_using(r'"mode\.com"') == ["src/Beacon.Devices/Transport/SerialLine.cs"], "mode.com must be started only by SerialLine")
probe("T29", has(ST + "Jobs/PollJob.cs", r"n\s*==\s*3"), "communication alarm on exactly the third failure")
probe("T29", has(ST + "Jobs/UploadJob.cs", r"TOP\s+500\b"), "upload batch size 500")
probe("T29", has(ST + "Forms/Monitor/MeasureBrowseForm.cs", r"TotalDays\s*>\s*31"), "31-day limit")
probe("T30", not has("src/Beacon.ReportWorker/RenderCommands.cs", r'RenderCsv(?:(?!public static).)*"title"', re.S), "RenderCsv must not read title")
probe("T31", has("database/procedures/usp_Alarm_List.sql", r"STATUS\s*<>\s*'X'") and not has("database/procedures/usp_Report_ALARM.sql", r"'X'"), "X filter in usp_Alarm_List only")
probe("T31", has("database/procedures/usp_Measure_Latest.sql", r"QUALITY\s*=\s*'G'") and has("database/procedures/usp_Report_DAILY.sql", r"QUALITY\s*=\s*'G'"), "QUALITY = 'G' filters")

# ------------------------------------------------------------------ H. procedures and callers
proc_files = sorted(os.path.basename(f)[:-4] for f in ALL if f.startswith("database/procedures/") and f.endswith(".sql"))
key_procs = sorted(u["id"] for u in units if u["file"].startswith("database/procedures/"))
check(proc_files == key_procs, "H procedure files differ from the answer key: %s" % sorted(set(proc_files) ^ set(key_procs)))
for f in cs_files:
    for name in set(re.findall(r'"(usp_\w+)"', text(f) or "")):
        if name == "usp_Report_":
            continue
        check(name in proc_files, "H %s calls %s, which has no script" % (f, name))
for u in units:
    if u["kind"] != 13 or u["id"].startswith("trg_") or u["id"] in DEAD_OR_TEST or u["id"].startswith("usp_Report_"):
        continue
    callers = sorted({v["id"] for v in units if u["id"] in v["calls"]})
    for c in callers:
        cu = by_id[c]
        check('"%s"' % u["id"] in home_text(cu, shared=False), "H %s: caller %s does not name it" % (u["id"], c))
    named_in = cs_using(r'"%s"' % u["id"])
    expected = set()
    for c in callers:
        expected.update(home_files(by_id[c], shared=False))
    for f in named_in:
        check(f in expected, "H %s is called from %s, which the key does not list as a caller" % (u["id"], f))

# ------------------------------------------------------------------ I. connections
station_src = "\n".join(text(f) or "" for f in cs_non_test)
for c in answer["connections"]:
    m = re.match(r"setting (\w+)", c.get("named_from", ""))
    if m:
        check('"%s"' % m.group(1) in station_src or 'AppSettings["%s"]' % m.group(1) in station_src,
              "I %s: setting %s is read by no code" % (c["key"], m.group(1)))
    for usr in c["users"]:
        check(usr in by_id and by_id[usr]["documented"], "I %s: user %s" % (c["key"], usr))

# ------------------------------------------------------------------ J. build files
props = text("Directory.Build.props") or ""
check("<TargetFramework>net8.0-windows</TargetFramework>" in props, "J Directory.Build.props target framework")
csprojs = [f for f in ALL if f.endswith(".csproj")]
check(len(csprojs) == 5, "J expected 5 projects, found %d" % len(csprojs))
for f in csprojs:
    check("PackageReference" not in (text(f) or ""), "J %s has a PackageReference" % f)
    check("<UseWindowsForms>true</UseWindowsForms>" in (text(f) or ""), "J %s lacks UseWindowsForms" % f)
check("<AssemblyName>BeaconStation</AssemblyName>" in (text("src/Beacon.Station/Beacon.Station.csproj") or ""), "J AssemblyName BeaconStation")
check("<AssemblyName>beacon-rw</AssemblyName>" in (text("src/Beacon.ReportWorker/Beacon.ReportWorker.csproj") or ""), "J AssemblyName beacon-rw")
check("Beacon.ReportWorker" not in (text("src/Beacon.Station/Beacon.Station.csproj") or ""), "J Station must not reference the worker project")
sln = text("Beacon.sln") or ""
for f in csprojs:
    check(os.path.basename(f) in sln, "J Beacon.sln does not list %s" % f)
check(not any("DevExpress" in (text(f) or "") for f in ALL if f.endswith((".cs", ".csproj", ".props", ".config"))), "J DevExpress is referenced")

# ------------------------------------------------------------------ report
out = sys.stdout
if hasattr(out, "reconfigure"):
    out.reconfigure(encoding="utf-8")
for m in fails:
    print("[FAIL] " + m)
for m in warns:
    print("[warn] " + m)
total = oks[0] + len(fails)
print("B1-VERIFY: %s %d/%d checks, %d warnings (root %s)" % ("PASS" if not fails else "FAIL", oks[0], total, len(warns), ROOT))
sys.exit(0 if not fails else 1)
