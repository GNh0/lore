using System;
using System.Windows.Forms;
using Beacon.Core.Data;

namespace Beacon.Station.Forms
{
    public partial class OldTrendForm : Form
    {
        public OldTrendForm()
        {
            InitializeComponent();
        }

        private void btnLoad_Click(object sender, EventArgs e)
        {
            string deviceId = cboDevice.Text.Trim();
            grid.DataSource = Db.Query(
                "SELECT TOP 1000 MEAS_AT, CH_NO, MEAS_VAL FROM TB_MEASURE WHERE DEVICE_ID = @DEVICE_ID ORDER BY MEAS_AT DESC",
                ("@DEVICE_ID", deviceId));
        }
    }
}
