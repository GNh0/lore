using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.IO;
using Beacon.Core;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Core.Session;

namespace Beacon.Station.Services
{
    public sealed class ReportRequest
    {
        public string Type { get; set; }
        public DateTime From { get; set; }
        public DateTime To { get; set; }
        public bool Pdf { get; set; }
        public bool CopyToShare { get; set; }
        public string Title { get; set; }
    }

    public sealed class ReportResult
    {
        public string JobNo { get; set; }
        public string FileName { get; set; }
        public string LocalPath { get; set; }
    }

    public static class ReportService
    {
        public static ReportResult Run(ReportRequest req)
        {
            if (req.From > req.To)
            {
                throw new BeaconException("시작일이 종료일보다 늦습니다.");
            }
            if (req.Type == "DAILY" && req.From != req.To)
            {
                throw new BeaconException("일일 보고서는 하루만 선택할 수 있습니다.");
            }

            string jobNo = SeqGenerator.Next("RPT", "R");
            Db.Exec(
                "INSERT INTO TB_REPORT_JOB (JOB_NO, REPORT_TYPE, FROM_DT, TO_DT, FILE_FMT, STATUS, REQ_USER, REQ_AT) VALUES (@JOB_NO, @REPORT_TYPE, @FROM_DT, @TO_DT, @FILE_FMT, 'R', @REQ_USER, GETDATE())",
                ("@JOB_NO", jobNo),
                ("@REPORT_TYPE", req.Type),
                ("@FROM_DT", req.From),
                ("@TO_DT", req.To),
                ("@FILE_FMT", req.Pdf ? "PDF" : "CSV"),
                ("@REQ_USER", StationSession.UserId));

            string fileName = req.Type + "_" + req.From.ToString("yyyyMMdd") + "_" + req.To.ToString("yyyyMMdd") + "_" + jobNo + (req.Pdf ? ".pdf" : ".csv");
            string outDir = Path.Combine(Path.GetTempPath(), "beacon-report");
            string localPath = Path.Combine(outDir, fileName);

            try
            {
                DataTable data = Db.Proc("usp_Report_" + req.Type, ("@FROM_DT", req.From), ("@TO_DT", req.To));
                if (data.Rows.Count == 0)
                {
                    throw new BeaconException("보고서로 만들 자료가 없습니다.");
                }

                Directory.CreateDirectory(outDir);

                string[] columns = new string[data.Columns.Count];
                for (int c = 0; c < data.Columns.Count; c++)
                {
                    columns[c] = data.Columns[c].ColumnName;
                }

                List<string[]> rows = new List<string[]>(data.Rows.Count);
                foreach (DataRow row in data.Rows)
                {
                    string[] vals = new string[data.Columns.Count];
                    for (int c = 0; c < data.Columns.Count; c++)
                    {
                        object v = row[c];
                        vals[c] = v == null || v == DBNull.Value ? "" : Convert.ToString(v, CultureInfo.InvariantCulture);
                    }
                    rows.Add(vals);
                }

                WorkerResponse resp = WorkerClient.Send(
                    req.Pdf ? "render-pdf" : "render-csv",
                    new { title = req.Title, columns = columns, rows = rows, outPath = localPath });

                if (!resp.Ok)
                {
                    throw new BeaconException("보고서 생성 실패: " + resp.Error);
                }

                Db.Exec(
                    "UPDATE TB_REPORT_JOB SET STATUS = 'D', FILE_NM = @FILE_NM, DONE_AT = GETDATE() WHERE JOB_NO = @JOB_NO",
                    ("@FILE_NM", fileName),
                    ("@JOB_NO", jobNo));
            }
            catch (BeaconException ex)
            {
                string errMsg = ex.Message.Length <= 400 ? ex.Message : ex.Message.Substring(0, 400);
                Db.Exec(
                    "UPDATE TB_REPORT_JOB SET STATUS = 'F', ERR_MSG = @ERR_MSG WHERE JOB_NO = @JOB_NO",
                    ("@ERR_MSG", errMsg),
                    ("@JOB_NO", jobNo));
                throw;
            }

            if (req.CopyToShare)
            {
                File.Copy(localPath, Path.Combine(AppConfig.Get("ReportShareDir"), fileName), true);
            }

            return new ReportResult
            {
                JobNo = jobNo,
                FileName = fileName,
                LocalPath = localPath
            };
        }
    }
}
