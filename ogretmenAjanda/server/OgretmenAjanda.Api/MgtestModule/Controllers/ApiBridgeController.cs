using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/bridge")]
    public class ApiBridgeController : ControllerBase
    {
        private readonly ServerDbContext _context;
        private readonly IConfiguration _config;
        private readonly IMemoryCache _cache;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IFileLogService _fileLogService;

        public ApiBridgeController(
            ServerDbContext context,
            IConfiguration config,
            IMemoryCache cache,
            IHttpClientFactory httpClientFactory,
            IFileLogService fileLogService)
        {
            _context = context;
            _config = config;
            _cache = cache;
            _httpClientFactory = httpClientFactory;
            _fileLogService = fileLogService;
        }

        private string GetClientIp() =>
            HttpContext.Connection.RemoteIpAddress?.ToString() ?? "local";

        private string SharedSecret =>
            _config["Bridge:SharedSecret"] ?? "MGTEST_OGRETMENAJANDA_BRIDGE_2026_SECRET";

        private string DefaultOgretmenAjandaUrl =>
            (_config["Bridge:OgretmenAjandaBaseUrl"] ?? "https://ogretmenajanda.runasp.net").TrimEnd('/');

        private string DefaultMgtestPublicUrl =>
            (_config["Bridge:MgtestPublicUrl"] ?? "http://mehmetg.tryasp.net").TrimEnd('/');

        private int SessionTtlMinutes =>
            Math.Max(15, _config.GetValue<int?>("Bridge:SessionTtlMinutes") ?? 180);

        [HttpGet("config")]
        public IActionResult GetConfig()
        {
            return Ok(new
            {
                ogretmenAjandaBaseUrl = DefaultOgretmenAjandaUrl,
                mgtestPublicUrl = DefaultMgtestPublicUrl
            });
        }

        public record BridgeLoginRequest(string KullaniciAdi, string Sifre);

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] BridgeLoginRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.KullaniciAdi) || string.IsNullOrWhiteSpace(req.Sifre))
            {
                return BadRequest(new { message = "mgtest kullanıcı adı ve şifre zorunludur." });
            }

            var kullanici = await _context.Kullanicilar
                .FirstOrDefaultAsync(k => k.KullaniciAdi == req.KullaniciAdi.Trim() && k.AktifMi);

            if (kullanici == null || kullanici.Sifre != req.Sifre)
            {
                return Unauthorized(new { message = "mgtest kullanıcı adı veya şifre hatalı." });
            }

            bool isExpired = kullanici.SonKullanmaTarihi < DateTime.Now && kullanici.KullaniciTuru != KullaniciTuru.admin;
            if (isExpired)
            {
                return StatusCode(403, new { message = "mgtest kullanım süreniz dolmuş. Lütfen yönetici ile iletişime geçin." });
            }

            string payload = $"{kullanici.Id}|{kullanici.KullaniciAdi}|{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
            string sig = ComputeHmac(payload, SharedSecret);
            string bridgeToken = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{payload}|{sig}"));

            await _fileLogService.LogSiteActivity(kullanici.KullaniciAdi, GetClientIp(), "BRIDGE_LOGIN", "/api/mgtest/bridge/login");

            return Ok(new
            {
                bridgeToken,
                user = new
                {
                    id = kullanici.Id,
                    kullaniciAdi = kullanici.KullaniciAdi,
                    ad = kullanici.Ad,
                    soyad = kullanici.Soyad,
                    email = kullanici.Email,
                    kullaniciTuru = kullanici.KullaniciTuru.ToString(),
                    veriTabanSifresi = kullanici.VeriTabanSifresi,
                    sonKullanmaTarihi = kullanici.SonKullanmaTarihi.ToString("yyyy-MM-dd"),
                    soruBankasiYetkisi = kullanici.SoruBankasiYetkisi || kullanici.KullaniciTuru == KullaniciTuru.admin,
                    optikTasarimYetkisi = kullanici.OptikTasarimYetkisi || kullanici.KullaniciTuru == KullaniciTuru.admin,
                    optikOkumaYetkisi = kullanici.OptikOkumaYetkisi || kullanici.KullaniciTuru == KullaniciTuru.admin
                }
            });
        }

        public class BridgeLessonDto
        {
            public string Ad { get; set; } = string.Empty;
            public string? DersGrubu { get; set; }
            public int SoruSayisi { get; set; } = 20;
        }

        public class BridgeStudentDto
        {
            public string Ad { get; set; } = string.Empty;
            public string Soyad { get; set; } = string.Empty;
            public string Numara { get; set; } = string.Empty;
            public string? Sinif { get; set; }
            public string? Sube { get; set; }
        }

        public class BridgeExamSessionRequest
        {
            public string? BridgeToken { get; set; }
            public string Mode { get; set; } = "optik-design"; // optik-design | optik-scan | bank
            public string? SinavId { get; set; }
            public string? SinavAdi { get; set; }
            public string? OkulAdi { get; set; }
            public string? KitapcikTurleri { get; set; }
            public bool KisiyeOzelMi { get; set; } = false;
            public string? SablonKodu { get; set; }
            public string? SablonJson { get; set; }
            public string? CallbackBaseUrl { get; set; }
            public List<BridgeLessonDto> Dersler { get; set; } = new();
            public List<BridgeStudentDto> Students { get; set; } = new();
        }

        private class CachedBridgeSession
        {
            public string SessionToken { get; set; } = string.Empty;
            public int KullaniciId { get; set; }
            public string Mode { get; set; } = "optik-design";
            public string? SinavId { get; set; }
            public string? SinavAdi { get; set; }
            public string? OkulAdi { get; set; }
            public string? KitapcikTurleri { get; set; }
            public bool KisiyeOzelMi { get; set; }
            public string? SablonKodu { get; set; }
            public string? SablonJson { get; set; }
            public string CallbackBaseUrl { get; set; } = string.Empty;
            public List<BridgeLessonDto> Dersler { get; set; } = new();
            public List<BridgeStudentDto> Students { get; set; } = new();
        }

        [HttpPost("exam-session")]
        public async Task<IActionResult> CreateExamSession([FromBody] BridgeExamSessionRequest req)
        {
            int userId = 0;
            if (!string.IsNullOrWhiteSpace(req.BridgeToken))
            {
                if (!TryValidateBridgeToken(req.BridgeToken, out userId))
                {
                    return Unauthorized(new { message = "Geçersiz veya süresi dolmuş mgtest köprü anahtarı." });
                }
            }
            else if (Request.Headers.TryGetValue("X-Bridge-Secret", out var secretHdr) && secretHdr == SharedSecret)
            {
                userId = 0;
            }
            else
            {
                return Unauthorized(new { message = "Köprü oturumu için kimlik doğrulaması gerekli." });
            }

            if (userId > 0)
            {
                var k = await _context.Kullanicilar.FindAsync(userId);
                if (k == null || !k.AktifMi)
                    return Unauthorized(new { message = "mgtest kullanıcısı aktif değil." });

                bool isAdmin = k.KullaniciTuru == KullaniciTuru.admin;
                if (req.Mode == "optik-design" && !isAdmin && !k.OptikTasarimYetkisi)
                    return StatusCode(403, new { message = "Bu kullanıcının optik form tasarım yetkisi yok." });
                if (req.Mode == "optik-scan" && !isAdmin && !k.OptikOkumaYetkisi)
                    return StatusCode(403, new { message = "Bu kullanıcının optik form okutma yetkisi yok." });
                if (req.Mode == "bank" && !isAdmin && !k.SoruBankasiYetkisi)
                    return StatusCode(403, new { message = "Bu kullanıcının soru bankası yetkisi yok." });
            }

            string token = Guid.NewGuid().ToString("N");
            string callbackBase = !string.IsNullOrWhiteSpace(req.CallbackBaseUrl)
                ? req.CallbackBaseUrl.TrimEnd('/')
                : DefaultOgretmenAjandaUrl;

            var session = new CachedBridgeSession
            {
                SessionToken = token,
                KullaniciId = userId,
                Mode = req.Mode,
                SinavId = req.SinavId,
                SinavAdi = req.SinavAdi,
                OkulAdi = req.OkulAdi,
                KitapcikTurleri = req.KitapcikTurleri,
                KisiyeOzelMi = req.KisiyeOzelMi,
                SablonKodu = req.SablonKodu,
                SablonJson = req.SablonJson,
                CallbackBaseUrl = callbackBase,
                Dersler = req.Dersler ?? new(),
                Students = req.Students ?? new()
            };

            _cache.Set($"bridge_sess_{token}", session, TimeSpan.FromMinutes(SessionTtlMinutes));

            string actorName = $"uid:{userId}";
            if (userId > 0)
            {
                var u = await _context.Kullanicilar.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
                if (u != null) actorName = u.KullaniciAdi;
            }
            await _fileLogService.LogSiteActivity(actorName, GetClientIp(), $"BRIDGE_SESSION:{req.Mode}", $"/api/mgtest/bridge/exam-session ({req.SinavAdi ?? "-"})");

            string baseLaunch = $"{Request.Scheme}://{Request.Host}".TrimEnd('/');
            if (string.IsNullOrWhiteSpace(Request.Host.Value))
            {
                baseLaunch = DefaultMgtestPublicUrl;
            }

            return Ok(new
            {
                sessionToken = token,
                launchUrl = $"{baseLaunch}/mgtest/?bridgeSession={token}&mode={Uri.EscapeDataString(req.Mode)}"
            });
        }

        [HttpGet("exam-session/{token}")]
        public async Task<IActionResult> GetExamSession(string token)
        {
            if (!_cache.TryGetValue<CachedBridgeSession>($"bridge_sess_{token}", out var session) || session == null)
            {
                return NotFound(new { message = "Köprü oturumu bulunamadı veya süresi doldu." });
            }

            object? userObj = null;
            if (session.KullaniciId > 0)
            {
                var k = await _context.Kullanicilar.FindAsync(session.KullaniciId);
                if (k != null && k.AktifMi)
                {
                    bool isAdmin = k.KullaniciTuru == KullaniciTuru.admin;
                    userObj = new
                    {
                        id = k.Id,
                        kullaniciAdi = k.KullaniciAdi,
                        ad = k.Ad,
                        soyad = k.Soyad,
                        email = k.Email,
                        kullaniciTuru = k.KullaniciTuru.ToString(),
                        veriTabanSifresi = k.VeriTabanSifresi,
                        sonKullanmaTarihi = k.SonKullanmaTarihi.ToString("yyyy-MM-dd"),
                        soruBankasiYetkisi = k.SoruBankasiYetkisi || isAdmin,
                        optikTasarimYetkisi = k.OptikTasarimYetkisi || isAdmin,
                        optikOkumaYetkisi = k.OptikOkumaYetkisi || isAdmin
                    };
                }
            }

            return Ok(new
            {
                sessionToken = session.SessionToken,
                mode = session.Mode,
                sinavId = session.SinavId,
                sinavAdi = session.SinavAdi,
                okulAdi = session.OkulAdi,
                kitapcikTurleri = session.KitapcikTurleri,
                kisiyeOzelMi = session.KisiyeOzelMi,
                sablonKodu = session.SablonKodu,
                sablonJson = session.SablonJson,
                callbackBaseUrl = session.CallbackBaseUrl,
                dersler = session.Dersler,
                students = session.Students,
                user = userObj
            });
        }

        public class PushTemplateRequest
        {
            public string SessionToken { get; set; } = string.Empty;
            public string SablonKodu { get; set; } = string.Empty;
            public string SablonJson { get; set; } = string.Empty;
        }

        [HttpPost("push-template")]
        public async Task<IActionResult> PushTemplate([FromBody] PushTemplateRequest req)
        {
            if (!_cache.TryGetValue<CachedBridgeSession>($"bridge_sess_{req.SessionToken}", out var session) || session == null)
            {
                return NotFound(new { message = "Köprü oturumu bulunamadı veya süresi doldu." });
            }

            session.SablonKodu = req.SablonKodu;
            session.SablonJson = req.SablonJson;

            var targetUrl = $"{session.CallbackBaseUrl}/api/Optik/bridge-link-template";
            var client = _httpClientFactory.CreateClient();
            using var msg = new HttpRequestMessage(HttpMethod.Post, targetUrl);
            msg.Headers.Add("X-Bridge-Secret", SharedSecret);
            msg.Content = new StringContent(JsonSerializer.Serialize(new
            {
                sinavId = session.SinavId,
                sablonKodu = req.SablonKodu,
                sablonJson = req.SablonJson
            }), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(msg);
            var body = await resp.Content.ReadAsStringAsync();
            if (!resp.IsSuccessStatusCode)
            {
                return StatusCode((int)resp.StatusCode, new { message = $"Öğretmen Ajandası şablon bağlantısı başarısız: {body}" });
            }

            await _fileLogService.LogSiteActivity($"uid:{session.KullaniciId}", GetClientIp(), "BRIDGE_PUSH_TEMPLATE", $"/api/mgtest/bridge/push-template (Sablon: {req.SablonKodu})");

            return Ok(new { ok = true, message = "Optik şablon sınava bağlandı.", response = body });
        }

        public class PushResultsRequest
        {
            public string SessionToken { get; set; } = string.Empty;
            public string SablonKodu { get; set; } = string.Empty;
            public List<OptikScanResultDto> Results { get; set; } = new();
        }

        [HttpPost("push-results")]
        public async Task<IActionResult> PushResults([FromBody] PushResultsRequest req)
        {
            if (!_cache.TryGetValue<CachedBridgeSession>($"bridge_sess_{req.SessionToken}", out var session) || session == null)
            {
                return NotFound(new { message = "Köprü oturumu bulunamadı veya süresi doldu." });
            }

            var targetUrl = $"{session.CallbackBaseUrl}/api/Optik/bridge-evaluate";
            var client = _httpClientFactory.CreateClient();
            using var msg = new HttpRequestMessage(HttpMethod.Post, targetUrl);
            msg.Headers.Add("X-Bridge-Secret", SharedSecret);
            msg.Content = new StringContent(JsonSerializer.Serialize(new
            {
                sinavId = session.SinavId,
                sablonKodu = req.SablonKodu,
                results = req.Results
            }), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(msg);
            var body = await resp.Content.ReadAsStringAsync();
            if (!resp.IsSuccessStatusCode)
            {
                return StatusCode((int)resp.StatusCode, new { message = $"Sonuçlar Öğretmen Ajandasına aktarılamadı: {body}" });
            }

            return Ok(new { ok = true, message = "Okuma sonuçları Öğretmen Ajandasına doğrudan işlendi.", response = body });
        }

        private static string ComputeHmac(string data, string secret)
        {
            using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
            return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(data)));
        }

        private bool TryValidateBridgeToken(string token, out int userId)
        {
            userId = 0;
            try
            {
                var raw = Encoding.UTF8.GetString(Convert.FromBase64String(token));
                var parts = raw.Split('|');
                if (parts.Length != 4) return false;
                if (!int.TryParse(parts[0], out userId)) return false;
                string payload = $"{parts[0]}|{parts[1]}|{parts[2]}";
                string expected = ComputeHmac(payload, SharedSecret);
                return CryptographicOperations.FixedTimeEquals(
                    Encoding.UTF8.GetBytes(expected),
                    Encoding.UTF8.GetBytes(parts[3]));
            }
            catch
            {
                return false;
            }
        }
    }
}
