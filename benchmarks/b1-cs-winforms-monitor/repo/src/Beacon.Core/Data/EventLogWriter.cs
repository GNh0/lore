using System;
using System.IO;
using Beacon.Core.Config;
using Beacon.Core.Session;

namespace Beacon.Core.Data
{
    public static class EventLogWriter
    {
        public static void Write(string type, string source, string message)
        {
            try
            {
                Db.Exec(
                    "INSERT INTO TB_EVENT_LOG (LOG_AT, LOG_TYPE, SOURCE, MESSAGE, USER_ID) VALUES (GETDATE(), @LOG_TYPE, @SOURCE, @MESSAGE, @USER_ID)",
                    ("@LOG_TYPE", type),
                    ("@SOURCE", Cut(source, 50)),
                    ("@MESSAGE", Cut(message, 1000)),
                    ("@USER_ID", StationSession.UserId));
            }
            catch (Exception)
            {
                try
                {
                    string dir = AppConfig.Get("LogDir", "logs");
                    Directory.CreateDirectory(dir);
                    File.AppendAllText(
                        Path.Combine(dir, "beacon_" + DateTime.Now.ToString("yyyyMMdd") + ".log"),
                        DateTime.Now.ToString("HH:mm:ss") + " [" + type + "] " + source + " " + message + Environment.NewLine);
                }
                catch (Exception)
                {
                }
            }
        }

        private static string Cut(string text, int maxLen)
        {
            if (text == null) return "";
            return text.Length <= maxLen ? text : text.Substring(0, maxLen);
        }
    }
}
