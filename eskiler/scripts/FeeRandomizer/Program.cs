using System;
using System.Collections.Generic;
using Microsoft.Data.Sqlite;

string dbPath = @"F:\mehmetg_gmail\developing\react\muhasebe\server\MGFinance.Api\App_Data\mgfinance.db";
using var conn = new SqliteConnection($"Data Source={dbPath}");
conn.Open();

// 1. EgitimDonemi listesi
var donemler = new List<(int Id, string Ad)>();
using (var cmd = conn.CreateCommand())
{
    cmd.CommandText = "SELECT Id, Ad FROM EgitimDonemi;";
    using var r = cmd.ExecuteReader();
    while (r.Read())
    {
        donemler.Add((r.GetInt32(0), r.GetString(1)));
    }
}
Console.WriteLine($"Toplam {donemler.Count} dönem bulundu.");
var d2025 = donemler.Find(d => d.Ad.Contains("2025-2026"));
var d2026 = donemler.Find(d => d.Ad.Contains("2026-2027"));

// 2. OgrenciHizmet kayıtlarını al
var hizmetIds = new List<int>();
using (var cmd = conn.CreateCommand())
{
    cmd.CommandText = "SELECT Id FROM OgrenciHizmet;";
    using var r = cmd.ExecuteReader();
    while (r.Read())
    {
        hizmetIds.Add(r.GetInt32(0));
    }
}
Console.WriteLine($"Toplam {hizmetIds.Count} öğrenci hizmeti bulundu.");

var rnd = new Random(42);
for (int i = 0; i < hizmetIds.Count; i++)
{
    int hId = hizmetIds[i];
    // Yarı yarıya dönem ata
    var targetDonem = (i % 2 == 0) ? d2025 : d2026;
    
    // 10.000 ile 500.000 arası 1.000'in katı rastgele ücret
    long ucretTl = rnd.Next(10, 501) * 1000;
    long ucretKurus = ucretTl * 100;
    long resmiKurus = (long)(ucretKurus * 0.4);

    using (var cmd = conn.CreateCommand())
    {
        cmd.CommandText = @"UPDATE OgrenciHizmet 
            SET DonemId = @did, DonemAdi = @dname, GrUcret = @gr, GUcret = @g 
            WHERE Id = @id;";
        cmd.Parameters.AddWithValue("@did", targetDonem.Id);
        cmd.Parameters.AddWithValue("@dname", targetDonem.Ad);
        cmd.Parameters.AddWithValue("@gr", ucretKurus);
        cmd.Parameters.AddWithValue("@g", resmiKurus);
        cmd.Parameters.AddWithValue("@id", hId);
        cmd.ExecuteNonQuery();
    }

    // Taksitleri güncelle
    var taksitIds = new List<int>();
    using (var cmd = conn.CreateCommand())
    {
        cmd.CommandText = "SELECT Id FROM OgrenciTaksit WHERE OgrenciHizmetId = @hid ORDER BY Sira;";
        cmd.Parameters.AddWithValue("@hid", hId);
        using var r = cmd.ExecuteReader();
        while (r.Read()) taksitIds.Add(r.GetInt32(0));
    }
    if (taksitIds.Count > 0)
    {
        long taksitTutar = ucretKurus / taksitIds.Count;
        long taksitResmi = resmiKurus / taksitIds.Count;
        for (int tIdx = 0; tIdx < taksitIds.Count; tIdx++)
        {
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "UPDATE OgrenciTaksit SET Tutar = @tut, ResmiTutar = @res WHERE Id = @tid;";
            cmd.Parameters.AddWithValue("@tut", taksitTutar);
            cmd.Parameters.AddWithValue("@res", taksitResmi);
            cmd.Parameters.AddWithValue("@tid", taksitIds[tIdx]);
            cmd.ExecuteNonQuery();
        }
    }
}

Console.WriteLine("Öğrenci dönemleri ve ücretleri başarıyla rastgele güncellendi!");

// Kontrol raporu
using (var cmd = conn.CreateCommand())
{
    cmd.CommandText = "SELECT DonemAdi, COUNT(*), AVG(GrUcret)/100 FROM OgrenciHizmet GROUP BY DonemAdi;";
    using var r = cmd.ExecuteReader();
    while (r.Read())
    {
        Console.WriteLine($"Dönem: {r.GetString(0)}, Hizmet Sayısı: {r.GetInt32(1)}, Ort Ücret: {r.GetDouble(2):N0} TL");
    }
}

