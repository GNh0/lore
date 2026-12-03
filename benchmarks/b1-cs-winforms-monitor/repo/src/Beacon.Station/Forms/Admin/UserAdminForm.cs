using System;
using System.Data;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class UserAdminForm : BaseListForm
    {
        private const string DefaultPassword = "beacon1!";

        public UserAdminForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "A";

        protected override void InitFilters()
        {
            LoadCodes(cboRole, "USER_ROLE", false);
        }

        protected override DataTable LoadData()
        {
            return Db.Query("SELECT USER_ID, USER_NM, ROLE, EMAIL, USE_YN, LAST_LOGIN_AT FROM TB_USER ORDER BY USER_ID");
        }

        protected override void ExportGrid()
        {
            throw new BeaconException("사용자 목록은 내보낼 수 없습니다.");
        }

        private void grid_SelectionChanged(object sender, EventArgs e)
        {
            if (grid.CurrentRow == null) return;
            txtUserId.Text = Convert.ToString(grid.CurrentRow.Cells["USER_ID"].Value);
            txtUserNm.Text = Convert.ToString(grid.CurrentRow.Cells["USER_NM"].Value);
            cboRole.SelectedValue = Convert.ToString(grid.CurrentRow.Cells["ROLE"].Value);
            object email = grid.CurrentRow.Cells["EMAIL"].Value;
            txtEmail.Text = email == null || email == DBNull.Value ? "" : Convert.ToString(email);
            chkUse.Checked = Convert.ToString(grid.CurrentRow.Cells["USE_YN"].Value) == "Y";
        }

        private void btnNew_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                txtUserId.Clear();
                txtUserNm.Clear();
                if (cboRole.Items.Count > 0) cboRole.SelectedIndex = 0;
                txtEmail.Clear();
                chkUse.Checked = true;
                txtUserId.Focus();
            });
        }

        private void btnSave_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                string id = txtUserId.Text.Trim();
                string name = txtUserNm.Text.Trim();
                string role = Convert.ToString(cboRole.SelectedValue);
                string email = txtEmail.Text.Trim();

                if (id == "")
                {
                    throw new BeaconException("사용자 ID를 입력하세요.");
                }
                if (name == "")
                {
                    throw new BeaconException("이름을 입력하세요.");
                }
                if (email != "" && !email.Contains("@"))
                {
                    throw new BeaconException("메일 주소 형식이 올바르지 않습니다.");
                }

                bool exists = Convert.ToInt32(Db.Scalar("SELECT COUNT(*) FROM TB_USER WHERE USER_ID = @USER_ID", ("@USER_ID", id))) > 0;
                if (exists && (role != "A" || !chkUse.Checked))
                {
                    int otherAdmins = Convert.ToInt32(Db.Scalar(
                        "SELECT COUNT(*) FROM TB_USER WHERE ROLE = 'A' AND USE_YN = 'Y' AND USER_ID <> @USER_ID",
                        ("@USER_ID", id)));
                    if (otherAdmins == 0)
                    {
                        throw new BeaconException("관리자는 한 명 이상 있어야 합니다.");
                    }
                }

                if (!ConfirmSave()) return;

                object emailVal = email == "" ? null : email;
                string useYn = chkUse.Checked ? "Y" : "N";

                if (exists)
                {
                    Db.Exec(
                        "UPDATE TB_USER SET USER_NM = @USER_NM, ROLE = @ROLE, EMAIL = @EMAIL, USE_YN = @USE_YN, UPD_DT = GETDATE(), UPD_USER = @UPD_USER WHERE USER_ID = @USER_ID",
                        ("@USER_NM", name),
                        ("@ROLE", role),
                        ("@EMAIL", emailVal),
                        ("@USE_YN", useYn),
                        ("@UPD_USER", StationSession.UserId),
                        ("@USER_ID", id));
                }
                else
                {
                    Db.Exec(
                        "INSERT INTO TB_USER (USER_ID, USER_NM, PWD_HASH, ROLE, EMAIL, USE_YN, REG_DT, REG_USER) VALUES (@USER_ID, @USER_NM, @PWD_HASH, @ROLE, @EMAIL, @USE_YN, GETDATE(), @REG_USER)",
                        ("@USER_ID", id),
                        ("@USER_NM", name),
                        ("@PWD_HASH", StationSession.HashPassword(DefaultPassword)),
                        ("@ROLE", role),
                        ("@EMAIL", emailVal),
                        ("@USE_YN", useYn),
                        ("@REG_USER", StationSession.UserId));
                }

                EventLogWriter.Write("I", "UserAdmin", (exists ? "사용자 수정: " : "사용자 등록: ") + id);
                Search();
            });
        }

        private void btnResetPw_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("사용자를 선택하세요.");
                }
                if (!Ask("비밀번호를 초기화하시겠습니까?")) return;

                string id = Convert.ToString(grid.CurrentRow.Cells["USER_ID"].Value);
                Db.Exec(
                    "UPDATE TB_USER SET PWD_HASH = @PWD_HASH, UPD_DT = GETDATE(), UPD_USER = @UPD_USER WHERE USER_ID = @USER_ID",
                    ("@PWD_HASH", StationSession.HashPassword(DefaultPassword)),
                    ("@UPD_USER", StationSession.UserId),
                    ("@USER_ID", id));
                Info("초기 비밀번호로 변경했습니다.");
            });
        }

        private void btnDelete_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("사용자를 선택하세요.");
                }
                string id = Convert.ToString(grid.CurrentRow.Cells["USER_ID"].Value);
                if (id == StationSession.UserId)
                {
                    throw new BeaconException("현재 로그인한 사용자는 삭제할 수 없습니다.");
                }
                if (!Ask("사용자 '" + id + "'을(를) 삭제하시겠습니까?")) return;

                Db.Exec("DELETE FROM TB_USER WHERE USER_ID = @USER_ID", ("@USER_ID", id));
                EventLogWriter.Write("W", "UserAdmin", "사용자 삭제: " + id);
                Search();
            });
        }
    }
}
