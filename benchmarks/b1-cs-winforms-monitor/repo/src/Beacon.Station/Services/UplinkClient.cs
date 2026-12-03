using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using Beacon.Core.Config;

namespace Beacon.Station.Services
{
    public static class UplinkClient
    {
        private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        private const bool UseCompression = false;

        public static int PostMeasurements(string batchNo, string stationId, DataTable rows)
        {
            string url = AppConfig.Get("CentralHubUrl").TrimEnd('/') + "/v2/measurements";

            List<object> items = new List<object>(rows.Rows.Count);
            foreach (DataRow row in rows.Rows)
            {
                items.Add(new
                {
                    id = Convert.ToInt64(row["MEAS_ID"]),
                    deviceId = Convert.ToString(row["DEVICE_ID"]),
                    channel = Convert.ToInt32(row["CH_NO"]),
                    measuredAt = Convert.ToDateTime(row["MEAS_AT"]).ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
                    value = Convert.ToDecimal(row["MEAS_VAL"]),
                    quality = Convert.ToString(row["QUALITY"])
                });
            }

            string json = JsonSerializer.Serialize(new
            {
                stationId = stationId,
                batchNo = batchNo,
                items = items
            });

            var request = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
            request.Headers.Add("X-Hub-Key", AppConfig.Get("HubApiKey"));

            if (UseCompression)
            {
                byte[] raw = Encoding.UTF8.GetBytes(json);
                using (var ms = new MemoryStream())
                {
                    using (var gzip = new GZipStream(ms, CompressionLevel.Fastest, true))
                    {
                        gzip.Write(raw, 0, raw.Length);
                    }
                    var compressed = new ByteArrayContent(ms.ToArray());
                    compressed.Headers.ContentType = new MediaTypeHeaderValue("application/json");
                    compressed.Headers.ContentEncoding.Add("gzip");
                    request.Content = compressed;
                }
            }

            using (HttpResponseMessage response = Http.Send(request))
            {
                return (int)response.StatusCode;
            }
        }

        public static bool Ping()
        {
            try
            {
                var request = new HttpRequestMessage(HttpMethod.Get, AppConfig.Get("CentralHubUrl").TrimEnd('/') + "/v2/ping");
                request.Headers.Add("X-Hub-Key", AppConfig.Get("HubApiKey"));
                using (var cts = new CancellationTokenSource(5000))
                using (HttpResponseMessage response = Http.Send(request, cts.Token))
                {
                    return (int)response.StatusCode >= 200 && (int)response.StatusCode < 300;
                }
            }
            catch (HttpRequestException)
            {
                return false;
            }
            catch (OperationCanceledException)
            {
                return false;
            }
        }
    }
}
