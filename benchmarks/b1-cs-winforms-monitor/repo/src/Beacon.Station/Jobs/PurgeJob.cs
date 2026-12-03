using Beacon.Core.Data;

namespace Beacon.Station.Jobs
{
    public sealed class PurgeJob
    {
        public void Execute()
        {
            Db.Proc("usp_Measure_Purge", ("@DAYS", 365));
            EventLogWriter.Write("I", "purge", "오래된 측정값 삭제");
        }
    }
}
