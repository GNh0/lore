using System;
using System.Linq;
using System.Threading;
using System.Windows.Forms;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Station.Forms;
using Beacon.Station.Jobs;

namespace Beacon.Station
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool noJobs = args != null && args.Any(a => string.Equals(a, "/nojobs", StringComparison.OrdinalIgnoreCase));

            using (var mutex = new Mutex(true, @"Global\BeaconStation", out bool createdNew))
            {
                if (!createdNew)
                {
                    MessageBox.Show("이미 실행 중입니다.", "Beacon Station", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += OnThreadException;
                AppDomain.CurrentDomain.UnhandledException += OnUnhandled;

                using (var login = new frmLogin())
                {
                    if (login.ShowDialog() != DialogResult.OK)
                    {
                        return;
                    }
                }

                JobScheduler scheduler = null;
                if (!noJobs)
                {
                    scheduler = new JobScheduler();
                    scheduler.Register("poll", AppConfig.GetInt("PollIntervalSec", 10), new PollJob().Execute);
                    scheduler.Register("upload", 300, new UploadJob().Execute);
                    scheduler.Register("alarm-mail", 60, new AlarmMailJob().Execute);
                    scheduler.Register("archive", 3600, new ArchiveJob().Execute);
                    scheduler.Register("vendor-log", 600, new VendorLogImportJob().Execute);
                    // scheduler.Register("purge", 86400, new PurgeJob().Execute);   // 2024-03 보관 작업으로 대체
                }

                Application.Run(new frmMain(scheduler));
            }
        }

        private static void OnThreadException(object sender, ThreadExceptionEventArgs e)
        {
            EventLogWriter.Write("E", "ui", e.Exception.ToString());
            MessageBox.Show("처리 중 오류가 발생했습니다.\n" + e.Exception.Message, "오류", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private static void OnUnhandled(object sender, UnhandledExceptionEventArgs e)
        {
            EventLogWriter.Write("E", "fatal", e.ExceptionObject.ToString());
            MessageBox.Show("예기치 않은 오류로 프로그램을 종료합니다.", "오류", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
