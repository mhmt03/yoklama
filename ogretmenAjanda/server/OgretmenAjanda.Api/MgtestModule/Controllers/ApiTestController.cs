using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/tests")]
    [Route("api/mgtest/tests")]
    public class ApiTestController : ControllerBase
    {
        private readonly ServerDbContext _context;
        private readonly ISqliteFileService _sqliteService;
        private readonly IEncryptionService _encryptionService;
        private readonly IConfiguration _configuration;

        public ApiTestController(
            ServerDbContext context,
            ISqliteFileService sqliteService,
            IEncryptionService encryptionService,
            IConfiguration configuration)
        {
            _context = context;
            _sqliteService = sqliteService;
            _encryptionService = encryptionService;
            _configuration = configuration;
        }

        [HttpGet]
        public async Task<IActionResult> List([FromQuery] int? kullaniciId)
        {
            var query = _context.KayitliTestler.AsNoTracking().AsQueryable();
            if (kullaniciId.HasValue && kullaniciId.Value > 0)
            {
                query = query.Where(t => t.KullaniciId == kullaniciId.Value || t.KullaniciId == 0);
            }

            var items = await query
                .OrderByDescending(t => t.GuncellemeTarihi)
                .Select(t => new
                {
                    id = t.Id,
                    kullaniciId = t.KullaniciId,
                    testAdi = t.TestAdi,
                    dersAdi = t.DersAdi,
                    soruSayisi = t.SoruSayisi,
                    grupSayisi = t.GrupSayisi,
                    cevapAnahtariA = t.CevapAnahtariA,
                    cevapAnahtariB = t.CevapAnahtariB,
                    cevapAnahtariC = t.CevapAnahtariC,
                    cevapAnahtariD = t.CevapAnahtariD,
                    olusturmaTarihi = t.OlusturmaTarihi.ToString("yyyy-MM-dd HH:mm"),
                    guncellemeTarihi = t.GuncellemeTarihi.ToString("yyyy-MM-dd HH:mm")
                })
                .ToListAsync();

            return Ok(items);
        }

        public class SaveTestRequest
        {
            public int? Id { get; set; }
            public int KullaniciId { get; set; }
            public string TestAdi { get; set; } = string.Empty;
            public string? DersAdi { get; set; }
            public int SoruSayisi { get; set; }
            public int GrupSayisi { get; set; } = 1;
            public string CevapAnahtariA { get; set; } = string.Empty;
            public string? CevapAnahtariB { get; set; }
            public string? CevapAnahtariC { get; set; }
            public string? CevapAnahtariD { get; set; }
        }

        [HttpPost]
        public async Task<IActionResult> Save([FromBody] SaveTestRequest req)
        {
            if (req == null || string.IsNullOrWhiteSpace(req.TestAdi))
            {
                return BadRequest(new { message = "Test adı zorunludur." });
            }

            string cleanKey(string? k) => (k ?? string.Empty).Trim().ToUpperInvariant();

            KayitliTest? entity = null;
            if (req.Id.HasValue && req.Id.Value > 0)
            {
                entity = await _context.KayitliTestler.FindAsync(req.Id.Value);
            }

            if (entity == null)
            {
                entity = new KayitliTest
                {
                    KullaniciId = req.KullaniciId,
                    TestAdi = req.TestAdi.Trim(),
                    DersAdi = string.IsNullOrWhiteSpace(req.DersAdi) ? null : req.DersAdi.Trim(),
                    SoruSayisi = Math.Max(1, req.SoruSayisi),
                    GrupSayisi = Math.Clamp(req.GrupSayisi, 1, 4),
                    CevapAnahtariA = cleanKey(req.CevapAnahtariA),
                    CevapAnahtariB = string.IsNullOrWhiteSpace(req.CevapAnahtariB) ? null : cleanKey(req.CevapAnahtariB),
                    CevapAnahtariC = string.IsNullOrWhiteSpace(req.CevapAnahtariC) ? null : cleanKey(req.CevapAnahtariC),
                    CevapAnahtariD = string.IsNullOrWhiteSpace(req.CevapAnahtariD) ? null : cleanKey(req.CevapAnahtariD),
                    OlusturmaTarihi = DateTime.Now,
                    GuncellemeTarihi = DateTime.Now
                };
                _context.KayitliTestler.Add(entity);
            }
            else
            {
                if (req.KullaniciId > 0 && entity.KullaniciId > 0 && entity.KullaniciId != req.KullaniciId)
                {
                    return Forbid();
                }
                entity.TestAdi = req.TestAdi.Trim();
                entity.DersAdi = string.IsNullOrWhiteSpace(req.DersAdi) ? null : req.DersAdi.Trim();
                entity.SoruSayisi = Math.Max(1, req.SoruSayisi);
                entity.GrupSayisi = Math.Clamp(req.GrupSayisi, 1, 4);
                entity.CevapAnahtariA = cleanKey(req.CevapAnahtariA);
                entity.CevapAnahtariB = string.IsNullOrWhiteSpace(req.CevapAnahtariB) ? null : cleanKey(req.CevapAnahtariB);
                entity.CevapAnahtariC = string.IsNullOrWhiteSpace(req.CevapAnahtariC) ? null : cleanKey(req.CevapAnahtariC);
                entity.CevapAnahtariD = string.IsNullOrWhiteSpace(req.CevapAnahtariD) ? null : cleanKey(req.CevapAnahtariD);
                entity.GuncellemeTarihi = DateTime.Now;
            }

            await _context.SaveChangesAsync();

            return Ok(new
            {
                id = entity.Id,
                kullaniciId = entity.KullaniciId,
                testAdi = entity.TestAdi,
                dersAdi = entity.DersAdi,
                soruSayisi = entity.SoruSayisi,
                grupSayisi = entity.GrupSayisi,
                cevapAnahtariA = entity.CevapAnahtariA,
                cevapAnahtariB = entity.CevapAnahtariB,
                cevapAnahtariC = entity.CevapAnahtariC,
                cevapAnahtariD = entity.CevapAnahtariD,
                guncellemeTarihi = entity.GuncellemeTarihi.ToString("yyyy-MM-dd HH:mm")
            });
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, [FromQuery] int? kullaniciId)
        {
            var entity = await _context.KayitliTestler.FindAsync(id);
            if (entity == null) return NotFound();

            if (kullaniciId.HasValue && kullaniciId.Value > 0 && entity.KullaniciId > 0 && entity.KullaniciId != kullaniciId.Value)
            {
                return Forbid();
            }

            _context.KayitliTestler.Remove(entity);
            await _context.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        [HttpPost("from-mg")]
        [DisableRequestSizeLimit]
        public async Task<IActionResult> ParseFromMg(IFormFile dosya, [FromForm] string? sifre)
        {
            if (dosya == null || dosya.Length == 0)
                return BadRequest(new { message = "Lütfen bir .mg dosyası seçin." });

            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            Directory.CreateDirectory(tempFolder);
            var tempPath = Path.Combine(tempFolder, $"test_mg_{Guid.NewGuid():N}.mg");

            try
            {
                await using (var fs = System.IO.File.Create(tempPath))
                {
                    await dosya.CopyToAsync(fs);
                }

                if (!string.IsNullOrWhiteSpace(sifre))
                {
                    var rawBytes = await System.IO.File.ReadAllBytesAsync(tempPath);
                    var decrypted = _encryptionService.Decrypt(rawBytes, sifre);
                    await System.IO.File.WriteAllBytesAsync(tempPath, decrypted);
                }

                var ayarlar = await _sqliteService.GetBankaAyarlari(tempPath);
                var sorular = (await _sqliteService.GetSorular(tempPath))
                    .OrderBy(s => s.Sira)
                    .ThenBy(s => s.Id)
                    .ToList();

                if (sorular.Count == 0)
                    return BadRequest(new { message = "Seçilen .mg dosyasında soru bulunamadı." });

                var cevapAnahtariA = string.Concat(sorular.Select(s =>
                    string.IsNullOrWhiteSpace(s.DogruCevapSikki) ? "A" : s.DogruCevapSikki.Trim().Substring(0, 1).ToUpperInvariant()));

                var dersler = sorular
                    .Select(s => s.Ders?.DersAdi)
                    .Where(x => !string.IsNullOrWhiteSpace(x))
                    .Distinct()
                    .ToList();

                var soruDetaylari = sorular.Select((s, idx) => new
                {
                    soruNo = idx + 1,
                    dersAdi = s.Ders?.DersAdi ?? "Genel",
                    konuAdi = s.Konu?.KonuAdi ?? "Genel Konu",
                    kazanimAdi = s.Kazanim?.KazanimAdi ?? "Genel Kazanım",
                    dogruSik = string.IsNullOrWhiteSpace(s.DogruCevapSikki) ? "A" : s.DogruCevapSikki.Trim().Substring(0, 1).ToUpperInvariant()
                }).ToList();

                return Ok(new
                {
                    id = -Math.Abs((int)(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() % int.MaxValue)),
                    kullaniciId = 0,
                    testAdi = ayarlar?.BankaAdi ?? Path.GetFileNameWithoutExtension(dosya.FileName),
                    dersAdi = string.Join(", ", dersler),
                    soruSayisi = sorular.Count,
                    grupSayisi = 1,
                    cevapAnahtariA,
                    soruDetaylari
                });
            }
            catch
            {
                return BadRequest(new { message = ".mg dosyası okunamadı. Dosya şifreli ise şifresini girerek tekrar deneyin." });
            }
            finally
            {
                try { if (System.IO.File.Exists(tempPath)) System.IO.File.Delete(tempPath); } catch { }
            }
        }
    }
}
