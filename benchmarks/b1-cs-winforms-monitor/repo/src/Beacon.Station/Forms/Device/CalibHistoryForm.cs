using System;
using System.Data;
using System.Drawing;
using System.Windows.Forms;
using Beacon.Core.Data;
using Beacon.Core.Forms;

namespace Beacon.Station.Forms
{
    public partial class CalibHistoryForm : BaseListForm
    {
        public CalibHistoryForm()
        {
            InitializeComponent();
        }

        protected override bool CanExport => false;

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

            dtpFrom.Value = DateTime.Today.AddYears(-1);
            dtpTo.Value = DateTime.Today;
        }

        // 교정 이력은 업체 프로그램(CalMate)이 만든 테이블을 읽기만 한다
        protected override DataTable LoadData()
        {
            string device = Convert.ToString(cboDevice.SelectedValue ?? "");
            return Db.Query(
                "SELECT H.CALIB_ID, H.DEVICE_ID, D.DEVICE_NM, H.CALIB_DT, H.RESULT, H.WORKER_NM, H.NEXT_DUE_DT FROM TB_CALIB_HIST H JOIN TB_DEVICE D ON D.DEVICE_ID = H.DEVICE_ID WHERE H.CALIB_DT >= @FROM_DT AND H.CALIB_DT < DATEADD(DAY, 1, @TO_DT) AND (@DEVICE_ID = '' OR H.DEVICE_ID = @DEVICE_ID) ORDER BY H.CALIB_DT DESC",
                ("@FROM_DT", dtpFrom.Value.Date),
                ("@TO_DT", dtpTo.Value.Date),
                ("@DEVICE_ID", device));
        }

        protected override void AfterSearch(DataTable t)
        {
            if (!t.Columns.Contains("RESULT_NM"))
            {
                t.Columns.Add("RESULT_NM", typeof(string));
            }
            foreach (DataRow row in t.Rows)
            {
                string code = Convert.ToString(row["RESULT"]);
                switch (code)
                {
                    case "P": row["RESULT_NM"] = "합격"; break;
                    case "F": row["RESULT_NM"] = "불합격"; break;
                    default: row["RESULT_NM"] = code; break;
                }
            }

            foreach (DataGridViewRow gridRow in grid.Rows)
            {
                object due = gridRow.Cells["NEXT_DUE_DT"].Value;
                if (due != null && due != DBNull.Value && Convert.ToDateTime(due).Date < DateTime.Today)
                {
                    gridRow.DefaultCellStyle.ForeColor = Color.Red;
                }
            }
        }
    }
}
