using System;
using System.Configuration;
using System.Data;
using System.Data.Common;

namespace Beacon.Core.Data
{
    public static class Db
    {
        public const string ConnectionName = "StationDb";

        static Db()
        {
            DbProviderFactories.RegisterFactory(
                "Microsoft.Data.SqlClient",
                "Microsoft.Data.SqlClient.SqlClientFactory, Microsoft.Data.SqlClient");
        }

        public static DbConnection Open()
        {
            ConnectionStringSettings cs = ConfigurationManager.ConnectionStrings[ConnectionName];
            DbProviderFactory factory = DbProviderFactories.GetFactory(cs.ProviderName);
            DbConnection conn = factory.CreateConnection();
            conn.ConnectionString = cs.ConnectionString;
            conn.Open();
            return conn;
        }

        public static DataTable Query(string sql, params (string Name, object Value)[] args)
        {
            using (DbConnection conn = Open())
            using (DbCommand cmd = CreateCommand(conn, null, sql, CommandType.Text, args))
            {
                return ReadTable(cmd);
            }
        }

        public static DataTable Query(DbTransaction tran, string sql, params (string Name, object Value)[] args)
        {
            using (DbCommand cmd = CreateCommand(tran.Connection, tran, sql, CommandType.Text, args))
            {
                return ReadTable(cmd);
            }
        }

        public static int Exec(string sql, params (string Name, object Value)[] args)
        {
            using (DbConnection conn = Open())
            using (DbCommand cmd = CreateCommand(conn, null, sql, CommandType.Text, args))
            {
                return cmd.ExecuteNonQuery();
            }
        }

        public static int Exec(DbTransaction tran, string sql, params (string Name, object Value)[] args)
        {
            using (DbCommand cmd = CreateCommand(tran.Connection, tran, sql, CommandType.Text, args))
            {
                return cmd.ExecuteNonQuery();
            }
        }

        public static object Scalar(string sql, params (string Name, object Value)[] args)
        {
            using (DbConnection conn = Open())
            using (DbCommand cmd = CreateCommand(conn, null, sql, CommandType.Text, args))
            {
                return cmd.ExecuteScalar();
            }
        }

        public static object Scalar(DbTransaction tran, string sql, params (string Name, object Value)[] args)
        {
            using (DbCommand cmd = CreateCommand(tran.Connection, tran, sql, CommandType.Text, args))
            {
                return cmd.ExecuteScalar();
            }
        }

        public static DataTable Proc(string procName, params (string Name, object Value)[] args)
        {
            using (DbConnection conn = Open())
            using (DbCommand cmd = CreateCommand(conn, null, procName, CommandType.StoredProcedure, args))
            {
                return ReadTable(cmd);
            }
        }

        public static DataTable Proc(DbTransaction tran, string procName, params (string Name, object Value)[] args)
        {
            using (DbCommand cmd = CreateCommand(tran.Connection, tran, procName, CommandType.StoredProcedure, args))
            {
                return ReadTable(cmd);
            }
        }

        private static DbCommand CreateCommand(
            DbConnection conn,
            DbTransaction tran,
            string text,
            CommandType type,
            (string Name, object Value)[] args)
        {
            DbCommand cmd = conn.CreateCommand();
            cmd.Transaction = tran;
            cmd.CommandText = text;
            cmd.CommandType = type;
            if (args != null)
            {
                foreach (var arg in args)
                {
                    DbParameter p = cmd.CreateParameter();
                    p.ParameterName = arg.Name;
                    p.Value = arg.Value ?? DBNull.Value;
                    cmd.Parameters.Add(p);
                }
            }
            return cmd;
        }

        private static DataTable ReadTable(DbCommand cmd)
        {
            DataTable table = new DataTable();
            using (DbDataReader reader = cmd.ExecuteReader())
            {
                if (reader.FieldCount > 0)
                {
                    table.Load(reader);
                }
            }
            return table;
        }
    }
}
