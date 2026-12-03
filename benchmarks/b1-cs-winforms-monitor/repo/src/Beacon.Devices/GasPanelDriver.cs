using System.Collections.Generic;
using System.Globalization;
using System.Text;
using Beacon.Core;
using Beacon.Core.Config;
using Beacon.Devices.Transport;

namespace Beacon.Devices
{
    public sealed class GasPanelDriver : IDeviceDriver
    {
        public IList<ChannelReading> ReadChannels(int unitNo)
        {
            string setting = AppConfig.Get("GasPanelLine");
            if (string.IsNullOrEmpty(setting))
            {
                throw new BeaconException("GasPanelLine 설정이 없습니다.");
            }

            string[] parts = setting.Split(',');
            string port = parts[0].Trim();
            int baud = 9600;
            if (parts.Length > 1 && int.TryParse(parts[1].Trim(), out int parsedBaud))
            {
                baud = parsedBaud;
            }

            SerialLine.Configure(port, baud);
            using (SerialLine line = SerialLine.Open(port))
            {
                for (int attempt = 1; attempt <= 3; attempt++)
                {
                    line.Write(":" + unitNo.ToString("D2") + "R\r");
                    string frame = line.ReadUntil('\r', 2000);
                    if (frame == null)
                    {
                        if (attempt == 3) throw new DeviceTimeoutException("장비 응답이 없습니다.");
                        continue;
                    }

                    string payload;
                    if (!TryParseFrame(frame, unitNo, out payload))
                    {
                        if (attempt == 3) throw new DeviceException("체크섬 오류");
                        continue;
                    }

                    return ToReadings(payload);
                }

                throw new DeviceException("체크섬 오류");
            }
        }

        private static bool TryParseFrame(string frame, int expectedUnit, out string payload)
        {
            payload = null;
            if (string.IsNullOrEmpty(frame) || frame[0] != ':') return false;

            int star = frame.LastIndexOf('*');
            if (star < 4 || star + 3 != frame.Length) return false;

            string body = frame.Substring(1, star - 1);
            string hex = frame.Substring(star + 1, 2);

            if (body.Length < 3 || body[2] != 'D') return false;
            if (!int.TryParse(body.Substring(0, 2), NumberStyles.None, CultureInfo.InvariantCulture, out int unit) || unit != expectedUnit)
            {
                return false;
            }

            byte xor = 0;
            foreach (byte b in Encoding.ASCII.GetBytes(body))
            {
                xor ^= b;
            }

            if (xor.ToString("X2", CultureInfo.InvariantCulture) != hex)
            {
                return false;
            }

            payload = body.Substring(3);
            return true;
        }

        private static IList<ChannelReading> ToReadings(string payload)
        {
            string[] tokens = payload.Split(',');
            List<ChannelReading> readings = new List<ChannelReading>();
            for (int i = 0; i < tokens.Length; i++)
            {
                if (int.TryParse(tokens[i].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int raw))
                {
                    readings.Add(new ChannelReading { ChNo = i + 1, Value = raw / 10m });
                }
            }
            return readings;
        }
    }
}
