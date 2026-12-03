using System;
using System.Data;
using System.Data.Common;
using System.Windows.Forms;
using Beacon.Core.Data;
using Beacon.Core.Session;

namespace Beacon.Core.Forms
{
    public partial class BaseForm : Form
    {
        public BaseForm()
        {
            InitializeComponent();
        }

        protected virtual string RequiredRole => null;

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            if (RequiredRole != null && !StationSession.HasRole(RequiredRole))
            {
                MessageBox.Show("이 화면을 사용할 권한이 없습니다.", "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                BeginInvoke(new Action(Close));
                return;
            }
            OnLoadCore();
        }

        protected virtual void OnLoadCore() { }

        /// <summary>모든 저장 전에 확인 창을 띄운다.</summary>
        protected virtual bool ConfirmSave()
        {
            return MessageBox.Show("저장하시겠습니까?", "확인", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
        }

        protected void RunSafe(Action action)
        {
            Cursor = Cursors.WaitCursor;
            try
            {
                action();
            }
            catch (BeaconException ex)
            {
                MessageBox.Show(ex.Message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            catch (DbException ex)
            {
                EventLogWriter.Write("E", Name, ex.Message);
                MessageBox.Show("데이터베이스 오류가 발생했습니다.\n" + ex.Message, "오류", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                Cursor = Cursors.Default;
            }
        }

        protected void LoadCodes(ComboBox combo, string codeGroup, bool addAll)
        {
            DataTable dt = Db.Query(
                "SELECT CODE, CODE_NM FROM TB_CODE WHERE CODE_GRP = @GRP AND USE_YN = 'Y' ORDER BY SORT_NO",
                ("@GRP", codeGroup));
            if (addAll)
            {
                DataRow allRow = dt.NewRow();
                allRow["CODE"] = "";
                allRow["CODE_NM"] = "전체";
                dt.Rows.InsertAt(allRow, 0);
            }
            combo.DisplayMember = "CODE_NM";
            combo.ValueMember = "CODE";
            combo.DataSource = dt;
        }

        protected static void Info(string message)
        {
            MessageBox.Show(message, "확인", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        protected static bool Ask(string message)
        {
            return MessageBox.Show(message, "확인", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
        }
    }
}
