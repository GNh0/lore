using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class MeasureBrowseForm
    {
        private IContainer components = null;
        private ComboBox cboDevice;
        private DateTimePicker dtpFrom;
        private DateTimePicker dtpTo;
        private ComboBox cboSend;
        private ComboBox cboSort;
        private Label lblInfo;
        private ToolStripButton btnExclude;
        private ToolStripButton btnInclude;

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
            cboDevice = new ComboBox();
            dtpFrom = new DateTimePicker();
            dtpTo = new DateTimePicker();
            cboSend = new ComboBox();
            cboSort = new ComboBox();
            lblInfo = new Label();
            btnExclude = new ToolStripButton();
            btnInclude = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            cboDevice.DropDownStyle = ComboBoxStyle.DropDownList;
            cboDevice.Location = new Point(12, 12);
            cboDevice.Name = "cboDevice";
            cboDevice.Size = new Size(140, 23);

            dtpFrom.Format = DateTimePickerFormat.Short;
            dtpFrom.Location = new Point(162, 12);
            dtpFrom.Name = "dtpFrom";
            dtpFrom.Size = new Size(110, 23);

            dtpTo.Format = DateTimePickerFormat.Short;
            dtpTo.Location = new Point(282, 12);
            dtpTo.Name = "dtpTo";
            dtpTo.Size = new Size(110, 23);

            cboSend.DropDownStyle = ComboBoxStyle.DropDownList;
            cboSend.Location = new Point(402, 12);
            cboSend.Name = "cboSend";
            cboSend.Size = new Size(90, 23);

            cboSort.DropDownStyle = ComboBoxStyle.DropDownList;
            cboSort.Location = new Point(502, 12);
            cboSort.Name = "cboSort";
            cboSort.Size = new Size(120, 23);

            lblInfo.AutoSize = true;
            lblInfo.Location = new Point(632, 16);
            lblInfo.Name = "lblInfo";
            lblInfo.Text = "";

            pnlFilter.Controls.Add(lblInfo);
            pnlFilter.Controls.Add(cboSort);
            pnlFilter.Controls.Add(cboSend);
            pnlFilter.Controls.Add(dtpTo);
            pnlFilter.Controls.Add(dtpFrom);
            pnlFilter.Controls.Add(cboDevice);

            btnExclude.Name = "btnExclude";
            btnExclude.Text = "제외";
            btnExclude.Click += btnExclude_Click;

            btnInclude.Name = "btnInclude";
            btnInclude.Text = "제외 해제";
            btnInclude.Click += btnInclude_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnExclude, btnInclude });

            Name = "MeasureBrowseForm";
            Text = "측정값 조회";

            pnlFilter.ResumeLayout(false);
            pnlFilter.PerformLayout();
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
