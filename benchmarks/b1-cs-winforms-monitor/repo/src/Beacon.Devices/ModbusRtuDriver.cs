#if LEGACY_MODBUS
using System.Collections.Generic;
using System.Globalization;
using Beacon.Core;
using Beacon.Core.Config;
using Beacon.Core.Data;
using Beacon.Devices.Transport;

namespace Beacon.Devices
{
    public sealed class ModbusRtuDriver : IDeviceDriver
    {
        public IList<ChannelReading> ReadChannels(int unitNo)
        {
            string setting = AppConfig.Get("ModbusLine");
            if (string.IsNullOrEmpty(setting))
            {
                throw new BeaconException("ModbusLine 설정이 없습니다.");
            }

            string[] parts = setting.Split(',');
            string port = parts[0].Trim();
            int baud = 19200;
            if (parts.Length > 1 && int.TryParse(parts[1].Trim(), out int parsedBaud))
            {
                baud = parsedBaud;
            }

            SerialLine.Configure(port, baud);
            using (SerialLine line = SerialLine.Open(port))
            {
                line.Write(unitNo.ToString("D2", CultureInfo.InvariantCulture) + "0300000003\r");
                string raw = line.ReadUntil('\r', 2000) ?? "";
                Db.Exec(
                    "INSERT INTO TB_MEASURE_RAW (DEVICE_ID, RAW_FRAME, READ_AT) VALUES (@DEVICE_ID, @RAW_FRAME, GETDATE())",
                    ("@DEVICE_ID", "MB" + unitNo.ToString("D2", CultureInfo.InvariantCulture)),
                    ("@RAW_FRAME", raw));

                List<ChannelReading> readings = new List<ChannelReading>();
                string[] tokens = raw.Split(',');
                for (int i = 0; i < tokens.Length; i++)
                {
                    if (decimal.TryParse(tokens[i].Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal val))
                    {
                        readings.Add(new ChannelReading { ChNo = i + 1, Value = val });
                    }
                }
                return readings;
            }
        }
    }
}
#endif
