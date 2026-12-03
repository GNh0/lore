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
    public partial class AlarmListForm : BaseListForm
    {
        public AlarmListForm()
        {
            InitializeComponent();
        }

        protected override string ExportName => "alarm";

        protected override void InitFilters()
        {
            LoadCodes(cboStatus, "ALM_STATUS", true);

            DataTable devs = Db.Query("SELECT DEVICE_ID, DEVICE_NM FROM TB_DEVICE ORDER BY DEVICE_ID");
            DataRow all = devs.NewRow();
            all["DEVICE_ID"] = "";
            all["DEVICE_NM"] = "전체";
            devs.Rows.InsertAt(all, 0);
            cboDevice.DisplayMember = "DEVICE_NM";
            cboDevice.ValueMember = "DEVICE_ID";
            cboDevice.DataSource = devs;

            dtpFrom.Value = DateTime.Today.AddDays(-7);
            dtpTo.Value = DateTime.Today;

            btnAck.Enabled = btnBulkAck.Enabled = StationSession.HasRole("O");
        }

        protected override DataTable LoadData()
        {
            DateTime from = dtpFrom.Value.Date;
            DateTime to = dtpTo.Value.Date;

            if (from > to)
            {
                throw new BeaconException("시작일이 종료일보다 늦습니다.");
            }

            string status = Convert.ToString(cboStatus.SelectedValue ?? "");
            string device = Convert.ToString(cboDevice.SelectedValue ?? "");

            return Db.Proc("usp_Alarm_List",
                ("@STATUS", status == "" ? null : status),
                ("@FROM_DT", from),
                ("@TO_DT", to),
                ("@DEVICE_ID", device == "" ? null : device));
        }

        private void OpenAckDialog()
        {
            if (grid.CurrentRow == null)
            {
                throw new BeaconException("경보를 선택하세요.");
            }
            string alarmNo = Convert.ToString(grid.CurrentRow.Cells["ALARM_NO"].Value);
            using (var f = new AlarmAckForm(alarmNo))
            {
                if (f.ShowDialog(this) == DialogResult.OK)
                {
                    Search();
                }
            }
        }

        private void btnAck_Click(object sender, EventArgs e)
        {
            RunSafe(OpenAckDialog);
        }

        private void grid_CellDoubleClick(object sender, DataGridViewCellEventArgs e)
        {
            if (e.RowIndex < 0) return;
            RunSafe(OpenAckDialog);
        }

        private void btnBulkAck_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                List<string> list = new List<string>();
                foreach (DataGridViewRow row in grid.SelectedRows)
                {
                    if (Convert.ToString(row.Cells["STATUS"].Value) == "O")
                    {
                        list.Add(Convert.ToString(row.Cells["ALARM_NO"].Value));
                    }
                }
                if (list.Count == 0)
                {
                    throw new BeaconException("확인 처리할 발생 상태 경보가 없습니다.");
                }
                if (!Ask("선택한 " + list.Count + "건을 확인 처리하시겠습니까?")) return;

                foreach (string no in list)
                {
                    Db.Proc("usp_Alarm_Ack",
                        ("@ALARM_NO", no),
                        ("@ACTION", "A"),
                        ("@MEMO", "일괄 확인"),
                        ("@USER_ID", StationSession.UserId));
                }
                Info(list.Count + "건을 확인 처리했습니다.");
                Search();
            });
        }

        private void btnDelete_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (!StationSession.HasRole("A"))
                {
                    throw new BeaconException("삭제 권한이 없습니다.");
                }
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("경보를 선택하세요.");
                }
                string status = Convert.ToString(grid.CurrentRow.Cells["STATUS"].Value);
                if (status != "C")
                {
                    throw new BeaconException("해제된 경보만 삭제할 수 있습니다.");
                }
                if (!Ask("선택한 경보를 삭제하시겠습니까?")) return;

                string no = Convert.ToString(grid.CurrentRow.Cells["ALARM_NO"].Value);
                Db.Proc("usp_Alarm_Delete", ("@ALARM_NO", no));
                Search();
            });
        }
    }
}
