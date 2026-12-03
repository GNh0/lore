using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class AlarmListForm
    {
        private IContainer components = null;
        private ComboBox cboStatus;
        private DateTimePicker dtpFrom;
        private DateTimePicker dtpTo;
        private ComboBox cboDevice;
        private ToolStripButton btnAck;
        private ToolStripButton btnBulkAck;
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
            cboStatus = new ComboBox();
            dtpFrom = new DateTimePicker();
            dtpTo = new DateTimePicker();
            cboDevice = new ComboBox();
            btnAck = new ToolStripButton();
            btnBulkAck = new ToolStripButton();
            btnDelete = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            cboStatus.DropDownStyle = ComboBoxStyle.DropDownList;
            cboStatus.Location = new Point(12, 12);
            cboStatus.Name = "cboStatus";
            cboStatus.Size = new Size(100, 23);

            dtpFrom.Format = DateTimePickerFormat.Short;
            dtpFrom.Location = new Point(122, 12);
            dtpFrom.Name = "dtpFrom";
            dtpFrom.Size = new Size(110, 23);

            dtpTo.Format = DateTimePickerFormat.Short;
            dtpTo.Location = new Point(242, 12);
            dtpTo.Name = "dtpTo";
            dtpTo.Size = new Size(110, 23);

            cboDevice.DropDownStyle = ComboBoxStyle.DropDownList;
            cboDevice.Location = new Point(362, 12);
            cboDevice.Name = "cboDevice";
            cboDevice.Size = new Size(150, 23);

            pnlFilter.Controls.Add(cboDevice);
            pnlFilter.Controls.Add(dtpTo);
            pnlFilter.Controls.Add(dtpFrom);
            pnlFilter.Controls.Add(cboStatus);

            btnAck.Name = "btnAck";
            btnAck.Text = "확인 처리";
            btnAck.Click += btnAck_Click;

            btnBulkAck.Name = "btnBulkAck";
            btnBulkAck.Text = "일괄 확인";
            btnBulkAck.Click += btnBulkAck_Click;

            btnDelete.Name = "btnDelete";
            btnDelete.Text = "삭제";
            btnDelete.Click += btnDelete_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnAck, btnBulkAck, btnDelete });
            grid.CellDoubleClick += grid_CellDoubleClick;

            Name = "AlarmListForm";
            Text = "경보 목록";

            pnlFilter.ResumeLayout(false);
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
