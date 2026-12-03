using System;
using System.Collections.Generic;
using System.Data;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class MeasureBrowseForm : BaseListForm
    {
        public MeasureBrowseForm()
        {
            InitializeComponent();
        }

        protected override string ExportName => "measure";
        protected override bool AutoSearch => false;

        protected override void InitFilters()
        {
            DataTable devs = Db.Query("SELECT DEVICE_ID, DEVICE_NM FROM TB_DEVICE ORDER BY DEVICE_ID");
            DataRow all = devs.NewRow();
            all["DEVICE_ID"] = "";
            all["DEVICE_NM"] = "전체";
            devs.Rows.InsertAt(all, 0);
            cboDevice.DisplayMember = "DEVICE_NM";
            cboDevice.ValueMember = "DEVICE_ID";
            cboDevice.DataSource = devs;

            dtpFrom.Value = DateTime.Today;
            dtpTo.Value = DateTime.Today;

            DataTable sendTable = new DataTable();
            sendTable.Columns.Add("CODE", typeof(string));
            sendTable.Columns.Add("NAME", typeof(string));
            sendTable.Rows.Add("", "전체");
            sendTable.Rows.Add("N", "대기");
            sendTable.Rows.Add("Y", "완료");
            sendTable.Rows.Add("E", "제외");
            cboSend.DisplayMember = "NAME";
            cboSend.ValueMember = "CODE";
            cboSend.DataSource = sendTable;

            DataTable sortTable = new DataTable();
            sortTable.Columns.Add("CODE", typeof(string));
            sortTable.Columns.Add("NAME", typeof(string));
            sortTable.Rows.Add("TD", "시각 내림차순");
            sortTable.Rows.Add("TA", "시각 오름차순");
            sortTable.Rows.Add("VD", "값 내림차순");
            cboSort.DisplayMember = "NAME";
            cboSort.ValueMember = "CODE";
            cboSort.DataSource = sortTable;
        }

        protected override DataTable LoadData()
        {
            DateTime from = dtpFrom.Value.Date;
            DateTime to = dtpTo.Value.Date;

            if (from > to)
            {
                throw new BeaconException("시작일이 종료일보다 늦습니다.");
            }
            if ((to - from).TotalDays > 31)
            {
                throw new BeaconException("조회 기간은 31일을 넘을 수 없습니다.");
            }

            string device = Convert.ToString(cboDevice.SelectedValue ?? "");
            string send = Convert.ToString(cboSend.SelectedValue ?? "");
            string sort = Convert.ToString(cboSort.SelectedValue ?? "TD");

            return Db.Proc("usp_Measure_Search",
                ("@DEVICE_ID", device == "" ? null : device),
                ("@FROM_DT", from),
                ("@TO_DT", to),
                ("@SEND_YN", send == "" ? null : send),
                ("@SORT", sort));
        }

        protected override void AfterSearch(DataTable t)
        {
            if (!t.Columns.Contains("SEND_NM"))
            {
                t.Columns.Add("SEND_NM", typeof(string));
            }
            foreach (DataRow row in t.Rows)
            {
                string code = Convert.ToString(row["SEND_YN"]);
                switch (code)
                {
                    case "N": row["SEND_NM"] = "대기"; break;
                    case "Y": row["SEND_NM"] = "완료"; break;
                    case "E": row["SEND_NM"] = "제외"; break;
                    default: row["SEND_NM"] = code; break;
                }
            }
            lblInfo.Text = t.Rows.Count == 5000 ? "최대 5,000건까지만 표시합니다." : "";
        }

        private void btnExclude_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (!StationSession.HasRole("O"))
                {
                    throw new BeaconException("제외 처리 권한이 없습니다.");
                }
                if (grid.SelectedRows.Count == 0)
                {
                    throw new BeaconException("측정값을 선택하세요.");
                }

                List<long> ids = new List<long>();
                foreach (DataGridViewRow row in grid.SelectedRows)
                {
                    if (Convert.ToString(row.Cells["SEND_YN"].Value) == "N")
                    {
                        ids.Add(Convert.ToInt64(row.Cells["MEAS_ID"].Value));
                    }
                }
                if (ids.Count == 0)
                {
                    throw new BeaconException("대기 상태인 측정값만 제외할 수 있습니다.");
                }
                if (!Ask("선택한 " + ids.Count + "건을 전송 제외로 표시하시겠습니까?")) return;

                int n = 0;
                foreach (long id in ids)
                {
                    n += Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'E' WHERE MEAS_ID = @MEAS_ID AND SEND_YN = 'N'", ("@MEAS_ID", id));
                }
                Info(n + "건을 제외 처리했습니다.");
                Search();
            });
        }

        private void btnInclude_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (!StationSession.HasRole("O"))
                {
                    throw new BeaconException("제외 처리 권한이 없습니다.");
                }
                if (grid.SelectedRows.Count == 0)
                {
                    throw new BeaconException("측정값을 선택하세요.");
                }

                List<long> ids = new List<long>();
                foreach (DataGridViewRow row in grid.SelectedRows)
                {
                    if (Convert.ToString(row.Cells["SEND_YN"].Value) == "E")
                    {
                        ids.Add(Convert.ToInt64(row.Cells["MEAS_ID"].Value));
                    }
                }
                if (ids.Count == 0)
                {
                    throw new BeaconException("제외 상태인 측정값이 없습니다.");
                }

                int n = 0;
                foreach (long id in ids)
                {
                    n += Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE MEAS_ID = @MEAS_ID AND SEND_YN = 'E'", ("@MEAS_ID", id));
                }
                Info(n + "건을 제외 해제했습니다.");
                Search();
            });
        }

        private void btnResetSend_Click(object sender, EventArgs e)
        {
            if (!Ask("전체 전송 상태를 초기화하시겠습니까?")) return;
            Db.Exec("UPDATE TB_MEASURE SET SEND_YN = 'N', BATCH_NO = NULL WHERE SEND_YN = 'Y'");
        }
    }
}
