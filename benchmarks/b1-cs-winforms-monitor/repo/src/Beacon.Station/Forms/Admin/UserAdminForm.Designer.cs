using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class UserAdminForm
    {
        private IContainer components = null;
        private TextBox txtUserId;
        private TextBox txtUserNm;
        private ComboBox cboRole;
        private TextBox txtEmail;
        private CheckBox chkUse;
        private ToolStripButton btnNew;
        private ToolStripButton btnSave;
        private ToolStripButton btnResetPw;
        private ToolStripButton btnDelete;

        protected override void Dispose(bool disposing)
        {
            if (disposing && (components != null))
            {
                components.Dispose();
            }
            base.Dispose(disposing);
        }

        private void InitializeComponent()
        {
            txtUserId = new TextBox();
            txtUserNm = new TextBox();
            cboRole = new ComboBox();
            txtEmail = new TextBox();
            chkUse = new CheckBox();
            btnNew = new ToolStripButton();
            btnSave = new ToolStripButton();
            btnResetPw = new ToolStripButton();
            btnDelete = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            txtUserId.Location = new Point(12, 12);
            txtUserId.MaxLength = 20;
            txtUserId.Name = "txtUserId";
            txtUserId.Size = new Size(110, 23);

            txtUserNm.Location = new Point(132, 12);
            txtUserNm.MaxLength = 50;
            txtUserNm.Name = "txtUserNm";
            txtUserNm.Size = new Size(120, 23);

            cboRole.DropDownStyle = ComboBoxStyle.DropDownList;
            cboRole.Location = new Point(262, 12);
            cboRole.Name = "cboRole";
            cboRole.Size = new Size(100, 23);

            txtEmail.Location = new Point(372, 12);
            txtEmail.MaxLength = 100;
            txtEmail.Name = "txtEmail";
            txtEmail.Size = new Size(200, 23);

            chkUse.AutoSize = true;
            chkUse.Checked = true;
            chkUse.CheckState = CheckState.Checked;
            chkUse.Location = new Point(584, 15);
            chkUse.Name = "chkUse";
            chkUse.Text = "사용";

            pnlFilter.Controls.Add(chkUse);
            pnlFilter.Controls.Add(txtEmail);
            pnlFilter.Controls.Add(cboRole);
            pnlFilter.Controls.Add(txtUserNm);
            pnlFilter.Controls.Add(txtUserId);

            btnNew.Name = "btnNew";
            btnNew.Text = "신규";
            btnNew.Click += btnNew_Click;

            btnSave.Name = "btnSave";
            btnSave.Text = "저장";
            btnSave.Click += btnSave_Click;

            btnResetPw.Name = "btnResetPw";
            btnResetPw.Text = "비밀번호 초기화";
            btnResetPw.Click += btnResetPw_Click;

            btnDelete.Name = "btnDelete";
            btnDelete.Text = "삭제";
            btnDelete.Click += btnDelete_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnNew, btnSave, btnResetPw, btnDelete });
            grid.SelectionChanged += grid_SelectionChanged;

            Name = "UserAdminForm";
            Text = "사용자 관리";

            pnlFilter.ResumeLayout(false);
            pnlFilter.PerformLayout();
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
