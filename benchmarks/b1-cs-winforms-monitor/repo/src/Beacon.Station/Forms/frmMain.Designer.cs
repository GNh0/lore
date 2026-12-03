using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class frmMain
    {
        private IContainer components = null;
        private MenuStrip menuMain;
        private ToolStripMenuItem mnuMonitor;
        private ToolStripMenuItem mnuDashboard;
        private ToolStripMenuItem mnuMeasure;
        private ToolStripMenuItem mnuPausePoll;
        private ToolStripMenuItem mnuAlarm;
        private ToolStripMenuItem mnuAlarmList;
        private ToolStripMenuItem mnuMailRcpt;
        private ToolStripMenuItem mnuDevice;
        private ToolStripMenuItem mnuDeviceList;
        private ToolStripMenuItem mnuDeviceTest;
        private ToolStripMenuItem mnuCalib;
        private ToolStripMenuItem mnuReportTop;
        private ToolStripMenuItem mnuReport;
        private ToolStripMenuItem mnuUpload;
        private ToolStripMenuItem mnuAdmin;
        private ToolStripMenuItem mnuUserAdmin;
        private ToolStripMenuItem mnuExit;
        private StatusStrip statusStrip;
        private ToolStripStatusLabel lblUser;
        private ToolStripStatusLabel lblHub;
        private ToolStripStatusLabel lblWorker;
        private ToolStripStatusLabel lblJobs;
        private Timer tmrHub;

        protected override void Dispose(bool disposing)
        {
            if (disposing && (components != null))
            {
                components.Dispose();
            }
            base.Dispose(disposing);
        }

        private void InitializeComponent()
        {
            components = new Container();
            menuMain = new MenuStrip();
            mnuMonitor = new ToolStripMenuItem();
            mnuDashboard = new ToolStripMenuItem();
            mnuMeasure = new ToolStripMenuItem();
            mnuPausePoll = new ToolStripMenuItem();
            mnuAlarm = new ToolStripMenuItem();
            mnuAlarmList = new ToolStripMenuItem();
            mnuMailRcpt = new ToolStripMenuItem();
            mnuDevice = new ToolStripMenuItem();
            mnuDeviceList = new ToolStripMenuItem();
            mnuDeviceTest = new ToolStripMenuItem();
            mnuCalib = new ToolStripMenuItem();
            mnuReportTop = new ToolStripMenuItem();
            mnuReport = new ToolStripMenuItem();
            mnuUpload = new ToolStripMenuItem();
            mnuAdmin = new ToolStripMenuItem();
            mnuUserAdmin = new ToolStripMenuItem();
            mnuExit = new ToolStripMenuItem();
            statusStrip = new StatusStrip();
            lblUser = new ToolStripStatusLabel();
            lblHub = new ToolStripStatusLabel();
            lblWorker = new ToolStripStatusLabel();
            lblJobs = new ToolStripStatusLabel();
            tmrHub = new Timer(components);
            menuMain.SuspendLayout();
            statusStrip.SuspendLayout();
            SuspendLayout();

            menuMain.Items.AddRange(new ToolStripItem[] { mnuMonitor, mnuAlarm, mnuDevice, mnuReportTop, mnuAdmin });
            menuMain.Name = "menuMain";

            mnuMonitor.DropDownItems.AddRange(new ToolStripItem[] { mnuDashboard, mnuMeasure, mnuPausePoll });
            mnuMonitor.Name = "mnuMonitor";
            mnuMonitor.Text = "모니터링";

            mnuDashboard.Name = "mnuDashboard";
            mnuDashboard.Text = "실시간 현황";
            mnuDashboard.Click += mnuDashboard_Click;

            mnuMeasure.Name = "mnuMeasure";
            mnuMeasure.Text = "측정값 조회";
            mnuMeasure.Click += mnuMeasure_Click;

            mnuPausePoll.CheckOnClick = true;
            mnuPausePoll.Name = "mnuPausePoll";
            mnuPausePoll.Text = "수집 일시정지";
            mnuPausePoll.Click += mnuPausePoll_Click;

            mnuAlarm.DropDownItems.AddRange(new ToolStripItem[] { mnuAlarmList, mnuMailRcpt });
            mnuAlarm.Name = "mnuAlarm";
            mnuAlarm.Text = "경보";

            mnuAlarmList.Name = "mnuAlarmList";
            mnuAlarmList.Text = "경보 목록";
            mnuAlarmList.Click += mnuAlarmList_Click;

            mnuMailRcpt.Name = "mnuMailRcpt";
            mnuMailRcpt.Text = "경보 수신자";
            mnuMailRcpt.Click += mnuMailRcpt_Click;

            mnuDevice.DropDownItems.AddRange(new ToolStripItem[] { mnuDeviceList, mnuDeviceTest, mnuCalib });
            mnuDevice.Name = "mnuDevice";
            mnuDevice.Text = "장비";

            mnuDeviceList.Name = "mnuDeviceList";
            mnuDeviceList.Text = "장비 관리";
            mnuDeviceList.Click += mnuDeviceList_Click;

            mnuDeviceTest.Name = "mnuDeviceTest";
            mnuDeviceTest.Text = "장비 통신 시험";
            mnuDeviceTest.Click += mnuDeviceTest_Click;

            mnuCalib.Name = "mnuCalib";
            mnuCalib.Text = "교정 이력";
            mnuCalib.Click += mnuCalib_Click;

            mnuReportTop.DropDownItems.AddRange(new ToolStripItem[] { mnuReport, mnuUpload });
            mnuReportTop.Name = "mnuReportTop";
            mnuReportTop.Text = "보고서";

            mnuReport.Name = "mnuReport";
            mnuReport.Text = "보고서 출력";
            mnuReport.Click += mnuReport_Click;

            mnuUpload.Name = "mnuUpload";
            mnuUpload.Text = "전송 현황";
            mnuUpload.Click += mnuUpload_Click;

            mnuAdmin.DropDownItems.AddRange(new ToolStripItem[] { mnuUserAdmin, mnuExit });
            mnuAdmin.Name = "mnuAdmin";
            mnuAdmin.Text = "관리";

            mnuUserAdmin.Name = "mnuUserAdmin";
            mnuUserAdmin.Text = "사용자 관리";
            mnuUserAdmin.Click += mnuUserAdmin_Click;

            mnuExit.Name = "mnuExit";
            mnuExit.Text = "종료";
            mnuExit.Click += mnuExit_Click;

            statusStrip.Items.AddRange(new ToolStripItem[] { lblUser, lblHub, lblWorker, lblJobs });
            statusStrip.Name = "statusStrip";

            lblUser.Name = "lblUser";
            lblHub.Name = "lblHub";
            lblWorker.Name = "lblWorker";
            lblJobs.Name = "lblJobs";

            tmrHub.Interval = 60000;
            tmrHub.Tick += tmrHub_Tick;

            ClientSize = new Size(1024, 680);
            Controls.Add(statusStrip);
            Controls.Add(menuMain);
            Font = new Font("맑은 고딕", 9F);
            MainMenuStrip = menuMain;
            Name = "frmMain";
            StartPosition = FormStartPosition.CenterScreen;
            Text = "Beacon Station";
            Load += frmMain_Load;
            FormClosing += frmMain_FormClosing;

            menuMain.ResumeLayout(false);
            menuMain.PerformLayout();
            statusStrip.ResumeLayout(false);
            statusStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
