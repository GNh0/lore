using System;
using System.Data;
using System.Data.Common;
using System.Net.Http;
using System.Threading;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Station.Services;

namespace Beacon.Station.Jobs
{
    public sealed class UploadJob
    {
        private static readonly object Gate = new object();

        public string LastMessage { get; private set; }

        public void Execute()
        {
            if (!Monitor.TryEnter(Gate))
            {
                LastMessage = "전송 작업이 이미 실행 중입니다.";
                return;
            }

            try
            {
                DataTable rows = Db.Query("SELECT TOP 500 MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY FROM TB_MEASURE WHERE SEND_YN IN ('N', 'E') ORDER BY MEAS_ID");
                if (rows.Rows.Count == 0)
                {
                    LastMessage = "전송할 측정값이 없습니다.";
                    return;
                }

                long fromId = Convert.ToInt64(rows.Rows[0]["MEAS_ID"]);
                long toId = Convert.ToInt64(rows.Rows[rows.Rows.Count - 1]["MEAS_ID"]);
                string batchNo = SeqGenerator.Next("UPL", "U");

                Db.Exec(
                    "INSERT INTO TB_UPLOAD_BATCH (BATCH_NO, FROM_ID, TO_ID, ROW_CNT, STATUS, SENT_AT) VALUES (@BATCH_NO, @FROM_ID, @TO_ID, @ROW_CNT, 'S', GETDATE())",
                    ("@BATCH_NO", batchNo),
                    ("@FROM_ID", fromId),
                    ("@TO_ID", toId),
                    ("@ROW_CNT", rows.Rows.Count));

                int status;
                string err = null;
                try
                {
                    status = UplinkClient.PostMeasurements(batchNo, AppConfig.Get("StationId"), rows);
                }
                catch (HttpRequestException ex)
                {
                    status = 0;
                    err = ex.Message;
                }

                bool ok = status >= 200 && status < 300;
                string errMsg = ok ? null : (err ?? "HTTP " + status);

                using (DbConnection conn = Db.Open())
                using (DbTransaction tran = conn.BeginTransaction())
                {
                    try
                    {
                        if (ok)
                        {
                            Db.Exec(tran,
                                "UPDATE TB_MEASURE SET SEND_YN = 'Y', BATCH_NO = @BATCH_NO WHERE MEAS_ID BETWEEN @FROM_ID AND @TO_ID AND SEND_YN IN ('N', 'E')",
                                ("@BATCH_NO", batchNo),
                                ("@FROM_ID", fromId),
                                ("@TO_ID", toId));
                            Db.Exec(tran,
                                "UPDATE TB_UPLOAD_BATCH SET STATUS = 'D', HTTP_STATUS = @HTTP_STATUS WHERE BATCH_NO = @BATCH_NO",
                                ("@HTTP_STATUS", status),
                                ("@BATCH_NO", batchNo));
                        }
                        else
                        {
                            Db.Exec(tran,
                                "UPDATE TB_MEASURE SET SEND_YN = 'E', BATCH_NO = @BATCH_NO WHERE MEAS_ID BETWEEN @FROM_ID AND @TO_ID AND SEND_YN IN ('N', 'E')",
                                ("@BATCH_NO", batchNo),
                                ("@FROM_ID", fromId),
                                ("@TO_ID", toId));
                            Db.Exec(tran,
                                "UPDATE TB_UPLOAD_BATCH SET STATUS = 'F', HTTP_STATUS = @HTTP_STATUS, ERR_MSG = @ERR_MSG WHERE BATCH_NO = @BATCH_NO",
                                ("@HTTP_STATUS", status == 0 ? (object)null : status),
                                ("@ERR_MSG", errMsg),
                                ("@BATCH_NO", batchNo));
                        }
                        tran.Commit();
                    }
                    catch
                    {
                        tran.Rollback();
                        throw;
                    }
                }

                LastMessage = ok ? "전송 완료: " + rows.Rows.Count + "건" : "전송 실패: " + errMsg;
            }
            finally
            {
                Monitor.Exit(Gate);
            }
        }
    }
}
