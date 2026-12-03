using System.Collections.Generic;
using System.Globalization;
using Beacon.Core;
using Beacon.Core.Config;
using Beacon.Devices.Transport;

namespace Beacon.Devices
{
    public sealed class ChillerLinkDriver : IDeviceDriver, ISetpointDevice
    {
        public IList<ChannelReading> ReadChannels(int unitNo)
        {
            string endpoint = AppConfig.Get("ChillerLinkEndpoint");
            if (string.IsNullOrEmpty(endpoint))
            {
                throw new BeaconException("ChillerLinkEndpoint 설정이 없습니다.");
            }

            string reply;
            using (TcpLine line = TcpLine.Open(endpoint, 3000))
            {
                reply = line.Request("RD " + unitNo);
            }

            if (reply.StartsWith("ER "))
            {
                throw new DeviceException("장비 오류 응답: " + reply.Substring(3));
            }
            if (!reply.StartsWith("OK "))
            {
                throw new DeviceException("알 수 없는 응답: " + reply);
            }

            string[] tokens = reply.Substring(3).Split(';');
            List<ChannelReading> readings = new List<ChannelReading>();
            for (int i = 0; i < tokens.Length; i++)
            {
                if (decimal.TryParse(tokens[i].Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out decimal val))
                {
                    readings.Add(new ChannelReading { ChNo = i + 1, Value = val });
                }
            }
            return readings;
        }

        public void WriteSetpoint(int unitNo, decimal value)
        {
            if (value < -40m || value > 40m)
            {
                throw new BeaconException("설정값은 -40.0~40.0 범위여야 합니다.");
            }

            string endpoint = AppConfig.Get("ChillerLinkEndpoint");
            if (string.IsNullOrEmpty(endpoint))
            {
                throw new BeaconException("ChillerLinkEndpoint 설정이 없습니다.");
            }

            string reply;
            using (TcpLine line = TcpLine.Open(endpoint, 3000))
            {
                reply = line.Request("WR " + unitNo + " " + value.ToString("F1", CultureInfo.InvariantCulture));
            }

            if (reply == "OK")
            {
                return;
            }
            if (reply.StartsWith("ER "))
            {
                throw new DeviceException("장비 오류 응답: " + reply.Substring(3));
            }
            throw new DeviceException("알 수 없는 응답: " + reply);
        }
    }
}
