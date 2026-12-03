using System;
using System.Data;
using System.Globalization;
using System.IO;
using System.Text;

namespace Beacon.Core.Util
{
    public static class CsvWriter
    {
        public static void Write(string path, DataTable table)
        {
            using (var writer = new StreamWriter(path, false, new UTF8Encoding(true)))
            {
                writer.NewLine = "\r\n";

                for (int c = 0; c < table.Columns.Count; c++)
                {
                    if (c > 0) writer.Write(',');
                    writer.Write(Escape(table.Columns[c].ColumnName));
                }
                writer.WriteLine();

                foreach (DataRow row in table.Rows)
                {
                    for (int c = 0; c < table.Columns.Count; c++)
                    {
                        if (c > 0) writer.Write(',');
                        object val = row[c];
                        string text;
                        if (val == null || val == DBNull.Value)
                        {
                            text = "";
                        }
                        else if (val is DateTime dt)
                        {
                            text = dt.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
                        }
                        else
                        {
                            text = Convert.ToString(val, CultureInfo.InvariantCulture);
                        }
                        writer.Write(Escape(text));
                    }
                    writer.WriteLine();
                }
            }
        }

        private static string Escape(string field)
        {
            if (field == null) return "";
            if (field.IndexOfAny(new[] { ',', '"', '\r', '\n' }) >= 0)
            {
                return "\"" + field.Replace("\"", "\"\"") + "\"";
            }
            return field;
        }
    }
}
