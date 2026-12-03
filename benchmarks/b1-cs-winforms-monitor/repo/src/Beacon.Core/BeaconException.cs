using System;

namespace Beacon.Core
{
    public class BeaconException : Exception
    {
        public BeaconException(string message) : base(message)
        {
        }

        public BeaconException(string message, Exception inner) : base(message, inner)
        {
        }
    }
}
