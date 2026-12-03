using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using Beacon.Core.Data;
using Beacon.Devices;
using Beacon.Station.Services;

namespace Beacon.Station.Jobs
{
    public sealed class PollJob
    {
        private readonly Dictionary<string, DateTime> _lastPoll = new Dictionary<string, DateTime>();
        private readonly Dictionary<string, int> _failCount = new Dictionary<string, int>();

        public void Execute()
        {
            DataTable devices = Db.Query("SELECT DEVICE_ID, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC FROM TB_DEVICE WHERE USE_YN = 'Y' ORDER BY DEVICE_ID");
            foreach (DataRow d in devices.Rows)
            {
                string id = Convert.ToString(d["DEVICE_ID"]);
                int pollSec = Convert.ToInt32(d["POLL_SEC"]);
                var info = new DeviceInfo
                {
                    DeviceId = id,
                    DeviceType = Convert.ToString(d["DEVICE_TYPE"]),
                    DriverClass = Convert.ToString(d["DRIVER_CLASS"]),
                    UnitNo = Convert.ToInt32(d["UNIT_NO"])
                };

                DateTime now = DateTime.Now;
                if (_lastPoll.TryGetValue(id, out DateTime last) && (now - last).TotalSeconds < pollSec) continue;
                _lastPoll[id] = now;

                try
                {
                    IDeviceDriver driver = DeviceFactory.Create(info);
                    IList<ChannelReading> readings = driver.ReadChannels(info.UnitNo);
                    DataTable channels = Db.Query("SELECT CH_NO, LO_LIMIT, HI_LIMIT FROM TB_CHANNEL WHERE DEVICE_ID = @DEVICE_ID AND USE_YN = 'Y'", ("@DEVICE_ID", id));

                    Dictionary<int, DataRow> chMap = new Dictionary<int, DataRow>();
                    foreach (DataRow chRow in channels.Rows)
                    {
                        chMap[Convert.ToInt32(chRow["CH_NO"])] = chRow;
                    }

                    using (DbConnection conn = Db.Open())
                    using (DbTransaction tran = conn.BeginTransaction())
                    {
                        try
                        {
                            foreach (ChannelReading r in readings)
                            {
                                if (!chMap.TryGetValue(r.ChNo, out DataRow ch)) continue;

                                MeasureRepository.Insert(tran, id, r.ChNo, now, r.Value, "G");

                                decimal? lo = ch["LO_LIMIT"] == DBNull.Value ? (decimal?)null : Convert.ToDecimal(ch["LO_LIMIT"]);
                                decimal? hi = ch["HI_LIMIT"] == DBNull.Value ? (decimal?)null : Convert.ToDecimal(ch["HI_LIMIT"]);

                                if (hi != null && r.Value > hi)
                                {
                                    AlarmService.Raise(tran, id, r.ChNo, "H", r.Value);
                                }
                                else if (lo != null && r.Value < lo)
                                {
                                    AlarmService.Raise(tran, id, r.ChNo, "L", r.Value);
                                }
                                else
                                {
                                    AlarmService.AutoClear(tran, id, r.ChNo);
                                }
                            }

                            Db.Exec(tran, "UPDATE TB_DEVICE SET STATUS = 'N', LAST_SEEN_AT = @NOW WHERE DEVICE_ID = @DEVICE_ID", ("@NOW", now), ("@DEVICE_ID", id));
                            tran.Commit();
                        }
                        catch
                        {
                            tran.Rollback();
                            throw;
                        }
                    }

                    _failCount[id] = 0;
                }
                catch (DeviceException ex)
                {
                    int n = _failCount.TryGetValue(id, out int c) ? c + 1 : 1;
                    _failCount[id] = n;
                    Db.Exec("UPDATE TB_DEVICE SET STATUS = 'E' WHERE DEVICE_ID = @DEVICE_ID", ("@DEVICE_ID", id));
                    if (n == 3) AlarmService.Raise(null, id, null, "C", null);
                    EventLogWriter.Write("W", "poll", id + ": " + ex.Message);
                }
            }
        }
    }
}
