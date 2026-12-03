using System;

namespace Beacon.ReportWorker
{
    public class WorkerCommandException : Exception
    {
        public WorkerCommandException(string message) : base(message)
        {
        }
    }
}
