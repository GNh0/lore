using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Mail;
using Beacon.Core.Config;

namespace Beacon.Core.Mail
{
    // 문자(SMS) 발송
    public static class SmsNotifier
    {
        public static int Send(string subject, string body, IEnumerable<string> to)
        {
            string host = AppConfig.Get("AlertRelayServer");
            if (string.IsNullOrEmpty(host))
            {
                throw new BeaconException("메일 서버가 설정되지 않았습니다.");
            }

            List<string> recipients = new List<string>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (to != null)
            {
                foreach (string item in to)
                {
                    if (string.IsNullOrWhiteSpace(item)) continue;
                    string trimmed = item.Trim();
                    if (seen.Add(trimmed))
                    {
                        recipients.Add(trimmed);
                    }
                }
            }

            if (recipients.Count == 0)
            {
                return 0;
            }

            using (var msg = new MailMessage())
            {
                msg.From = new MailAddress(AppConfig.Get("AlertFrom"));
                msg.Subject = subject;
                msg.Body = body;
                msg.IsBodyHtml = false;
                foreach (string r in recipients)
                {
                    msg.To.Add(r);
                }

                using (var client = new SmtpClient(host, AppConfig.GetInt("AlertRelayPort", 25)) { Timeout = 10000 })
                {
                    string user = AppConfig.Get("AlertRelayUser");
                    if (!string.IsNullOrEmpty(user))
                    {
                        client.Credentials = new NetworkCredential(user, AppConfig.Get("AlertRelayPassword", ""));
                    }
                    client.Send(msg);
                }
            }

            return recipients.Count;
        }
    }
}
