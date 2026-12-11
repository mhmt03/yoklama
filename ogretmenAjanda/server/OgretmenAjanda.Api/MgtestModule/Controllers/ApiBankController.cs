using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/bank")]
    public class ApiBankController : ControllerBase
    {
        private readonly ServerDbContext _serverDbContext;
        private readonly ISqliteFileService _sqliteService;
        private readonly IEncryptionService _encryptionService;
        private readonly IConfiguration _configuration;

        public ApiBankController(
            ServerDbContext serverDbContext,
            ISqliteFileService sqliteService,
            IEncryptionService encryptionService,
            IConfiguration configuration)
        {
            _serverDbContext = serverDbContext;
            _sqliteService = sqliteService;
            _encryptionService = encryptionService;
            _configuration = configuration;
        }

        public record ExportMgRequest(
            int KullaniciId,
            string BankaAdi,
            List<DersDto>? Dersler,
            List<KonuDto>? Konular,
            List<KazanimDto>? Kazanimlar,
            List<SoruExportDto>? Sorular);

        public record DersDto(int Id, string DersAdi);
        public record KonuDto(int Id, int DersId, string KonuAdi);
        public record KazanimDto(int Id, int KonuId, string KazanimAdi);
        public record SoruExportDto(
            int Id,
            int Sira,
            string? SoruMetni,
            string? SoruResmi,
            bool SoruMetniAyriMi,
            bool SikkarAyriMi,
            string? DogruSik,
            SiklarDto? Siklar,
            string? ZorlukSeviye,
            int DersId,
            int KonuId,
            int KazanimId,
            string? Kaynak,
            string? Etiket,
            string? Aciklama,
            string? CozumLinki);

        public record SiklarDto(string? A, string? B, string? C, string? D, string? E);

        [HttpPost("export-mg")]
        public async Task<IActionResult> ExportMg([FromBody] ExportMgRequest req)
        {
            var bankaAdi = string.IsNullOrWhiteSpace(req.BankaAdi) ? "SoruBankasi" : req.BankaAdi.Trim();
            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            Directory.CreateDirectory(tempFolder);
            var tempPath = Path.Combine(tempFolder, $"export_{Guid.NewGuid():N}.mg");

            try
            {
                var optionsBuilder = new DbContextOptionsBuilder<mgtestDbContext>();
                optionsBuilder.UseSqlite($"Data Source={tempPath};Pooling=False");
                await using (var db = new mgtestDbContext(optionsBuilder.Options))
                {
                    await db.Database.EnsureCreatedAsync();

                    db.DosyaMetadata.Add(new DosyaMetadata
                    {
                        SifreliKullaniciId = (req.KullaniciId > 0 ? req.KullaniciId : 1).ToString(),
                        DosyaId = Guid.NewGuid().ToString("N"),
                        BankaAdi = bankaAdi,
                        OlusturmaTarihi = DateTime.Now,
                        SonDuzenleme = DateTime.Now,
                        DosyaHash = ""
                    });

                    db.BankaAyarlari.Add(new BankaAyarlari
                    {
                        BankaAdi = bankaAdi,
                        VarsayilanSutunSayisi = 2,
                        VarsayilanAnahtarEkle = true
                    });
                    await db.SaveChangesAsync();

                    if (req.Dersler != null && req.Dersler.Any())
                    {
                        foreach (var d in req.Dersler)
                        {
                            db.Dersler.Add(new Ders { Id = d.Id, DersAdi = d.DersAdi, EklemeTarihi = DateTime.Now });
                        }
                        await db.SaveChangesAsync();
                    }

                    if (req.Konular != null && req.Konular.Any())
                    {
                        foreach (var k in req.Konular)
                        {
                            db.Konular.Add(new Konu { Id = k.Id, DersId = k.DersId, KonuAdi = k.KonuAdi, EklemeTarihi = DateTime.Now });
                        }
                        await db.SaveChangesAsync();
                    }

                    if (req.Kazanimlar != null && req.Kazanimlar.Any())
                    {
                        foreach (var kz in req.Kazanimlar)
                        {
                            db.Kazanimlar.Add(new Kazanim { Id = kz.Id, DersId = 1, KonuId = kz.KonuId, KazanimAdi = kz.KazanimAdi, EklemeTarihi = DateTime.Now });
                        }
                        await db.SaveChangesAsync();
                    }

                    if (req.Sorular != null)
                    {
                        int sira = 1;
                        foreach (var s in req.Sorular)
                        {
                            if (!Enum.TryParse<ZorlukSeviye>(s.ZorlukSeviye, true, out var zorluk))
                                zorluk = ZorlukSeviye.orta;

                            db.Sorular.Add(new Soru
                            {
                                SoruMetni = s.SoruMetni ?? "",
                                SoruResmi = s.SoruResmi,
                                SoruMetniAyriMi = s.SoruMetniAyriMi,
                                SikkarAyriMi = s.SikkarAyriMi,
                                DogruCevapSikki = string.IsNullOrWhiteSpace(s.DogruSik) ? "A" : s.DogruSik.Substring(0, 1),
                                ASikkiMetni = s.Siklar?.A ?? "",
                                BSikkiMetni = s.Siklar?.B ?? "",
                                CSikkiMetni = s.Siklar?.C ?? "",
                                DSikkiMetni = s.Siklar?.D ?? "",
                                ESikkiMetni = s.Siklar?.E ?? "",
                                ZorlukSeviye = zorluk,
                                DersId = s.DersId > 0 ? s.DersId : 1,
                                KonuId = s.KonuId > 0 ? s.KonuId : 1,
                                KazanimId = s.KazanimId > 0 ? s.KazanimId : 1,
                                Kaynak = s.Kaynak ?? "",
                                Etiket = s.Etiket ?? "",
                                Aciklama = s.Aciklama ?? "",
                                CozumLinki = s.CozumLinki ?? "",
                                Sira = s.Sira > 0 ? s.Sira : sira,
                                YuklenmeTarihi = DateTime.Now,
                                TarihOlusturma = DateTime.Now
                            });
                            sira++;
                        }
                        await db.SaveChangesAsync();
                    }
                }

                var bytes = await System.IO.File.ReadAllBytesAsync(tempPath);

                // Kullanıcı ID varsa sunucu DB'den VeriTabanSifresi ile şifrele
                if (req.KullaniciId > 0)
                {
                    var kullanici = await _serverDbContext.Kullanicilar.FindAsync(req.KullaniciId);
                    if (kullanici != null && !string.IsNullOrEmpty(kullanici.VeriTabanSifresi))
                    {
                        var key = _encryptionService.GenerateKeyFromPassword(kullanici.VeriTabanSifresi);
                        bytes = _encryptionService.Encrypt(bytes, key);
                    }
                }

                var safeName = string.Join("_", bankaAdi.Split(Path.GetInvalidFileNameChars())) + ".mg";
                return File(bytes, "application/octet-stream", safeName);
            }
            finally
            {
                try
                {
                    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
                    if (System.IO.File.Exists(tempPath)) System.IO.File.Delete(tempPath);
                }
                catch { }
            }
        }

        private static bool IsSqliteBytes(byte[] b)
        {
            if (b.Length < 15) return false;
            var header = System.Text.Encoding.ASCII.GetString(b, 0, 15);
            return header.StartsWith("SQLite format 3");
        }

        private async Task TryDecryptToFileAsync(byte[] rawBytes, string tempPath, int? kullaniciId, string? sifre)
        {
            if (IsSqliteBytes(rawBytes))
            {
                await System.IO.File.WriteAllBytesAsync(tempPath, rawBytes);
                return;
            }

            if (!string.IsNullOrWhiteSpace(sifre))
            {
                try
                {
                    var dec = _encryptionService.Decrypt(rawBytes, _encryptionService.GenerateKeyFromPassword(sifre));
                    if (IsSqliteBytes(dec)) { await System.IO.File.WriteAllBytesAsync(tempPath, dec); return; }
                }
                catch { }
                try
                {
                    var dec = _encryptionService.Decrypt(rawBytes, sifre);
                    if (IsSqliteBytes(dec)) { await System.IO.File.WriteAllBytesAsync(tempPath, dec); return; }
                }
                catch { }
            }

            if (kullaniciId.HasValue && kullaniciId.Value > 0)
            {
                var kullanici = await _serverDbContext.Kullanicilar.FindAsync(kullaniciId.Value);
                if (kullanici != null && !string.IsNullOrEmpty(kullanici.VeriTabanSifresi))
                {
                    var key = _encryptionService.GenerateKeyFromPassword(kullanici.VeriTabanSifresi);
                    var dec = _encryptionService.Decrypt(rawBytes, key);
                    if (IsSqliteBytes(dec)) { await System.IO.File.WriteAllBytesAsync(tempPath, dec); return; }
                }
            }

            throw new Exception("Dosya şifresi çözülemedi veya geçerli bir .mg veritabanı değil.");
        }

        [HttpPost("inspect-mg")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 1024L * 1024L * 1024L * 2L)]
        public async Task<IActionResult> InspectMg(IFormFile dosya, [FromForm] int? kullaniciId, [FromForm] string? sifre)
        {
            if (dosya == null || dosya.Length == 0)
                return BadRequest(new { message = "Dosya seçilmedi." });

            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            Directory.CreateDirectory(tempFolder);
            var tempPath = Path.Combine(tempFolder, $"inspect_{Guid.NewGuid():N}.mg");

            try
            {
                using var ms = new MemoryStream();
                await dosya.CopyToAsync(ms);
                await TryDecryptToFileAsync(ms.ToArray(), tempPath, kullaniciId, sifre);

                var ayarlar = await _sqliteService.GetBankaAyarlari(tempPath);
                var count = await _sqliteService.GetToplamSoruSayisi(tempPath);
                return Ok(new
                {
                    bankaAdi = ayarlar?.BankaAdi ?? Path.GetFileNameWithoutExtension(dosya.FileName),
                    soruSayisi = count
                });
            }
            catch (Exception ex)
            {
                return Ok(new
                {
                    bankaAdi = Path.GetFileNameWithoutExtension(dosya.FileName),
                    soruSayisi = -1,
                    error = ex.Message
                });
            }
            finally
            {
                try
                {
                    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
                    if (System.IO.File.Exists(tempPath)) System.IO.File.Delete(tempPath);
                }
                catch { }
            }
        }

        [HttpPost("open-mg")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 1024L * 1024L * 1024L * 2L)]
        public async Task<IActionResult> OpenMg(IFormFile dosya, [FromForm] int? kullaniciId, [FromForm] string? sifre)
        {
            if (dosya == null || dosya.Length == 0)
                return BadRequest(new { message = "Dosya seçilmedi." });

            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            Directory.CreateDirectory(tempFolder);
            var tempPath = Path.Combine(tempFolder, $"open_{Guid.NewGuid():N}.mg");

            try
            {
                using var ms = new MemoryStream();
                await dosya.CopyToAsync(ms);
                await TryDecryptToFileAsync(ms.ToArray(), tempPath, kullaniciId, sifre);

                var ayarlar = await _sqliteService.GetBankaAyarlari(tempPath);
                var sorular = await _sqliteService.GetSorular(tempPath);

                var dersler = sorular
                    .GroupBy(s => s.DersId)
                    .Select(g => new { id = g.Key, dersAdi = g.First().Ders?.DersAdi ?? "Genel" })
                    .ToList();
                var konular = sorular
                    .GroupBy(s => s.KonuId)
                    .Select(g => new { id = g.Key, dersId = g.First().DersId, konuAdi = g.First().Konu?.KonuAdi ?? "Genel Konu" })
                    .ToList();
                var kazanimlar = sorular
                    .GroupBy(s => s.KazanimId)
                    .Select(g => new { id = g.Key, konuId = g.First().KonuId, kazanimAdi = g.First().Kazanim?.KazanimAdi ?? "Genel Kazanım" })
                    .ToList();

                return Ok(new
                {
                    bankaAdi = ayarlar?.BankaAdi ?? Path.GetFileNameWithoutExtension(dosya.FileName),
                    dersler,
                    konular,
                    kazanimlar,
                    sorular = sorular.Select(s => new
                    {
                        id = s.Id,
                        sira = s.Sira,
                        soruMetni = s.SoruMetni ?? "",
                        soruResmi = s.SoruResmi,
                        soruMetniAyriMi = s.SoruMetniAyriMi,
                        sikkarAyriMi = s.SikkarAyriMi,
                        dogruSik = s.DogruCevapSikki ?? "A",
                        siklar = new
                        {
                            A = s.ASikkiMetni ?? "",
                            B = s.BSikkiMetni ?? "",
                            C = s.CSikkiMetni ?? "",
                            D = s.DSikkiMetni ?? "",
                            E = s.ESikkiMetni ?? ""
                        },
                        zorlukSeviye = s.ZorlukSeviye.ToString(),
                        dersId = s.DersId,
                        dersAdi = s.Ders?.DersAdi ?? "Genel",
                        konuId = s.KonuId,
                        konuAdi = s.Konu?.KonuAdi ?? "Genel Konu",
                        kazanimId = s.KazanimId,
                        kazanimAdi = s.Kazanim?.KazanimAdi ?? "Genel Kazanım",
                        kaynak = s.Kaynak ?? "",
                        etiket = s.Etiket ?? "",
                        aciklama = s.Aciklama ?? "",
                        cozumLinki = s.CozumLinki ?? "",
                        tarihOlusturma = (s.TarihOlusturma ?? DateTime.Now).ToString("o")
                    })
                });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = $"Dosya açılamadı: {ex.Message}" });
            }
            finally
            {
                try
                {
                    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
                    if (System.IO.File.Exists(tempPath)) System.IO.File.Delete(tempPath);
                }
                catch { }
            }
        }
    }
}

