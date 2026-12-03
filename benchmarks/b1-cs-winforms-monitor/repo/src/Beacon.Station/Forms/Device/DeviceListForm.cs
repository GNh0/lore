using System;
using System.Data;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;

namespace Beacon.Station.Forms
{
    public partial class DeviceListForm : BaseListForm
    {
        public DeviceListForm()
        {
            InitializeComponent();
        }

        protected override string RequiredRole => "A";
        protected override string ExportName => "device";

        protected override void InitFilters()
        {
            chkUseOnly.Checked = true;
        }

        protected override DataTable LoadData()
        {
            return Db.Query(
                "SELECT D.DEVICE_ID, D.DEVICE_NM, D.DEVICE_TYPE, C.CODE_NM AS DEVICE_TYPE_NM, D.DRIVER_CLASS, D.UNIT_NO, D.POLL_SEC, D.USE_YN, D.STATUS, D.LAST_SEEN_AT FROM TB_DEVICE D LEFT JOIN TB_CODE C ON C.CODE_GRP = 'DEV_TYPE' AND C.CODE = D.DEVICE_TYPE WHERE (@KW = '' OR D.DEVICE_ID LIKE '%' + @KW + '%' OR D.DEVICE_NM LIKE '%' + @KW + '%') AND (@USE_ONLY = 'N' OR D.USE_YN = 'Y') ORDER BY D.DEVICE_ID",
                ("@KW", txtKeyword.Text.Trim()),
                ("@USE_ONLY", chkUseOnly.Checked ? "Y" : "N"));
        }

        private void btnNew_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                using (var f = new DeviceEditForm(null))
                {
                    if (f.ShowDialog(this) == DialogResult.OK)
                    {
                        Search();
                    }
                }
            });
        }

        private void EditSelected()
        {
            if (grid.CurrentRow == null)
            {
                throw new BeaconException("장비를 선택하세요.");
            }
            string deviceId = Convert.ToString(grid.CurrentRow.Cells["DEVICE_ID"].Value);
            using (var f = new DeviceEditForm(deviceId))
            {
                if (f.ShowDialog(this) == DialogResult.OK)
                {
                    Search();
                }
            }
        }

        private void btnEdit_Click(object sender, EventArgs e)
        {
            RunSafe(EditSelected);
        }

        private void grid_CellDoubleClick(object sender, DataGridViewCellEventArgs e)
        {
            if (e.RowIndex < 0) return;
            RunSafe(EditSelected);
        }

        private void btnDelete_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (grid.CurrentRow == null)
                {
                    throw new BeaconException("장비를 선택하세요.");
                }
                string deviceId = Convert.ToString(grid.CurrentRow.Cells["DEVICE_ID"].Value);
                if (!Ask("장비 '" + deviceId + "'을(를) 삭제하시겠습니까?")) return;

                Db.Proc("usp_Device_Delete", ("@DEVICE_ID", deviceId));
                Search();
            });
        }
    }
}
