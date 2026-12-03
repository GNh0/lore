using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Beacon.Core;
using Beacon.Core.Data;
using Beacon.Core.Forms;
using Beacon.Core.Session;

namespace Beacon.Station.Forms
{
    public partial class DeviceEditForm : BaseForm
    {
        private readonly string _deviceId;
        private readonly bool _isNew;
        private DataTable _channels;

        public DeviceEditForm(string deviceId)
        {
            _deviceId = deviceId;
            _isNew = string.IsNullOrEmpty(deviceId);
            InitializeComponent();
        }

        protected override string RequiredRole => "A";

        private static DataTable CreateChannelTable()
        {
            DataTable dt = new DataTable();
            dt.Columns.Add("CH_NO", typeof(int));
            dt.Columns.Add("CH_NM", typeof(string));
            dt.Columns.Add("UNIT", typeof(string));
            dt.Columns.Add("LO_LIMIT", typeof(decimal));
            dt.Columns.Add("HI_LIMIT", typeof(decimal));
            dt.Columns.Add("USE_YN", typeof(bool));
            dt.Columns.Add("FROM_DB", typeof(bool));
            return dt;
        }

        protected override void OnLoadCore()
        {
            RunSafe(() =>
            {
                LoadCodes(cboDeviceType, "DEV_TYPE", false);
                _channels = CreateChannelTable();

                if (!_isNew)
                {
                    DataTable dt = Db.Query(
                        "SELECT DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC, USE_YN FROM TB_DEVICE WHERE DEVICE_ID = @DEVICE_ID",
                        ("@DEVICE_ID", _deviceId));
                    if (dt.Rows.Count == 0)
                    {
                        BeginInvoke(new Action(Close));
                        throw new BeaconException("장비를 찾을 수 없습니다.");
                    }

                    DataRow row = dt.Rows[0];
                    txtDeviceId.Text = Convert.ToString(row["DEVICE_ID"]);
                    txtDeviceId.ReadOnly = true;
                    txtDeviceNm.Text = Convert.ToString(row["DEVICE_NM"]);
                    cboDeviceType.SelectedValue = Convert.ToString(row["DEVICE_TYPE"]);
                    cboDriver.Text = Convert.ToString(row["DRIVER_CLASS"]);
                    numUnitNo.Value = Convert.ToDecimal(row["UNIT_NO"]);
                    numPollSec.Value = Convert.ToDecimal(row["POLL_SEC"]);
                    chkUse.Checked = Convert.ToString(row["USE_YN"]) == "Y";

                    DataTable chTable = Db.Query(
                        "SELECT CH_NO, CH_NM, UNIT, LO_LIMIT, HI_LIMIT, USE_YN FROM TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID ORDER BY CH_NO",
                        ("@DEVICE_ID", _deviceId));
                    foreach (DataRow r in chTable.Rows)
                    {
                        DataRow nr = _channels.NewRow();
                        nr["CH_NO"] = Convert.ToInt32(r["CH_NO"]);
                        nr["CH_NM"] = Convert.ToString(r["CH_NM"]);
                        nr["UNIT"] = r["UNIT"] == DBNull.Value ? (object)DBNull.Value : Convert.ToString(r["UNIT"]);
                        nr["LO_LIMIT"] = r["LO_LIMIT"] == DBNull.Value ? (object)DBNull.Value : Convert.ToDecimal(r["LO_LIMIT"]);
                        nr["HI_LIMIT"] = r["HI_LIMIT"] == DBNull.Value ? (object)DBNull.Value : Convert.ToDecimal(r["HI_LIMIT"]);
                        nr["USE_YN"] = Convert.ToString(r["USE_YN"]) == "Y";
                        nr["FROM_DB"] = true;
                        _channels.Rows.Add(nr);
                    }
                }

                gridChannel.AutoGenerateColumns = false;
                gridChannel.DataSource = _channels;
            });
        }

        private void btnAddCh_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                HashSet<int> used = new HashSet<int>();
                foreach (DataRow row in _channels.Rows)
                {
                    if (row["CH_NO"] != DBNull.Value)
                    {
                        used.Add(Convert.ToInt32(row["CH_NO"]));
                    }
                }
                int nextNo = 1;
                while (used.Contains(nextNo)) nextNo++;

                DataRow nr = _channels.NewRow();
                nr["CH_NO"] = nextNo;
                nr["CH_NM"] = "";
                nr["UNIT"] = DBNull.Value;
                nr["LO_LIMIT"] = DBNull.Value;
                nr["HI_LIMIT"] = DBNull.Value;
                nr["USE_YN"] = true;
                nr["FROM_DB"] = false;
                _channels.Rows.Add(nr);
            });
        }

        private void btnRemoveCh_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                if (gridChannel.CurrentRow == null) return;
                DataRowView drv = gridChannel.CurrentRow.DataBoundItem as DataRowView;
                if (drv == null) return;

                if (Convert.ToBoolean(drv["FROM_DB"]))
                {
                    drv["USE_YN"] = false;
                }
                else
                {
                    _channels.Rows.Remove(drv.Row);
                }
            });
        }

        private void btnSave_Click(object sender, EventArgs e)
        {
            RunSafe(() =>
            {
                gridChannel.EndEdit();

                string id = txtDeviceId.Text.Trim();
                string name = txtDeviceNm.Text.Trim();
                string type = Convert.ToString(cboDeviceType.SelectedValue);
                string driver = cboDriver.Text.Trim();
                int unitNo = (int)numUnitNo.Value;
                int pollSec = (int)numPollSec.Value;

                if (id == "")
                {
                    throw new BeaconException("장비 ID를 입력하세요.");
                }
                if (_isNew && !Regex.IsMatch(id, "^[A-Z0-9]{3,10}$"))
                {
                    throw new BeaconException("장비 ID는 영문 대문자와 숫자 3~10자입니다.");
                }
                if (name == "")
                {
                    throw new BeaconException("장비명을 입력하세요.");
                }
                if (driver == "")
                {
                    throw new BeaconException("드라이버를 선택하세요.");
                }
                if (numPollSec.Value < 5 || numPollSec.Value > 3600)
                {
                    throw new BeaconException("수집 주기는 5~3600초 사이여야 합니다.");
                }

                bool hasActive = false;
                foreach (DataRow ch in _channels.Rows)
                {
                    if (ch["USE_YN"] != DBNull.Value && (bool)ch["USE_YN"])
                    {
                        hasActive = true;
                        break;
                    }
                }
                if (!hasActive)
                {
                    throw new BeaconException("채널을 하나 이상 등록하세요.");
                }

                HashSet<int> seenCh = new HashSet<int>();
                foreach (DataRow ch in _channels.Rows)
                {
                    int chNo = ch["CH_NO"] == DBNull.Value ? 0 : Convert.ToInt32(ch["CH_NO"]);
                    if (chNo < 1)
                    {
                        throw new BeaconException("채널 번호는 1 이상이어야 합니다.");
                    }
                    if (!seenCh.Add(chNo))
                    {
                        throw new BeaconException("채널 번호가 중복되었습니다: " + chNo);
                    }
                    string chNm = ch["CH_NM"] == DBNull.Value ? "" : Convert.ToString(ch["CH_NM"]).Trim();
                    if (chNm == "")
                    {
                        throw new BeaconException("채널명을 입력하세요. (채널 " + chNo + ")");
                    }
                    if (ch["LO_LIMIT"] != DBNull.Value && ch["HI_LIMIT"] != DBNull.Value)
                    {
                        decimal lo = Convert.ToDecimal(ch["LO_LIMIT"]);
                        decimal hi = Convert.ToDecimal(ch["HI_LIMIT"]);
                        if (lo >= hi)
                        {
                            throw new BeaconException("하한은 상한보다 작아야 합니다. (채널 " + chNo + ")");
                        }
                    }
                }

                if (!ConfirmSave()) return;

                using (DbConnection conn = Db.Open())
                using (DbTransaction tran = conn.BeginTransaction())
                {
                    try
                    {
                        Db.Proc(tran, "usp_Device_Save",
                            ("@MODE", _isNew ? "I" : "U"),
                            ("@DEVICE_ID", id),
                            ("@DEVICE_NM", name),
                            ("@DEVICE_TYPE", type),
                            ("@DRIVER_CLASS", driver),
                            ("@UNIT_NO", unitNo),
                            ("@POLL_SEC", pollSec),
                            ("@USE_YN", chkUse.Checked ? "Y" : "N"),
                            ("@USER_ID", StationSession.UserId));

                        foreach (DataRow ch in _channels.Rows)
                        {
                            Db.Proc(tran, "usp_Channel_Save",
                                ("@DEVICE_ID", id),
                                ("@CH_NO", ch["CH_NO"]),
                                ("@CH_NM", Convert.ToString(ch["CH_NM"]).Trim()),
                                ("@UNIT", ch["UNIT"] == DBNull.Value ? null : ch["UNIT"]),
                                ("@LO_LIMIT", ch["LO_LIMIT"] == DBNull.Value ? null : ch["LO_LIMIT"]),
                                ("@HI_LIMIT", ch["HI_LIMIT"] == DBNull.Value ? null : ch["HI_LIMIT"]),
                                ("@USE_YN", (bool)ch["USE_YN"] ? "Y" : "N"),
                                ("@USER_ID", StationSession.UserId));
                        }

                        tran.Commit();
                    }
                    catch
                    {
                        tran.Rollback();
                        EventLogWriter.Write("E", "DeviceEdit", "장비 저장 실패: " + id);
                        throw;
                    }
                }

                EventLogWriter.Write("I", "DeviceEdit", (_isNew ? "장비 등록: " : "장비 수정: ") + id);
                DialogResult = DialogResult.OK;
            });
        }
    }
}
