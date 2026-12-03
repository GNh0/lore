using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Devices;

namespace Beacon.Station.Forms
{
    public partial class DeviceTestForm : BaseForm
    {
        public DeviceTestForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "O";

        protected override void OnLoadCore()
        {
            RunSafe(() =>
            {
                DataTable dt = Db.Query("SELECT DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO FROM TB_DEVICE ORDER BY DEVICE_ID");
                cboDevice.DisplayMember = "DEVICE_NM";
                cboDevice.ValueMember = "DEVICE_ID";
                cboDevice.DataSource = dt;
            });
        }

        private DeviceInfo SelectedDevice()
        {
            if (cboDevice.SelectedIndex < 0)
            {
                throw new BeaconException("장비를 선택하세요.");
            }
            DataRowView row = (DataRowView)cboDevice.SelectedItem;
            return new DeviceInfo
            {
                DeviceId = Convert.ToString(row["DEVICE_ID"]),
                DeviceType = Convert.ToString(row["DEVICE_TYPE"]),
                DriverClass = Convert.ToString(row["DRIVER_CLASS"]),
                UnitNo = Convert.ToInt32(row["UNIT_NO"])
            };
        }

        private void btnRead_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                DeviceInfo info = SelectedDevice();
                IDeviceDriver driver = DeviceFactory.Create(info);

                try
                {
                    IList<ChannelReading> readings = driver.ReadChannels(info.UnitNo);
                    StringBuilder sb = new StringBuilder();
                    foreach (ChannelReading r in readings)
                    {
                        sb.AppendLine("채널 " + r.ChNo + ": " + r.Value);
                    }
                    txtResult.Text = sb.ToString();
                }
                catch (DeviceException ex)
                {
                    MessageBox.Show("장비 통신 실패: " + ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }

                DataTable latest = Db.Proc("usp_Measure_Latest", ("@DEVICE_ID", info.DeviceId));
                if (latest.Rows.Count > 0)
                {
                    DataRow first = latest.Rows[0];
                    string deviceNm = Convert.ToString(first["DEVICE_NM"]);
                    string status = Convert.ToString(first["STATUS"]);
                    DateTime? lastSeenAt = first["LAST_SEEN_AT"] == DBNull.Value
                        ? (DateTime?)null
                        : Convert.ToDateTime(first["LAST_SEEN_AT"]);
                    tile.Bind(deviceNm, status, lastSeenAt, latest.AsEnumerable().ToArray());
                }
            });
        }

        private void btnWrite_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                DeviceInfo info = SelectedDevice();
                IDeviceDriver driver = DeviceFactory.Create(info);
                var sp = driver as ISetpointDevice;
                if (sp == null)
                {
                    throw new BeaconException("이 장비는 설정값 쓰기를 지원하지 않습니다.");
                }

                decimal v = numSetpoint.Value;
                if (!Ask("설정값 " + v.ToString("F1") + " ℃를 장비에 전송하시겠습니까?")) return;

                try
                {
                    sp.WriteSetpoint(info.UnitNo, v);
                }
                catch (DeviceException ex)
                {
                    MessageBox.Show("장비 통신 실패: " + ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }

                EventLogWriter.Write("I", "DeviceTest", info.DeviceId + " 설정값 " + v.ToString("F1"));
                Info("전송했습니다.");
            });
        }
    }
}
