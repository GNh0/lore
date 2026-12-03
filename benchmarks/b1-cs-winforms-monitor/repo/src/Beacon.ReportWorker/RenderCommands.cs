using System;
using System.Collections.Generic;
using System.Configuration;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Text.Json;

namespace Beacon.ReportWorker
{
    public static class RenderCommands
    {
        public static object Ping(JsonElement args)
        {
            return new { version = "2.3.0", pid = Environment.ProcessId };
        }

        public static object RenderCsv(JsonElement args)
        {
            JsonElement columns = RequireArray(args, "columns");
            JsonElement rows = RequireArray(args, "rows");
            string outPath = RequireString(args, "outPath");

            int rowCount = rows.GetArrayLength();
            if (rowCount > 100000)
            {
                throw new WorkerCommandException("행 수가 너무 많습니다. (최대 100000행)");
            }

            string dir = Path.GetDirectoryName(outPath);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            using (var writer = new StreamWriter(outPath, false, new UTF8Encoding(true)))
            {
                writer.NewLine = "\r\n";

                int colIdx = 0;
                foreach (JsonElement col in columns.EnumerateArray())
                {
                    if (colIdx++ > 0) writer.Write(',');
                    writer.Write(EscapeCsv(col.ValueKind == JsonValueKind.Null ? "" : col.ToString()));
                }
                writer.WriteLine();

                foreach (JsonElement row in rows.EnumerateArray())
                {
                    int cellIdx = 0;
                    foreach (JsonElement cell in row.EnumerateArray())
                    {
                        if (cellIdx++ > 0) writer.Write(',');
                        writer.Write(EscapeCsv(cell.ValueKind == JsonValueKind.Null ? "" : cell.ToString()));
                    }
                    writer.WriteLine();
                }
            }

            long bytes = new FileInfo(outPath).Length;
            return new { path = outPath, rows = rowCount, bytes = bytes };
        }

        public static object RenderPdf(JsonElement args)
        {
            JsonElement columns = RequireArray(args, "columns");
            JsonElement rows = RequireArray(args, "rows");
            string outPath = RequireString(args, "outPath");

            int rowCount = rows.GetArrayLength();
            if (rowCount > 20000)
            {
                throw new WorkerCommandException("행 수가 너무 많습니다. (최대 20000행)");
            }

            string exe = ConfigurationManager.AppSettings["PdfConverterExe"];
            if (string.IsNullOrEmpty(exe))
            {
                throw new WorkerCommandException("PDF 변환기가 설정되지 않았습니다.");
            }
            if (!File.Exists(exe))
            {
                throw new WorkerCommandException("PDF 변환기를 찾을 수 없습니다.");
            }

            string title = "보고서";
            if (args.ValueKind == JsonValueKind.Object &&
                args.TryGetProperty("title", out JsonElement titleProp) &&
                titleProp.ValueKind == JsonValueKind.String &&
                !string.IsNullOrEmpty(titleProp.GetString()))
            {
                title = titleProp.GetString();
            }

            string workDir = Environment.GetEnvironmentVariable("BEACON_RW_WORKDIR")
                ?? Path.Combine(Path.GetTempPath(), "beacon-rw");
            Directory.CreateDirectory(workDir);

            string outDir = Path.GetDirectoryName(outPath);
            if (!string.IsNullOrEmpty(outDir))
            {
                Directory.CreateDirectory(outDir);
            }

            string htmlPath = Path.Combine(workDir, Guid.NewGuid().ToString("N") + ".html");
            try
            {
                WriteHtml(htmlPath, title, columns, rows);

                var psi = new ProcessStartInfo(exe, "--quiet \"" + htmlPath + "\" \"" + outPath + "\"")
                {
                    UseShellExecute = false,
                    CreateNoWindow = true
                };

                using (Process proc = Process.Start(psi))
                {
                    if (!proc.WaitForExit(60000))
                    {
                        proc.Kill();
                        throw new WorkerCommandException("PDF 변환 시간이 초과되었습니다.");
                    }
                    if (proc.ExitCode != 0)
                    {
                        throw new WorkerCommandException("PDF 변환에 실패했습니다. (종료 코드 " + proc.ExitCode + ")");
                    }
                }

                if (!File.Exists(outPath))
                {
                    throw new WorkerCommandException("PDF 파일이 만들어지지 않았습니다.");
                }
            }
            finally
            {
                try { File.Delete(htmlPath); } catch (IOException) { }
            }

            long bytes = new FileInfo(outPath).Length;
            return new { path = outPath, rows = rowCount, bytes = bytes };
        }

        private static JsonElement RequireArray(JsonElement args, string name)
        {
            if (args.ValueKind != JsonValueKind.Object ||
                !args.TryGetProperty(name, out JsonElement prop) ||
                prop.ValueKind != JsonValueKind.Array)
            {
                throw new WorkerCommandException("필수 항목이 없습니다: " + name);
            }
            return prop;
        }

        private static string RequireString(JsonElement args, string name)
        {
            if (args.ValueKind != JsonValueKind.Object ||
                !args.TryGetProperty(name, out JsonElement prop) ||
                prop.ValueKind != JsonValueKind.String ||
                string.IsNullOrEmpty(prop.GetString()))
            {
                throw new WorkerCommandException("필수 항목이 없습니다: " + name);
            }
            return prop.GetString();
        }

        private static string EscapeCsv(string field)
        {
            if (field == null) return "";
            if (field.IndexOfAny(new[] { ',', '"', '\r', '\n' }) >= 0)
            {
                return "\"" + field.Replace("\"", "\"\"") + "\"";
            }
            return field;
        }

        private static void WriteHtml(string htmlPath, string title, JsonElement columns, JsonElement rows)
        {
            using (var writer = new StreamWriter(htmlPath, false, new UTF8Encoding(false)))
            {
                writer.WriteLine("<!DOCTYPE html><html><head><meta charset=\"utf-8\"></head><body>");
                writer.Write("<h1>");
                writer.Write(WebUtility.HtmlEncode(title));
                writer.WriteLine("</h1>");
                writer.WriteLine("<table><thead><tr>");
                foreach (JsonElement col in columns.EnumerateArray())
                {
                    writer.Write("<th>");
                    writer.Write(WebUtility.HtmlEncode(col.ValueKind == JsonValueKind.Null ? "" : col.ToString()));
                    writer.Write("</th>");
                }
                writer.WriteLine("</tr></thead><tbody>");
                foreach (JsonElement row in rows.EnumerateArray())
                {
                    writer.Write("<tr>");
                    foreach (JsonElement cell in row.EnumerateArray())
                    {
                        writer.Write("<td>");
                        writer.Write(WebUtility.HtmlEncode(cell.ValueKind == JsonValueKind.Null ? "" : cell.ToString()));
                        writer.Write("</td>");
                    }
                    writer.WriteLine("</tr>");
                }
                writer.WriteLine("</tbody></table></body></html>");
            }
        }
    }
}
