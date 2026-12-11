using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using mgtest.Services;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/optik")]
    public class ApiOptikController : ControllerBase
    {
        private readonly ServerDbContext _context;
        private readonly IOptikOmrService _omrService;

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true
        };

        public ApiOptikController(ServerDbContext context, IOptikOmrService omrService)
        {
            _context = context;
            _omrService = omrService;
        }

        [HttpGet("templates")]
        public async Task<IActionResult> GetTemplates([FromQuery] int? kullaniciId)
        {
            var query = _context.OptikSablonlar.AsQueryable();
            if (kullaniciId.HasValue && kullaniciId.Value > 0)
            {
                query = query.Where(s => s.KullaniciId == null || s.KullaniciId == kullaniciId.Value);
            }

            var list = await query
                .OrderByDescending(s => s.GuncellemeTarihi)
                .ToListAsync();

            var result = list.Select(s =>
            {
                OptikSablonDto? dto = null;
                try
                {
                    dto = JsonSerializer.Deserialize<OptikSablonDto>(s.SablonJson, JsonOpts);
                }
                catch { }
                dto ??= new OptikSablonDto();
                dto.Id = s.Id;
                dto.SablonKodu = s.SablonKodu;
                dto.Ad = s.Ad;
                dto.Preset = s.Preset;
                return dto;
            }).ToList();

            return Ok(result);
        }

        public record SaveTemplateRequest(int? KullaniciId, OptikSablonDto Sablon);

        [HttpPost("templates")]
        public async Task<IActionResult> SaveTemplate([FromBody] SaveTemplateRequest req)
        {
            if (req?.Sablon == null || string.IsNullOrWhiteSpace(req.Sablon.Ad))
            {
                return BadRequest(new { message = "Şablon adı zorunludur." });
            }

            var dto = req.Sablon;
            if (string.IsNullOrWhiteSpace(dto.SablonKodu))
            {
                dto.SablonKodu = $"OPT-{DateTime.UtcNow:yyMMdd}-{Random.Shared.Next(1000, 9999)}";
            }

            OptikSablon? entity = null;
            if (dto.Id.HasValue && dto.Id.Value > 0)
            {
                entity = await _context.OptikSablonlar.FindAsync(dto.Id.Value);
            }

            if (entity == null)
            {
                entity = new OptikSablon
                {
                    KullaniciId = req.KullaniciId,
                    SablonKodu = dto.SablonKodu,
                    Ad = dto.Ad.Trim(),
                    Preset = dto.Preset ?? "custom",
                    OlusturmaTarihi = DateTime.Now,
                    GuncellemeTarihi = DateTime.Now
                };
                entity.SablonJson = JsonSerializer.Serialize(dto, JsonOpts);
                _context.OptikSablonlar.Add(entity);
            }
            else
            {
                entity.Ad = dto.Ad.Trim();
                entity.Preset = dto.Preset ?? entity.Preset;
                entity.SablonKodu = dto.SablonKodu;
                entity.GuncellemeTarihi = DateTime.Now;
                entity.SablonJson = JsonSerializer.Serialize(dto, JsonOpts);
            }

            await _context.SaveChangesAsync();
            dto.Id = entity.Id;
            return Ok(dto);
        }

        [HttpDelete("templates/{id:int}")]
        public async Task<IActionResult> DeleteTemplate(int id)
        {
            var entity = await _context.OptikSablonlar.FindAsync(id);
            if (entity == null) return NotFound(new { message = "Şablon bulunamadı." });

            _context.OptikSablonlar.Remove(entity);
            await _context.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        public class ScanImageItem
        {
            public string FileName { get; set; } = "form.jpg";
            public string Base64Data { get; set; } = string.Empty;
            public string? QrData { get; set; }
        }

        public class ScanBase64Request
        {
            public OptikSablonDto Sablon { get; set; } = new();
            public List<ScanImageItem> Images { get; set; } = new();
            public string Separator { get; set; } = ";";
            public bool ReadStudentFromQr { get; set; } = true;
        }

        [HttpPost("scan")]
        public async Task<IActionResult> ScanBatch([FromBody] ScanBase64Request req)
        {
            if (req?.Sablon == null || req.Images == null || req.Images.Count == 0)
            {
                return BadRequest(new { message = "Şablon ve en az bir taranmış form görseli gereklidir." });
            }

            var results = new List<OptikScanResultDto>();
            foreach (var img in req.Images)
            {
                if (string.IsNullOrWhiteSpace(img.Base64Data)) continue;
                var b64 = img.Base64Data;
                var commaIdx = b64.IndexOf(',');
                if (commaIdx >= 0) b64 = b64[(commaIdx + 1)..];

                byte[] bytes;
                try
                {
                    bytes = Convert.FromBase64String(b64);
                }
                catch
                {
                    results.Add(new OptikScanResultDto
                    {
                        DosyaAdi = img.FileName,
                        Basarili = false,
                        Hata = "Geçersiz görsel verisi."
                    });
                    continue;
                }

                var scanRes = await _omrService.ReadSheetAsync(bytes, img.FileName, req.Sablon);
                if (req.ReadStudentFromQr && !string.IsNullOrWhiteSpace(img.QrData))
                {
                    ApplyQrStudentInfo(scanRes, img.QrData, forceOverride: true);
                }
                else if (!string.IsNullOrWhiteSpace(img.QrData))
                {
                    ApplyQrStudentInfo(scanRes, img.QrData, forceOverride: false);
                }
                results.Add(scanRes);
            }

            string sep = string.IsNullOrEmpty(req.Separator) ? ";" : req.Separator;
            string fixedTxt = _omrService.FormatAsTxt(results, req.Sablon, "fixed", sep);
            string delimitedTxt = _omrService.FormatAsTxt(results, req.Sablon, "delimited", sep);

            return Ok(new
            {
                results,
                fixedTxt,
                delimitedTxt
            });
        }

        private static void ApplyQrStudentInfo(OptikScanResultDto scanRes, string qrData, bool forceOverride = false)
        {
            int stuIdx = qrData.IndexOf("|STU:", StringComparison.OrdinalIgnoreCase);
            if (stuIdx < 0) return;

            var parts = qrData[(stuIdx + 5)..].Split('|');
            if (parts.Length >= 1 && (forceOverride || string.IsNullOrWhiteSpace(scanRes.Numara)))
                scanRes.Numara = parts[0].Trim();

            if (parts.Length >= 3)
            {
                if (forceOverride || string.IsNullOrWhiteSpace(scanRes.Ad)) scanRes.Ad = parts[1].Trim();
                if (forceOverride || string.IsNullOrWhiteSpace(scanRes.Soyad)) scanRes.Soyad = parts[2].Trim();
                if (parts.Length >= 4 && (forceOverride || string.IsNullOrWhiteSpace(scanRes.Sinif)))
                {
                    var cls = parts.Length >= 5 ? $"{parts[3].Trim()}{parts[4].Trim()}" : parts[3].Trim();
                    scanRes.Sinif = cls;
                }
            }
            else if (parts.Length >= 2)
            {
                var nameParts = parts[1].Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (nameParts.Length > 1)
                {
                    if (forceOverride || string.IsNullOrWhiteSpace(scanRes.Ad)) scanRes.Ad = string.Join(" ", nameParts.Take(nameParts.Length - 1));
                    if (forceOverride || string.IsNullOrWhiteSpace(scanRes.Soyad)) scanRes.Soyad = nameParts.Last();
                }
                else if (nameParts.Length == 1 && (forceOverride || string.IsNullOrWhiteSpace(scanRes.Ad)))
                {
                    scanRes.Ad = nameParts[0];
                }
                if (parts.Length >= 3 && (forceOverride || string.IsNullOrWhiteSpace(scanRes.Sinif)))
                    scanRes.Sinif = parts[2].Trim();
            }
        }
    }
}
