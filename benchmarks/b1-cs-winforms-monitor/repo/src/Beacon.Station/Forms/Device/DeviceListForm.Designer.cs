using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Station.Forms
{
    public partial class DeviceListForm
    {
        private IContainer components = null;
        private TextBox txtKeyword;
        private CheckBox chkUseOnly;
        private ToolStripButton btnNew;
        private ToolStripButton btnEdit;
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
            txtKeyword = new TextBox();
            chkUseOnly = new CheckBox();
            btnNew = new ToolStripButton();
            btnEdit = new ToolStripButton();
            btnDelete = new ToolStripButton();
            toolStrip.SuspendLayout();
            pnlFilter.SuspendLayout();
            SuspendLayout();

            txtKeyword.Location = new Point(12, 12);
            txtKeyword.Name = "txtKeyword";
            txtKeyword.Size = new Size(180, 23);

            chkUseOnly.AutoSize = true;
            chkUseOnly.Location = new Point(204, 15);
            chkUseOnly.Name = "chkUseOnly";
            chkUseOnly.Text = "사용 중만";

            pnlFilter.Controls.Add(chkUseOnly);
            pnlFilter.Controls.Add(txtKeyword);

            btnNew.Name = "btnNew";
            btnNew.Text = "신규";
            btnNew.Click += btnNew_Click;

            btnEdit.Name = "btnEdit";
            btnEdit.Text = "수정";
            btnEdit.Click += btnEdit_Click;

            btnDelete.Name = "btnDelete";
            btnDelete.Text = "삭제";
            btnDelete.Click += btnDelete_Click;

            toolStrip.Items.AddRange(new ToolStripItem[] { btnNew, btnEdit, btnDelete });
            grid.CellDoubleClick += grid_CellDoubleClick;

            Name = "DeviceListForm";
            Text = "장비 관리";

            pnlFilter.ResumeLayout(false);
            pnlFilter.PerformLayout();
            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
