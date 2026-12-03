using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class MailRecipientForm
    {
        private IContainer components = null;
        private ComboBox cboAlarmType;
        private TextBox txtEmail;
        private ToolStripButton btnAdd;
        private ToolStripButton btnDelete;
        private ToolStripButton btnTestMail;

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
            cboAlarmType = new ComboBox();
            txtEmail = new TextBox();
            btnAdd = new ToolStripButton();
            btnDelete = new ToolStripButton();
            btnTestMail = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            cboAlarmType.DropDownStyle = ComboBoxStyle.DropDownList;
            cboAlarmType.Location = new Point(12, 12);
            cboAlarmType.Name = "cboAlarmType";
            cboAlarmType.Size = new Size(120, 23);

            txtEmail.Location = new Point(142, 12);
            txtEmail.MaxLength = 100;
            txtEmail.Name = "txtEmail";
            txtEmail.Size = new Size(240, 23);

            pnlFilter.Controls.Add(txtEmail);
            pnlFilter.Controls.Add(cboAlarmType);

            btnAdd.Name = "btnAdd";
            btnAdd.Text = "추가";
            btnAdd.Click += btnAdd_Click;

            btnDelete.Name = "btnDelete";
            btnDelete.Text = "삭제";
            btnDelete.Click += btnDelete_Click;

            btnTestMail.Name = "btnTestMail";
            btnTestMail.Text = "시험 메일";
            btnTestMail.Click += btnTestMail_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnAdd, btnDelete, btnTestMail });

            Name = "MailRecipientForm";
            Text = "경보 수신자";

            pnlFilter.ResumeLayout(false);
            pnlFilter.PerformLayout();
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
