using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Core.Forms
{
    public partial class BaseListForm
    {
        private IContainer components = null;

        protected ToolStrip toolStrip;
        protected ToolStripButton btnSearch;
        protected ToolStripButton btnExport;
        protected ToolStripButton btnClose;
        protected Panel pnlFilter;
        protected DataGridView grid;
        protected Label lblCount;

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
            toolStrip = new ToolStrip();
            btnSearch = new ToolStripButton();
            btnExport = new ToolStripButton();
            btnClose = new ToolStripButton();
            pnlFilter = new Panel();
            grid = new DataGridView();
            lblCount = new Label();
            toolStrip.SuspendLayout();
            ((ISupportInitialize)grid).BeginInit();
            SuspendLayout();

            toolStrip.Items.AddRange(new ToolStripItem[] { btnSearch, btnExport, btnClose });
            toolStrip.Location = new Point(0, 0);
            toolStrip.Name = "toolStrip";
            toolStrip.Size = new Size(900, 25);

            btnSearch.Name = "btnSearch";
            btnSearch.Text = "조회";
            btnSearch.Click += btnSearch_Click;

            btnExport.Name = "btnExport";
            btnExport.Text = "내보내기";
            btnExport.Click += btnExport_Click;

            btnClose.Name = "btnClose";
            btnClose.Text = "닫기";
            btnClose.Click += btnClose_Click;

            pnlFilter.Dock = DockStyle.Top;
            pnlFilter.Height = 48;
            pnlFilter.Name = "pnlFilter";

            lblCount.Dock = DockStyle.Bottom;
            lblCount.Height = 24;
            lblCount.Name = "lblCount";
            lblCount.Text = "0건";
            lblCount.TextAlign = ContentAlignment.MiddleRight;

            grid.AllowUserToAddRows = false;
            grid.Dock = DockStyle.Fill;
            grid.MultiSelect = true;
            grid.Name = "grid";
            grid.ReadOnly = true;
            grid.SelectionMode = DataGridViewSelectionMode.FullRowSelect;

            ClientSize = new Size(900, 560);
            Controls.Add(grid);
            Controls.Add(lblCount);
            Controls.Add(pnlFilter);
            Controls.Add(toolStrip);
            KeyPreview = true;
            Name = "BaseListForm";
            KeyDown += BaseListForm_KeyDown;

            toolStrip.ResumeLayout(false);
            toolStrip.PerformLayout();
            ((ISupportInitialize)grid).EndInit();
            ResumeLayout(false);
            PerformLayout();
        }
    }
}
