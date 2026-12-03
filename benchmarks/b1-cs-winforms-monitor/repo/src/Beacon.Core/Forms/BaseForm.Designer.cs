using System.ComponentModel;
using System.Drawing;
using System.Windows.Forms;

namespace Beacon.Core.Forms
{
    public partial class BaseForm
    {
        private IContainer components = null;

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
            SuspendLayout();
            AutoScaleMode = AutoScaleMode.Font;
            ClientSize = new Size(800, 500);
            Font = new Font("맑은 고딕", 9F);
            StartPosition = FormStartPosition.CenterParent;
            Name = "BaseForm";
            ResumeLayout(false);
        }
    }
}
