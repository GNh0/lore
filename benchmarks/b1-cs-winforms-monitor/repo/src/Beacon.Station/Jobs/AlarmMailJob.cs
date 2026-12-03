using System;
using System.Collections.Generic;
using System.Data;
using System.Net.Mail;
using System.Text;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Core.Mail;

namespace Beacon.Station.Jobs
{
    public sealed class AlarmMailJob
    {
        public void Execute()
        {
            if (AppConfig.Get("AlertMailEnabled", "Y") != "Y") return;

            DataTable alarms = Db.Query(
                "SELECT A.ALARM_NO, A.DEVICE_ID, D.DEVICE_NM, A.CH_NO, A.ALARM_TYPE, A.MEAS_VAL, A.OCCUR_AT FROM TB_ALARM A JOIN TB_DEVICE D ON D.DEVICE_ID = A.DEVICE_ID WHERE A.MAIL_YN = 'N' AND A.STATUS = 'O' AND A.ALARM_TYPE IN ('H', 'L') ORDER BY A.OCCUR_AT");

            foreach (DataRow row in alarms.Rows)
            {
                string alarmNo = Convert.ToString(row["ALARM_NO"]);
                string deviceId = Convert.ToString(row["DEVICE_ID"]);
                string deviceNm = Convert.ToString(row["DEVICE_NM"]);
                string chNo = Convert.ToString(row["CH_NO"]);
                string alarmType = Convert.ToString(row["ALARM_TYPE"]);
                string measVal = Convert.ToString(row["MEAS_VAL"]);
                DateTime occurAt = Convert.ToDateTime(row["OCCUR_AT"]);

                DataTable rcpt = Db.Query(
                    "SELECT EMAIL FROM TB_MAIL_RCPT WHERE ALARM_TYPE = @ALARM_TYPE AND USE_YN = 'Y'",
                    ("@ALARM_TYPE", alarmType));

                if (rcpt.Rows.Count == 0)
                {
                    Db.Exec("UPDATE TB_ALARM SET MAIL_YN = 'X' WHERE ALARM_NO = @ALARM_NO", ("@ALARM_NO", alarmNo));
                    continue;
                }

                List<string> emails = new List<string>(rcpt.Rows.Count);
                foreach (DataRow r in rcpt.Rows)
                {
                    emails.Add(Convert.ToString(r["EMAIL"]));
                }

                string typeText = alarmType == "H" ? "상한 초과" : "하한 미달";
                StringBuilder body = new StringBuilder();
                body.AppendLine("장비: " + deviceNm + " (" + deviceId + ")");
                body.AppendLine("채널: " + chNo);
                body.AppendLine("유형: " + typeText);
                body.AppendLine("측정값: " + measVal);
                body.AppendLine("발생 시각: " + occurAt.ToString("yyyy-MM-dd HH:mm:ss"));

                try
                {
                    SmsNotifier.Send("[Beacon] 경보 " + alarmNo + " " + deviceNm, body.ToString(), emails);
                    Db.Exec("UPDATE TB_ALARM SET MAIL_YN = 'Y' WHERE ALARM_NO = @ALARM_NO", ("@ALARM_NO", alarmNo));
                }
                catch (SmtpException ex)
                {
                    EventLogWriter.Write("E", "alarm-mail", alarmNo + ": " + ex.Message);
                    break;
                }
            }
        }
    }
}
