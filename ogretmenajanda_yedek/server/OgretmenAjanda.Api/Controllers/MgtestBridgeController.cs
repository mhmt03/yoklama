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

        public MgtestBridgeController(
            AppDbContext context,
            IConfiguration config,
            IHttpClientFactory httpClientFactory)
        {
            _context = context;
            _config = config;
            _httpClientFactory = httpClientFactory;
        }

        private string MgtestBaseUrl =>
            (_config["Bridge:MgtestBaseUrl"] ?? "http://mehmetg.tryasp.net").TrimEnd('/');

        private string PublicBaseUrl =>
            (_config["Bridge:OgretmenAjandaPublicUrl"] ?? "https://ogretmenajanda.runasp.net").TrimEnd('/');

        private string SharedSecret =>
            _config["Bridge:SharedSecret"] ?? "MGTEST_OGRETMENAJANDA_BRIDGE_2026_SECRET";

        private bool IsAuthorizedForBridge()
        {
            var role = (User.FindFirstValue(ClaimTypes.Role) ?? string.Empty).ToUpperInvariant();
            return role == UserRoles.SuperAdmin ||
                   role == UserRoles.InstitutionAdmin ||
                   role == UserRoles.SchoolAdmin ||
                   role == UserRoles.Staff;
        }

        [HttpGet("config")]
        public IActionResult GetConfig()
        {
            return Ok(new
            {
                mgtestBaseUrl = MgtestBaseUrl,
                ogretmenAjandaPublicUrl = PublicBaseUrl
            });
        }

        public record BridgeLoginDto(string KullaniciAdi, string Sifre);

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] BridgeLoginDto req)
        {
            if (!IsAuthorizedForBridge())
                return StatusCode(403, new { message = "mgtest köprüsü şu an yalnızca yönetici ve idareci hesaplarına açıktır." });

            var client = _httpClientFactory.CreateClient();
            var content = new StringContent(JsonSerializer.Serialize(new
            {
                kullaniciAdi = req.KullaniciAdi,
                sifre = req.Sifre
            }), Encoding.UTF8, "application/json");

            var resp = await client.PostAsync($"{MgtestBaseUrl}/api/bridge/login", content);
            var body = await resp.Content.ReadAsStringAsync();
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
            if (!IsAuthorizedForBridge())
                return StatusCode(403, new { message = "mgtest köprüsü şu an yalnızca yönetici ve idareci hesaplarına açıktır." });

            OptikSinav? sinav = null;
            string okulAdi = string.Empty;
            var studentsPayload = new List<object>();
            var derslerPayload = new List<object>();

            if (req.SinavId.HasValue && req.SinavId.Value != Guid.Empty)
            {
                sinav = await _context.OptikSinavlar
                    .Include(e => e.Dersler)
                    .FirstOrDefaultAsync(e => e.Id == req.SinavId.Value);

                if (sinav == null)
                    return NotFound(new { message = "Sınav bulunamadı." });

                var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sinav.SchoolId);
                okulAdi = school?.Name ?? string.Empty;

                derslerPayload = sinav.Dersler
                    .OrderBy(d => d.SiraNo)
                    .Select(d => (object)new { ad = d.DersAdi, soruSayisi = d.SoruSayisi })
                    .ToList();

                if (req.KisiyeOzelMi || req.Mode == "optik-design")
                {
                    var targetClasses = (sinav.HedefSiniflar ?? string.Empty)
                        .Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries)
                        .Select(x => x.Trim().Replace("-", "").Replace(" ", "").ToUpperInvariant())
                        .Where(x => !string.IsNullOrEmpty(x))
                        .ToHashSet();

                    var schoolStudents = await _context.Students.AsNoTracking()
                        .Where(s => s.SchoolId == sinav.SchoolId)
                        .OrderBy(s => s.Grade).ThenBy(s => s.Section).ThenBy(s => s.StudentNumber)
                        .ToListAsync();

                    if (targetClasses.Count > 0)
                    {
                        schoolStudents = schoolStudents
                            .Where(s => targetClasses.Contains($"{s.Grade}{s.Section}".Replace("-", "").Replace(" ", "").ToUpperInvariant()))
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
            }

            string callbackBase = Request.Host.HasValue
                ? $"{Request.Scheme}://{Request.Host}".TrimEnd('/')
                : PublicBaseUrl;

            var client = _httpClientFactory.CreateClient();
            using var msg = new HttpRequestMessage(HttpMethod.Post, $"{MgtestBaseUrl}/api/bridge/exam-session");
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
            if (!IsAuthorizedForBridge())
                return StatusCode(403, new { message = "Yetkiniz yok." });

            var sinav = await _context.OptikSinavlar.FindAsync(req.SinavId);
            if (sinav == null)
                return NotFound(new { message = "Sınav bulunamadı." });

            sinav.MgtestSablonKodu = req.SablonKodu;
            sinav.MgtestSablonJson = req.SablonJson;
            await _context.SaveChangesAsync();
            return Ok(new { ok = true, sablonKodu = sinav.MgtestSablonKodu });
        }

        [HttpPost("local-evaluate")]
        public async Task<IActionResult> LocalEvaluate([FromBody] JsonElement payload)
        {
            if (!IsAuthorizedForBridge())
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
            return new ContentResult
            {
                StatusCode = (int)resp.StatusCode,
                Content = body,
                ContentType = "application/json"
            };
        }
    }
}
