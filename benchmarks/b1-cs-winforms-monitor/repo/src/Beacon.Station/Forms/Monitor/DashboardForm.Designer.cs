using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class DashboardForm
    {
        private IContainer components = null;
        private FlowLayoutPanel flowDevices;
        private Label lblOpenAlarms;
        private DataGridView gridAlarms;
        private Label lblState;
        private Button btnRefresh;
        private Timer tmrRefresh;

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
            components = new Container();
            flowDevices = new FlowLayoutPanel();
            lblOpenAlarms = new Label();
            gridAlarms = new DataGridView();
            lblState = new Label();
            btnRefresh = new Button();
            tmrRefresh = new Timer(components);
            ((ISupportInitialize)gridAlarms).BeginInit();
            SuspendLayout();

            btnRefresh.Location = new Point(12, 8);
            btnRefresh.Name = "btnRefresh";
            btnRefresh.Size = new Size(90, 28);
            btnRefresh.Text = "새로 고침";
            btnRefresh.Click += btnRefresh_Click;

            lblState.AutoSize = true;
            lblState.Location = new Point(114, 15);
            lblState.Name = "lblState";
            lblState.Text = "";

            flowDevices.AutoScroll = true;
            flowDevices.Location = new Point(12, 44);
            flowDevices.Name = "flowDevices";
            flowDevices.Size = new Size(936, 260);

            lblOpenAlarms.AutoSize = true;
            lblOpenAlarms.Location = new Point(12, 314);
            lblOpenAlarms.Name = "lblOpenAlarms";
            lblOpenAlarms.Text = "미확인 경보 0건";

            gridAlarms.AllowUserToAddRows = false;
            gridAlarms.Location = new Point(12, 338);
            gridAlarms.Name = "gridAlarms";
            gridAlarms.ReadOnly = true;
            gridAlarms.SelectionMode = DataGridViewSelectionMode.FullRowSelect;
            gridAlarms.Size = new Size(936, 220);
            gridAlarms.CellDoubleClick += gridAlarms_CellDoubleClick;

            tmrRefresh.Interval = 3000;
            tmrRefresh.Tick += tmrRefresh_Tick;

            ClientSize = new Size(960, 570);
            Controls.Add(gridAlarms);
            Controls.Add(lblOpenAlarms);
            Controls.Add(flowDevices);
            Controls.Add(lblState);
            Controls.Add(btnRefresh);
            Name = "DashboardForm";
            Text = "실시간 현황";
            ((ISupportInitialize)gridAlarms).EndInit();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
