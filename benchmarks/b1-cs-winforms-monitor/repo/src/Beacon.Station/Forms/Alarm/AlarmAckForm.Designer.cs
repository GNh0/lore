using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class AlarmAckForm
    {
        private IContainer components = null;
        private Label lblAlarmNo;
        private Label lblDevice;
        private Label lblType;
        private Label lblValue;
        private Label lblOccurAt;
        private RadioButton rdoAck;
        private RadioButton rdoFalse;
        private TextBox txtMemo;
        private Button btnSave;
        private Button btnCancel;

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
            lblAlarmNo = new Label();
            lblDevice = new Label();
            lblType = new Label();
            lblValue = new Label();
            lblOccurAt = new Label();
            rdoAck = new RadioButton();
            rdoFalse = new RadioButton();
            txtMemo = new TextBox();
            btnSave = new Button();
            btnCancel = new Button();
            SuspendLayout();

            lblAlarmNo.AutoSize = true;
            lblAlarmNo.Location = new Point(16, 16);
            lblAlarmNo.Name = "lblAlarmNo";

            lblDevice.AutoSize = true;
            lblDevice.Location = new Point(16, 40);
            lblDevice.Name = "lblDevice";

            lblType.AutoSize = true;
            lblType.Location = new Point(16, 64);
            lblType.Name = "lblType";

            lblValue.AutoSize = true;
            lblValue.Location = new Point(16, 88);
            lblValue.Name = "lblValue";

            lblOccurAt.AutoSize = true;
            lblOccurAt.Location = new Point(16, 112);
            lblOccurAt.Name = "lblOccurAt";

            rdoAck.AutoSize = true;
            rdoAck.Checked = true;
            rdoAck.Location = new Point(16, 144);
            rdoAck.Name = "rdoAck";
            rdoAck.Text = "확인";

            rdoFalse.AutoSize = true;
            rdoFalse.Location = new Point(110, 144);
            rdoFalse.Name = "rdoFalse";
            rdoFalse.Text = "오경보 종료";

            txtMemo.Location = new Point(16, 174);
            txtMemo.Multiline = true;
            txtMemo.Name = "txtMemo";
            txtMemo.Size = new Size(340, 80);

            btnSave.Location = new Point(190, 266);
            btnSave.Name = "btnSave";
            btnSave.Size = new Size(80, 28);
            btnSave.Text = "저장";
            btnSave.Click += btnSave_Click;

            btnCancel.DialogResult = DialogResult.Cancel;
            btnCancel.Location = new Point(276, 266);
            btnCancel.Name = "btnCancel";
            btnCancel.Size = new Size(80, 28);
            btnCancel.Text = "취소";

            ClientSize = new Size(376, 310);
            Controls.Add(btnCancel);
            Controls.Add(btnSave);
            Controls.Add(txtMemo);
            Controls.Add(rdoFalse);
            Controls.Add(rdoAck);
            Controls.Add(lblOccurAt);
            Controls.Add(lblValue);
            Controls.Add(lblType);
            Controls.Add(lblDevice);
            Controls.Add(lblAlarmNo);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            Name = "AlarmAckForm";
            Text = "경보 확인";
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
