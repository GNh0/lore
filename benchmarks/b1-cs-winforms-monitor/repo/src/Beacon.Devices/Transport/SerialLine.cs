using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Beacon.Devices.Transport
{
    public sealed class SerialLine : IDisposable
    {
        private readonly FileStream _stream;

        private SerialLine(FileStream stream)
        {
            _stream = stream;
        }

        public static void Configure(string port, int baud)
        {
            using (Process p = Process.Start(new ProcessStartInfo("mode.com", port + ": BAUD=" + baud + " PARITY=N DATA=8 STOP=1")
            {
                UseShellExecute = false,
                CreateNoWindow = true
            }))
            {
                if (!p.WaitForExit(5000) || p.ExitCode != 0)
                {
                    throw new DeviceException("직렬 포트를 설정할 수 없습니다: " + port);
                }
            }
        }

        public static SerialLine Open(string port)
        {
            try
            {
                FileStream fs = new FileStream(@"\\.\" + port, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
                return new SerialLine(fs);
            }
            catch (IOException)
            {
                throw new DeviceException("직렬 포트를 열 수 없습니다: " + port);
            }
            catch (UnauthorizedAccessException)
            {
                throw new DeviceException("직렬 포트를 열 수 없습니다: " + port);
            }
        }

        public void Write(string text)
        {
            byte[] bytes = Encoding.ASCII.GetBytes(text);
            _stream.Write(bytes, 0, bytes.Length);
            _stream.Flush();
        }

        public string ReadUntil(char terminator, int timeoutMs)
        {
            StringBuilder sb = new StringBuilder();
            byte[] buf = new byte[1];
            DateTime deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);

            while (true)
            {
                int remaining = (int)(deadline - DateTime.UtcNow).TotalMilliseconds;
                if (remaining <= 0) return null;

                using (var cts = new CancellationTokenSource(remaining))
                {
                    try
                    {
                        Task<int> readTask = _stream.ReadAsync(buf, 0, 1, cts.Token);
                        int n = readTask.GetAwaiter().GetResult();
                        if (n <= 0) return null;
                        char ch = (char)buf[0];
                        if (ch == terminator) return sb.ToString();
                        sb.Append(ch);
                    }
                    catch (OperationCanceledException)
                    {
                        return null;
                    }
                }
            }
        }

        public void Dispose()
        {
            _stream.Dispose();
        }
    }
}
