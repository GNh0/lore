using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;

namespace Beacon.ReportWorker
{
    static class Program
    {
        private static string _logPath;

        private static readonly Dictionary<string, Func<JsonElement, object>> Commands = new Dictionary<string, Func<JsonElement, object>>
        {
            ["ping"] = RenderCommands.Ping,
            ["render-csv"] = RenderCommands.RenderCsv,
            ["render-pdf"] = RenderCommands.RenderPdf,
        };

        static int Main(string[] args)
        {
            Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);

            bool once = false;
            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (arg == "--once")
                {
                    once = true;
                }
                else if (arg == "--log")
                {
                    if (i + 1 >= args.Length)
                    {
                        Console.Error.WriteLine("옵션 값이 없습니다: --log");
                        return 2;
                    }
                    _logPath = args[++i];
                }
                else if (arg == "--selftest")
                {
                    return SelfTest();
                }
                else
                {
                    Console.Error.WriteLine("알 수 없는 옵션: " + arg);
                    return 2;
                }
            }

            while (true)
            {
                string line = Console.In.ReadLine();
                if (line == null) return 0;
                if (string.IsNullOrWhiteSpace(line)) continue;

                string responseJson = HandleLine(line);
                Console.Out.WriteLine(responseJson);
                Console.Out.Flush();

                if (once) return 0;
            }
        }

        private static string HandleLine(string line)
        {
            JsonDocument doc;
            try
            {
                doc = JsonDocument.Parse(line);
            }
            catch (JsonException)
            {
                return JsonSerializer.Serialize(new { id = (string)null, ok = false, error = "요청 형식이 올바르지 않습니다." });
            }

            using (doc)
            {
                JsonElement root = doc.RootElement;
                string id = root.ValueKind == JsonValueKind.Object &&
                            root.TryGetProperty("id", out JsonElement idProp) &&
                            idProp.ValueKind == JsonValueKind.String
                    ? idProp.GetString()
                    : null;

                string cmd = root.ValueKind == JsonValueKind.Object &&
                             root.TryGetProperty("cmd", out JsonElement cmdProp) &&
                             cmdProp.ValueKind == JsonValueKind.String
                    ? cmdProp.GetString()
                    : "";

                if (string.IsNullOrEmpty(cmd) || !Commands.TryGetValue(cmd, out Func<JsonElement, object> handler))
                {
                    return JsonSerializer.Serialize(new { id = id, ok = false, error = "알 수 없는 명령: " + cmd });
                }

                JsonElement cmdArgs = default;
                if (root.ValueKind == JsonValueKind.Object && root.TryGetProperty("args", out JsonElement argsProp))
                {
                    cmdArgs = argsProp;
                }

                try
                {
                    object result = handler(cmdArgs);
                    return JsonSerializer.Serialize(new { id = id, ok = true, result = result });
                }
                catch (WorkerCommandException ex)
                {
                    return JsonSerializer.Serialize(new { id = id, ok = false, error = ex.Message });
                }
                catch (Exception ex)
                {
                    Log(ex.ToString());
                    return JsonSerializer.Serialize(new { id = id, ok = false, error = "내부 오류: " + ex.Message });
                }
            }
        }

        private static int SelfTest()
        {
            string tempCsv = Path.Combine(Path.GetTempPath(), "beacon-rw-selftest-" + Guid.NewGuid().ToString("N") + ".csv");
            try
            {
                RenderCommands.Ping(default);
                string sampleJson = JsonSerializer.Serialize(new
                {
                    columns = new[] { "A", "B" },
                    rows = new[] { new[] { "1", "2" } },
                    outPath = tempCsv
                });
                using (JsonDocument doc = JsonDocument.Parse(sampleJson))
                {
                    RenderCommands.RenderCsv(doc.RootElement);
                }
                Console.Out.WriteLine("SELFTEST OK");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Out.WriteLine("SELFTEST FAIL: " + ex.Message);
                return 1;
            }
            finally
            {
                try { if (File.Exists(tempCsv)) File.Delete(tempCsv); } catch (IOException) { }
            }
        }

        private static void Log(string text)
        {
            if (string.IsNullOrEmpty(_logPath)) return;
            try
            {
                File.AppendAllText(_logPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + text + Environment.NewLine);
            }
            catch (IOException)
            {
            }
        }
    }
}
