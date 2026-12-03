using System;
using System.Windows.Forms;
using Beacon.Core.Data;
using Beacon.Core.Session;
using Beacon.Station.Jobs;
using Beacon.Station.Services;

namespace Beacon.Station.Forms
{
    public partial class frmMain : Form
    {
        private readonly JobScheduler _scheduler;

        public frmMain(JobScheduler scheduler)
        {
            _scheduler = scheduler;
            InitializeComponent();
        }

        private void frmMain_Load(object sender, EventArgs e)
        {
            string roleName;
            switch (StationSession.Role)
            {
                case "A": roleName = "관리자"; break;
                case "O": roleName = "운영자"; break;
                default: roleName = "조회자"; break;
            }

            lblUser.Text = StationSession.UserName + " (" + roleName + ")";
            mnuUserAdmin.Visible = StationSession.Role == "A";
            mnuPausePoll.Enabled = _scheduler != null;
            lblJobs.Text = _scheduler == null ? "작업 중지(/nojobs)" : "작업 실행 중";

            CheckWorker();
            CheckHub();
            tmrHub.Start();
            _scheduler?.Start();
            OpenChild<DashboardForm>();
        }

        private void CheckWorker()
        {
            try
            {
                WorkerResponse r = WorkerClient.Send("ping", null);
                lblWorker.Text = r.Ok ? "작업기: 정상" : "작업기: 오류";
            }
            catch (WorkerException)
            {
                lblWorker.Text = "작업기: 오류";
            }
        }

        private void CheckHub()
        {
            lblHub.Text = UplinkClient.Ping() ? "허브: 연결됨" : "허브: 끊김";
        }

        private void tmrHub_Tick(object sender, EventArgs e)
        {
            CheckHub();
        }

        private void mnuDashboard_Click(object sender, EventArgs e) { OpenChild<DashboardForm>(); }
        private void mnuMeasure_Click(object sender, EventArgs e) { OpenChild<MeasureBrowseForm>(); }

        private void mnuPausePoll_Click(object sender, EventArgs e)
        {
            _scheduler.SetPaused("poll", mnuPausePoll.Checked);
            EventLogWriter.Write("W", "main", mnuPausePoll.Checked ? "수집 일시정지" : "수집 재개");
        }

        private void mnuAlarmList_Click(object sender, EventArgs e) { OpenChild<AlarmListForm>(); }
        private void mnuMailRcpt_Click(object sender, EventArgs e) { OpenChild<MailRecipientForm>(); }
        private void mnuDeviceList_Click(object sender, EventArgs e) { OpenChild<DeviceListForm>(); }
        private void mnuDeviceTest_Click(object sender, EventArgs e) { OpenChild<DeviceTestForm>(); }
        private void mnuCalib_Click(object sender, EventArgs e) { OpenChild<CalibHistoryForm>(); }
        private void mnuReport_Click(object sender, EventArgs e) { OpenChild<ReportForm>(); }
        private void mnuUpload_Click(object sender, EventArgs e) { OpenChild<UploadStatusForm>(); }
        private void mnuUserAdmin_Click(object sender, EventArgs e) { OpenChild<UserAdminForm>(); }
        private void mnuExit_Click(object sender, EventArgs e) { Close(); }

        private void mnuTrendOld_Click(object sender, EventArgs e)
        {
            OpenChild<OldTrendForm>();
        }

        private void OpenChild<T>() where T : Form, new()
        {
            foreach (Form f in Application.OpenForms)
            {
                if (f is T)
                {
                    f.Activate();
                    return;
                }
            }
            new T().Show(this);
        }

        private void frmMain_FormClosing(object sender, FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing)
            {
                if (MessageBox.Show("프로그램을 종료하시겠습니까?", "종료", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.No)
                {
                    e.Cancel = true;
                    return;
                }
            }

            _scheduler?.Stop();
            EventLogWriter.Write("I", "logout", StationSession.UserId + " 로그아웃");
        }
    }
}
