using System;
using System.Data.Common;
using Beacon.Core.Data;

namespace Beacon.Station.Services
{
    public static class MeasureRepository
    {
        public static void Insert(DbTransaction tran, string deviceId, int chNo, DateTime measAt, decimal value, string quality)
        {
            Db.Exec(tran,
                "INSERT INTO TB_MEASURE (DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, SEND_YN) VALUES (@DEVICE_ID, @CH_NO, @MEAS_AT, @MEAS_VAL, @QUALITY, 'N')",
                ("@DEVICE_ID", deviceId),
                ("@CH_NO", chNo),
                ("@MEAS_AT", measAt),
                ("@MEAS_VAL", Math.Round(value, 4, MidpointRounding.AwayFromZero)),
                ("@QUALITY", quality));
        }
    }
}
