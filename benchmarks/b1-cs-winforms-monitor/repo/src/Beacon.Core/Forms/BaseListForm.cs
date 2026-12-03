using System;
using System.Data;
using System.IO;
using System.Windows.Forms;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Core.Util;

namespace Beacon.Core.Forms
{
    public partial class BaseListForm : BaseForm
    {
        public BaseListForm()
        {
            InitializeComponent();
        }

        protected virtual string ExportName => Name;
        protected virtual bool CanExport => true;
        protected virtual bool AutoSearch => true;

        protected virtual DataTable LoadData()
        {
            return new DataTable();
        }

        protected override void OnLoadCore()
        {
            btnExport.Visible = CanExport;
            InitFilters();
            if (AutoSearch) Search();
        }

        protected virtual void InitFilters() { }

        protected void Search()
        {
            RunSafe(() =>
            {
                DataTable t = LoadData();
                grid.DataSource = t;
                lblCount.Text = t.Rows.Count + "건";
                AfterSearch(t);
            });
        }

        protected virtual void AfterSearch(DataTable t) { }

        private void BaseListForm_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F5)
            {
                btnSearch.PerformClick();
            }
        }

        private void btnSearch_Click(object sender, EventArgs e) { Search(); }
        private void btnExport_Click(object sender, EventArgs e) { RunSafe(ExportGrid); }
        private void btnClose_Click(object sender, EventArgs e) { Close(); }

        protected virtual void ExportGrid()
        {
            var t = grid.DataSource as DataTable;
            if (t == null || t.Rows.Count == 0) throw new BeaconException("내보낼 자료가 없습니다.");
            string dir = AppConfig.Get("ReportShareDir");
            if (string.IsNullOrEmpty(dir)) throw new BeaconException("공유 폴더가 설정되지 않았습니다.");
            string path = Path.Combine(dir, ExportName + "_" + DateTime.Now.ToString("yyyyMMdd_HHmmss") + ".csv");
            try
            {
                CsvWriter.Write(path, t);
            }
            catch (IOException ex)
            {
                throw new BeaconException("공유 폴더에 쓸 수 없습니다.\n" + ex.Message);
            }
            EventLogWriter.Write("I", Name, "내보내기: " + Path.GetFileName(path));
            Info("파일을 저장했습니다.\n" + path);
        }
    }
}
