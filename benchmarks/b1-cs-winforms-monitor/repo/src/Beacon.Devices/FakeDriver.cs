using System.Collections.Generic;

namespace Beacon.Devices
{
    public sealed class FakeDriver : IDeviceDriver
    {
        public IList<ChannelReading> ReadChannels(int unitNo)
        {
            return new List<ChannelReading>
            {
                new ChannelReading { ChNo = 1, Value = 20.0m },
                new ChannelReading { ChNo = 2, Value = 21.5m },
                new ChannelReading { ChNo = 3, Value = 7.2m }
            };
        }
    }
}
