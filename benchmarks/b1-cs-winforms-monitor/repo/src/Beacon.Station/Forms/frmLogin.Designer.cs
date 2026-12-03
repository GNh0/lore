using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class frmLogin
    {
        private IContainer components = null;
        private TextBox txtUserId;
        private TextBox txtPassword;
        private Button btnLogin;
        private Button btnCancel;
        private Label lblVersion;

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
            txtPassword = new TextBox();
            btnLogin = new Button();
            btnCancel = new Button();
            lblVersion = new Label();
            SuspendLayout();

            txtUserId.Location = new Point(100, 24);
            txtUserId.MaxLength = 20;
            txtUserId.Name = "txtUserId";
            txtUserId.Size = new Size(180, 23);

            txtPassword.Location = new Point(100, 58);
            txtPassword.Name = "txtPassword";
            txtPassword.PasswordChar = '*';
            txtPassword.Size = new Size(180, 23);

            btnLogin.Location = new Point(100, 96);
            btnLogin.Name = "btnLogin";
            btnLogin.Size = new Size(85, 28);
            btnLogin.Text = "로그인";
            btnLogin.Click += btnLogin_Click;

            btnCancel.DialogResult = DialogResult.Cancel;
            btnCancel.Location = new Point(195, 96);
            btnCancel.Name = "btnCancel";
            btnCancel.Size = new Size(85, 28);
            btnCancel.Text = "취소";

            lblVersion.AutoSize = true;
            lblVersion.Location = new Point(12, 134);
            lblVersion.Name = "lblVersion";
            lblVersion.Text = "";

            AcceptButton = btnLogin;
            CancelButton = btnCancel;
            ClientSize = new Size(310, 160);
            Controls.Add(lblVersion);
            Controls.Add(btnCancel);
            Controls.Add(btnLogin);
            Controls.Add(txtPassword);
            Controls.Add(txtUserId);
            Font = new Font("맑은 고딕", 9F);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            Name = "frmLogin";
            StartPosition = FormStartPosition.CenterScreen;
            Text = "Beacon Station 로그인";
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
