using System;

namespace Beacon.Devices
{
    public class DeviceException : Exception
    {
        public DeviceException(string message) : base(message)
        {
        }
    }

    public class DeviceTimeoutException : DeviceException
    {
        public DeviceTimeoutException(string message) : base(message)
        {
        }
    }
}
