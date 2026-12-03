using System;
using System.Data;
using Beacon.Core.Config;
using Beacon.Core.Data;

namespace Beacon.Station.Jobs
{
    public sealed class ArchiveJob
    {
        private DateTime _lastRunDate = DateTime.MinValue;

        public void Execute()
        {
            if (DateTime.Now.Hour != AppConfig.GetInt("ArchiveHour", 2)) return;
            if (_lastRunDate == DateTime.Today) return;

            int days = AppConfig.GetInt("ArchiveKeepDays", 180);
            DataTable t = Db.Proc("usp_Measure_Archive", ("@DAYS", days));
            _lastRunDate = DateTime.Today;
            EventLogWriter.Write("I", "archive", t.Rows[0]["MOVED_CNT"] + "건 보관");
        }
    }
}
