using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Models;
using OgretmenAjanda.Api.Services;

namespace OgretmenAjanda.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class MgtestBridgeController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IConfiguration _config;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IMgtestSyncService _mgtestSync;
        private readonly IAuditLogService _auditLogService;

        public MgtestBridgeController(
            AppDbContext context,
            IConfiguration config,
            IHttpClientFactory httpClientFactory,
            IMgtestSyncService mgtestSync,
            IAuditLogService auditLogService)
        {
            _context = context;
            _config = config;
            _httpClientFactory = httpClientFactory;
            _mgtestSync = mgtestSync;
            _auditLogService = auditLogService;
        }

        private async Task LogBridgeAuditAsync(string actionType, string entityId, string summary)
        {
            try
            {
                var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (!Guid.TryParse(userIdStr, out var uid)) return;
                var u = await _context.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == uid);
                if (u == null) return;
                var schoolId = u.SchoolId ?? Guid.Empty;
                var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "local";
                await _auditLogService.LogAsync(
                    _context,
                    schoolId,
                    u.Id,
                    u.Username,
                    u.FullName,
                    u.Role,
                    actionType,
                    "MgtestBridge",
                    entityId,
                    summary,
                    null,
                    ip
                );
                await _context.SaveChangesAsync();
            }
            catch { }
        }

        private string ResolveMgtestApiBase()
        {
            var cfg = (_config["Bridge:MgtestBaseUrl"] ?? "self").Trim();
            if (string.IsNullOrWhiteSpace(cfg) || string.Equals(cfg, "self", StringComparison.OrdinalIgnoreCase))
            {
                var hostBase = Request.Host.HasValue
                    ? $"{Request.Scheme}://{Request.Host}".TrimEnd('/')
                    : PublicBaseUrl;
                return $"{hostBase}/api/mgtest";
            }
            return $"{cfg.TrimEnd('/')}/api";
        }

        private string PublicBaseUrl =>
            (_config["Bridge:OgretmenAjandaPublicUrl"] ?? "https://ogretmenajanda.runasp.net").TrimEnd('/');

        private string SharedSecret =>
            _config["Bridge:SharedSecret"] ?? "MGTEST_OGRETMENAJANDA_BRIDGE_2026_SECRET";

        private async Task<bool> IsAuthorizedForBridgeAsync()
        {
            var role = (User.FindFirstValue(ClaimTypes.Role) ?? string.Empty).ToUpperInvariant();
            if (role == UserRoles.SuperAdmin) return true;

            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var uid)) return false;

            var u = await _context.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == uid);
            if (u == null) return false;

            if (!await _mgtestSync.IsSchoolAllowedMgtestAsync(u))
                return false;

            if (role == UserRoles.InstitutionAdmin ||
                role == UserRoles.SchoolAdmin ||
                role == UserRoles.Staff)
            {
                return true;
            }

            if (role == UserRoles.Teacher && !string.IsNullOrWhiteSpace(u.PermissionsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(u.PermissionsJson);
                    if (doc.RootElement.TryGetProperty("optik.mgtest", out var prop) &&
                        prop.ValueKind == JsonValueKind.True)
                    {
                        return true;
                    }
                }
                catch { }
            }

            return false;
        }

        [HttpGet("config")]
        public IActionResult GetConfig()
        {
            return Ok(new
            {
                mgtestApiBase = ResolveMgtestApiBase(),
                ogretmenAjandaPublicUrl = PublicBaseUrl
            });
        }

        public record BridgeLoginDto(string KullaniciAdi, string Sifre);

        [HttpPost("auto-connect")]
        public async Task<IActionResult> AutoConnect()
        {
            if (!await IsAuthorizedForBridgeAsync())
                return StatusCode(403, new { message = "mgtest köprüsü için yönetici tarafından 'optik.mgtest' yetkisi verilmiş olmalıdır." });

            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var uid))
                return Unauthorized(new { message = "Kullanıcı kimliği bulunamadı." });

            var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == uid);
            if (user == null)
                return NotFound(new { message = "Kullanıcı bulunamadı." });

            var mgUser = await _mgtestSync.EnsureMgtestUserAsync(user);
            if (mgUser == null)
                return StatusCode(403, new { message = "mgtest hesabı oluşturulamadı." });

            var client = _httpClientFactory.CreateClient();
            var content = new StringContent(JsonSerializer.Serialize(new
            {
                kullaniciAdi = mgUser.KullaniciAdi,
                sifre = mgUser.Sifre
            }), Encoding.UTF8, "application/json");

            var resp = await client.PostAsync($"{ResolveMgtestApiBase()}/bridge/login", content);
            var body = await resp.Content.ReadAsStringAsync();
            if (resp.IsSuccessStatusCode)
            {
                await LogBridgeAuditAsync("MGTEST_CONNECT", mgUser.KullaniciAdi, $"{user.FullName} ({user.Username}) mgtest köprüsüne otomatik bağlandı.");
            }
            return new ContentResult
            {
                StatusCode = (int)resp.StatusCode,
                Content = body,
                ContentType = "application/json"
            };
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] BridgeLoginDto req)
        {
            if (!await IsAuthorizedForBridgeAsync())
                return StatusCode(403, new { message = "mgtest köprüsü için yönetici tarafından 'optik.mgtest' yetkisi verilmiş olmalıdır." });

            var client = _httpClientFactory.CreateClient();
            var content = new StringContent(JsonSerializer.Serialize(new
            {
                kullaniciAdi = req.KullaniciAdi,
                sifre = req.Sifre
            }), Encoding.UTF8, "application/json");

            var resp = await client.PostAsync($"{ResolveMgtestApiBase()}/bridge/login", content);
            var body = await resp.Content.ReadAsStringAsync();
            if (resp.IsSuccessStatusCode)
            {
                await LogBridgeAuditAsync("MGTEST_LOGIN", req.KullaniciAdi, $"mgtest köprüsüne manuel giriş yapıldı ({req.KullaniciAdi}).");
            }
            return new ContentResult
            {
                StatusCode = (int)resp.StatusCode,
                Content = body,
                ContentType = "application/json"
            };
        }

        public class LaunchExamDto
        {
            public Guid? SinavId { get; set; }
            public string Mode { get; set; } = "optik-design"; // optik-design | optik-scan | bank
            public string? BridgeToken { get; set; }
            public bool KisiyeOzelMi { get; set; } = false;
        }

        [HttpPost("launch-exam")]
        public async Task<IActionResult> LaunchExam([FromBody] LaunchExamDto req)
        {
            if (!await IsAuthorizedForBridgeAsync())
                return StatusCode(403, new { message = "mgtest köprüsü için yönetici tarafından 'optik.mgtest' yetkisi verilmiş olmalıdır." });

            OptikSinav? sinav = null;
            string okulAdi = string.Empty;
            var studentsPayload = new List<object>();
            var derslerPayload = new List<object>();

            var currentUserIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var currentRole = (User.FindFirstValue(ClaimTypes.Role) ?? string.Empty).ToUpperInvariant();
            User? currentUser = null;
            if (Guid.TryParse(currentUserIdStr, out var cuid))
            {
                currentUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == cuid);
            }

            Guid? targetSchoolId = currentUser?.SchoolId;

            if (req.SinavId.HasValue && req.SinavId.Value != Guid.Empty)
            {
                sinav = await _context.OptikSinavlar
                    .Include(e => e.Dersler)
                    .FirstOrDefaultAsync(e => e.Id == req.SinavId.Value);

                if (sinav == null)
                    return NotFound(new { message = "Sınav bulunamadı." });

                targetSchoolId = sinav.SchoolId;
                var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sinav.SchoolId);
                okulAdi = school?.Name ?? string.Empty;

                derslerPayload = sinav.Dersler
                    .OrderBy(d => d.SiraNo)
                    .Select(d => (object)new { ad = d.DersAdi, dersGrubu = d.DersGrubu, soruSayisi = d.SoruSayisi })
                    .ToList();
            }

            if (string.IsNullOrWhiteSpace(okulAdi) && targetSchoolId.HasValue && targetSchoolId.Value != Guid.Empty)
            {
                var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == targetSchoolId.Value);
                okulAdi = school?.Name ?? string.Empty;
            }

            if (targetSchoolId.HasValue && targetSchoolId.Value != Guid.Empty &&
                (req.KisiyeOzelMi || req.Mode == "optik-design" || currentRole == UserRoles.Teacher))
            {
                var schoolStudents = await _context.Students.AsNoTracking()
                    .Where(s => s.SchoolId == targetSchoolId.Value)
                    .OrderBy(s => s.Grade).ThenBy(s => s.Section).ThenBy(s => s.StudentNumber)
                    .ToListAsync();

                if (sinav != null && !string.IsNullOrWhiteSpace(sinav.HedefSiniflar))
                {
                    var targetClasses = sinav.HedefSiniflar
                        .Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries)
                        .Select(x => x.Trim().Replace("-", "").Replace(" ", "").ToUpperInvariant())
                        .Where(x => !string.IsNullOrEmpty(x))
                        .ToHashSet();

                    if (targetClasses.Count > 0)
                    {
                        schoolStudents = schoolStudents
                            .Where(s => targetClasses.Contains($"{s.Grade}{s.Section}".Replace("-", "").Replace(" ", "").ToUpperInvariant()))
                            .ToList();
                    }
                }

                // Öğretmen ise yalnızca kendi dersine girdiği sınıfların öğrencilerini getir
                if (currentRole == UserRoles.Teacher && currentUser != null)
                {
                    var teacherNameLower = (currentUser.FullName ?? string.Empty).Trim().ToLowerInvariant();
                    var teacherSchedules = await _context.ScheduleItems.AsNoTracking()
                        .Where(sc => sc.SchoolId == targetSchoolId.Value &&
                                     (sc.TeacherId == currentUser.Id ||
                                      (!string.IsNullOrEmpty(teacherNameLower) && sc.TeacherName != null && sc.TeacherName.ToLower() == teacherNameLower)))
                        .ToListAsync();

                    var teacherClassKeys = teacherSchedules
                        .Select(sc => $"{sc.Grade}{sc.Section}".Replace("-", "").Replace(" ", "").ToUpperInvariant())
                        .Where(k => !string.IsNullOrEmpty(k))
                        .ToHashSet();

                    schoolStudents = schoolStudents
                        .Where(s => teacherClassKeys.Contains($"{s.Grade}{s.Section}".Replace("-", "").Replace(" ", "").ToUpperInvariant()))
                        .ToList();
                }

                studentsPayload = schoolStudents.Select(s =>
                {
                    var parts = (s.FullName ?? string.Empty).Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
                    string ad = parts.Length > 1 ? string.Join(" ", parts.Take(parts.Length - 1)) : (s.FullName ?? string.Empty);
                    string soyad = parts.Length > 1 ? parts.Last() : string.Empty;
                    return (object)new
                    {
                        ad,
                        soyad,
                        numara = s.StudentNumber ?? string.Empty,
                        sinif = s.Grade ?? string.Empty,
                        sube = s.Section ?? string.Empty
                    };
                }).ToList();
            }

            string callbackBase = Request.Host.HasValue
                ? $"{Request.Scheme}://{Request.Host}".TrimEnd('/')
                : PublicBaseUrl;

            var client = _httpClientFactory.CreateClient();
            using var msg = new HttpRequestMessage(HttpMethod.Post, $"{ResolveMgtestApiBase()}/bridge/exam-session");
            msg.Headers.Add("X-Bridge-Secret", SharedSecret);
            msg.Content = new StringContent(JsonSerializer.Serialize(new
            {
                bridgeToken = req.BridgeToken,
                mode = req.Mode,
                sinavId = sinav?.Id.ToString(),
                sinavAdi = sinav?.SinavAdi,
                okulAdi,
                kitapcikTurleri = sinav?.KitapcikTurleri,
                kisiyeOzelMi = req.KisiyeOzelMi,
                sablonKodu = sinav?.MgtestSablonKodu,
                sablonJson = sinav?.MgtestSablonJson,
                callbackBaseUrl = callbackBase,
                dersler = derslerPayload,
                students = studentsPayload
            }), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(msg);
            var body = await resp.Content.ReadAsStringAsync();
            if (resp.IsSuccessStatusCode)
            {
                await LogBridgeAuditAsync("MGTEST_LAUNCH", sinav?.Id.ToString() ?? "-", $"mgtest köprüsü başlatıldı (Mod: {req.Mode}, Sınav: {sinav?.SinavAdi ?? "Genel"}).");
            }
            return new ContentResult
            {
                StatusCode = (int)resp.StatusCode,
                Content = body,
                ContentType = "application/json"
            };
        }

        public class LocalLinkTemplateDto
        {
            public Guid SinavId { get; set; }
            public string SablonKodu { get; set; } = string.Empty;
            public string SablonJson { get; set; } = string.Empty;
        }

        [HttpPost("local-link-template")]
        public async Task<IActionResult> LocalLinkTemplate([FromBody] LocalLinkTemplateDto req)
        {
            if (!await IsAuthorizedForBridgeAsync())
                return StatusCode(403, new { message = "Yetkiniz yok." });

            var sinav = await _context.OptikSinavlar.FindAsync(req.SinavId);
            if (sinav == null)
                return NotFound(new { message = "Sınav bulunamadı." });

            sinav.MgtestSablonKodu = req.SablonKodu;
            sinav.MgtestSablonJson = req.SablonJson;
            await _context.SaveChangesAsync();
            await LogBridgeAuditAsync("MGTEST_TEMPLATE", sinav.Id.ToString(), $"Sınava optik şablon bağlandı ({req.SablonKodu}).");
            return Ok(new { ok = true, sablonKodu = sinav.MgtestSablonKodu });
        }

        [HttpPost("local-evaluate")]
        public async Task<IActionResult> LocalEvaluate([FromBody] JsonElement payload)
        {
            if (!await IsAuthorizedForBridgeAsync())
                return StatusCode(403, new { message = "Yetkiniz yok." });

            string selfBase = Request.Host.HasValue
                ? $"{Request.Scheme}://{Request.Host}".TrimEnd('/')
                : PublicBaseUrl;

            var client = _httpClientFactory.CreateClient();
            using var msg = new HttpRequestMessage(HttpMethod.Post, $"{selfBase}/api/Optik/bridge-evaluate");
            msg.Headers.Add("X-Bridge-Secret", SharedSecret);
            msg.Content = new StringContent(payload.GetRawText(), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(msg);
            var body = await resp.Content.ReadAsStringAsync();
            if (resp.IsSuccessStatusCode)
            {
                await LogBridgeAuditAsync("MGTEST_EVALUATE", "-", "mgtest optik okuma sonuçları sınava aktarıldı.");
            }
            return new ContentResult
            {
                StatusCode = (int)resp.StatusCode,
                Content = body,
                ContentType = "application/json"
            };
        }
    }
}
