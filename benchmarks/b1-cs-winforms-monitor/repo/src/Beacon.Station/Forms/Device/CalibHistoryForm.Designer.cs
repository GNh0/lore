using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class CalibHistoryForm
    {
        private IContainer components = null;
        private ComboBox cboDevice;
        private DateTimePicker dtpFrom;
        private DateTimePicker dtpTo;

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
            pnlFilter.SuspendLayout();
            SuspendLayout();

            cboDevice.DropDownStyle = ComboBoxStyle.DropDownList;
            cboDevice.Location = new Point(12, 12);
            cboDevice.Name = "cboDevice";
            cboDevice.Size = new Size(160, 23);

            dtpFrom.Format = DateTimePickerFormat.Short;
            dtpFrom.Location = new Point(182, 12);
            dtpFrom.Name = "dtpFrom";
            dtpFrom.Size = new Size(110, 23);

            dtpTo.Format = DateTimePickerFormat.Short;
            dtpTo.Location = new Point(302, 12);
            dtpTo.Name = "dtpTo";
            dtpTo.Size = new Size(110, 23);

            pnlFilter.Controls.Add(dtpTo);
            pnlFilter.Controls.Add(dtpFrom);
            pnlFilter.Controls.Add(cboDevice);

            Name = "CalibHistoryForm";
            Text = "교정 이력";

            pnlFilter.ResumeLayout(false);
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
