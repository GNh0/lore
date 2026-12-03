using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Windows.Forms;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Station.Controls;

namespace Beacon.Station.Forms
{
    public partial class DashboardForm : BaseForm
    {
        public DashboardForm()
        {
            InitializeComponent();
        }

        protected override void OnLoadCore()
        {
            RefreshData();
            tmrRefresh.Start();
        }

        // 5초마다 갱신
        private void tmrRefresh_Tick(object sender, EventArgs e)
        {
            RefreshData();
        }

        private void btnRefresh_Click(object sender, EventArgs e)
        {
            RefreshData();
            tmrRefresh.Start();
        }

        private void RefreshData()
        {
            try
            {
                DataTable latest = Db.Proc("usp_Measure_Latest", ("@DEVICE_ID", null));

                flowDevices.SuspendLayout();
                flowDevices.Controls.Clear();
                foreach (IGrouping<string, DataRow> group in latest.AsEnumerable().GroupBy(r => Convert.ToString(r["DEVICE_ID"])))
                {
                    DataRow first = group.First();
                    string deviceNm = Convert.ToString(first["DEVICE_NM"]);
                    string status = Convert.ToString(first["STATUS"]);
                    DateTime? lastSeenAt = first["LAST_SEEN_AT"] == DBNull.Value
                        ? (DateTime?)null
                        : Convert.ToDateTime(first["LAST_SEEN_AT"]);

                    DeviceTile tile = new DeviceTile();
                    tile.Bind(deviceNm, status, lastSeenAt, group.ToArray());
                    flowDevices.Controls.Add(tile);
                }
                flowDevices.ResumeLayout();

                DataTable alarms = Db.Proc("usp_Alarm_List", ("@STATUS", "O"), ("@FROM_DT", null), ("@TO_DT", null), ("@DEVICE_ID", null));
                gridAlarms.DataSource = alarms;
                lblOpenAlarms.Text = "미확인 경보 " + alarms.Rows.Count + "건";
                lblState.Text = "갱신: " + DateTime.Now.ToString("HH:mm:ss");
            }
            catch (DbException)
            {
                tmrRefresh.Stop();
                lblState.Text = "DB 연결 끊김 - 새로 고침을 누르세요";
            }
        }

        private void gridAlarms_CellDoubleClick(object sender, DataGridViewCellEventArgs e)
        {
            if (e.RowIndex < 0) return;
            string alarmNo = Convert.ToString(gridAlarms.Rows[e.RowIndex].Cells["ALARM_NO"].Value);
            using (var f = new AlarmAckForm(alarmNo))
            {
                if (f.ShowDialog(this) == DialogResult.OK)
                {
                    RefreshData();
                }
            }
        }
    }
}
