using System;
using System.Collections.Concurrent;
using Beacon.Core;

namespace Beacon.Devices
{
    public static class DeviceFactory
    {
        private static readonly ConcurrentDictionary<string, Type> Cache = new ConcurrentDictionary<string, Type>();

        public static IDeviceDriver Create(DeviceInfo info)
        {
            if (Environment.GetEnvironmentVariable("BEACON_FAKE_DEVICE") == "1")
            {
                return new FakeDriver();
            }

            Type type;
            if (!Cache.TryGetValue(info.DriverClass, out type))
            {
                type = Type.GetType(info.DriverClass, false);
                if (type == null)
                {
                    throw new BeaconException("드라이버를 찾을 수 없습니다: " + info.DriverClass);
                }
                if (!typeof(IDeviceDriver).IsAssignableFrom(type))
                {
                    throw new BeaconException("드라이버 형식이 올바르지 않습니다: " + info.DriverClass);
                }
                Cache[info.DriverClass] = type;
            }

            return (IDeviceDriver)Activator.CreateInstance(type);
        }
    }
}
