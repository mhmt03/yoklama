using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Models;
using OgretmenAjanda.Api.Services;

namespace OgretmenAjanda.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class UploadsController : ControllerBase
    {
        private readonly IWebHostEnvironment _env;
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;

        public UploadsController(IWebHostEnvironment env, AppDbContext context, IAuditLogService auditLogService)
        {
            _env = env;
            _context = context;
            _auditLogService = auditLogService;
        }

        private Guid CurrentUserId => Guid.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? Guid.Empty.ToString());
        private string CurrentUserRole => User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value ?? string.Empty;
        private bool IsTeacher => string.Equals(CurrentUserRole, UserRoles.Teacher, StringComparison.OrdinalIgnoreCase);

        [HttpPost("student-photo")]
        public async Task<IActionResult> UploadStudentPhoto([FromForm] IFormFile file, [FromForm] string schoolCode, [FromForm] string studentNumber)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler öğrenci fotoğrafı yükleme yetkisine sahip değildir. Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            if (file == null || file.Length == 0)
            {
                return BadRequest(new { message = "Geçersiz dosya." });
            }

            // Dosya uzantısı kontrolü
            var ext = Path.GetExtension(file.FileName).ToLower();
            if (ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp")
            {
                return BadRequest(new { message = "Sadece JPG, PNG veya WebP görsel formatları desteklenir." });
            }

            // Boyut kontrolü (Maksimum 500 KB - mobilde zaten 20-30 KB'a sıkıştırılmış olacak)
            if (file.Length > 512 * 1024)
            {
                return BadRequest(new { message = "Görsel boyutu 500 KB'den büyük olamaz. Lütfen sıkıştırılmış görsel yükleyin." });
            }

            var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var cleanSchoolCode = string.Join("_", schoolCode.Split(Path.GetInvalidFileNameChars())).ToUpper();
            var targetDir = Path.Combine(webRoot, "uploads", "schools", cleanSchoolCode, "students");

            if (!Directory.Exists(targetDir))
            {
                Directory.CreateDirectory(targetDir);
            }

            var fileName = $"{studentNumber}_{Guid.NewGuid().ToString("N").Substring(0, 6)}{ext}";
            var fullPath = Path.Combine(targetDir, fileName);

            using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            var relativePath = $"/uploads/schools/{cleanSchoolCode}/students/{fileName}";
            return Ok(new { photoPath = relativePath });
        }

        [HttpPost("student-photo-base64")]
        public async Task<IActionResult> UploadStudentPhotoBase64([FromBody] Base64PhotoUploadRequest request)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler öğrenci fotoğrafı yükleme yetkisine sahip değildir. Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            if (string.IsNullOrWhiteSpace(request.Base64Data))
            {
                return BadRequest(new { message = "Görsel verisi boş." });
            }

            try
            {
                var cleanBase64 = request.Base64Data;
                var ext = ".jpg";
                if (cleanBase64.Contains(","))
                {
                    var prefix = cleanBase64.Substring(0, cleanBase64.IndexOf(","));
                    if (prefix.Contains("png")) ext = ".png";
                    else if (prefix.Contains("webp")) ext = ".webp";
                    cleanBase64 = cleanBase64.Substring(cleanBase64.IndexOf(",") + 1);
                }

                var bytes = Convert.FromBase64String(cleanBase64);
                if (bytes.Length > 800 * 1024)
                {
                    return BadRequest(new { message = "Görsel boyutu 800 KB'den büyük olamaz." });
                }

                var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
                var cleanSchoolCode = string.Join("_", (request.SchoolCode ?? "OKL").Split(Path.GetInvalidFileNameChars())).ToUpper();
                var targetDir = Path.Combine(webRoot, "uploads", "schools", cleanSchoolCode, "students");

                if (!Directory.Exists(targetDir))
                {
                    Directory.CreateDirectory(targetDir);
                }

                var fileName = $"{request.StudentNumber}_{Guid.NewGuid().ToString("N").Substring(0, 6)}{ext}";
                var fullPath = Path.Combine(targetDir, fileName);

                await System.IO.File.WriteAllBytesAsync(fullPath, bytes);

                var relativePath = $"/uploads/schools/{cleanSchoolCode}/students/{fileName}";
                return Ok(new { photoPath = relativePath });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = "Görsel yüklenemedi: " + ex.Message });
            }
        }

        [HttpPost("batch-student-photos")]
        public async Task<IActionResult> BatchUploadStudentPhotos([FromBody] BatchStudentPhotoUploadRequest request, [FromQuery] Guid? schoolId)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler öğrenci fotoğrafı yükleme yetkisine sahip değildir. Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            if (request.Photos == null || !request.Photos.Any())
            {
                return BadRequest(new { message = "Yüklenecek fotoğraf listesi boş." });
            }

            // schoolId query parametresinden veya body'den alınabilir
            var effectiveSchoolId = request.SchoolId != Guid.Empty ? request.SchoolId : (schoolId ?? Guid.Empty);
            if (effectiveSchoolId == Guid.Empty)
            {
                return BadRequest(new { message = "Okul ID belirtilmedi." });
            }

            // Okul kodunu tespit et
            var cleanSchoolCode = request.SchoolCode;
            if (string.IsNullOrWhiteSpace(cleanSchoolCode))
            {
                var school = await _context.Schools.FirstOrDefaultAsync(s => s.Id == effectiveSchoolId);
                cleanSchoolCode = school?.Code ?? "OKL";
            }
            cleanSchoolCode = string.Join("_", cleanSchoolCode.Split(Path.GetInvalidFileNameChars())).ToUpper();

            var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var targetDir = Path.Combine(webRoot, "uploads", "schools", cleanSchoolCode, "students");

            if (!Directory.Exists(targetDir))
            {
                Directory.CreateDirectory(targetDir);
            }

            int successCount = 0;
            int failedCount = 0;

            var schoolStudents = await _context.Students
                .Where(s => s.SchoolId == effectiveSchoolId)
                .ToListAsync();

            foreach (var item in request.Photos)
            {
                try
                {
                    // Hem Base64Data hem PhotoBase64 kabul et
                    var rawBase64 = !string.IsNullOrWhiteSpace(item.Base64Data) ? item.Base64Data : item.PhotoBase64;
                    var cleanNo = (item.StudentNumber ?? string.Empty).Trim();
                    if ((string.IsNullOrWhiteSpace(cleanNo) && (!item.StudentId.HasValue || item.StudentId.Value == Guid.Empty)) || string.IsNullOrWhiteSpace(rawBase64))
                    {
                        failedCount++;
                        continue;
                    }

                    Student? student = null;
                    if (item.StudentId.HasValue && item.StudentId.Value != Guid.Empty)
                    {
                        student = schoolStudents.FirstOrDefault(s => s.Id == item.StudentId.Value);
                    }
                    if (student == null && !string.IsNullOrWhiteSpace(cleanNo))
                    {
                        student = schoolStudents.FirstOrDefault(s => string.Equals(s.StudentNumber?.Trim(), cleanNo, StringComparison.OrdinalIgnoreCase));
                        if (student == null)
                        {
                            var noZeros = cleanNo.TrimStart('0');
                            if (!string.IsNullOrEmpty(noZeros))
                            {
                                student = schoolStudents.FirstOrDefault(s => string.Equals(s.StudentNumber?.Trim().TrimStart('0'), noZeros, StringComparison.OrdinalIgnoreCase));
                            }
                        }
                    }

                    if (student == null)
                    {
                        failedCount++;
                        continue;
                    }

                    var cleanBase64 = rawBase64;
                    var ext = ".jpg";
                    if (cleanBase64.Contains(","))
                    {
                        var prefix = cleanBase64.Substring(0, cleanBase64.IndexOf(","));
                        if (prefix.Contains("png")) ext = ".png";
                        else if (prefix.Contains("webp")) ext = ".webp";
                        cleanBase64 = cleanBase64.Substring(cleanBase64.IndexOf(",") + 1);
                    }

                    var bytes = Convert.FromBase64String(cleanBase64);
                    var effectiveNo = !string.IsNullOrWhiteSpace(student.StudentNumber) ? student.StudentNumber.Trim() : cleanNo;
                    var fileName = $"{effectiveNo}_{Guid.NewGuid().ToString("N").Substring(0, 6)}{ext}";
                    var fullPath = Path.Combine(targetDir, fileName);

                    await System.IO.File.WriteAllBytesAsync(fullPath, bytes);

                    var relativePath = $"/uploads/schools/{cleanSchoolCode}/students/{fileName}";

                    student.PhotoPath = relativePath;
                    student.UpdatedAt = DateTime.UtcNow;

                    successCount++;
                }
                catch
                {
                    failedCount++;
                }
            }

            await _context.SaveChangesAsync();

            if (successCount > 0 && effectiveSchoolId != Guid.Empty)
            {
                try
                {
                    var user = await _context.Users.FindAsync(CurrentUserId);
                    var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
                    await _auditLogService.LogAsync(
                        _context,
                        effectiveSchoolId,
                        CurrentUserId,
                        user?.Username,
                        user?.FullName,
                        CurrentUserRole,
                        "PHOTOS_UPLOADED",
                        "Student",
                        null,
                        $"{successCount} adet öğrenci vesikalık fotoğrafı sisteme aktarıldı/güncellendi.",
                        $"{{\"successCount\": {successCount}, \"failedCount\": {failedCount}}}",
                        clientIp
                    );
                    await _context.SaveChangesAsync();
                }
                catch {}
            }

            return Ok(new
            {
                message = $"{successCount} öğrencinin fotoğrafı başarıyla yüklendi.",
                successCount,
                updatedCount = successCount,
                failedCount
            });
        }

        [HttpPost("clear-student-photos")]
        public async Task<IActionResult> ClearStudentPhotos([FromQuery] Guid? schoolId, [FromBody] ClearStudentPhotosRequest? request)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            var effectiveSchoolId = request?.SchoolId != null && request.SchoolId != Guid.Empty
                ? request.SchoolId.Value
                : (schoolId ?? Guid.Empty);

            if (effectiveSchoolId == Guid.Empty)
            {
                return BadRequest(new { message = "Okul ID belirtilmedi." });
            }

            var query = _context.Students.Where(s => s.SchoolId == effectiveSchoolId && s.PhotoPath != null && s.PhotoPath != "");
            if (!string.IsNullOrWhiteSpace(request?.ClassName))
            {
                var cls = request.ClassName.Trim();
                query = query.Where(s => (s.Grade + "-" + s.Section) == cls || (s.Grade + "/" + s.Section) == cls || s.Grade == cls);
            }

            var studentsWithPhotos = await query.ToListAsync();
            var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");

            int clearedCount = 0;
            foreach (var st in studentsWithPhotos)
            {
                if (!string.IsNullOrEmpty(st.PhotoPath))
                {
                    try
                    {
                        var cleanRel = st.PhotoPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                        var fullPath = Path.Combine(webRoot, cleanRel);
                        if (System.IO.File.Exists(fullPath))
                        {
                            System.IO.File.Delete(fullPath);
                        }
                    }
                    catch { }
                }
                st.PhotoPath = null;
                st.UpdatedAt = DateTime.UtcNow;
                clearedCount++;
            }

            await _context.SaveChangesAsync();

            if (clearedCount > 0)
            {
                try
                {
                    var user = await _context.Users.FindAsync(CurrentUserId);
                    var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
                    await _auditLogService.LogAsync(
                        _context,
                        effectiveSchoolId,
                        CurrentUserId,
                        user?.Username,
                        user?.FullName,
                        CurrentUserRole,
                        "PHOTOS_CLEARED",
                        "Student",
                        null,
                        $"{clearedCount} adet öğrencinin vesikalık fotoğrafı temizlendi.",
                        $"{{\"clearedCount\": {clearedCount}, \"className\": \"{request?.ClassName}\"}}",
                        clientIp
                    );
                    await _context.SaveChangesAsync();
                }
                catch { }
            }

            return Ok(new
            {
                message = $"{clearedCount} öğrencinin fotoğrafı başarıyla temizlendi.",
                clearedCount
            });
        }

        [HttpPost("school-logo-base64")]
        public async Task<IActionResult> UploadSchoolLogoBase64([FromBody] SchoolLogoUploadRequest request)
        {
            if (IsTeacher || string.Equals(CurrentUserRole, UserRoles.Student, StringComparison.OrdinalIgnoreCase) || string.Equals(CurrentUserRole, UserRoles.Parent, StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okul logosu yükleme yetkiniz yok. Yalnızca okul idaresi yükleyebilir." });
            }

            if (request.SchoolId == Guid.Empty)
            {
                return BadRequest(new { message = "Geçerli bir SchoolId gereklidir." });
            }

            if (string.IsNullOrWhiteSpace(request.Base64Data))
            {
                return BadRequest(new { message = "Logo görseli boş." });
            }

            var school = await _context.Schools.FirstOrDefaultAsync(s => s.Id == request.SchoolId);
            if (school == null)
            {
                return NotFound(new { message = "Okul bulunamadı." });
            }

            try
            {
                var cleanBase64 = request.Base64Data;
                var ext = ".png";
                if (cleanBase64.Contains(","))
                {
                    var prefix = cleanBase64.Substring(0, cleanBase64.IndexOf(",")).ToLowerInvariant();
                    if (prefix.Contains("jpeg") || prefix.Contains("jpg")) ext = ".jpg";
                    else if (prefix.Contains("webp")) ext = ".webp";
                    else if (prefix.Contains("png")) ext = ".png";
                    cleanBase64 = cleanBase64.Substring(cleanBase64.IndexOf(",") + 1);
                }

                var bytes = Convert.FromBase64String(cleanBase64);
                if (bytes.Length > 1024 * 1024)
                {
                    return BadRequest(new { message = "Logo dosya boyutu 1 MB'den büyük olamaz." });
                }

                var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
                var cleanSchoolCode = string.Join("_", (school.Code ?? "OKL").Split(Path.GetInvalidFileNameChars())).ToUpperInvariant();
                var targetDir = Path.Combine(webRoot, "uploads", "schools", cleanSchoolCode, "logo");

                if (!Directory.Exists(targetDir))
                {
                    Directory.CreateDirectory(targetDir);
                }

                // Eski logoyu diskten temizle
                if (!string.IsNullOrEmpty(school.LogoPath))
                {
                    try
                    {
                        var oldRel = school.LogoPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                        var oldFull = Path.Combine(webRoot, oldRel);
                        if (System.IO.File.Exists(oldFull))
                        {
                            System.IO.File.Delete(oldFull);
                        }
                    }
                    catch { }
                }

                var fileName = $"logo_{Guid.NewGuid().ToString("N").Substring(0, 8)}{ext}";
                var fullPath = Path.Combine(targetDir, fileName);
                await System.IO.File.WriteAllBytesAsync(fullPath, bytes);

                var relativePath = $"/uploads/schools/{cleanSchoolCode}/logo/{fileName}";
                school.LogoPath = relativePath;

                var user = await _context.Users.FindAsync(CurrentUserId);
                await _auditLogService.LogAsync(
                    _context,
                    school.Id,
                    CurrentUserId,
                    user?.Username,
                    user?.FullName,
                    CurrentUserRole,
                    "SCHOOL_LOGO_UPDATED",
                    "School",
                    school.Id.ToString(),
                    $"{school.Name} okul logosu güncellendi.",
                    $"{{\"logoPath\": \"{relativePath}\"}}",
                    HttpContext?.Connection?.RemoteIpAddress?.ToString()
                );

                await _context.SaveChangesAsync();

                return Ok(new { success = true, logoPath = relativePath, message = "Okul logosu başarıyla yüklendi." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Logo yüklenemedi: " + ex.Message });
            }
        }

        [HttpDelete("school-logo/{schoolId}")]
        public async Task<IActionResult> DeleteSchoolLogo(Guid schoolId)
        {
            if (IsTeacher || string.Equals(CurrentUserRole, UserRoles.Student, StringComparison.OrdinalIgnoreCase) || string.Equals(CurrentUserRole, UserRoles.Parent, StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Yetkiniz yok." });
            }

            var school = await _context.Schools.FirstOrDefaultAsync(s => s.Id == schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (!string.IsNullOrEmpty(school.LogoPath))
            {
                try
                {
                    var webRoot = _env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
                    var oldRel = school.LogoPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                    var oldFull = Path.Combine(webRoot, oldRel);
                    if (System.IO.File.Exists(oldFull))
                    {
                        System.IO.File.Delete(oldFull);
                    }
                }
                catch { }
            }

            school.LogoPath = null;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Okul logosu kaldırıldı." });
        }
    }

    public class SchoolLogoUploadRequest
    {
        public Guid SchoolId { get; set; }
        public string Base64Data { get; set; } = string.Empty;
    }

    public class ClearStudentPhotosRequest
    {
        public Guid? SchoolId { get; set; }
        public string? ClassName { get; set; }
    }

    public class Base64PhotoUploadRequest
    {
        public string SchoolCode { get; set; } = string.Empty;
        public string StudentNumber { get; set; } = string.Empty;
        public string Base64Data { get; set; } = string.Empty;
    }

    public class BatchStudentPhotoUploadRequest
    {
        public Guid SchoolId { get; set; }
        public string SchoolCode { get; set; } = string.Empty;
        public List<StudentPhotoItem> Photos { get; set; } = new();
    }

    public class StudentPhotoItem
    {
        public Guid? StudentId { get; set; }
        public string StudentNumber { get; set; } = string.Empty;
        public string Base64Data { get; set; } = string.Empty;
        public string? PhotoBase64 { get; set; }
        public string? FileName { get; set; }
    }
}
