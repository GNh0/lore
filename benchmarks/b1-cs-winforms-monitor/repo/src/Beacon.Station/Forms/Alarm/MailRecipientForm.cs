using System;
using System.Data;
using System.Net.Mail;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Core.Mail;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class MailRecipientForm : BaseListForm
    {
        public MailRecipientForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "A";
        protected override string ExportName => "mail_rcpt";

        protected override void InitFilters()
        {
            LoadCodes(cboAlarmType, "ALM_TYPE", false);
        }

        protected override DataTable LoadData()
        {
            return Db.Query(
                "SELECT R.RCPT_ID, R.ALARM_TYPE, C.CODE_NM AS ALARM_TYPE_NM, R.EMAIL, R.USE_YN, R.REG_DT FROM TB_MAIL_RCPT R LEFT JOIN TB_CODE C ON C.CODE_GRP = 'ALM_TYPE' AND C.CODE = R.ALARM_TYPE ORDER BY R.ALARM_TYPE, R.EMAIL");
        }

        private void btnAdd_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                string alarmType = Convert.ToString(cboAlarmType.SelectedValue);
                string email = txtEmail.Text.Trim();
                if (email == "")
                {
                    throw new BeaconException("메일 주소를 입력하세요.");
                }
                if (!email.Contains("@"))
                {
                    throw new BeaconException("메일 주소 형식이 올바르지 않습니다.");
                }

                int dup = Convert.ToInt32(Db.Scalar(
                    "SELECT COUNT(*) FROM TB_MAIL_RCPT WHERE ALARM_TYPE = @ALARM_TYPE AND EMAIL = @EMAIL",
                    ("@ALARM_TYPE", alarmType),
                    ("@EMAIL", email)));
                if (dup > 0)
                {
                    throw new BeaconException("이미 등록된 수신자입니다.");
                }

                Db.Exec(
                    "INSERT INTO TB_MAIL_RCPT (ALARM_TYPE, EMAIL, USE_YN, REG_DT, REG_USER) VALUES (@ALARM_TYPE, @EMAIL, 'Y', GETDATE(), @REG_USER)",
                    ("@ALARM_TYPE", alarmType),
                    ("@EMAIL", email),
                    ("@REG_USER", StationSession.UserId));

                txtEmail.Clear();
                Search();
            });
        }

        private void btnDelete_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("수신자를 선택하세요.");
                }
                if (!Ask("선택한 수신자를 삭제하시겠습니까?")) return;

                int rcptId = Convert.ToInt32(grid.CurrentRow.Cells["RCPT_ID"].Value);
                Db.Exec("DELETE FROM TB_MAIL_RCPT WHERE RCPT_ID = @RCPT_ID", ("@RCPT_ID", rcptId));
                Search();
            });
        }

        private void btnTestMail_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("수신자를 선택하세요.");
                }
                string email = Convert.ToString(grid.CurrentRow.Cells["EMAIL"].Value);
                try
                {
                    SmsNotifier.Send("[Beacon] 시험 메일", "경보 메일 수신 시험입니다.", new[] { email });
                    Info("시험 메일을 보냈습니다.");
                }
                catch (SmtpException ex)
                {
                    MessageBox.Show("메일 발송 실패: " + ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            });
        }
    }
}
