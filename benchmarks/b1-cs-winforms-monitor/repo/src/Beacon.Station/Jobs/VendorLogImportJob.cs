using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Station.Services;

namespace Beacon.Station.Jobs
{
    public sealed class VendorLogImportJob
    {
        public void Execute()
        {
            string dir = AppConfig.Get("VendorLogPath");
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir))
            {
                EventLogWriter.Write("W", "vendor-log", "업체 로그 폴더를 찾을 수 없습니다.");
                return;
            }

            DataTable devTable = Db.Query("SELECT DEVICE_ID FROM TB_DEVICE");
            HashSet<string> deviceIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (DataRow row in devTable.Rows)
            {
                deviceIds.Add(Convert.ToString(row["DEVICE_ID"]));
            }

            DataTable limits = Db.Query("SELECT DEVICE_ID, CH_NO, LO_LIMIT, HI_LIMIT FROM TB_CHANNEL WHERE USE_YN = 'Y'");
            Dictionary<(string, int), DataRow> limitMap = new Dictionary<(string, int), DataRow>();
            foreach (DataRow row in limits.Rows)
            {
                limitMap[(Convert.ToString(row["DEVICE_ID"]), Convert.ToInt32(row["CH_NO"]))] = row;
            }

            foreach (string file in Directory.GetFiles(dir, "CV_*.csv").OrderBy(f => f))
            {
                try
                {
                    string[] lines = File.ReadAllLines(file, Encoding.UTF8);
                    int imported = 0, skipped = 0;

                    using (DbConnection conn = Db.Open())
                    using (DbTransaction tran = conn.BeginTransaction())
                    {
                        try
                        {
                            for (int i = 1; i < lines.Length; i++)
                            {
                                string[] parts = lines[i].Split(',');
                                if (parts.Length != 4)
                                {
                                    skipped++;
                                    continue;
                                }

                                if (!DateTime.TryParseExact(parts[0].Trim(), "yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime ts) ||
                                    !int.TryParse(parts[2].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int chNo) ||
                                    !decimal.TryParse(parts[3].Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal value))
                                {
                                    skipped++;
                                    continue;
                                }

                                string deviceId = parts[1].Trim();
                                if (!deviceIds.Contains(deviceId))
                                {
                                    skipped++;
                                    continue;
                                }

                                MeasureRepository.Insert(tran, deviceId, chNo, ts, value, "V");

                                if (limitMap.TryGetValue((deviceId, chNo), out DataRow ch))
                                {
                                    decimal? lo = ch["LO_LIMIT"] == DBNull.Value ? (decimal?)null : Convert.ToDecimal(ch["LO_LIMIT"]);
                                    decimal? hi = ch["HI_LIMIT"] == DBNull.Value ? (decimal?)null : Convert.ToDecimal(ch["HI_LIMIT"]);

                                    if (hi != null && value > hi)
                                    {
                                        AlarmService.Raise(tran, deviceId, chNo, "H", value);
                                    }
                                    else if (lo != null && value < lo)
                                    {
                                        AlarmService.Raise(tran, deviceId, chNo, "L", value);
                                    }
                                }

                                imported++;
                            }

                            tran.Commit();
                        }
                        catch
                        {
                            tran.Rollback();
                            throw;
                        }
                    }

                    File.Move(file, file + ".done", true);
                    EventLogWriter.Write("I", "vendor-log", Path.GetFileName(file) + ": " + imported + "건 가져옴, " + skipped + "건 건너뜀");
                }
                catch (IOException ex)
                {
                    EventLogWriter.Write("W", "vendor-log", Path.GetFileName(file) + ": " + ex.Message);
                }
            }
        }
    }
}
