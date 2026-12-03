using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net.Http;
using Beacon.Core.Config;
using Beacon.Devices;

namespace Beacon.SmokeTests
{
    static class Program
    {
        static int Main(string[] args)
        {
            bool failed = false;

            Environment.SetEnvironmentVariable("BEACON_FAKE_DEVICE", "1");
            try
            {
                IDeviceDriver driver = DeviceFactory.Create(new DeviceInfo { DriverClass = "none" });
                IList<ChannelReading> readings = driver.ReadChannels(1);
                if (readings.Count == 3)
                {
                    Console.WriteLine("PASS fake-device (" + readings.Count + " readings)");
                }
                else
                {
                    Console.WriteLine("FAIL fake-device (expected 3, got " + readings.Count + ")");
                    failed = true;
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("FAIL fake-device: " + ex.Message);
                failed = true;
            }

            if (args != null && args.Length > 0 && !string.IsNullOrEmpty(args[0]))
            {
                try
                {
                    var psi = new ProcessStartInfo(args[0], "--selftest")
                    {
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true
                    };
                    using (Process proc = Process.Start(psi))
                    {
                        proc.WaitForExit(15000);
                        if (proc.ExitCode == 0)
                        {
                            Console.WriteLine("PASS worker-selftest");
                        }
                        else
                        {
                            Console.WriteLine("FAIL worker-selftest (exit " + proc.ExitCode + ")");
                            failed = true;
                        }
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine("FAIL worker-selftest: " + ex.Message);
                    failed = true;
                }
            }

            string hubUrl = AppConfig.Get("TestHubUrl", "http://localhost:5099");
            try
            {
                using (var http = new HttpClient { Timeout = TimeSpan.FromSeconds(3) })
                using (var req = new HttpRequestMessage(HttpMethod.Get, hubUrl.TrimEnd('/') + "/v2/ping"))
                using (HttpResponseMessage resp = http.Send(req))
                {
                    Console.WriteLine("INFO hub-ping: HTTP " + (int)resp.StatusCode);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("INFO hub-ping failed: " + ex.Message);
            }

            return failed ? 1 : 0;
        }
    }
}
