using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class OldTrendForm
    {
        private IContainer components = null;
        private ComboBox cboDevice;
        private Button btnLoad;
        private DataGridView grid;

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
            btnLoad = new Button();
            grid = new DataGridView();
            ((ISupportInitialize)grid).BeginInit();
            SuspendLayout();

            cboDevice.Location = new Point(12, 12);
            cboDevice.Name = "cboDevice";
            cboDevice.Size = new Size(160, 23);

            btnLoad.Location = new Point(182, 11);
            btnLoad.Name = "btnLoad";
            btnLoad.Size = new Size(75, 25);
            btnLoad.Text = "조회";
            btnLoad.Click += btnLoad_Click;

            grid.AllowUserToAddRows = false;
            grid.Location = new Point(12, 46);
            grid.Name = "grid";
            grid.ReadOnly = true;
            grid.Size = new Size(760, 420);

            ClientSize = new Size(784, 478);
            Controls.Add(grid);
            Controls.Add(btnLoad);
            Controls.Add(cboDevice);
            Font = new Font("맑은 고딕", 9F);
            Name = "OldTrendForm";
            Text = "추이(구)";
            ((ISupportInitialize)grid).EndInit();
            ResumeLayout(false);
        }
    }
}
