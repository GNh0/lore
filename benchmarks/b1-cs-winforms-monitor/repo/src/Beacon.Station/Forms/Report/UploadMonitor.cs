using System;
using System.Data;
using System.Transactions;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Station.Jobs;
using Beacon.Station.Services;

namespace Beacon.Station.Forms
{
    public partial class UploadStatusForm : BaseListForm
    {
        public UploadStatusForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "O";
        protected override string ExportName => "upload";

        protected override void InitFilters()
        {
            dtpFrom.Value = DateTime.Today.AddDays(-1);
            dtpTo.Value = DateTime.Today;

            DataTable st = new DataTable();
            st.Columns.Add("CODE", typeof(string));
            st.Columns.Add("NAME", typeof(string));
            st.Rows.Add("", "전체");
            st.Rows.Add("S", "전송 중");
            st.Rows.Add("D", "완료");
            st.Rows.Add("F", "실패");
            st.Rows.Add("R", "재전송 대기");
            cboStatus.DisplayMember = "NAME";
            cboStatus.ValueMember = "CODE";
            cboStatus.DataSource = st;
        }

        protected override DataTable LoadData()
        {
            string status = Convert.ToString(cboStatus.SelectedValue ?? "");
            return Db.Query(
                "SELECT BATCH_NO, FROM_ID, TO_ID, ROW_CNT, STATUS, HTTP_STATUS, SENT_AT, ERR_MSG FROM TB_UPLOAD_BATCH WHERE SENT_AT >= @FROM_DT AND SENT_AT < DATEADD(DAY, 1, @TO_DT) AND (@STATUS = '' OR STATUS = @STATUS) ORDER BY BATCH_NO DESC",
                ("@FROM_DT", dtpFrom.Value.Date),
                ("@TO_DT", dtpTo.Value.Date),
                ("@STATUS", status));
        }

        private void btnResend_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("배치를 선택하세요.");
                }
                string status = Convert.ToString(grid.CurrentRow.Cells["STATUS"].Value);
                if (status != "F" && status != "S")
                {
                    throw new BeaconException("실패 또는 전송 중 상태의 배치만 되돌릴 수 있습니다.");
                }
                if (!Ask("선택한 배치를 재전송 대기로 되돌리시겠습니까?")) return;

                string batchNo = Convert.ToString(grid.CurrentRow.Cells["BATCH_NO"].Value);
                using (var scope = new TransactionScope())
                {
                    Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE BATCH_NO = @BATCH_NO AND SEND_YN = 'E'", ("@BATCH_NO", batchNo));
                    Db.Exec("UPDATE TB_UPLOAD_BATCH SET STATUS = 'R' WHERE BATCH_NO = @BATCH_NO", ("@BATCH_NO", batchNo));
                    EventLogWriter.Write("I", "Upload", "재전송 대기: " + batchNo);
                    scope.Complete();
                }

                Search();
            });
        }

        private void btnSendNow_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                var job = new UploadJob();
                job.Execute();
                Info(job.LastMessage);
                Search();
            });
        }

        private void btnPing_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (UplinkClient.Ping())
                {
                    Info("중앙 허브에 연결되었습니다.");
                }
                else
                {
                    MessageBox.Show("중앙 허브에 연결할 수 없습니다.", "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            });
        }
    }
}
