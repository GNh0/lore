using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Controls
{
    public partial class DeviceTile
    {
        private IContainer components = null;
        private Label lblName;
        private Label lblStatus;
        private ListView listValues;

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
            lblName = new Label();
            lblStatus = new Label();
            listValues = new ListView();
            SuspendLayout();

            lblName.AutoSize = true;
            lblName.Font = new Font("맑은 고딕", 9.5F, FontStyle.Bold);
            lblName.Location = new Point(8, 8);
            lblName.Name = "lblName";
            lblName.Text = "";

            lblStatus.AutoSize = true;
            lblStatus.Location = new Point(190, 8);
            lblStatus.Name = "lblStatus";
            lblStatus.Text = "미확인";

            listValues.Columns.Add("채널", 90);
            listValues.Columns.Add("값", 65);
            listValues.Columns.Add("단위", 50);
            listValues.Columns.Add("시각", 65);
            listValues.FullRowSelect = true;
            listValues.Location = new Point(8, 32);
            listValues.Name = "listValues";
            listValues.Size = new Size(280, 120);
            listValues.View = View.Details;

            BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(listValues);
            Controls.Add(lblStatus);
            Controls.Add(lblName);
            Name = "DeviceTile";
            Size = new Size(296, 160);
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
