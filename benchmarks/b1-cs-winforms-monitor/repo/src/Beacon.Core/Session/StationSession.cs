using System;
using System.Security.Cryptography;
using System.Text;

namespace Beacon.Core.Session
{
    public static class StationSession
    {
        public static string UserId { get; private set; }
        public static string UserName { get; private set; }
        public static string Role { get; private set; }

        public static void Set(string userId, string userName, string role)
        {
            UserId = userId;
            UserName = userName;
            Role = role;
        }

        public static void Clear()
        {
            UserId = null;
            UserName = null;
            Role = null;
        }

        public static bool HasRole(string required)
        {
            return Rank(Role) >= Rank(required);
        }

        public static string HashPassword(string plain)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(plain ?? "");
            byte[] hash = SHA256.HashData(bytes);
            return Convert.ToHexString(hash);
        }

        private static int Rank(string role)
        {
            switch (role)
            {
                case "V": return 1;
                case "O": return 2;
                case "A": return 3;
                default: return 0;
            }
        }
    }
}
