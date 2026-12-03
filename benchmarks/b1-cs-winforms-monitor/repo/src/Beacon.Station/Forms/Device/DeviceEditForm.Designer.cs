using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class DeviceEditForm
    {
        private IContainer components = null;
        private TabControl tabMain;
        private TabPage tabBasic;
        private TabPage tabChannel;
        private TextBox txtDeviceId;
        private TextBox txtDeviceNm;
        private ComboBox cboDeviceType;
        private ComboBox cboDriver;
        private NumericUpDown numUnitNo;
        private NumericUpDown numPollSec;
        private CheckBox chkUse;
        private DataGridView gridChannel;
        private DataGridViewTextBoxColumn colChNo;
        private DataGridViewTextBoxColumn colChNm;
        private DataGridViewTextBoxColumn colUnit;
        private DataGridViewTextBoxColumn colLo;
        private DataGridViewTextBoxColumn colHi;
        private DataGridViewCheckBoxColumn colUse;
        private Button btnAddCh;
        private Button btnRemoveCh;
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
            tabMain = new TabControl();
            tabBasic = new TabPage();
            tabChannel = new TabPage();
            txtDeviceId = new TextBox();
            txtDeviceNm = new TextBox();
            cboDeviceType = new ComboBox();
            cboDriver = new ComboBox();
            numUnitNo = new NumericUpDown();
            numPollSec = new NumericUpDown();
            chkUse = new CheckBox();
            gridChannel = new DataGridView();
            colChNo = new DataGridViewTextBoxColumn();
            colChNm = new DataGridViewTextBoxColumn();
            colUnit = new DataGridViewTextBoxColumn();
            colLo = new DataGridViewTextBoxColumn();
            colHi = new DataGridViewTextBoxColumn();
            colUse = new DataGridViewCheckBoxColumn();
            btnAddCh = new Button();
            btnRemoveCh = new Button();
            btnSave = new Button();
            btnCancel = new Button();
            tabMain.SuspendLayout();
            tabBasic.SuspendLayout();
            tabChannel.SuspendLayout();
            ((ISupportInitialize)numUnitNo).BeginInit();
            ((ISupportInitialize)numPollSec).BeginInit();
            ((ISupportInitialize)gridChannel).BeginInit();
            SuspendLayout();

            tabMain.Controls.Add(tabBasic);
            tabMain.Controls.Add(tabChannel);
            tabMain.Location = new Point(12, 12);
            tabMain.Name = "tabMain";
            tabMain.Size = new Size(560, 340);

            tabBasic.Controls.Add(chkUse);
            tabBasic.Controls.Add(numPollSec);
            tabBasic.Controls.Add(numUnitNo);
            tabBasic.Controls.Add(cboDriver);
            tabBasic.Controls.Add(cboDeviceType);
            tabBasic.Controls.Add(txtDeviceNm);
            tabBasic.Controls.Add(txtDeviceId);
            tabBasic.Name = "tabBasic";
            tabBasic.Text = "기본 정보";

            txtDeviceId.CharacterCasing = CharacterCasing.Upper;
            txtDeviceId.Location = new Point(120, 20);
            txtDeviceId.MaxLength = 10;
            txtDeviceId.Name = "txtDeviceId";
            txtDeviceId.Size = new Size(160, 23);

            txtDeviceNm.Location = new Point(120, 54);
            txtDeviceNm.MaxLength = 50;
            txtDeviceNm.Name = "txtDeviceNm";
            txtDeviceNm.Size = new Size(260, 23);

            cboDeviceType.DropDownStyle = ComboBoxStyle.DropDownList;
            cboDeviceType.Location = new Point(120, 88);
            cboDeviceType.Name = "cboDeviceType";
            cboDeviceType.Size = new Size(160, 23);

            cboDriver.DropDownStyle = ComboBoxStyle.DropDown;
            cboDriver.Items.AddRange(new object[]
            {
                "Beacon.Devices.ChillerLinkDriver, Beacon.Devices",
                "Beacon.Devices.GasPanelDriver, Beacon.Devices"
            });
            cboDriver.Location = new Point(120, 122);
            cboDriver.Name = "cboDriver";
            cboDriver.Size = new Size(380, 23);

            numUnitNo.Location = new Point(120, 156);
            numUnitNo.Maximum = 247;
            numUnitNo.Minimum = 1;
            numUnitNo.Name = "numUnitNo";
            numUnitNo.Size = new Size(100, 23);
            numUnitNo.Value = 1;

            numPollSec.Location = new Point(120, 190);
            numPollSec.Maximum = 9999;
            numPollSec.Minimum = 1;
            numPollSec.Name = "numPollSec";
            numPollSec.Size = new Size(100, 23);
            numPollSec.Value = 10;

            chkUse.AutoSize = true;
            chkUse.Checked = true;
            chkUse.CheckState = CheckState.Checked;
            chkUse.Location = new Point(120, 224);
            chkUse.Name = "chkUse";
            chkUse.Text = "사용";

            tabChannel.Controls.Add(btnRemoveCh);
            tabChannel.Controls.Add(btnAddCh);
            tabChannel.Controls.Add(gridChannel);
            tabChannel.Name = "tabChannel";
            tabChannel.Text = "채널";

            colChNo.DataPropertyName = "CH_NO";
            colChNo.HeaderText = "채널";
            colChNo.Name = "colChNo";
            colChNo.Width = 55;

            colChNm.DataPropertyName = "CH_NM";
            colChNm.HeaderText = "채널명";
            colChNm.Name = "colChNm";
            colChNm.Width = 140;

            colUnit.DataPropertyName = "UNIT";
            colUnit.HeaderText = "단위";
            colUnit.Name = "colUnit";
            colUnit.Width = 65;

            colLo.DataPropertyName = "LO_LIMIT";
            colLo.HeaderText = "하한";
            colLo.Name = "colLo";
            colLo.Width = 80;

            colHi.DataPropertyName = "HI_LIMIT";
            colHi.HeaderText = "상한";
            colHi.Name = "colHi";
            colHi.Width = 80;

            colUse.DataPropertyName = "USE_YN";
            colUse.HeaderText = "사용";
            colUse.Name = "colUse";
            colUse.Width = 50;

            gridChannel.AllowUserToAddRows = false;
            gridChannel.Columns.AddRange(new DataGridViewColumn[] { colChNo, colChNm, colUnit, colLo, colHi, colUse });
            gridChannel.Location = new Point(10, 42);
            gridChannel.Name = "gridChannel";
            gridChannel.Size = new Size(530, 256);

            btnAddCh.Location = new Point(10, 8);
            btnAddCh.Name = "btnAddCh";
            btnAddCh.Size = new Size(90, 26);
            btnAddCh.Text = "채널 추가";
            btnAddCh.Click += btnAddCh_Click;

            btnRemoveCh.Location = new Point(106, 8);
            btnRemoveCh.Name = "btnRemoveCh";
            btnRemoveCh.Size = new Size(90, 26);
            btnRemoveCh.Text = "채널 제거";
            btnRemoveCh.Click += btnRemoveCh_Click;

            btnSave.Location = new Point(402, 362);
            btnSave.Name = "btnSave";
            btnSave.Size = new Size(80, 28);
            btnSave.Text = "저장";
            btnSave.Click += btnSave_Click;

            btnCancel.DialogResult = DialogResult.Cancel;
            btnCancel.Location = new Point(492, 362);
            btnCancel.Name = "btnCancel";
            btnCancel.Size = new Size(80, 28);
            btnCancel.Text = "취소";

            ClientSize = new Size(584, 404);
            Controls.Add(btnCancel);
            Controls.Add(btnSave);
            Controls.Add(tabMain);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            Name = "DeviceEditForm";
            Text = "장비 등록/수정";

            tabMain.ResumeLayout(false);
            tabBasic.ResumeLayout(false);
            tabBasic.PerformLayout();
            tabChannel.ResumeLayout(false);
            ((ISupportInitialize)numUnitNo).EndInit();
            ((ISupportInitialize)numPollSec).EndInit();
            ((ISupportInitialize)gridChannel).EndInit();
            ResumeLayout(false);
        }
    }
}
