using System;
using System.Data;
using System.Reflection;
using System.Windows.Forms;
using Beacon.Core.Data;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class frmLogin : Form
    {
        private int _failCount;

        public frmLogin()
        {
            InitializeComponent();
            lblVersion.Text = "v" + Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        }

        private void btnLogin_Click(object sender, EventArgs e)
        {
            string id = txtUserId.Text.Trim();
            string pw = txtPassword.Text;

            if (id == "")
            {
                MessageBox.Show("사용자 ID를 입력하세요.", "로그인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                txtUserId.Focus();
                return;
            }
            if (pw == "")
            {
                MessageBox.Show("비밀번호를 입력하세요.", "로그인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            DataTable dt = Db.Query(
                "SELECT USER_ID, USER_NM, PWD_HASH, ROLE, USE_YN FROM TB_USER WHERE USER_ID = @USER_ID",
                ("@USER_ID", id));

            // 3회 실패 시 종료
            if (dt.Rows.Count == 0 || StationSession.HashPassword(pw) != Convert.ToString(dt.Rows[0]["PWD_HASH"]))
            {
                _failCount++;
                if (_failCount >= 5)
                {
                    MessageBox.Show("5회 이상 실패하여 프로그램을 종료합니다.", "로그인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    DialogResult = DialogResult.Cancel;
                    return;
                }
                MessageBox.Show("ID 또는 비밀번호가 올바르지 않습니다. (" + _failCount + "/5)", "로그인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            DataRow row = dt.Rows[0];
            if (Convert.ToString(row["USE_YN"]) != "Y")
            {
                MessageBox.Show("사용이 중지된 계정입니다.", "로그인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            Db.Exec("UPDATE TB_USER SET LAST_LOGIN_AT = GETDATE() WHERE USER_ID = @USER_ID", ("@USER_ID", id));
            StationSession.Set(id, Convert.ToString(row["USER_NM"]), Convert.ToString(row["ROLE"]));
            EventLogWriter.Write("I", "login", id + " 로그인");
            DialogResult = DialogResult.OK;
        }
    }
}
