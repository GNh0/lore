using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Beacon.Core;
using Beacon.Core.Config;

namespace Beacon.Station.Services
{
    public sealed class WorkerResponse
    {
        public string Id { get; set; }
        public bool Ok { get; set; }
        public string Error { get; set; }
        public JsonElement Result { get; set; }
    }

    public class WorkerException : BeaconException
    {
        public WorkerException(string message) : base(message)
        {
        }

        public WorkerException(string message, Exception inner) : base(message, inner)
        {
        }
    }

    public static class WorkerClient
    {
        private static readonly JsonSerializerOptions JsonOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        public static WorkerResponse Send(string command, object payload)
        {
            string exeName = AppConfig.Get("WorkerExe", "beacon-rw.exe");
            string path = Path.Combine(AppContext.BaseDirectory, exeName);
            if (!File.Exists(path))
            {
                throw new WorkerException("보고서 작업기를 찾을 수 없습니다: " + exeName);
            }

            var psi = new ProcessStartInfo
            {
                FileName = path,
                Arguments = "--once",
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardInputEncoding = new UTF8Encoding(false),
                StandardOutputEncoding = Encoding.UTF8
            };

            using (Process proc = Process.Start(psi))
            {
                string reqJson = JsonSerializer.Serialize(new
                {
                    id = Guid.NewGuid().ToString("N"),
                    cmd = command,
                    args = payload
                });
                proc.StandardInput.WriteLine(reqJson);
                proc.StandardInput.Close();

                Task<string> readTask = proc.StandardOutput.ReadLineAsync();
                if (!readTask.Wait(60000))
                {
                    try { proc.Kill(); } catch { }
                    throw new WorkerException("보고서 작업기가 응답하지 않습니다.");
                }

                string line = readTask.Result;
                if (line == null)
                {
                    proc.WaitForExit(2000);
                    throw new WorkerException("보고서 작업기가 비정상 종료했습니다. (종료 코드 " + proc.ExitCode + ")");
                }

                try
                {
                    return JsonSerializer.Deserialize<WorkerResponse>(line, JsonOptions);
                }
                catch (JsonException)
                {
                    throw new WorkerException("보고서 작업기 응답을 해석할 수 없습니다.");
                }
            }
        }
    }
}
