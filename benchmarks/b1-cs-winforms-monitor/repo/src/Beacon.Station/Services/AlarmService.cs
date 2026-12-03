using System;
using System.Data.Common;
using Beacon.Core.Data;

namespace Beacon.Station.Services
{
    public static class AlarmService
    {
        public static string Raise(DbTransaction tran, string deviceId, int? chNo, string alarmType, decimal? value)
        {
            const string checkSql =
                "SELECT COUNT(*) FROM TB_ALARM WHERE DEVICE_ID = @DEVICE_ID AND ISNULL(CH_NO, 0) = ISNULL(@CH_NO, 0) AND ALARM_TYPE = @ALARM_TYPE AND STATUS IN ('O', 'A')";

            object countObj = tran != null
                ? Db.Scalar(tran, checkSql, ("@DEVICE_ID", deviceId), ("@CH_NO", chNo), ("@ALARM_TYPE", alarmType))
                : Db.Scalar(checkSql, ("@DEVICE_ID", deviceId), ("@CH_NO", chNo), ("@ALARM_TYPE", alarmType));

            if (Convert.ToInt32(countObj) > 0)
            {
                return null;
            }

            string alarmNo = SeqGenerator.Next("ALM", "A");
            if (tran != null)
            {
                Db.Proc(tran, "usp_Alarm_Insert",
                    ("@ALARM_NO", alarmNo),
                    ("@DEVICE_ID", deviceId),
                    ("@CH_NO", chNo),
                    ("@ALARM_TYPE", alarmType),
                    ("@MEAS_VAL", value));
            }
            else
            {
                Db.Proc("usp_Alarm_Insert",
                    ("@ALARM_NO", alarmNo),
                    ("@DEVICE_ID", deviceId),
                    ("@CH_NO", chNo),
                    ("@ALARM_TYPE", alarmType),
                    ("@MEAS_VAL", value));
            }

            return alarmNo;
        }

        public static void AutoClear(DbTransaction tran, string deviceId, int chNo)
        {
            Db.Exec(tran,
                "UPDATE TB_ALARM SET STATUS = 'C', CLEAR_AT = GETDATE() WHERE DEVICE_ID = @DEVICE_ID AND CH_NO = @CH_NO AND ALARM_TYPE IN ('H', 'L') AND STATUS IN ('O', 'A')",
                ("@DEVICE_ID", deviceId),
                ("@CH_NO", chNo));
        }
    }
}
