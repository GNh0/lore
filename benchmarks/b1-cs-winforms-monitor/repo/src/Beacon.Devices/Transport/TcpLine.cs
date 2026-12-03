using System;
using System.IO;
using System.Net.Sockets;
using System.Text;

namespace Beacon.Devices.Transport
{
    public sealed class TcpLine : IDisposable
    {
        private readonly TcpClient _client;
        private readonly NetworkStream _stream;

        private TcpLine(TcpClient client)
        {
            _client = client;
            _stream = client.GetStream();
        }

        public static TcpLine Open(string endpoint, int timeoutMs)
        {
            string[] parts = endpoint.Split(':');
            string host = parts[0].Trim();
            int port = int.Parse(parts[1].Trim());

            TcpClient client = new TcpClient();
            try
            {
                client.Connect(host, port);
                client.ReceiveTimeout = timeoutMs;
                client.SendTimeout = timeoutMs;
                return new TcpLine(client);
            }
            catch (SocketException)
            {
                client.Dispose();
                throw new DeviceException("장비에 연결할 수 없습니다.");
            }
        }

        public string Request(string line)
        {
            try
            {
                byte[] sendBytes = Encoding.ASCII.GetBytes(line + "\r\n");
                _stream.Write(sendBytes, 0, sendBytes.Length);
                _stream.Flush();

                StringBuilder sb = new StringBuilder();
                int b;
                while ((b = _stream.ReadByte()) != -1)
                {
                    if (b == '\n') break;
                    sb.Append((char)b);
                }
                return sb.ToString().Trim();
            }
            catch (IOException)
            {
                throw new DeviceTimeoutException("장비 응답이 없습니다.");
            }
        }

        public void Dispose()
        {
            _stream.Dispose();
            _client.Dispose();
        }
    }
}
