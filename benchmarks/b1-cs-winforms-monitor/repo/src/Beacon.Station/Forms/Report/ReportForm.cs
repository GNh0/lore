using System;
using System.Data;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Station.Services;

namespace Beacon.Station.Forms
{
    public partial class ReportForm : BaseForm
    {
        public ReportForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "O";

        protected override void OnLoadCore()
        {
            RunSafe(() =>
            {
                DataTable types = new DataTable();
                types.Columns.Add("CODE", typeof(string));
                types.Columns.Add("NAME", typeof(string));
                types.Rows.Add("DAILY", "일일 측정 보고서");
                types.Rows.Add("ALARM", "경보 보고서");
                types.Rows.Add("MONTHLY", "월간 요약");
                cboType.DisplayMember = "NAME";
                cboType.ValueMember = "CODE";
                cboType.DataSource = types;

                dtpFrom.Value = DateTime.Today.AddDays(-1);
                dtpTo.Value = DateTime.Today.AddDays(-1);
                LoadJobs();
            });
        }

        private void LoadJobs()
        {
            gridJobs.DataSource = Db.Query(
                "SELECT TOP 20 JOB_NO, REPORT_TYPE, FROM_DT, TO_DT, FILE_FMT, FILE_NM, STATUS, REQ_USER, REQ_AT, DONE_AT, ERR_MSG FROM TB_REPORT_JOB ORDER BY REQ_AT DESC");
        }

        private void btnRun_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                DateTime from = dtpFrom.Value.Date;
                DateTime to = dtpTo.Value.Date;
                var req = new ReportRequest
                {
                    Type = Convert.ToString(cboType.SelectedValue),
                    From = from,
                    To = to,
                    Pdf = rdoPdf.Checked,
                    CopyToShare = chkCopyShare.Checked,
                    Title = cboType.Text + " (" + from.ToString("yyyy-MM-dd") + " ~ " + to.ToString("yyyy-MM-dd") + ")"
                };

                ReportResult result = ReportService.Run(req);
                lblResult.Text = "생성 완료: " + result.FileName;
                LoadJobs();
            });
        }
    }
}
