using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class ReportForm
    {
        private IContainer components = null;
        private ComboBox cboType;
        private DateTimePicker dtpFrom;
        private DateTimePicker dtpTo;
        private RadioButton rdoCsv;
        private RadioButton rdoPdf;
        private CheckBox chkCopyShare;
        private Button btnRun;
        private Label lblResult;
        private DataGridView gridJobs;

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
            cboType = new ComboBox();
            dtpFrom = new DateTimePicker();
            dtpTo = new DateTimePicker();
            rdoCsv = new RadioButton();
            rdoPdf = new RadioButton();
            chkCopyShare = new CheckBox();
            btnRun = new Button();
            lblResult = new Label();
            gridJobs = new DataGridView();
            ((ISupportInitialize)gridJobs).BeginInit();
            SuspendLayout();

            cboType.DropDownStyle = ComboBoxStyle.DropDownList;
            cboType.Location = new Point(12, 14);
            cboType.Name = "cboType";
            cboType.Size = new Size(180, 23);

            dtpFrom.Format = DateTimePickerFormat.Short;
            dtpFrom.Location = new Point(202, 14);
            dtpFrom.Name = "dtpFrom";
            dtpFrom.Size = new Size(110, 23);

            dtpTo.Format = DateTimePickerFormat.Short;
            dtpTo.Location = new Point(322, 14);
            dtpTo.Name = "dtpTo";
            dtpTo.Size = new Size(110, 23);

            rdoCsv.AutoSize = true;
            rdoCsv.Checked = true;
            rdoCsv.Location = new Point(442, 16);
            rdoCsv.Name = "rdoCsv";
            rdoCsv.Text = "CSV";

            rdoPdf.AutoSize = true;
            rdoPdf.Location = new Point(500, 16);
            rdoPdf.Name = "rdoPdf";
            rdoPdf.Text = "PDF";

            chkCopyShare.AutoSize = true;
            chkCopyShare.Checked = true;
            chkCopyShare.CheckState = CheckState.Checked;
            chkCopyShare.Location = new Point(560, 16);
            chkCopyShare.Name = "chkCopyShare";
            chkCopyShare.Text = "공유 폴더에 복사";

            btnRun.Location = new Point(700, 12);
            btnRun.Name = "btnRun";
            btnRun.Size = new Size(110, 28);
            btnRun.Text = "보고서 만들기";
            btnRun.Click += btnRun_Click;

            lblResult.AutoSize = true;
            lblResult.Location = new Point(12, 48);
            lblResult.Name = "lblResult";
            lblResult.Text = "";

            gridJobs.AllowUserToAddRows = false;
            gridJobs.Location = new Point(12, 74);
            gridJobs.Name = "gridJobs";
            gridJobs.ReadOnly = true;
            gridJobs.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
            gridJobs.Size = new Size(800, 380);

            ClientSize = new Size(826, 468);
            Controls.Add(gridJobs);
            Controls.Add(lblResult);
            Controls.Add(btnRun);
            Controls.Add(chkCopyShare);
            Controls.Add(rdoPdf);
            Controls.Add(rdoCsv);
            Controls.Add(dtpTo);
            Controls.Add(dtpFrom);
            Controls.Add(cboType);
            Name = "ReportForm";
            Text = "보고서 출력";
            ((ISupportInitialize)gridJobs).EndInit();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
