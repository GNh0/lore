using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;
using Beacon.Station.Controls;

namespace Beacon.Station.Forms
{
    public partial class DeviceTestForm
    {
        private IContainer components = null;
        private ComboBox cboDevice;
        private Button btnRead;
        private DeviceTile tile;
        private TextBox txtResult;
        private NumericUpDown numSetpoint;
        private Button btnWrite;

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
            btnRead = new Button();
            tile = new DeviceTile();
            txtResult = new TextBox();
            numSetpoint = new NumericUpDown();
            btnWrite = new Button();
            ((ISupportInitialize)numSetpoint).BeginInit();
            SuspendLayout();

            cboDevice.DropDownStyle = ComboBoxStyle.DropDownList;
            cboDevice.Location = new Point(12, 14);
            cboDevice.Name = "cboDevice";
            cboDevice.Size = new Size(200, 23);

            btnRead.Location = new Point(222, 12);
            btnRead.Name = "btnRead";
            btnRead.Size = new Size(80, 26);
            btnRead.Text = "읽기";
            btnRead.Click += btnRead_Click;

            tile.Location = new Point(12, 50);
            tile.Name = "tile";
            tile.Size = new Size(296, 160);

            txtResult.Location = new Point(320, 50);
            txtResult.Multiline = true;
            txtResult.Name = "txtResult";
            txtResult.ReadOnly = true;
            txtResult.Size = new Size(260, 160);

            numSetpoint.DecimalPlaces = 1;
            numSetpoint.Location = new Point(12, 226);
            numSetpoint.Maximum = 100;
            numSetpoint.Minimum = -100;
            numSetpoint.Name = "numSetpoint";
            numSetpoint.Size = new Size(100, 23);

            btnWrite.Location = new Point(122, 224);
            btnWrite.Name = "btnWrite";
            btnWrite.Size = new Size(100, 26);
            btnWrite.Text = "설정값 쓰기";
            btnWrite.Click += btnWrite_Click;

            ClientSize = new Size(594, 270);
            Controls.Add(btnWrite);
            Controls.Add(numSetpoint);
            Controls.Add(txtResult);
            Controls.Add(tile);
            Controls.Add(btnRead);
            Controls.Add(cboDevice);
            Name = "DeviceTestForm";
            Text = "장비 통신 시험";
            ((ISupportInitialize)numSetpoint).EndInit();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
