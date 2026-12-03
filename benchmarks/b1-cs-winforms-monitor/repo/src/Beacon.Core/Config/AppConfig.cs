using System.Configuration;

namespace Beacon.Core.Config
{
    public static class AppConfig
    {
        public static string Get(string key, string defaultValue = null)
        {
            string value = ConfigurationManager.AppSettings[key];
            return string.IsNullOrEmpty(value) ? defaultValue : value;
        }

        public static int GetInt(string key, int defaultValue)
        {
            string value = Get(key);
            return int.TryParse(value, out int result) ? result : defaultValue;
        }
    }
}
