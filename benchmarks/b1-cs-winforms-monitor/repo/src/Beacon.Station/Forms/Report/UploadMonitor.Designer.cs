using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class UploadStatusForm
    {
        private IContainer components = null;
        private DateTimePicker dtpFrom;
        private DateTimePicker dtpTo;
        private ComboBox cboStatus;
        private ToolStripButton btnResend;
        private ToolStripButton btnSendNow;
        private ToolStripButton btnPing;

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
            dtpFrom = new DateTimePicker();
            dtpTo = new DateTimePicker();
            cboStatus = new ComboBox();
            btnResend = new ToolStripButton();
            btnSendNow = new ToolStripButton();
            btnPing = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            dtpFrom.Format = DateTimePickerFormat.Short;
            dtpFrom.Location = new Point(12, 12);
            dtpFrom.Name = "dtpFrom";
            dtpFrom.Size = new Size(110, 23);

            dtpTo.Format = DateTimePickerFormat.Short;
            dtpTo.Location = new Point(132, 12);
            dtpTo.Name = "dtpTo";
            dtpTo.Size = new Size(110, 23);

            cboStatus.DropDownStyle = ComboBoxStyle.DropDownList;
            cboStatus.Location = new Point(252, 12);
            cboStatus.Name = "cboStatus";
            cboStatus.Size = new Size(120, 23);

            pnlFilter.Controls.Add(cboStatus);
            pnlFilter.Controls.Add(dtpTo);
            pnlFilter.Controls.Add(dtpFrom);

            btnResend.Name = "btnResend";
            btnResend.Text = "재전송 대기";
            btnResend.Click += btnResend_Click;

            btnSendNow.Name = "btnSendNow";
            btnSendNow.Text = "지금 전송";
            btnSendNow.Click += btnSendNow_Click;

            btnPing.Name = "btnPing";
            btnPing.Text = "연결 확인";
            btnPing.Click += btnPing_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnResend, btnSendNow, btnPing });

            Name = "UploadStatusForm";
            Text = "전송 현황";

            pnlFilter.ResumeLayout(false);
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
