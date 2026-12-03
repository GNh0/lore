using System;
using System.Data;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Controls
{
    public partial class DeviceTile : UserControl
    {
        public DeviceTile()
        {
            InitializeComponent();
        }

        public void Bind(string deviceNm, string status, DateTime? lastSeenAt, DataRow[] channelRows)
        {
            lblName.Text = deviceNm;

            if (status == "N" && lastSeenAt.HasValue && (DateTime.Now - lastSeenAt.Value).TotalSeconds <= 60)
            {
                lblStatus.Text = "정상";
                lblStatus.ForeColor = Color.Green;
            }
            else if (status == "N")
            {
                lblStatus.Text = "지연";
                lblStatus.ForeColor = Color.DarkOrange;
            }
            else if (status == "E")
            {
                lblStatus.Text = "통신 이상";
                lblStatus.ForeColor = Color.Red;
            }
            else
            {
                lblStatus.Text = "미확인";
                lblStatus.ForeColor = Color.Gray;
            }

            listValues.Items.Clear();
            if (channelRows != null)
            {
                foreach (DataRow row in channelRows)
                {
                    string chNm = Convert.ToString(row["CH_NM"]);
                    string val = row["MEAS_VAL"] == DBNull.Value ? "-" : Convert.ToString(row["MEAS_VAL"]);
                    string unit = row["UNIT"] == DBNull.Value ? "" : Convert.ToString(row["UNIT"]);
                    string time = row["MEAS_AT"] == DBNull.Value ? "-" : Convert.ToDateTime(row["MEAS_AT"]).ToString("HH:mm:ss");

                    var item = new ListViewItem(new[] { chNm, val, unit, time });
                    listValues.Items.Add(item);
                }
            }
        }
    }
}
