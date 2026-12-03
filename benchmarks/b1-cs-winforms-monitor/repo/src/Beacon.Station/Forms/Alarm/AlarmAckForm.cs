using System;
using System.Data;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class AlarmAckForm : BaseForm
    {
        private readonly string _alarmNo;

        public AlarmAckForm(string alarmNo)
        {
            _alarmNo = alarmNo;
            InitializeComponent();
        }

        protected override string RequiredRole => "O";

        protected override bool ConfirmSave()
        {
            return true;
        }

        protected override void OnLoadCore()
        {
            RunSafe(() =>
            {
                DataTable dt = Db.Query(
                    "SELECT ALARM_NO, DEVICE_ID, CH_NO, ALARM_TYPE, MEAS_VAL, OCCUR_AT, STATUS, ACK_MEMO FROM TB_ALARM WHERE ALARM_NO = @ALARM_NO",
                    ("@ALARM_NO", _alarmNo));

                if (dt.Rows.Count == 0)
                {
                    BeginInvoke(new Action(Close));
                    throw new BeaconException("경보를 찾을 수 없습니다.");
                }

                DataRow row = dt.Rows[0];
                lblAlarmNo.Text = Convert.ToString(row["ALARM_NO"]);
                lblDevice.Text = Convert.ToString(row["DEVICE_ID"]) + (row["CH_NO"] == DBNull.Value ? "" : " / CH " + row["CH_NO"]);

                string type = Convert.ToString(row["ALARM_TYPE"]);
                switch (type)
                {
                    case "H": lblType.Text = "상한 초과"; break;
                    case "L": lblType.Text = "하한 미달"; break;
                    case "C": lblType.Text = "통신 두절"; break;
                    default: lblType.Text = type; break;
                }

                lblValue.Text = row["MEAS_VAL"] == DBNull.Value ? "-" : Convert.ToString(row["MEAS_VAL"]);
                lblOccurAt.Text = Convert.ToDateTime(row["OCCUR_AT"]).ToString("yyyy-MM-dd HH:mm:ss");
                txtMemo.Text = row["ACK_MEMO"] == DBNull.Value ? "" : Convert.ToString(row["ACK_MEMO"]);

                string status = Convert.ToString(row["STATUS"]);
                if (status == "A")
                {
                    rdoAck.Enabled = false;
                    rdoFalse.Checked = true;
                }
                else if (status != "O")
                {
                    btnSave.Enabled = false;
                }
            });
        }

        private void btnSave_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (rdoFalse.Checked && txtMemo.Text.Trim() == "")
                {
                    throw new BeaconException("오경보 사유를 입력하세요.");
                }
                if (txtMemo.Text.Length > 200)
                {
                    throw new BeaconException("메모는 200자까지 입력할 수 있습니다.");
                }
                if (!ConfirmSave()) return;

                string memo = txtMemo.Text.Trim();
                Db.Proc("usp_Alarm_Ack",
                    ("@ALARM_NO", _alarmNo),
                    ("@ACTION", rdoFalse.Checked ? "C" : "A"),
                    ("@MEMO", memo == "" ? null : memo),
                    ("@USER_ID", StationSession.UserId));

                DialogResult = DialogResult.OK;
            });
        }
    }
}
