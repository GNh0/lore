using System;
using System.Data;

namespace Beacon.Core.Data
{
    public static class SeqGenerator
    {
        public static string Next(string seqKey, string prefix)
        {
            string date = DateTime.Now.ToString("yyyyMMdd");
            DataTable t = Db.Proc("usp_Seq_Next", ("@SEQ_KEY", seqKey), ("@SEQ_DATE", date));
            int no = Convert.ToInt32(t.Rows[0]["NEXT_NO"]);
            return prefix + date + "-" + no.ToString("D4");
        }
    }
}
