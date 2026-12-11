using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/admin")]
    public class ApiAdminController : ControllerBase
    {
        private readonly ServerDbContext _context;
        private readonly IFileLogService _fileLogService;
        private readonly IBankaDonusturucuService _donusturucuService;
        private readonly ISqliteFileService _sqliteService;
        private readonly IEncryptionService _encryptionService;
        private readonly IConfiguration _configuration;

        public ApiAdminController(
            ServerDbContext context,
            IFileLogService fileLogService,
            IBankaDonusturucuService donusturucuService,
            ISqliteFileService sqliteService,
            IEncryptionService encryptionService,
            IConfiguration configuration)
        {
            _context = context;
            _fileLogService = fileLogService;
            _donusturucuService = donusturucuService;
            _sqliteService = sqliteService;
            _encryptionService = encryptionService;
            _configuration = configuration;
        }

        private async Task<Kullanici?> VerifyAdminAsync()
        {
            var idHeader = Request.Headers["X-Admin-Id"].FirstOrDefault();
            var userHeader = Request.Headers["X-Admin-User"].FirstOrDefault();

            if (!int.TryParse(idHeader, out int adminId) || string.IsNullOrWhiteSpace(userHeader))
            {
                return null;
            }

            return await _context.Kullanicilar.FirstOrDefaultAsync(k =>
                k.Id == adminId &&
                k.KullaniciAdi == userHeader &&
                k.AktifMi &&
                k.KullaniciTuru == KullaniciTuru.admin);
        }

        [HttpGet("users")]
        public async Task<IActionResult> GetUsers()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });

            var users = await _context.Kullanicilar
                .OrderByDescending(k => k.KayitTarihi)
                .Select(k => new
                {
                    id = k.Id,
                    kullaniciAdi = k.KullaniciAdi,
                    ad = k.Ad,
                    soyad = k.Soyad,
                    email = k.Email,
                    kullaniciTuru = k.KullaniciTuru.ToString(),
                    aktifMi = k.AktifMi,
                    kayitTarihi = k.KayitTarihi.ToString("yyyy-MM-dd"),
                    sonKullanmaTarihi = k.SonKullanmaTarihi.ToString("yyyy-MM-dd"),
                    veriTabanSifresi = k.VeriTabanSifresi,
                    soruBankasiYetkisi = k.SoruBankasiYetkisi,
                    optikTasarimYetkisi = k.OptikTasarimYetkisi,
                    optikOkumaYetkisi = k.OptikOkumaYetkisi
                })
                .ToListAsync();

            return Ok(users);
        }

        public record AdminUserSaveRequest(
            int? Id,
            string KullaniciAdi,
            string Ad,
            string Soyad,
            string Email,
            string KullaniciTuru,
            bool AktifMi,
            string? SonKullanmaTarihi,
            string? YeniSifre,
            bool? SoruBankasiYetkisi = null,
            bool? OptikTasarimYetkisi = null,
            bool? OptikOkumaYetkisi = null);

        [HttpPost("users")]
        public async Task<IActionResult> SaveUser([FromBody] AdminUserSaveRequest req)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });

            if (!Enum.TryParse<KullaniciTuru>(req.KullaniciTuru, true, out var tur))
            {
                tur = KullaniciTuru.kisitliUser;
            }

            var kullaniciAdi = req.KullaniciAdi.Trim();
            var email = req.Email.Trim();
            var kullaniciAdiLower = kullaniciAdi.ToLower();
            var emailLower = email.ToLower();

            if (req.Id.HasValue && req.Id.Value > 0)
            {
                var k = await _context.Kullanicilar.FindAsync(req.Id.Value);
                if (k == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

                if (await _context.Kullanicilar.AnyAsync(x => x.Id != k.Id && x.KullaniciAdi.ToLower() == kullaniciAdiLower))
                {
                    return Conflict(new { message = "Bu kullanıcı adı zaten kullanılıyor." });
                }
                if (!string.IsNullOrWhiteSpace(email) && await _context.Kullanicilar.AnyAsync(x => x.Id != k.Id && x.Email.ToLower() == emailLower))
                {
                    return Conflict(new { message = "Bu e-posta adresi zaten kullanılıyor." });
                }

                k.KullaniciAdi = kullaniciAdi;
                k.Ad = req.Ad.Trim();
                k.Soyad = req.Soyad.Trim();
                k.Email = email;
                k.KullaniciTuru = tur;
                k.AktifMi = req.AktifMi;
                if (req.SoruBankasiYetkisi.HasValue) k.SoruBankasiYetkisi = req.SoruBankasiYetkisi.Value;
                if (req.OptikTasarimYetkisi.HasValue) k.OptikTasarimYetkisi = req.OptikTasarimYetkisi.Value;
                if (req.OptikOkumaYetkisi.HasValue) k.OptikOkumaYetkisi = req.OptikOkumaYetkisi.Value;
                if (DateTime.TryParse(req.SonKullanmaTarihi, out var dt))
                {
                    k.SonKullanmaTarihi = dt;
                }
                if (!string.IsNullOrWhiteSpace(req.YeniSifre))
                {
                    k.Sifre = req.YeniSifre;
                }
                await _context.SaveChangesAsync();
                return Ok(new { ok = true, id = k.Id });
            }
            else
            {
                if (string.IsNullOrWhiteSpace(kullaniciAdi) || string.IsNullOrWhiteSpace(req.YeniSifre))
                {
                    return BadRequest(new { message = "Yeni kullanıcı için kullanıcı adı ve şifre zorunludur." });
                }
                if (await _context.Kullanicilar.AnyAsync(x => x.KullaniciAdi.ToLower() == kullaniciAdiLower))
                {
                    return Conflict(new { message = "Bu kullanıcı adı zaten kayıtlı." });
                }
                if (!string.IsNullOrWhiteSpace(email) && await _context.Kullanicilar.AnyAsync(x => x.Email.ToLower() == emailLower))
                {
                    return Conflict(new { message = "Bu e-posta adresi zaten kayıtlı." });
                }
                var yeni = new Kullanici
                {
                    KullaniciAdi = kullaniciAdi,
                    Ad = req.Ad.Trim(),
                    Soyad = req.Soyad.Trim(),
                    Email = email,
                    Sifre = req.YeniSifre,
                    KullaniciTuru = tur,
                    AktifMi = req.AktifMi,
                    KayitTarihi = DateTime.Now,
                    SonKullanmaTarihi = DateTime.TryParse(req.SonKullanmaTarihi, out var dt) ? dt : DateTime.Now.AddDays(7),
                    VeriTabanSifresi = $"{kullaniciAdi}_{Random.Shared.Next(10000, 99999)}"
                };
                _context.Kullanicilar.Add(yeni);
                await _context.SaveChangesAsync();
                return Ok(new { ok = true, id = yeni.Id });
            }
        }

        public record ExtendRequest(int Ay, int? Gun = null);

        [HttpPost("users/{id:int}/extend")]
        public async Task<IActionResult> ExtendUser(int id, [FromBody] ExtendRequest req)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });

            var k = await _context.Kullanicilar.FindAsync(id);
            if (k == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            var baseDate = k.SonKullanmaTarihi > DateTime.Now ? k.SonKullanmaTarihi : DateTime.Now;
            if (req.Gun.HasValue && req.Gun.Value > 0)
            {
                k.SonKullanmaTarihi = baseDate.AddDays(req.Gun.Value);
            }
            else
            {
                k.SonKullanmaTarihi = baseDate.AddMonths(Math.Max(1, req.Ay));
            }
            if (k.KullaniciTuru == KullaniciTuru.kisitliUser)
            {
                k.KullaniciTuru = KullaniciTuru.user;
            }
            await _context.SaveChangesAsync();

            return Ok(new { ok = true, sonKullanmaTarihi = k.SonKullanmaTarihi.ToString("yyyy-MM-dd") });
        }

        [HttpDelete("users/{id:int}")]
        public async Task<IActionResult> DeleteUser(int id)
        {
            var admin = await VerifyAdminAsync();
            if (admin == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            if (admin.Id == id) return BadRequest(new { message = "Kendi hesabınızı silemezsiniz." });

            var k = await _context.Kullanicilar.FindAsync(id);
            if (k == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            _context.Kullanicilar.Remove(k);
            await _context.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        [HttpGet("logs/site")]
        public async Task<IActionResult> GetSiteLogs()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            var content = await _fileLogService.GetSiteLogContent();
            return Ok(new { content });
        }

        [HttpPost("logs/site/clear")]
        public async Task<IActionResult> ClearSiteLogs()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            await _fileLogService.ClearSiteLog();
            return Ok(new { ok = true });
        }

        [HttpGet("logs/files")]
        public async Task<IActionResult> GetFileLogs()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            var content = await _fileLogService.GetLogContent();
            return Ok(new { content });
        }

        [HttpPost("logs/files/clear")]
        public async Task<IActionResult> ClearFileLogs()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            await _fileLogService.ClearDosyaLog();
            return Ok(new { ok = true });
        }

        public record FilePassRequest(string DosyaId, string YeniSifre);

        [HttpPost("logs/files/password")]
        public async Task<IActionResult> UpdateFilePassword([FromBody] FilePassRequest req)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            await _fileLogService.UpdateFilePassword(req.DosyaId, req.YeniSifre);
            return Ok(new { ok = true });
        }

        [HttpGet("banks")]
        public async Task<IActionResult> GetAllBanks()
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });

            var banks = await _context.KullaniciBankalari
                .Include(b => b.Kullanici)
                .OrderByDescending(b => b.SonDuzenleme)
                .Select(b => new
                {
                    id = b.Id,
                    dosyaId = b.DosyaId,
                    bankaAdi = b.BankaAdi,
                    aciklama = b.Aciklama,
                    kullaniciAdi = b.Kullanici != null ? b.Kullanici.KullaniciAdi : "",
                    kullaniciAdSoyad = b.Kullanici != null ? (b.Kullanici.Ad + " " + b.Kullanici.Soyad).Trim() : "",
                    sonDuzenleme = b.SonDuzenleme.HasValue ? b.SonDuzenleme.Value.ToString("yyyy-MM-dd HH:mm") : ""
                })
                .ToListAsync();

            return Ok(banks);
        }

        [HttpPost("banks/open-mg")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 1024L * 1024L * 1024L * 2L)]
        public async Task<IActionResult> OpenMgBank(IFormFile dosya, [FromForm] string? sifre)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            if (dosya == null || dosya.Length == 0) return BadRequest(new { message = "Dosya seçilmedi." });

            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            Directory.CreateDirectory(tempFolder);
            var tempPath = Path.Combine(tempFolder, $"admin_open_{Guid.NewGuid():N}.mg");

            try
            {
                await using (var fs = System.IO.File.Create(tempPath))
                {
                    await dosya.CopyToAsync(fs);
                }

                // Eğer şifreli ise çözmeyi dene
                if (!string.IsNullOrWhiteSpace(sifre))
                {
                    var rawBytes = await System.IO.File.ReadAllBytesAsync(tempPath);
                    var decrypted = _encryptionService.Decrypt(rawBytes, sifre);
                    await System.IO.File.WriteAllBytesAsync(tempPath, decrypted);
                }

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
                if (System.IO.File.Exists(tempPath))
                {
                    System.IO.File.Delete(tempPath);
                }
            }
        }

        [HttpPost("convert/analyze")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 1024L * 1024L * 1024L * 2L)]
        public async Task<IActionResult> AnalyzeSchema(IFormFile dosya)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            if (dosya == null || dosya.Length == 0)
                return BadRequest(new { basarili = false, mesaj = "Lütfen bir veritabanı dosyası seçin." });

            using var stream = dosya.OpenReadStream();
            var sonuc = await _donusturucuService.SemaAnalizEtAsync(stream);
            return Ok(sonuc);
        }

        [HttpPost("convert/run")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = 1024L * 1024L * 1024L * 2L)]
        public async Task<IActionResult> ConvertBank(IFormFile dosya, [FromForm] BankaDonusturmeAyarlari ayarlar)
        {
            var admin = await VerifyAdminAsync();
            if (admin == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });
            if (dosya == null || dosya.Length == 0)
                return BadRequest(new { basarili = false, mesaj = "Lütfen bir veritabanı dosyası seçin." });

            using var stream = dosya.OpenReadStream();
            var sonuc = await _donusturucuService.DonusturAsync(admin.Id, stream, ayarlar);
            return Ok(sonuc);
        }

        [HttpGet("convert/download/{dosyaId}")]
        public async Task<IActionResult> DownloadConverted(string dosyaId)
        {
            if (await VerifyAdminAsync() == null) return Unauthorized(new { message = "Admin yetkisi gerekli." });

            var tempFolder = _configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            var filePath = Path.Combine(tempFolder, $"{dosyaId}.mg");
            if (!System.IO.File.Exists(filePath))
                return NotFound("Dönüştürülen dosya bulunamadı veya süresi doldu.");

            var banka = await _context.KullaniciBankalari.FirstOrDefaultAsync(b => b.DosyaId == dosyaId);
            var fileName = banka != null ? $"{banka.BankaAdi}.mg" : $"{dosyaId}.mg";
            var bytes = await System.IO.File.ReadAllBytesAsync(filePath);
            return File(bytes, "application/octet-stream", fileName);
        }
    }
}
