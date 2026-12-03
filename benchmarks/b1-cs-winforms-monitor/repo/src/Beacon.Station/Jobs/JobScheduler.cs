using System;
using System.Collections.Generic;
using System.Threading;
using Beacon.Core.Data;

namespace Beacon.Station.Jobs
{
    public sealed class JobScheduler
    {
        private sealed class JobEntry
        {
            public string Name;
            public int IntervalSec;
            public Action Action;
            public bool Paused;
            public volatile bool Running;
            public Timer Timer;
        }

        private readonly List<JobEntry> _jobs = new List<JobEntry>();

        public void Register(string name, int intervalSec, Action action)
        {
            _jobs.Add(new JobEntry
            {
                Name = name,
                IntervalSec = intervalSec,
                Action = action
            });
        }

        public void Start()
        {
            foreach (JobEntry e in _jobs)
            {
                int ms = e.IntervalSec * 1000;
                e.Timer = new Timer(_ => Fire(e), null, ms, ms);
            }
        }

        public void Stop()
        {
            foreach (JobEntry e in _jobs)
            {
                e.Timer?.Dispose();
                e.Timer = null;
            }
        }

        public void SetPaused(string name, bool paused)
        {
            foreach (JobEntry e in _jobs)
            {
                if (e.Name == name)
                {
                    e.Paused = paused;
                }
            }
        }

        private void Fire(JobEntry e)
        {
            if (e.Paused || e.Running) return;
            e.Running = true;
            try
            {
                e.Action();
            }
            catch (Exception ex)
            {
                EventLogWriter.Write("E", "job:" + e.Name, ex.Message);
            }
            finally
            {
                e.Running = false;
            }
        }
    }
}
