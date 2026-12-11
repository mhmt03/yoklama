using System;
using System.Collections.Generic;
using Microsoft.Data.Sqlite;

class Program
{
    static void Main(string[] args)
    {
        var dbPath = @"F:\mehmetg_gmail\developing\react\ogretmenAjanda\server\OgretmenAjanda.Api\ogretmenajanda.db";
        using var conn = new SqliteConnection($"Data Source={dbPath}");
        conn.Open();

        using var cmd = conn.CreateCommand();
        if (args.Length > 0)
        {
            cmd.CommandText = string.Join(" ", args);
            using var reader = cmd.ExecuteReader();
            for (int i = 0; i < reader.FieldCount; i++)
            {
                Console.Write(reader.GetName(i) + "\t");
            }
            Console.WriteLine();
            while (reader.Read())
            {
                for (int i = 0; i < reader.FieldCount; i++)
                {
                    Console.Write(reader[i]?.ToString() + "\t");
                }
                Console.WriteLine();
            }
        }
        else
        {
            cmd.CommandText = "SELECT COUNT(*) FROM Lessons";
            Console.WriteLine($"Total Lessons: {cmd.ExecuteScalar()}");
            cmd.CommandText = "SELECT Id, Name, Grade, SchoolId FROM Lessons LIMIT 50";
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                Console.WriteLine($"{reader["Id"]} | {reader["Name"]} | {reader["Grade"]} | {reader["SchoolId"]}");
            }
        }
    }
}
