using System.Collections.Generic;

namespace Beacon.Devices
{
    public interface IDeviceDriver
    {
        IList<ChannelReading> ReadChannels(int unitNo);
    }

    public interface ISetpointDevice
    {
        void WriteSetpoint(int unitNo, decimal value);
    }

    public sealed class ChannelReading
    {
        public int ChNo { get; set; }
        public decimal Value { get; set; }
    }

    public sealed class DeviceInfo
    {
        public string DeviceId { get; set; }
        public string DeviceType { get; set; }
        public string DriverClass { get; set; }
        public int UnitNo { get; set; }
    }
}
