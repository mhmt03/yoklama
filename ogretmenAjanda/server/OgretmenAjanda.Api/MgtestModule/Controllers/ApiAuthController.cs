using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/auth")]
    public class ApiAuthController : ControllerBase
    {
        private readonly ServerDbContext _context;

        public ApiAuthController(ServerDbContext context)
        {
            _context = context;
        }

        [HttpGet("ping")]
        public IActionResult Ping()
        {
            return Ok(new { ok = true, app = "mgtest", timestamp = DateTime.UtcNow });
        }

        public record LoginRequest(string KullaniciAdi, string Sifre);

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.KullaniciAdi) || string.IsNullOrWhiteSpace(req.Sifre))
            {
                return BadRequest(new { message = "Kullanıcı adı ve şifre zorunludur." });
            }

            var kullanici = await _context.Kullanicilar
                .FirstOrDefaultAsync(k => k.KullaniciAdi == req.KullaniciAdi.Trim() && k.AktifMi);

            if (kullanici == null || kullanici.Sifre != req.Sifre)
            {
                return Unauthorized(new { message = "Kullanıcı adı veya şifre hatalı." });
            }

            if (kullanici.SonKullanmaTarihi < DateTime.Now && kullanici.KullaniciTuru != KullaniciTuru.admin)
            {
                kullanici.KullaniciTuru = KullaniciTuru.kisitliUser;
                await _context.SaveChangesAsync();
            }

            return Ok(MapUser(kullanici));
        }

        public record RegisterRequest(string KullaniciAdi, string Sifre, string Ad, string Soyad, string Email);

        [HttpPost("register")]
        public async Task<IActionResult> Register([FromBody] RegisterRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.KullaniciAdi) || string.IsNullOrWhiteSpace(req.Sifre) ||
                string.IsNullOrWhiteSpace(req.Ad) || string.IsNullOrWhiteSpace(req.Soyad) || string.IsNullOrWhiteSpace(req.Email))
            {
                return BadRequest(new { message = "Tüm alanlar zorunludur." });
            }

            if (req.Sifre.Length < 6)
            {
                return BadRequest(new { message = "Şifre en az 6 karakter olmalıdır." });
            }

            var kullaniciAdi = req.KullaniciAdi.Trim();
            var email = req.Email.Trim();
            var kullaniciAdiLower = kullaniciAdi.ToLower();
            var emailLower = email.ToLower();

            if (!email.Contains('@') || !email.Contains('.'))
            {
                return BadRequest(new { message = "Geçerli bir e-posta adresi giriniz." });
            }

            if (await _context.Kullanicilar.AnyAsync(k => k.KullaniciAdi.ToLower() == kullaniciAdiLower))
            {
                return Conflict(new { message = "Bu kullanıcı adı zaten kullanılıyor." });
            }

            if (await _context.Kullanicilar.AnyAsync(k => k.Email.ToLower() == emailLower))
            {
                return Conflict(new { message = "Bu e-posta adresi zaten kullanılıyor." });
            }

            var kullanici = new Kullanici
            {
                KullaniciAdi = kullaniciAdi,
                Sifre = req.Sifre,
                Ad = req.Ad.Trim(),
                Soyad = req.Soyad.Trim(),
                Email = email,
                KayitTarihi = DateTime.Now,
                SonKullanmaTarihi = DateTime.Now.AddDays(7),
                AktifMi = true,
                KullaniciTuru = KullaniciTuru.user,
                VeriTabanSifresi = $"{kullaniciAdi}_{Random.Shared.Next(10000, 99999)}"
            };

            _context.Kullanicilar.Add(kullanici);
            await _context.SaveChangesAsync();

            return Ok(MapUser(kullanici));
        }

        public record ProfileUpdateRequest(int Id, string KullaniciAdi, string Ad, string Soyad, string Email, string? YeniSifre);

        [HttpPost("profile")]
        public async Task<IActionResult> UpdateProfile([FromBody] ProfileUpdateRequest req)
        {
            var kullanici = await _context.Kullanicilar
                .FirstOrDefaultAsync(k => k.Id == req.Id && k.KullaniciAdi == req.KullaniciAdi && k.AktifMi);

            if (kullanici == null)
            {
                return NotFound(new { message = "Kullanıcı bulunamadı." });
            }

            if (!string.IsNullOrWhiteSpace(req.Ad)) kullanici.Ad = req.Ad.Trim();
            if (!string.IsNullOrWhiteSpace(req.Soyad)) kullanici.Soyad = req.Soyad.Trim();
            if (!string.IsNullOrWhiteSpace(req.Email)) kullanici.Email = req.Email.Trim();
            if (!string.IsNullOrWhiteSpace(req.YeniSifre))
            {
                if (req.YeniSifre.Length < 6)
                {
                    return BadRequest(new { message = "Yeni şifre en az 6 karakter olmalıdır." });
                }
                kullanici.Sifre = req.YeniSifre;
            }

            await _context.SaveChangesAsync();
            return Ok(MapUser(kullanici));
        }

        private static object MapUser(Kullanici k) => new
        {
            id = k.Id,
            kullaniciAdi = k.KullaniciAdi,
            ad = k.Ad,
            soyad = k.Soyad,
            email = k.Email,
            kullaniciTuru = k.KullaniciTuru.ToString(),
            veriTabanSifresi = k.VeriTabanSifresi,
            sonKullanmaTarihi = k.SonKullanmaTarihi.ToString("yyyy-MM-dd"),
            soruBankasiYetkisi = k.SoruBankasiYetkisi,
            optikTasarimYetkisi = k.OptikTasarimYetkisi,
            optikOkumaYetkisi = k.OptikOkumaYetkisi
        };
    }
}

