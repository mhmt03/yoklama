using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.DTOs;
using OgretmenAjanda.Api.Models;
using OgretmenAjanda.Api.Services;

namespace OgretmenAjanda.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class SchoolsController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;
        private readonly ISchoolPurgeService _purgeService;
        private readonly IMgtestSyncService _mgtestSync;

        public SchoolsController(
            AppDbContext context,
            IAuditLogService auditLogService,
            ISchoolPurgeService purgeService,
            IMgtestSyncService mgtestSync)
        {
            _context = context;
            _auditLogService = auditLogService;
            _purgeService = purgeService;
            _mgtestSync = mgtestSync;
        }

        private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        private string CurrentUserRole => User.FindFirstValue(ClaimTypes.Role)!;
        private string? CurrentUserName => User.FindFirstValue(ClaimTypes.Name) ?? User.Identity?.Name;
        private bool IsTeacher => string.Equals(CurrentUserRole, UserRoles.Teacher, StringComparison.OrdinalIgnoreCase);

        private async Task LogActionAsync(Guid? schoolId, string actionType, string entityName, string? entityId, string description, string? detailsJson = null)
        {
            try
            {
                var adminUser = await _context.Users.FindAsync(CurrentUserId);
                await _auditLogService.LogAsync(
                    _context,
                    schoolId,
                    CurrentUserId,
                    adminUser?.Username ?? CurrentUserName,
                    adminUser?.FullName,
                    CurrentUserRole,
                    actionType,
                    entityName,
                    entityId,
                    description,
                    detailsJson,
                    HttpContext?.Connection?.RemoteIpAddress?.ToString()
                );
            }
            catch {}
        }

        // Adminin veya İdarecinin okullarını listele
        [HttpGet("my-schools")]
        public async Task<IActionResult> GetMySchools()
        {
            IQueryable<School> query = _context.Schools.Where(s => s.IsActive);

            if (CurrentUserRole == UserRoles.SuperAdmin)
            {
                // Süper admin tüm okulları görür
            }
            else
            {
                var currentUser = await _context.Users.FindAsync(CurrentUserId);
                if (currentUser == null) return Unauthorized();

                if (currentUser.Role == UserRoles.Student || currentUser.Role == UserRoles.Parent)
                {
                    return Forbid("Öğrenci ve veli hesapları okul yönetimi listelerine erişemez.");
                }

                var customerId = currentUser.CustomerId;
                var relationId = currentUser.RelationId;

                // Kurum Admini mi? (Kurumun ana lisans sahibi / müşterisi - 1 adet)
                bool isInstitutionOwner = currentUser.Role == UserRoles.InstitutionAdmin ||
                    (currentUser.Role == UserRoles.SchoolAdmin &&
                     (!currentUser.SchoolId.HasValue || _context.Institutions.Any(i => i.AdminUserId == currentUser.Id)));

                if (isInstitutionOwner)
                {
                    // Kurum Admini kurumuna bağlı tüm okulları görür
                    query = query.Where(s => s.AdminUserId == CurrentUserId ||
                        (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                        (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId));
                }
                else
                {
                    // Okul Admini / İdareci / Öğretmen:
                    // 1) AssignedSchoolIdsJson içinde atanmış okullar
                    var assignedSchoolIds = new List<Guid>();
                    if (!string.IsNullOrEmpty(currentUser.AssignedSchoolIdsJson))
                    {
                        try
                        {
                            var parsed = System.Text.Json.JsonSerializer.Deserialize<List<string>>(currentUser.AssignedSchoolIdsJson);
                            if (parsed != null)
                            {
                                foreach (var p in parsed)
                                {
                                    if (Guid.TryParse(p, out var g)) assignedSchoolIds.Add(g);
                                }
                            }
                        }
                        catch { }
                    }

                    // 2) Birincil SchoolId
                    if (currentUser.SchoolId.HasValue && !assignedSchoolIds.Contains(currentUser.SchoolId.Value))
                    {
                        assignedSchoolIds.Add(currentUser.SchoolId.Value);
                    }

                    if (assignedSchoolIds.Count > 0)
                    {
                        query = query.Where(s => assignedSchoolIds.Contains(s.Id));
                    }
                    else
                    {
                        // Fallback: Kullanıcının kurumuna/ilişkisine bağlı okullar (özellikle Özkan Sunturlu gibi mevcut kullanıcılar için)
                        query = query.Where(s => (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                                                 (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId) ||
                                                 (currentUser.SchoolId.HasValue && s.Id == currentUser.SchoolId.Value));
                    }
                }
            }

            var schools = await query
                .Select(s => new
                {
                    s.Id,
                    s.Name,
                    s.Code,
                    s.Address,
                    s.Phone,
                    s.GeminiApiKey,
                    s.GeminiModel,
                    DailyLessonHours = s.DailyLessonHours > 0 ? s.DailyLessonHours : 8,
                    s.LogoPath,
                    s.LicenseExpiresAt,
                    s.IsActive,
                    TeacherCount = _context.Users.Count(u => u.SchoolId == s.Id && u.Role == UserRoles.Teacher),
                    StudentCount = _context.Students.Count(st => st.SchoolId == s.Id)
                })
                .ToListAsync();

            return Ok(schools);
        }

        // Okul koduna göre aynı adminin/kurumun yönettiği okulları listele
        [AllowAnonymous]
        [HttpGet("affiliated-by-code/{code}")]
        public async Task<IActionResult> GetAffiliatedByCode(
            string code,
            [FromQuery] string? teacherName = null,
            [FromQuery] string? username = null)
        {
            var cleanCode = code.Trim().ToUpper();
            var primarySchool = await _context.Schools
                .FirstOrDefaultAsync(s => s.Code.ToUpper() == cleanCode && s.IsActive);

            if (primarySchool == null)
            {
                return NotFound(new { message = "Okul kodu bulunamadı." });
            }

            var adminUserId = primarySchool.AdminUserId;
            var customerId = primarySchool.CustomerId;
            var relationId = primarySchool.RelationId;

            var allSchoolsQuery = _context.Schools
                .Where(s => s.IsActive && (
                    s.AdminUserId == adminUserId ||
                    (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                    (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId)
                ));

            var cleanTeacher = teacherName?.Trim().ToLower();
            var cleanUser = username?.Trim().ToLower();

            // Eğer öğretmen için sorgulanıyorsa, sadece öğretmenin tanımlı olduğu okulları filtrele
            if (!string.IsNullOrEmpty(cleanTeacher) || !string.IsNullOrEmpty(cleanUser) || CurrentUserRole == UserRoles.Teacher)
            {
                var targetSchools = await allSchoolsQuery.ToListAsync();
                var validSchoolIds = new List<Guid>();

                foreach (var sch in targetSchools)
                {
                    // 1. Bu okulda bu kullanıcı adına veya tam adına kayıtlı öğretmen var mı?
                    var hasUser = await _context.Users.AnyAsync(u =>
                        u.SchoolId == sch.Id && u.IsActive &&
                        ((!string.IsNullOrEmpty(cleanUser) && u.Username.ToLower() == cleanUser) ||
                         (!string.IsNullOrEmpty(cleanTeacher) && u.FullName.ToLower() == cleanTeacher))
                    );

                    if (hasUser)
                    {
                        validSchoolIds.Add(sch.Id);
                        continue;
                    }

                    // 2. Bu okulun ders programında bu öğretmene atanmış ders var mı?
                    if (!string.IsNullOrEmpty(cleanTeacher))
                    {
                        var hasSchedule = await _context.ScheduleItems.AnyAsync(si =>
                            si.SchoolId == sch.Id && si.TeacherName != null &&
                            si.TeacherName.ToLower().Contains(cleanTeacher)
                        );

                        if (hasSchedule)
                        {
                            validSchoolIds.Add(sch.Id);
                            continue;
                        }
                    }
                }

                if (validSchoolIds.Count > 0)
                {
                    allSchoolsQuery = _context.Schools.Where(s => validSchoolIds.Contains(s.Id));
                }
                else
                {
                    // Eğer öğretmen diğer alt okullarda bulunamadıysa giriş yaptığı okulu koru
                    allSchoolsQuery = _context.Schools.Where(s => s.Id == primarySchool.Id);
                }
            }

            var allSchools = await allSchoolsQuery
                .Select(s => new
                {
                    s.Id,
                    s.Name,
                    s.Code,
                    s.Address,
                    s.Phone,
                    s.GeminiApiKey,
                    s.GeminiModel,
                    DailyLessonHours = s.DailyLessonHours > 0 ? s.DailyLessonHours : 8,
                    s.LogoPath,
                    IsPrimary = s.Id == primarySchool.Id
                })
                .ToListAsync();

            return Ok(allSchools);
        }

        // Yeni Okul Ekle (En fazla 3 okul kuralı)
        [HttpPost]
        public async Task<IActionResult> CreateSchool([FromBody] CreateSchoolRequest request)
        {
            if (CurrentUserRole != UserRoles.SuperAdmin && CurrentUserRole != UserRoles.SchoolAdmin)
            {
                return Forbid();
            }

            var adminUser = await _context.Users.FindAsync(CurrentUserId);
            var customerId = adminUser?.CustomerId ?? $"MST-{Guid.NewGuid().ToString("N").Substring(0, 5).ToUpper()}";
            var relationId = adminUser?.RelationId ?? $"ILK-{Guid.NewGuid().ToString("N").Substring(0, 5).ToUpper()}";

            // Kurum Lisansı ve Max Okul Sayısı Kontrolü
            var institution = await _context.Institutions
                .FirstOrDefaultAsync(i => (!string.IsNullOrEmpty(customerId) && i.Code.ToLower() == customerId.ToLower()) || (adminUser != null && i.AdminUserId == adminUser.Id));

            int maxAllowed = institution?.MaxSchoolCount ?? 2;
            var count = await _context.Schools.CountAsync(s => 
                s.AdminUserId == CurrentUserId || 
                (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId)
            );

            if (count >= maxAllowed && CurrentUserRole != UserRoles.SuperAdmin)
            {
                return BadRequest(new { message = $"Kurumunuzun lisansı en fazla {maxAllowed} okul açmaya izin vermektedir. Lisans sınırına ulaştınız ({count}/{maxAllowed}). Daha fazla okul açmak için sistem yöneticisi (SuperAdmin) ile iletişime geçiniz." });
            }

            // Rastgele 8 haneli benzersiz okul kodu oluştur: Örn: OKL-8F3A2
            var randomPart = Guid.NewGuid().ToString("N").Substring(0, 5).ToUpper();
            var schoolCode = $"OKL-{randomPart}";

            if (adminUser != null)
            {
                if (string.IsNullOrEmpty(adminUser.CustomerId)) adminUser.CustomerId = customerId;
                if (string.IsNullOrEmpty(adminUser.RelationId)) adminUser.RelationId = relationId;
                if (!adminUser.LicenseExpiresAt.HasValue) adminUser.LicenseExpiresAt = institution?.LicenseExpiresAt ?? DateTime.UtcNow.AddYears(1);
            }

            var school = new School
            {
                Id = Guid.NewGuid(),
                Name = request.Name.Trim(),
                Code = schoolCode,
                Address = request.Address,
                Phone = request.Phone,
                AdminUserId = CurrentUserId,
                CustomerId = customerId,
                RelationId = relationId,
                GeminiApiKey = request.GeminiApiKey,
                DailyLessonHours = request.DailyLessonHours.HasValue && request.DailyLessonHours.Value >= 4 && request.DailyLessonHours.Value <= 14 ? request.DailyLessonHours.Value : 8,
                CreatedAt = DateTime.UtcNow,
                LicenseExpiresAt = adminUser?.LicenseExpiresAt ?? DateTime.UtcNow.AddYears(1), // Admin lisansı ile senkron
                IsActive = true
            };

            await _context.Schools.AddAsync(school);

            await LogActionAsync(
                school.Id,
                "SCHOOL_CREATED",
                "School",
                school.Id.ToString(),
                $"{school.Name} ({school.Code}) okulu oluşturuldu.",
                $"{{\"customerId\": \"{customerId}\", \"relationId\": \"{relationId}\"}}"
            );

            await _context.SaveChangesAsync();

            return Ok(school);
        }

        // Okulun Öğretmenlerini Listele
        [HttpGet("{schoolId}/teachers")]
        public async Task<IActionResult> GetSchoolTeachers(Guid schoolId)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            var customerId = school?.CustomerId;
            var relationId = school?.RelationId;
            var schoolIdStr = schoolId.ToString();

            var teachers = await _context.Users
                .Where(u =>
                    (u.SchoolId == schoolId ||
                     (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)) ||
                     (!u.SchoolId.HasValue && (
                        (!string.IsNullOrEmpty(customerId) && u.CustomerId == customerId) ||
                        (!string.IsNullOrEmpty(relationId) && u.RelationId == relationId)
                     ))) &&
                    (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff || (u.Role == UserRoles.SchoolAdmin && (u.SchoolId == schoolId || (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)))))
                )
                .OrderBy(u => u.FullName)
                .Select(u => new
                {
                    u.Id,
                    u.Username,
                    u.FullName,
                    u.Email,
                    u.Phone,
                    u.Role,
                    u.RelationId,
                    u.CustomerId,
                    u.IsActive,
                    u.AssignedClassesJson,
                    u.AssignedLessonsJson,
                    u.Branch,
                    u.PermissionsJson,
                    u.CreatedAt,
                    u.LastLoginAt
                })
                .ToListAsync();

            return Ok(teachers);
        }

        // Okula Yeni Öğretmen Tanımla (Otomatik Kullanıcı Adı & Şifre)
        [HttpPost("{schoolId}/teachers")]
        public async Task<IActionResult> CreateSchoolTeacher(Guid schoolId, [FromBody] CreateTeacherRequest request)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (CurrentUserRole == UserRoles.Staff)
            {
                var currentUser = await _context.Users.FindAsync(CurrentUserId);
                if (currentUser == null || currentUser.SchoolId != schoolId)
                {
                    return Forbid();
                }
            }

            var fullName = request.FullName.Trim();
            // Türkçe karakterleri temizleyip isim.soyisim formatında kullanıcı adı üret (mükerrerse sonuna 1, 2 ekler)
            var username = await GenerateUniqueTeacherUsernameAsync(fullName);

            var password = "1234"; // Varsayılan otomatik şifre
            var teacher = new User
            {
                Id = Guid.NewGuid(),
                Username = username,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(password),
                FullName = fullName,
                Role = !string.IsNullOrEmpty(request.Role) ? request.Role : UserRoles.Teacher,
                Branch = request.Branch?.Trim(),
                CounselorClass = request.CounselorClass?.Trim(),
                PermissionsJson = request.PermissionsJson,
                Email = request.Email?.Trim(),
                Phone = request.Phone?.Trim(),
                SchoolId = school.Id,
                RelationId = school.RelationId,
                CustomerId = school.CustomerId,
                LicenseExpiresAt = school.LicenseExpiresAt,
                AssignedClassesJson = request.AssignedClassesJson,
                AssignedLessonsJson = request.AssignedLessonsJson,
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            };

            await _context.Users.AddAsync(teacher);

            await LogActionAsync(
                school.Id,
                "TEACHER_CREATED",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} ({teacher.Username} - {teacher.Role}) kadroya eklendi.",
                $"{{\"role\": \"{teacher.Role}\", \"branch\": \"{teacher.Branch}\", \"permissions\": {request.PermissionsJson ?? "null"}}}"
            );

            await _context.SaveChangesAsync();

            return Ok(new
            {
                teacher.Id,
                teacher.Username,
                Password = password,
                teacher.FullName,
                SchoolCode = school.Code,
                teacher.Role,
                teacher.Branch,
                teacher.PermissionsJson,
                teacher.IsActive
            });
        }

        // Okul Öğretmenlerini Toplu Güncelleme / Yükleme (Excel Senkronizasyonu)
        // ÖNEMLİ KURAL: Mevcut öğretmenlerin şifresi (PasswordHash) ve kullanıcı adı (Username) ASLA DEĞİŞTİRİLMEZ / SIFIRLANMAZ!
        [HttpPost("{schoolId}/teachers/batch")]
        public async Task<IActionResult> BatchSyncTeachers(Guid schoolId, [FromBody] BatchTeacherSyncRequest request)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler toplu kadro güncelleme yetkisine sahip değildir." });
            }

            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (CurrentUserRole == UserRoles.Staff)
            {
                var currentUser = await _context.Users.FindAsync(CurrentUserId);
                if (currentUser == null || currentUser.SchoolId != schoolId)
                {
                    return Forbid();
                }
            }

            if (request.Teachers == null || !request.Teachers.Any())
            {
                return BadRequest(new { message = "Yüklenecek öğretmen listesi boş." });
            }

            var existingTeachers = await _context.Users
                .Where(u => u.SchoolId == schoolId && (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff))
                .ToListAsync();

            int updatedCount = 0;
            int addedCount = 0;

            foreach (var item in request.Teachers)
            {
                if (string.IsNullOrWhiteSpace(item.FullName)) continue;

                var cleanName = item.FullName.Trim();
                User? matchedTeacher = null;

                // 1. Varsa kullanıcı adına göre kesin eşleştir
                if (!string.IsNullOrWhiteSpace(item.Username))
                {
                    var cleanUsername = item.Username.Trim().ToLowerInvariant();
                    matchedTeacher = existingTeachers.FirstOrDefault(t => t.Username.ToLowerInvariant() == cleanUsername);
                }

                // 2. Kullanıcı adı ile bulunamadıysa isim benzerliği/denkliği ile eşleştir
                if (matchedTeacher == null)
                {
                    matchedTeacher = existingTeachers.FirstOrDefault(t => IsTeacherNameMatch(t.FullName, cleanName));
                }

                if (matchedTeacher != null)
                {
                    // MEVCUT ÖĞRETMEN: Kullanıcı adı ve şifresi KESİNLİKLE KORUNUR!
                    matchedTeacher.FullName = cleanName;
                    if (!string.IsNullOrWhiteSpace(item.Branch)) matchedTeacher.Branch = item.Branch.Trim();
                    if (!string.IsNullOrWhiteSpace(item.Role))
                    {
                        var roleStr = item.Role.Trim().ToUpperInvariant();
                        if (roleStr.Contains("IDARE") || roleStr.Contains("MÜDÜR") || roleStr.Contains("MUDUR") || roleStr == "STAFF")
                        {
                            matchedTeacher.Role = UserRoles.Staff;
                        }
                        else
                        {
                            matchedTeacher.Role = UserRoles.Teacher;
                        }
                    }
                    if (item.Phone != null) matchedTeacher.Phone = item.Phone.Trim();
                    if (item.Email != null) matchedTeacher.Email = item.Email.Trim();
                    if (item.IsActive.HasValue) matchedTeacher.IsActive = item.IsActive.Value;
                    if (!string.IsNullOrWhiteSpace(item.AssignedClassesJson)) matchedTeacher.AssignedClassesJson = item.AssignedClassesJson;
                    if (!string.IsNullOrWhiteSpace(item.AssignedLessonsJson)) matchedTeacher.AssignedLessonsJson = item.AssignedLessonsJson;

                    updatedCount++;
                }
                else
                {
                    // YENİ ÖĞRETMEN: Otomatik kullanıcı adı (isim.soyisim) ve varsayılan 1234 şifresi ile oluştur
                    var username = await GenerateUniqueTeacherUsernameAsync(cleanName);

                    var role = UserRoles.Teacher;
                    if (!string.IsNullOrWhiteSpace(item.Role))
                    {
                        var roleStr = item.Role.Trim().ToUpperInvariant();
                        if (roleStr.Contains("IDARE") || roleStr.Contains("MÜDÜR") || roleStr.Contains("MUDUR") || roleStr == "STAFF")
                        {
                            role = UserRoles.Staff;
                        }
                    }

                    var newTeacher = new User
                    {
                        Id = Guid.NewGuid(),
                        Username = username,
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword("1234"),
                        FullName = cleanName,
                        Role = role,
                        Branch = item.Branch?.Trim(),
                        Phone = item.Phone?.Trim(),
                        Email = item.Email?.Trim(),
                        SchoolId = school.Id,
                        RelationId = school.RelationId,
                        CustomerId = school.CustomerId,
                        LicenseExpiresAt = school.LicenseExpiresAt,
                        AssignedClassesJson = item.AssignedClassesJson,
                        AssignedLessonsJson = item.AssignedLessonsJson,
                        IsActive = item.IsActive ?? true,
                        CreatedAt = DateTime.UtcNow
                    };

                    await _context.Users.AddAsync(newTeacher);
                    existingTeachers.Add(newTeacher);
                    addedCount++;
                }
            }

            await LogActionAsync(
                school.Id,
                "BATCH_TEACHERS_SYNCED",
                "User",
                null,
                $"Öğretmen kadrosu Excel ile senkronize edildi: {updatedCount} güncellendi, {addedCount} yeni eklendi.",
                $"{{\"updatedCount\": {updatedCount}, \"addedCount\": {addedCount}, \"total\": {request.Teachers.Count}}}"
            );

            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = $"{updatedCount} öğretmen güncellendi, {addedCount} yeni öğretmen kadroya eklendi.",
                updatedCount,
                addedCount,
                total = request.Teachers.Count
            });
        }

        // Öğretmen Yetki / Durum / Rol Düzenleme (Admin veya İdareci yetkisi)
        [HttpPut("teachers/{teacherId}/status")]
        public async Task<IActionResult> UpdateTeacherStatus(Guid teacherId, [FromBody] UpdateTeacherStatusRequest request)
        {
            var teacher = await _context.Users.FindAsync(teacherId);
            if (teacher == null) return NotFound();

            if (CurrentUserRole == UserRoles.Staff)
            {
                var currentUser = await _context.Users.FindAsync(CurrentUserId);
                if (currentUser == null || currentUser.SchoolId != teacher.SchoolId)
                {
                    return Forbid();
                }
            }

            teacher.IsActive = request.IsActive;
            if (!string.IsNullOrEmpty(request.Role) && !string.Equals(request.Role, teacher.Role, StringComparison.OrdinalIgnoreCase))
            {
                if (CurrentUserRole != UserRoles.SuperAdmin)
                {
                    bool isProtected =
                        teacher.Role == UserRoles.SuperAdmin ||
                        await _context.Institutions.AnyAsync(i => i.AdminUserId == teacher.Id) ||
                        await _context.Schools.AnyAsync(s => s.AdminUserId == teacher.Id) ||
                        (!string.IsNullOrEmpty(teacher.PermissionsJson) &&
                            (teacher.PermissionsJson.Contains("\"superAdminProtected\":true") ||
                             teacher.PermissionsJson.Contains("\"superAdminProtected\": true")));

                    if (isProtected)
                    {
                        return StatusCode(403, new
                        {
                            message = "Süper Admin tarafından belirlenen yöneticinin rolü yalnızca Süper Admin tarafından değiştirilebilir."
                        });
                    }
                }
                teacher.Role = request.Role;
            }
            if (request.AssignedClassesJson != null) teacher.AssignedClassesJson = request.AssignedClassesJson;
            if (request.AssignedLessonsJson != null) teacher.AssignedLessonsJson = request.AssignedLessonsJson;
            if (request.PermissionsJson != null) teacher.PermissionsJson = request.PermissionsJson;
            if (!string.IsNullOrEmpty(request.FullName)) teacher.FullName = request.FullName.Trim();
            if (request.Branch != null) teacher.Branch = request.Branch.Trim();
            if (request.Phone != null) teacher.Phone = request.Phone.Trim();
            if (request.Email != null) teacher.Email = request.Email.Trim();

            await LogActionAsync(
                teacher.SchoolId,
                "TEACHER_UPDATED",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} yetkileri ve rolü güncellendi. Rol: {teacher.Role}, Aktif: {teacher.IsActive}",
                $"{{\"role\": \"{teacher.Role}\", \"permissions\": {request.PermissionsJson ?? "null"}, \"assignedClasses\": \"{teacher.AssignedClassesJson}\"}}"
            );

            await _context.SaveChangesAsync();
            return Ok(new { message = "Öğretmen rol ve yetki bilgileri güncellendi.", teacher });
        }

        // Okul Adı ve Bilgilerini Güncelleme
        [HttpPut("{schoolId}")]
        public async Task<IActionResult> UpdateSchoolDetails(Guid schoolId, [FromBody] UpdateSchoolRequest request)
        {
            if (CurrentUserRole != UserRoles.SuperAdmin && CurrentUserRole != UserRoles.SchoolAdmin && CurrentUserRole != UserRoles.Staff)
            {
                return Forbid();
            }

            var school = await _context.Schools.FirstOrDefaultAsync(s => s.Id == schoolId && s.IsActive);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var currentUser = await _context.Users.FindAsync(CurrentUserId);
            if (CurrentUserRole != UserRoles.SuperAdmin)
            {
                bool isOwner = school.AdminUserId == CurrentUserId;
                bool isSameCustomer = !string.IsNullOrEmpty(school.CustomerId) && school.CustomerId == currentUser?.CustomerId;
                bool isStaffOfThisSchool = CurrentUserRole == UserRoles.Staff && currentUser?.SchoolId == school.Id;

                if (!isOwner && !isSameCustomer && !isStaffOfThisSchool)
                {
                    return Forbid();
                }
            }

            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "Okul adı boş bırakılamaz." });
            }

            var oldName = school.Name;
            school.Name = request.Name.Trim();
            if (request.Phone != null) school.Phone = request.Phone.Trim();
            if (request.Address != null) school.Address = request.Address.Trim();
            if (request.GeminiApiKey != null && CurrentUserRole != UserRoles.Staff)
            {
                school.GeminiApiKey = request.GeminiApiKey.Trim();
            }
            if (request.GeminiModel != null && CurrentUserRole != UserRoles.Staff)
            {
                school.GeminiModel = request.GeminiModel.Trim();
            }
            if (request.DailyLessonHours.HasValue && request.DailyLessonHours.Value >= 4 && request.DailyLessonHours.Value <= 14)
            {
                school.DailyLessonHours = request.DailyLessonHours.Value;
            }

            await LogActionAsync(
                school.Id,
                "SCHOOL_UPDATED",
                "School",
                school.Id.ToString(),
                $"{oldName} okulu güncellendi: {school.Name}",
                System.Text.Json.JsonSerializer.Serialize(new { school.Name, school.Phone, school.Address, school.GeminiModel })
            );

            await _context.SaveChangesAsync();
            return Ok(school);
        }

        // Okulu Sil (Soft delete: IsActive = false)
        [HttpDelete("{schoolId}")]
        public async Task<IActionResult> DeleteSchool(Guid schoolId)
        {
            if (CurrentUserRole != UserRoles.SuperAdmin && CurrentUserRole != UserRoles.SchoolAdmin)
            {
                return Forbid();
            }

            var school = await _context.Schools.FirstOrDefaultAsync(s => s.Id == schoolId && s.IsActive);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var currentUser = await _context.Users.FindAsync(CurrentUserId);
            if (CurrentUserRole != UserRoles.SuperAdmin)
            {
                bool isOwner = school.AdminUserId == CurrentUserId;
                bool isSameCustomer = !string.IsNullOrEmpty(school.CustomerId) && school.CustomerId == currentUser?.CustomerId;

                if (!isOwner && !isSameCustomer)
                {
                    return Forbid();
                }

                // En az bir okul kalmalı
                var activeSchoolCount = await _context.Schools.CountAsync(s => 
                    s.IsActive && 
                    (s.AdminUserId == CurrentUserId || (!string.IsNullOrEmpty(school.CustomerId) && s.CustomerId == school.CustomerId))
                );

                if (activeSchoolCount <= 1)
                {
                    return BadRequest(new { message = "En az bir okul bulunmalıdır. Son kalan okul silinemez." });
                }
            }

            await LogActionAsync(
                school.Id,
                "SCHOOL_DELETED",
                "School",
                school.Id.ToString(),
                $"{school.Name} ({school.Code}) okulu ve ilişkili verileri silindi."
            );

            // Okulu ve bağlı tüm verileri cascade temizle (çoklu okulu olan öğretmenler korunur)
            var purgeResult = await _purgeService.PurgeSchoolAsync(_context, schoolId);

            return Ok(new { 
                message = "Okul ve ilgili tüm verileri başarıyla silindi.", 
                deletedSchoolId = schoolId,
                details = purgeResult
            });
        }

        // Okul Ortak Gemini API Key ve Model Güncelleme
        [HttpPut("{schoolId}/gemini-key")]
        public async Task<IActionResult> UpdateGeminiApiKey(Guid schoolId, [FromBody] UpdateKeyRequest request)
        {
            if (CurrentUserRole == UserRoles.Staff)
            {
                return StatusCode(403, new { message = "İdarecilerin okul AI API anahtarını değiştirme yetkisi bulunmamaktadır." });
            }

            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound();

            school.GeminiApiKey = request.ApiKey?.Trim();
            if (!string.IsNullOrEmpty(request.Model))
            {
                school.GeminiModel = request.Model.Trim();
            }
            await _context.SaveChangesAsync();
            return Ok(new { message = "Okul ortak AI API anahtarı ve model tercihi güncellendi.", apiKey = school.GeminiApiKey, model = school.GeminiModel });
        }

        // Okul Ortak Gemini Yapılandırmasını Çek
        [AllowAnonymous]
        [HttpGet("{schoolId}/ai-config")]
        public async Task<IActionResult> GetSchoolAiConfig(Guid schoolId)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            return Ok(new
            {
                schoolId = school.Id,
                schoolName = school.Name,
                schoolCode = school.Code,
                apiKey = school.GeminiApiKey,
                model = school.GeminiModel
            });
        }

        // Okul Koduna Göre Ortak Gemini Yapılandırmasını Çek (Öğretmen Cihazı İçin)
        [AllowAnonymous]
        [HttpGet("ai-config-by-code/{code}")]
        public async Task<IActionResult> GetSchoolAiConfigByCode(string code)
        {
            var cleanCode = code.Trim().ToUpper();
            var school = await _context.Schools.FirstOrDefaultAsync(s => s.Code.ToUpper() == cleanCode && s.IsActive);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            return Ok(new
            {
                schoolId = school.Id,
                schoolName = school.Name,
                schoolCode = school.Code,
                apiKey = school.GeminiApiKey,
                model = school.GeminiModel
            });
        }

        public class ReportAiUsageRequest
        {
            public int Tokens { get; set; } = 0;
            public string? Model { get; set; }
        }

        // Okul Ortak TOTAL AI Kullanımı Bildir (Tüm öğretmenler ve admin havuzu)
        [AllowAnonymous]
        [HttpPost("{schoolId}/ai-usage")]
        public async Task<IActionResult> ReportSchoolAiUsage(Guid schoolId, [FromBody] ReportAiUsageRequest request)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
            var nowTime = DateTime.UtcNow.AddHours(3).ToString("HH:mm");
            var tokensToAdd = request.Tokens > 0 ? request.Tokens : 2500;

            if (school.LastAiUsageDate != today)
            {
                school.LastAiUsageDate = today;
                school.DailyAiRequests = 1;
                school.DailyAiTokens = tokensToAdd;
            }
            else
            {
                school.DailyAiRequests += 1;
                school.DailyAiTokens += tokensToAdd;
            }

            school.LastAiRequestTime = nowTime;
            school.LastTokensUsed = tokensToAdd;
            if (!string.IsNullOrEmpty(request.Model))
            {
                school.GeminiModel = request.Model.Trim();
            }

            await _context.SaveChangesAsync();
            return Ok(new
            {
                requestsToday = school.DailyAiRequests,
                tokensToday = school.DailyAiTokens,
                lastRequestTime = school.LastAiRequestTime,
                lastTokensUsed = school.LastTokensUsed
            });
        }

        // Okul Ortak TOTAL AI Kullanım ve Kota İstatistiklerini Çek
        [AllowAnonymous]
        [HttpGet("{schoolId}/ai-usage")]
        public async Task<IActionResult> GetSchoolAiUsage(Guid schoolId)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
            var isToday = school.LastAiUsageDate == today;

            var model = school.GeminiModel ?? "gemini-2.5-flash";
            var isPro = model.ToLowerInvariant().Contains("pro");
            var dailyLimit = isPro ? 50 : 1500;
            var dailyTokenLimit = isPro ? 200000 : 1000000;

            var requestsToday = isToday ? school.DailyAiRequests : 0;
            var tokensToday = isToday ? school.DailyAiTokens : 0;
            var remainingRequests = Math.Max(0, dailyLimit - requestsToday);
            var remainingTokens = Math.Max(0, dailyTokenLimit - tokensToday);

            var requestPercent = Math.Max(0, Math.Min(100, (double)remainingRequests / dailyLimit * 100));
            var tokenPercent = Math.Max(0, Math.Min(100, (double)remainingTokens / dailyTokenLimit * 100));
            var remainingPercent = Math.Min(requestPercent, tokenPercent);

            return Ok(new
            {
                date = today,
                requestsToday,
                tokensToday,
                lastRequestTime = isToday ? (school.LastAiRequestTime ?? "-") : "-",
                model,
                dailyRequestLimit = dailyLimit,
                remainingRequests,
                dailyTokenLimit,
                remainingTokens,
                remainingPercent = Math.Round(remainingPercent, 1),
                tokenPercent = Math.Round(tokenPercent, 1),
                lastTokensUsed = isToday ? school.LastTokensUsed : 0,
                scope = "TOTAL_SCHOOL"
            });
        }

        // Okul Ortak TOTAL AI Kullanım Sayacını Sıfırla (Admin)
        [HttpPost("{schoolId}/reset-ai-usage")]
        public async Task<IActionResult> ResetSchoolAiUsage(Guid schoolId)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            school.DailyAiRequests = 0;
            school.DailyAiTokens = 0;
            school.LastTokensUsed = 0;
            school.LastAiRequestTime = "-";
            await _context.SaveChangesAsync();

            return Ok(new { message = "Okul ortak TOTAL AI kullanım sayacı sıfırlandı." });
        }

        // Öğretmen Silme (Admin yetkisi)
        [HttpDelete("teachers/{teacherId}")]
        public async Task<IActionResult> DeleteTeacher(Guid teacherId)
        {
            var teacher = await _context.Users.FindAsync(teacherId);
            if (teacher == null) return NotFound(new { message = "Öğretmen bulunamadı." });

            // Süper Admin tarafından atanan / birincil kurum-okul sahibi kullanıcılar yalnızca Süper Admin tarafından sililebilir
            if (CurrentUserRole != UserRoles.SuperAdmin)
            {
                bool isProtected =
                    teacher.Role == UserRoles.SuperAdmin ||
                    await _context.Institutions.AnyAsync(i => i.AdminUserId == teacher.Id) ||
                    await _context.Schools.AnyAsync(s => s.AdminUserId == teacher.Id) ||
                    (!string.IsNullOrEmpty(teacher.PermissionsJson) &&
                        (teacher.PermissionsJson.Contains("\"superAdminProtected\":true") ||
                         teacher.PermissionsJson.Contains("\"superAdminProtected\": true")));

                if (isProtected)
                {
                    return StatusCode(403, new
                    {
                        message = "Süper Admin tarafından belirlenen yönetici hesabı, Süper Admin dışında hiç kimse tarafından silinemez."
                    });
                }
            }

            _context.Users.Remove(teacher);
            await LogActionAsync(
                teacher.SchoolId,
                "TEACHER_DELETED",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} ({teacher.Username} - {teacher.Role}) okul kadrosundan silindi.",
                $"{{\"branch\": \"{teacher.Branch ?? ""}\", \"email\": \"{teacher.Email ?? ""}\"}}"
            );

            await _context.SaveChangesAsync();
            return Ok(new { message = "Öğretmen başarıyla silindi." });
        }

        // Öğretmen Bilgilerini Güncelleme
        [HttpPut("teachers/{teacherId}/details")]
        public async Task<IActionResult> UpdateTeacherDetails(Guid teacherId, [FromBody] CreateTeacherRequest request)
        {
            var teacher = await _context.Users.FindAsync(teacherId);
            if (teacher == null) return NotFound(new { message = "Öğretmen bulunamadı." });

            if (CurrentUserRole == UserRoles.Staff)
            {
                var currentUser = await _context.Users.FindAsync(CurrentUserId);
                if (currentUser == null || currentUser.SchoolId != teacher.SchoolId)
                {
                    return Forbid();
                }
            }

            if (!string.IsNullOrEmpty(request.FullName)) teacher.FullName = request.FullName.Trim();
            if (request.Branch != null) teacher.Branch = request.Branch.Trim();
            if (request.CounselorClass != null) teacher.CounselorClass = request.CounselorClass.Trim();
            if (!string.IsNullOrEmpty(request.Role) && !string.Equals(request.Role, teacher.Role, StringComparison.OrdinalIgnoreCase))
            {
                if (CurrentUserRole != UserRoles.SuperAdmin)
                {
                    bool isProtected =
                        teacher.Role == UserRoles.SuperAdmin ||
                        await _context.Institutions.AnyAsync(i => i.AdminUserId == teacher.Id) ||
                        await _context.Schools.AnyAsync(s => s.AdminUserId == teacher.Id) ||
                        (!string.IsNullOrEmpty(teacher.PermissionsJson) &&
                            (teacher.PermissionsJson.Contains("\"superAdminProtected\":true") ||
                             teacher.PermissionsJson.Contains("\"superAdminProtected\": true")));

                    if (isProtected)
                    {
                        return StatusCode(403, new
                        {
                            message = "Süper Admin tarafından belirlenen yöneticinin rolü yalnızca Süper Admin tarafından değiştirilebilir."
                        });
                    }
                }
                teacher.Role = request.Role;
            }
            if (request.PermissionsJson != null) teacher.PermissionsJson = request.PermissionsJson;
            if (request.Phone != null) teacher.Phone = request.Phone.Trim();
            if (request.Email != null) teacher.Email = request.Email.Trim();
            if (request.AssignedClassesJson != null) teacher.AssignedClassesJson = request.AssignedClassesJson;
            if (request.AssignedLessonsJson != null) teacher.AssignedLessonsJson = request.AssignedLessonsJson;

            // Okul bağı ve Müşteri No güvencesi (İdareci yapıldığında okul bağının kopmaması için)
            if (teacher.SchoolId.HasValue && (string.IsNullOrEmpty(teacher.CustomerId) || string.IsNullOrEmpty(teacher.RelationId)))
            {
                var sch = await _context.Schools.FindAsync(teacher.SchoolId.Value);
                if (sch != null)
                {
                    if (string.IsNullOrEmpty(teacher.CustomerId)) teacher.CustomerId = sch.CustomerId;
                    if (string.IsNullOrEmpty(teacher.RelationId)) teacher.RelationId = sch.RelationId;
                }
            }
            if (teacher.SchoolId.HasValue && string.IsNullOrEmpty(teacher.AssignedSchoolIdsJson))
            {
                teacher.AssignedSchoolIdsJson = System.Text.Json.JsonSerializer.Serialize(new List<string> { teacher.SchoolId.Value.ToString() });
            }

            await LogActionAsync(
                teacher.SchoolId,
                "TEACHER_UPDATED",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} bilgileri ve rolü güncellendi. Rol: {teacher.Role}",
                $"{{\"role\": \"{teacher.Role}\", \"permissions\": {request.PermissionsJson ?? "null"}}}"
            );

            await _context.SaveChangesAsync();
            try { await _mgtestSync.EnsureMgtestUserAsync(teacher); } catch { }
            return Ok(teacher);
        }

        // Öğretmen Şifre Sıfırlama
        [HttpPost("teachers/{teacherId}/reset-password")]
        public async Task<IActionResult> ResetTeacherPassword(Guid teacherId, [FromBody] ResetPasswordRequest? req)
        {
            var teacher = await _context.Users.FindAsync(teacherId);
            if (teacher == null) return NotFound(new { message = "Öğretmen bulunamadı." });

            var newPass = !string.IsNullOrEmpty(req?.NewPassword) ? req.NewPassword : "1234";
            teacher.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPass);

            await LogActionAsync(
                teacher.SchoolId,
                "PASSWORD_RESET",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} ({teacher.Username} - {teacher.Role}) öğretmen şifresi sıfırlandı/güncellendi."
            );

            await _context.SaveChangesAsync();
            try { await _mgtestSync.EnsureMgtestUserAsync(teacher, newPass); } catch { }
            return Ok(new { message = $"Şifre başarıyla güncellendi: {newPass}", password = newPass });
        }

        // Öğrenci Şifre Sıfırlama
        [HttpPost("{schoolId}/students/{studentId}/reset-password")]
        public async Task<IActionResult> ResetStudentPassword(Guid schoolId, Guid studentId, [FromBody] ResetPasswordRequest? req)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (school.AdminUserId != CurrentUserId && CurrentUserRole != UserRoles.SuperAdmin)
            {
                return Forbid();
            }

            var student = await _context.Students.FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId);
            if (student == null) return NotFound(new { message = "Öğrenci bulunamadı." });

            var defaultPassword = $"ooo_{student.StudentNumber.Trim()}";
            var newPass = !string.IsNullOrWhiteSpace(req?.NewPassword) ? req.NewPassword.Trim() : defaultPassword;

            var studentUser = await _context.Users
                .FirstOrDefaultAsync(u => u.SchoolId == schoolId && u.Username == student.StudentNumber.Trim());

            if (studentUser == null)
            {
                studentUser = new User
                {
                    Id = student.Id,
                    Username = student.StudentNumber.Trim(),
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPass),
                    FullName = student.FullName,
                    Role = UserRoles.Student,
                    SchoolId = school.Id,
                    RelationId = student.RelationId ?? school.RelationId,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };
                await _context.Users.AddAsync(studentUser);
            }
            else
            {
                studentUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPass);
                studentUser.IsActive = true;
            }

            student.StudentCustomPassword = (newPass == defaultPassword ? null : newPass);
            await _context.SaveChangesAsync();

            await LogActionAsync(
                schoolId,
                "STUDENT_PASSWORD_RESET",
                "Student",
                student.Id.ToString(),
                $"Öğrenci şifresi güncellendi: {student.FullName} (No: {student.StudentNumber})",
                $"{{\"studentNumber\": \"{student.StudentNumber}\", \"isDefault\": {((newPass == defaultPassword) ? "true" : "false")}}}"
            );

            return Ok(new
            {
                success = true,
                message = $"Öğrenci şifresi başarıyla güncellendi: {newPass}",
                password = newPass,
                studentNumber = student.StudentNumber,
                defaultPassword = defaultPassword
            });
        }

        // Veli Şifre Sıfırlama
        [HttpPost("{schoolId}/students/{studentId}/reset-parent-password")]
        public async Task<IActionResult> ResetParentPassword(Guid schoolId, Guid studentId, [FromBody] ResetPasswordRequest? req)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (school.AdminUserId != CurrentUserId && CurrentUserRole != UserRoles.SuperAdmin)
            {
                return Forbid();
            }

            var student = await _context.Students.FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId);
            if (student == null) return NotFound(new { message = "Öğrenci bulunamadı." });

            var defaultPassword = $"vvv_{student.StudentNumber.Trim()}";
            var newPass = !string.IsNullOrWhiteSpace(req?.NewPassword) ? req.NewPassword.Trim() : defaultPassword;

            student.ParentPasswordHash = BCrypt.Net.BCrypt.HashPassword(newPass);
            student.ParentCustomPassword = (newPass == defaultPassword ? null : newPass);

            // Veli user varsa onun da şifresini güncelle
            var parentUsername = $"v_{student.StudentNumber.Trim()}";
            var parentUser = await _context.Users
                .FirstOrDefaultAsync(u => u.SchoolId == schoolId && u.Username == parentUsername);
            if (parentUser != null)
            {
                parentUser.PasswordHash = student.ParentPasswordHash;
                parentUser.IsActive = true;
            }

            await _context.SaveChangesAsync();

            await LogActionAsync(
                schoolId,
                "PARENT_PASSWORD_RESET",
                "Student",
                student.Id.ToString(),
                $"Veli şifresi güncellendi: {student.FullName} Velisi (Öğrenci No: {student.StudentNumber})",
                $"{{\"studentNumber\": \"{student.StudentNumber}\", \"isDefault\": {((newPass == defaultPassword) ? "true" : "false")}}}"
            );

            return Ok(new
            {
                success = true,
                message = $"Veli şifresi başarıyla güncellendi: {newPass}",
                password = newPass,
                studentNumber = student.StudentNumber,
                defaultPassword = defaultPassword
            });
        }

        [HttpGet("{schoolId}/students")]
        public async Task<IActionResult> GetStudentsBySchool(Guid schoolId, [FromQuery] string? academicYear = null)
        {
            var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId);
            var activeYear = string.IsNullOrWhiteSpace(school?.ActiveAcademicYear) ? "2026-2027" : school!.ActiveAcademicYear;
            var targetYear = string.IsNullOrWhiteSpace(academicYear) ? activeYear : academicYear.Trim();

            if (!string.Equals(targetYear, activeYear, StringComparison.OrdinalIgnoreCase))
            {
                var archived = await (
                    from e in _context.StudentEnrollments.AsNoTracking()
                    join s in _context.Students.AsNoTracking() on e.StudentId equals s.Id
                    where e.SchoolId == schoolId && e.AcademicYear == targetYear
                    orderby e.Grade, e.Section, e.StudentNumber
                    select new
                    {
                        s.Id,
                        s.SchoolId,
                        StudentNumber = e.StudentNumber,
                        s.FullName,
                        Grade = e.Grade,
                        Section = e.Section,
                        s.PhotoPath,
                        Status = e.Status
                    }
                ).ToListAsync();

                return Ok(archived);
            }

            var students = await _context.Students
                .Where(s => s.SchoolId == schoolId && (s.Status == "ACTIVE" || s.Status == null))
                .OrderBy(s => s.Grade)
                .ThenBy(s => s.Section)
                .ThenBy(s => s.StudentNumber)
                .Select(s => new
                {
                    s.Id,
                    s.SchoolId,
                    s.StudentNumber,
                    s.FullName,
                    s.Grade,
                    s.Section,
                    s.PhotoPath,
                    s.Status
                })
                .ToListAsync();
            return Ok(students);
        }

        // --- SINIF VE ŞUBE YÖNETİMİ ---

        [HttpGet("{schoolId}/classes")]
        public async Task<IActionResult> GetClasses(Guid schoolId, [FromQuery] string? academicYear = null)
        {
            var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId);
            var activeYear = string.IsNullOrWhiteSpace(school?.ActiveAcademicYear) ? "2026-2027" : school!.ActiveAcademicYear;
            var targetYear = string.IsNullOrWhiteSpace(academicYear) ? activeYear : academicYear.Trim();
            var isArchive = !string.Equals(targetYear, activeYear, StringComparison.OrdinalIgnoreCase);

            var classes = await _context.SchoolClasses
                .Where(c => c.SchoolId == schoolId && (c.AcademicYear == targetYear || (!isArchive && c.AcademicYear == null)))
                .OrderBy(c => c.Grade)
                .ThenBy(c => c.Section)
                .Select(c => new
                {
                    c.Id,
                    c.SchoolId,
                    c.Grade,
                    c.Section,
                    ClassName = $"{c.Grade}-{c.Section}",
                    c.AcademicYear,
                    c.CreatedAt,
                    StudentCount = isArchive
                        ? _context.StudentEnrollments.Count(e => e.SchoolId == schoolId && e.AcademicYear == targetYear && e.Grade == c.Grade && e.Section == c.Section)
                        : _context.Students.Count(s => s.SchoolId == schoolId && (s.Status == "ACTIVE" || s.Status == null) && s.Grade == c.Grade && s.Section == c.Section)
                })
                .ToListAsync();

            return Ok(classes);
        }

        [HttpPost("{schoolId}/classes")]
        public async Task<IActionResult> CreateClass(Guid schoolId, [FromBody] CreateClassRequest request)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler şube oluşturma yetkisine sahip değildir. Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            if (string.IsNullOrWhiteSpace(request.Grade) || string.IsNullOrWhiteSpace(request.Section))
            {
                return BadRequest(new { message = "Kademe (Grade) ve Şube (Section) zorunludur." });
            }

            var grade = request.Grade.Trim();
            var section = request.Section.Trim().ToUpper();

            var exists = await _context.SchoolClasses.AnyAsync(c => c.SchoolId == schoolId && c.Grade == grade && c.Section == section);
            if (exists)
            {
                return BadRequest(new { message = $"{grade}-{section} sınıfı zaten mevcut." });
            }

            var newClass = new SchoolClass
            {
                Id = Guid.NewGuid(),
                SchoolId = schoolId,
                Grade = grade,
                Section = section,
                AcademicYear = request.AcademicYear ?? "2026-2027",
                CreatedAt = DateTime.UtcNow
            };

            await _context.SchoolClasses.AddAsync(newClass);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                newClass.Id,
                newClass.SchoolId,
                newClass.Grade,
                newClass.Section,
                ClassName = $"{newClass.Grade}-{newClass.Section}",
                newClass.AcademicYear,
                newClass.CreatedAt,
                StudentCount = 0
            });
        }

        [HttpDelete("classes/{classId}")]
        public async Task<IActionResult> DeleteClass(Guid classId)
        {
            if (IsTeacher)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Okula bağlı öğretmenler şube silme yetkisine sahip değildir. Bu işlem yalnızca okul idaresi tarafından yapılabilir." });
            }

            var item = await _context.SchoolClasses.FindAsync(classId);
            if (item == null) return NotFound(new { message = "Sınıf bulunamadı." });

            _context.SchoolClasses.Remove(item);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Sınıf silindi." });
        }

        // --- DERS YÖNETİMİ ---

        [HttpGet("{schoolId}/lessons")]
        public async Task<IActionResult> GetLessons(Guid schoolId)
        {
            var lessons = await _context.SchoolLessons
                .Where(l => l.SchoolId == schoolId)
                .OrderBy(l => l.Name)
                .ToListAsync();

            return Ok(lessons);
        }

        [HttpPost("{schoolId}/lessons")]
        public async Task<IActionResult> CreateLesson(Guid schoolId, [FromBody] CreateLessonRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
            {
                return BadRequest(new { message = "Ders adı zorunludur." });
            }

            var newLesson = new SchoolLesson
            {
                Id = Guid.NewGuid(),
                SchoolId = schoolId,
                Name = request.Name.Trim(),
                ShortCode = request.ShortCode?.Trim().ToUpper(),
                Grade = request.Grade?.Trim() ?? "Tüm Kademeler",
                WeeklyHours = request.WeeklyHours > 0 ? request.WeeklyHours : 2,
                CreatedAt = DateTime.UtcNow
            };

            await _context.SchoolLessons.AddAsync(newLesson);
            await _context.SaveChangesAsync();

            return Ok(newLesson);
        }

        [HttpDelete("lessons/{lessonId}")]
        public async Task<IActionResult> DeleteLesson(Guid lessonId)
        {
            var item = await _context.SchoolLessons.FindAsync(lessonId);
            if (item == null) return NotFound(new { message = "Ders bulunamadı." });

            _context.SchoolLessons.Remove(item);
            await _context.SaveChangesAsync();
            return Ok(new { message = "Ders silindi." });
        }

        // Ders Güncelleme
        [HttpPut("lessons/{lessonId}")]
        public async Task<IActionResult> UpdateLesson(Guid lessonId, [FromBody] CreateLessonRequest request)
        {
            var item = await _context.SchoolLessons.FindAsync(lessonId);
            if (item == null) return NotFound(new { message = "Ders bulunamadı." });

            if (!string.IsNullOrWhiteSpace(request.Name))
            {
                item.Name = request.Name.Trim();
            }
            if (request.ShortCode != null)
            {
                item.ShortCode = request.ShortCode.Trim().ToUpper();
            }
            if (request.Grade != null)
            {
                item.Grade = request.Grade.Trim();
            }
            if (request.WeeklyHours > 0)
            {
                item.WeeklyHours = request.WeeklyHours;
            }

            await _context.SaveChangesAsync();
            return Ok(item);
        }

        // Dersleri Birleştir (Bölünmüş / Çift Dersleri Tek Derse İndir + Tüm Program & Kayıtları Güncelle)
        [HttpPost("{schoolId}/lessons/merge")]
        public async Task<IActionResult> MergeLessons(Guid schoolId, [FromBody] MergeLessonsRequest request)
        {
            if (CurrentUserRole != UserRoles.SuperAdmin &&
                CurrentUserRole != UserRoles.SchoolAdmin &&
                CurrentUserRole != UserRoles.InstitutionAdmin &&
                CurrentUserRole != UserRoles.Staff)
            {
                return StatusCode(403, new { message = "Ders birleştirme yetkiniz bulunmamaktadır." });
            }

            if (request == null || request.TargetLessonId == Guid.Empty || request.SourceLessonIds == null || request.SourceLessonIds.Count == 0)
            {
                return BadRequest(new { message = "Hedef ders ve birleştirilecek en az bir kaynak ders seçilmelidir." });
            }

            var targetLesson = await _context.SchoolLessons
                .FirstOrDefaultAsync(l => l.Id == request.TargetLessonId && l.SchoolId == schoolId);
            if (targetLesson == null)
            {
                return NotFound(new { message = "Ana (hedef) ders bulunamadı." });
            }

            var sourceIds = request.SourceLessonIds
                .Where(id => id != Guid.Empty && id != targetLesson.Id)
                .Distinct()
                .ToList();

            if (sourceIds.Count == 0)
            {
                return BadRequest(new { message = "Birleştirilecek en az bir farklı kaynak ders seçilmelidir." });
            }

            var sourceLessons = await _context.SchoolLessons
                .Where(l => l.SchoolId == schoolId && sourceIds.Contains(l.Id))
                .ToListAsync();

            if (sourceLessons.Count == 0)
            {
                return NotFound(new { message = "Birleştirilecek kaynak dersler bulunamadı." });
            }

            static string Norm(string? s) => (s ?? string.Empty).Trim().ToLowerInvariant();

            var sourceNames = sourceLessons
                .Select(l => Norm(l.Name))
                .Where(n => !string.IsNullOrEmpty(n))
                .ToHashSet();

            var sourceSummaryNames = string.Join(", ", sourceLessons.Select(l => $"{l.Name} ({l.ShortCode ?? "-"})"));

            if (!string.IsNullOrWhiteSpace(request.TargetName))
                targetLesson.Name = request.TargetName.Trim();
            if (request.TargetShortCode != null)
                targetLesson.ShortCode = request.TargetShortCode.Trim().ToUpperInvariant();
            if (request.TargetGrade != null)
                targetLesson.Grade = request.TargetGrade.Trim();
            if (request.TargetWeeklyHours.HasValue && request.TargetWeeklyHours.Value > 0)
                targetLesson.WeeklyHours = request.TargetWeeklyHours.Value;

            var finalName = targetLesson.Name.Trim();
            var finalCode = string.IsNullOrWhiteSpace(targetLesson.ShortCode) ? null : targetLesson.ShortCode.Trim();
            var finalNameNorm = Norm(finalName);

            // Kaynak derslerin grade bilgisini yalnızca aynı isimli kopya durumlarında koru
            var sameNameSourceGrades = sourceLessons
                .Where(l => Norm(l.Name) == finalNameNorm && !string.IsNullOrWhiteSpace(l.Grade))
                .Select(l => Norm(l.Grade))
                .ToHashSet();

            var distinctSourceNames = sourceNames
                .Where(n => n != finalNameNorm)
                .ToHashSet();

            bool MatchesSource(string? lessonName, string? grade = null)
            {
                var n = Norm(lessonName);
                if (string.IsNullOrEmpty(n)) return false;
                if (distinctSourceNames.Contains(n)) return true;
                if (n == finalNameNorm && !string.IsNullOrWhiteSpace(grade) && sameNameSourceGrades.Contains(Norm(grade)))
                    return true;
                return false;
            }

            await using var tx = await _context.Database.BeginTransactionAsync();
            try
            {
                int updatedSchedules = 0;
                int updatedTeachers = 0;
                int updatedPlans = 0;
                int updatedOther = 0;

                // 1. Ders Programları (hem Öğretmen hem Sınıf programları ScheduleItems üzerinden yürür)
                var schedules = await _context.ScheduleItems
                    .Where(s => s.SchoolId == schoolId)
                    .ToListAsync();
                foreach (var sch in schedules)
                {
                    if (MatchesSource(sch.LessonName, sch.Grade))
                    {
                        sch.LessonName = finalName;
                        if (finalCode != null) sch.LessonCode = finalCode;
                        updatedSchedules++;
                    }
                }

                // 2. Öğretmenlerin Atanmış Dersleri (AssignedLessonsJson)
                var schoolIdStr = schoolId.ToString();
                var teachers = await _context.Users
                    .Where(u => u.IsActive &&
                        (u.SchoolId == schoolId ||
                         (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr))) &&
                        !string.IsNullOrEmpty(u.AssignedLessonsJson))
                    .ToListAsync();

                foreach (var t in teachers)
                {
                    if (string.IsNullOrWhiteSpace(t.AssignedLessonsJson)) continue;
                    try
                    {
                        List<string>? list = null;
                        var raw = t.AssignedLessonsJson.Trim();
                        if (raw.StartsWith("["))
                        {
                            list = System.Text.Json.JsonSerializer.Deserialize<List<string>>(raw);
                        }
                        else
                        {
                            list = raw.Split(',', StringSplitOptions.RemoveEmptyEntries)
                                .Select(x => x.Trim())
                                .Where(x => !string.IsNullOrEmpty(x))
                                .ToList();
                        }

                        if (list == null || list.Count == 0) continue;

                        bool changed = false;
                        var deduped = new List<string>();
                        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                        foreach (var item in list)
                        {
                            var val = distinctSourceNames.Contains(Norm(item)) ? finalName : item.Trim();
                            if (!string.Equals(val, item.Trim(), StringComparison.Ordinal)) changed = true;
                            if (!string.IsNullOrEmpty(val) && seen.Add(val))
                            {
                                deduped.Add(val);
                            }
                            else if (!string.IsNullOrEmpty(val))
                            {
                                changed = true;
                            }
                        }

                        if (changed)
                        {
                            t.AssignedLessonsJson = System.Text.Json.JsonSerializer.Serialize(deduped);
                            updatedTeachers++;
                        }
                    }
                    catch { }
                }

                // 3. Yıllık Planlar
                var plans = await _context.YearlyPlanItems
                    .Where(p => p.SchoolId == schoolId)
                    .ToListAsync();
                foreach (var p in plans)
                {
                    if (MatchesSource(p.LessonName, p.Grade))
                    {
                        p.LessonName = finalName;
                        updatedPlans++;
                    }
                }

                // 4. Ödevler, Ortak Sınavlar, Nöbet Telafi, Yoklama, Klasik Sınav
                var assignments = await _context.Assignments
                    .Where(a => a.SchoolId == schoolId)
                    .ToListAsync();
                foreach (var a in assignments)
                {
                    if (MatchesSource(a.LessonName))
                    {
                        a.LessonName = finalName;
                        updatedOther++;
                    }
                }

                var schoolExamIds = await _context.WrittenExams
                    .Where(e => e.SchoolId == schoolId)
                    .Select(e => e.Id)
                    .ToListAsync();
                if (schoolExamIds.Count > 0)
                {
                    var seatings = await _context.ExamSeatings
                        .Where(es => schoolExamIds.Contains(es.WrittenExamId))
                        .ToListAsync();
                    foreach (var es in seatings)
                    {
                        if (MatchesSource(es.LessonName))
                        {
                            es.LessonName = finalName;
                            updatedOther++;
                        }
                    }
                }

                var subs = await _context.DutySubstitutions
                    .Where(d => d.SchoolId == schoolId && d.LessonName != null)
                    .ToListAsync();
                foreach (var d in subs)
                {
                    if (MatchesSource(d.LessonName))
                    {
                        d.LessonName = finalName;
                        updatedOther++;
                    }
                }

                var attendances = await _context.DailyClassAttendances
                    .Where(a => a.SchoolId == schoolId && a.LessonName != null)
                    .ToListAsync();
                foreach (var a in attendances)
                {
                    if (MatchesSource(a.LessonName))
                    {
                        a.LessonName = finalName;
                        updatedOther++;
                    }
                }

                var classicConfigs = await _context.ClassicExamConfigs
                    .Where(c => c.SchoolId == schoolId)
                    .ToListAsync();
                foreach (var c in classicConfigs)
                {
                    if (MatchesSource(c.CourseName))
                    {
                        c.CourseName = finalName;
                        updatedOther++;
                    }
                }

                // 5. Kaynak ders tanımlarını sil
                _context.SchoolLessons.RemoveRange(sourceLessons);

                await LogActionAsync(
                    schoolId,
                    "LESSONS_MERGED",
                    "SchoolLesson",
                    targetLesson.Id.ToString(),
                    $"Ders birleştirme: [{sourceSummaryNames}] -> '{finalName}' ({finalCode ?? "-"}) birleştirildi. " +
                    $"Güncellenen: {updatedSchedules} program slotu, {updatedTeachers} öğretmen ataması, {updatedPlans} yıllık plan."
                );

                await _context.SaveChangesAsync();
                await tx.CommitAsync();

                return Ok(new
                {
                    message = $"{sourceLessons.Count} adet ders '{finalName}' dersinde birleştirildi.",
                    targetLesson,
                    mergedCount = sourceLessons.Count,
                    updatedSchedules,
                    updatedTeachers,
                    updatedPlans,
                    updatedOther
                });
            }
            catch (Exception ex)
            {
                await tx.RollbackAsync();
                return StatusCode(500, new { message = $"Ders birleştirme sırasında hata oluştu: {ex.Message}" });
            }
        }

        // Toplu İşlemler: Tüm Okul Derslerini Sil
        [HttpDelete("{schoolId}/lessons/all")]
        public async Task<IActionResult> DeleteAllLessons(Guid schoolId)
        {
            var items = await _context.SchoolLessons.Where(l => l.SchoolId == schoolId).ToListAsync();
            _context.SchoolLessons.RemoveRange(items);
            await LogActionAsync(schoolId, "ALL_LESSONS_DELETED", "SchoolLesson", null, $"Tüm ders tanımları silindi ({items.Count} adet).");
            await _context.SaveChangesAsync();
            return Ok(new { message = $"{items.Count} adet ders başarıyla silindi." });
        }

        // Toplu İşlemler: Tüm Şubeleri Sil
        [HttpDelete("{schoolId}/classes/all")]
        public async Task<IActionResult> DeleteAllClasses(Guid schoolId)
        {
            var items = await _context.SchoolClasses.Where(c => c.SchoolId == schoolId).ToListAsync();
            _context.SchoolClasses.RemoveRange(items);
            await LogActionAsync(schoolId, "ALL_CLASSES_DELETED", "SchoolClass", null, $"Tüm sınıf/şube kayıtları silindi ({items.Count} adet).");
            await _context.SaveChangesAsync();
            return Ok(new { message = $"{items.Count} adet sınıf/şube başarıyla silindi." });
        }

        // Toplu İşlemler: Tüm Öğretmenleri Sil
        [HttpDelete("{schoolId}/teachers/all")]
        public async Task<IActionResult> DeleteAllTeachers(Guid schoolId)
        {
            var teachers = await _context.Users
                .Where(u => u.SchoolId == schoolId && (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff))
                .ToListAsync();
            _context.Users.RemoveRange(teachers);
            await LogActionAsync(schoolId, "ALL_TEACHERS_DELETED", "User", null, $"Tüm öğretmen kadrosu silindi ({teachers.Count} adet).");
            await _context.SaveChangesAsync();
            return Ok(new { message = $"{teachers.Count} adet öğretmen başarıyla silindi." });
        }

        public class BulkDeleteStudentsRequest
        {
            public List<Guid>? StudentIds { get; set; }
        }

        // Toplu İşlemler: Tüm veya Filtreli Öğrencileri Sil (Kademe, Şube veya Tüm Okul)
        [HttpDelete("{schoolId}/students/all")]
        public async Task<IActionResult> DeleteAllStudents(
            Guid schoolId,
            [FromQuery] string? grade = null,
            [FromQuery] string? section = null,
            [FromQuery] string? className = null
        )
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (school.AdminUserId != CurrentUserId && CurrentUserRole != UserRoles.SuperAdmin)
                return Forbid();

            var query = _context.Students.Where(s => s.SchoolId == schoolId);

            if (!string.IsNullOrWhiteSpace(grade) && grade != "all")
            {
                query = query.Where(s => s.Grade == grade.Trim());
            }

            if (!string.IsNullOrWhiteSpace(section) && section != "all")
            {
                query = query.Where(s => s.Section == section.Trim());
            }

            if (!string.IsNullOrWhiteSpace(className) && className != "all")
            {
                var cleanClass = className.Trim();
                var parts = cleanClass.Split(new[] { '-', '/', ' ' }, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length == 2)
                {
                    var g = parts[0].Trim();
                    var sec = parts[1].Trim();
                    query = query.Where(s =>
                        (s.Grade.ToLower() == g.ToLower() && s.Section.ToLower() == sec.ToLower()) ||
                        (s.Grade + "-" + s.Section == cleanClass) ||
                        (s.Grade + "/" + s.Section == cleanClass) ||
                        (s.Grade + s.Section == cleanClass));
                }
                else
                {
                    query = query.Where(s =>
                        s.Section.ToLower() == cleanClass.ToLower() ||
                        s.Grade.ToLower() == cleanClass.ToLower() ||
                        (s.Grade + "-" + s.Section == cleanClass));
                }
            }

            var students = await query.ToListAsync();
            _context.Students.RemoveRange(students);
            await _context.SaveChangesAsync();

            var desc = (!string.IsNullOrWhiteSpace(className) && className != "all")
                ? $"{className} şubesindeki {students.Count} adet öğrenci kaydı silindi."
                : (!string.IsNullOrWhiteSpace(grade) && grade != "all"
                    ? $"{grade}. kademedeki {students.Count} adet öğrenci kaydı silindi."
                    : $"{students.Count} adet öğrenci kaydı silindi.");

            await LogActionAsync(schoolId, "ALL_STUDENTS_DELETED", "Student", null, desc);
            return Ok(new { message = desc, count = students.Count });
        }

        // Toplu İşlemler: Seçili / Filtreli Öğrencileri ID Listesiyle Sil
        [HttpPost("{schoolId}/students/bulk-delete")]
        public async Task<IActionResult> BulkDeleteStudents(Guid schoolId, [FromBody] BulkDeleteStudentsRequest request)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (school.AdminUserId != CurrentUserId && CurrentUserRole != UserRoles.SuperAdmin)
                return Forbid();

            if (request?.StudentIds == null || request.StudentIds.Count == 0)
                return BadRequest(new { message = "Silinecek öğrenci seçilmedi." });

            var students = await _context.Students
                .Where(s => s.SchoolId == schoolId && request.StudentIds.Contains(s.Id))
                .ToListAsync();

            _context.Students.RemoveRange(students);
            await _context.SaveChangesAsync();

            var desc = $"{students.Count} adet filtrelenmiş öğrenci kaydı silindi.";
            await LogActionAsync(schoolId, "ALL_STUDENTS_DELETED", "Student", null, desc);
            return Ok(new { message = desc, count = students.Count });
        }

        private async Task<bool> CanAccessSchoolAuditLogsAsync(School school)
        {
            if (CurrentUserRole == UserRoles.SuperAdmin) return true;
            var caller = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == CurrentUserId);
            if (caller == null) return false;

            if (!string.IsNullOrWhiteSpace(caller.PermissionsJson))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(caller.PermissionsJson);
                    if (doc.RootElement.TryGetProperty("adminCap.auditLogs", out var cap) && cap.ValueKind == System.Text.Json.JsonValueKind.False)
                        return false;
                }
                catch { }
            }

            if (school.AdminUserId == CurrentUserId) return true;
            if (CurrentUserRole == UserRoles.SchoolAdmin || CurrentUserRole == UserRoles.InstitutionAdmin)
            {
                if (caller.SchoolId == school.Id) return true;
                if (!string.IsNullOrEmpty(caller.AssignedSchoolIdsJson) && caller.AssignedSchoolIdsJson.Contains(school.Id.ToString(), StringComparison.OrdinalIgnoreCase))
                    return true;
                if (!string.IsNullOrEmpty(caller.CustomerId) && string.Equals(caller.CustomerId, school.CustomerId, StringComparison.OrdinalIgnoreCase))
                    return true;
            }
            return false;
        }

        // 15. Okul İşlem Loglarını Listele (Kullanıcı, Rol, İşlem Türü ve Tarih Filtreli)
        [HttpGet("{schoolId}/audit-logs")]
        public async Task<IActionResult> GetSchoolAuditLogs(
            Guid schoolId,
            [FromQuery] Guid? userId,
            [FromQuery] string? userRole,
            [FromQuery] string? actionType,
            [FromQuery] string? search,
            [FromQuery] DateTime? startDate,
            [FromQuery] DateTime? endDate,
            [FromQuery] int limit = 200,
            [FromQuery] string? device = null
        )
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (!await CanAccessSchoolAuditLogsAsync(school))
                return Forbid();

            var result = await _auditLogService.GetSchoolLogsAsync(
                _context,
                schoolId,
                userId,
                userRole,
                actionType,
                search,
                startDate,
                endDate,
                limit,
                device
            );

            return Ok(result);
        }

        // 16. Okul İşlem Loglarını Dosya Olarak İndir / Raporla (.txt veya .csv)
        [HttpGet("{schoolId}/audit-logs/export")]
        public async Task<IActionResult> ExportSchoolAuditLogs(
            Guid schoolId,
            [FromQuery] string format = "txt",
            [FromQuery] Guid? userId = null,
            [FromQuery] string? userRole = null,
            [FromQuery] string? actionType = null,
            [FromQuery] string? search = null,
            [FromQuery] DateTime? startDate = null,
            [FromQuery] DateTime? endDate = null,
            [FromQuery] string? device = null
        )
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (!await CanAccessSchoolAuditLogsAsync(school))
                return Forbid();

            var (content, contentType, fileName) = await _auditLogService.ExportLogsAsync(
                _context,
                schoolId,
                format,
                userId,
                userRole,
                actionType,
                search,
                startDate,
                endDate,
                device
            );

            return File(content, contentType, fileName);
        }

        // 17. Filtrelenmiş Logları Veritabanından Temizle (Fiziksel log dosyaları diskte korunur)
        [HttpDelete("{schoolId}/audit-logs")]
        [HttpPost("{schoolId}/audit-logs/purge")]
        public async Task<IActionResult> PurgeSchoolAuditLogs(
            Guid schoolId,
            [FromQuery] Guid? userId = null,
            [FromQuery] string? userRole = null,
            [FromQuery] string? actionType = null,
            [FromQuery] string? search = null,
            [FromQuery] DateTime? startDate = null,
            [FromQuery] DateTime? endDate = null,
            [FromQuery] string? device = null
        )
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            if (!await CanAccessSchoolAuditLogsAsync(school))
                return Forbid();

            var count = await _auditLogService.PurgeSchoolLogsAsync(
                _context,
                schoolId,
                userId,
                userRole,
                actionType,
                search,
                startDate,
                endDate,
                device
            );

            // Silme işlemini de log dosyasına yaz (disk dosyası asla silinmez, audit trail korunur)
            var trTime = DateTime.UtcNow.AddHours(3);
            var purgeNote = $"[{trTime:yyyy-MM-dd HH:mm:ss}] [PURGE] {count} adet filtrelenmiş işlem kaydı veritabanından temizlendi. (Tarih: {startDate:yyyy-MM-dd HH:mm} - {endDate:yyyy-MM-dd HH:mm}, Rol: {userRole ?? "all"}, İşlem: {actionType ?? "all"})";
            try
            {
                var logsDirectory = Path.Combine(Directory.GetCurrentDirectory(), "logs");
                var schoolFile = Path.Combine(logsDirectory, $"school_{schoolId}_{DateTime.UtcNow:yyyyMM}.log");
                System.IO.File.AppendAllText(schoolFile, purgeNote + Environment.NewLine, System.Text.Encoding.UTF8);
            }
            catch { }

            return Ok(new { success = true, deletedCount = count, message = $"{count} adet log veritabanından başarıyla temizlendi. (Fiziksel disk log dosyaları korunmuştur.)" });
        }

        public static string GenerateDefaultTeacherUsername(string fullName)
        {
            if (string.IsNullOrWhiteSpace(fullName)) return "ogretmen";

            var clean = fullName.Trim().ToLowerInvariant()
                .Replace("ı", "i")
                .Replace("ğ", "g")
                .Replace("ü", "u")
                .Replace("ş", "s")
                .Replace("ö", "o")
                .Replace("ç", "c");

            clean = System.Text.RegularExpressions.Regex.Replace(clean, @"[^a-z\s]", " ").Trim();
            var parts = clean.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);

            if (parts.Length == 0) return "ogretmen";
            if (parts.Length == 1) return parts[0];
            if (parts.Length == 2) return $"{parts[0]}.{parts[1]}";

            // 3 veya daha fazla isim: örn. "Ahmet Can Yılmaz" -> "ahmetcan.yilmaz"
            var firstName = string.Join("", parts.Take(parts.Length - 1));
            var lastName = parts.Last();
            return $"{firstName}.{lastName}";
        }

        private async Task<string> GenerateUniqueTeacherUsernameAsync(string fullName, Guid? excludeUserId = null)
        {
            var baseUsername = GenerateDefaultTeacherUsername(fullName);
            var username = baseUsername;
            var counter = 1;

            while (await _context.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower() && (!excludeUserId.HasValue || u.Id != excludeUserId.Value)))
            {
                username = $"{baseUsername}{counter++}";
            }

            return username;
        }

        private static bool IsTeacherNameMatch(string? name1, string? name2)
        {
            if (string.IsNullOrWhiteSpace(name1) || string.IsNullOrWhiteSpace(name2)) return false;

            var norm1 = NormalizeTurkishPersonName(name1);
            var norm2 = NormalizeTurkishPersonName(name2);

            if (norm1 == norm2) return true;

            var parts1 = norm1.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var parts2 = norm2.Split(' ', StringSplitOptions.RemoveEmptyEntries);

            if (parts1.Length >= 2 && parts2.Length >= 2)
            {
                var lastName1 = parts1[^1];
                var lastName2 = parts2[^1];

                if (lastName1 == lastName2)
                {
                    var first1 = parts1[0];
                    var first2 = parts2[0];
                    if (first1 == first2 || 
                        (first1.Length == 1 && first2.StartsWith(first1)) || 
                        (first2.Length == 1 && first1.StartsWith(first2)))
                    {
                        return true;
                    }
                }
            }

            return false;
        }

        private static string NormalizeTurkishPersonName(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;

            var clean = raw.Trim();
            clean = System.Text.RegularExpressions.Regex.Replace(clean, @"\b(öğr|öğrt|uzm|dr|prof|gör)\.?\b", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

            var trCulture = new System.Globalization.CultureInfo("tr-TR");
            clean = clean.ToLower(trCulture);

            clean = clean
                .Replace("ç", "c")
                .Replace("ğ", "g")
                .Replace("ı", "i")
                .Replace("i", "i")
                .Replace("ö", "o")
                .Replace("ş", "s")
                .Replace("ü", "u");

            clean = System.Text.RegularExpressions.Regex.Replace(clean, @"[^\w\s]", "");
            clean = System.Text.RegularExpressions.Regex.Replace(clean, @"\s+", " ").Trim();

            return clean;
        }

        private static int NormalizeDayOfWeekInt(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return 1;
            var t = raw.Trim().ToLowerInvariant();
            if (int.TryParse(t, out var n) && n >= 1 && n <= 7) return n;
            if (t.Contains("pazartesi") || t.Contains("pzt")) return 1;
            if (t.Contains("salı") || t.Contains("sali") || t.Contains("sal")) return 2;
            if (t.Contains("çarşamba") || t.Contains("carsamba") || t.Contains("çar")) return 3;
            if (t.Contains("perşembe") || t.Contains("persembe") || t.Contains("per")) return 4;
            if (t.Contains("cuma") || t.Contains("cum")) return 5;
            if (t.Contains("cumartesi") || t.Contains("cts")) return 6;
            if (t.Contains("pazar")) return 7;
            return 1;
        }

        // --- NÖBETÇİ ÖĞRETMEN YÖNETİMİ ---
        [HttpGet("{schoolId}/duties")]
        public async Task<IActionResult> GetSchoolDuties(Guid schoolId)
        {
            var duties = await _context.TeacherDuties
                .Where(d => d.SchoolId == schoolId)
                .OrderBy(d => d.DayOfWeek)
                .ThenBy(d => d.TeacherName)
                .ToListAsync();

            var result = duties.Select(d => new
            {
                d.Id,
                d.SchoolId,
                d.TeacherName,
                d.DutyPlace,
                DayOfWeek = NormalizeDayOfWeekInt(d.DayOfWeek),
                d.Date,
                d.CreatedAt
            });

            return Ok(result);
        }

        [HttpPost("{schoolId}/duties/batch")]
        public async Task<IActionResult> BatchSaveDuties(Guid schoolId, [FromBody] System.Text.Json.JsonElement body)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            bool overwrite = true;
            System.Text.Json.JsonElement dutiesElement;

            if (body.ValueKind == System.Text.Json.JsonValueKind.Array)
            {
                dutiesElement = body;
            }
            else if (body.ValueKind == System.Text.Json.JsonValueKind.Object)
            {
                if (body.TryGetProperty("overwriteExisting", out var ow) || body.TryGetProperty("OverwriteExisting", out ow))
                {
                    overwrite = ow.ValueKind == System.Text.Json.JsonValueKind.True;
                }
                if (body.TryGetProperty("duties", out var dt) || body.TryGetProperty("Duties", out dt))
                {
                    dutiesElement = dt;
                }
                else
                {
                    dutiesElement = body;
                }
            }
            else
            {
                return BadRequest(new { message = "Geçersiz veri formatı." });
            }

            if (dutiesElement.ValueKind == System.Text.Json.JsonValueKind.Array)
            {
                var schoolIdStr = schoolId.ToString();
                var registeredTeachers = await _context.Users
                    .Where(u =>
                        (u.SchoolId == schoolId ||
                         (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)) ||
                         (!u.SchoolId.HasValue && (
                            (!string.IsNullOrEmpty(school.CustomerId) && u.CustomerId == school.CustomerId) ||
                            (!string.IsNullOrEmpty(school.RelationId) && u.RelationId == school.RelationId)
                         ))) &&
                        (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff || (u.Role == UserRoles.SchoolAdmin && (u.SchoolId == schoolId || (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)))))
                    )
                    .Select(u => u.FullName)
                    .ToListAsync();

                if (registeredTeachers.Count > 0)
                {
                    var unknownTeachers = new List<string>();
                    foreach (var item in dutiesElement.EnumerateArray())
                    {
                        string tName = "";
                        if (item.TryGetProperty("teacherName", out var tn) || item.TryGetProperty("TeacherName", out tn))
                        {
                            tName = tn.GetString() ?? "";
                        }
                        if (string.IsNullOrWhiteSpace(tName)) continue;

                        string norm = NormalizePersonName(tName);
                        bool exists = registeredTeachers.Any(rt => NormalizePersonName(rt) == norm);
                        if (!exists && !unknownTeachers.Any(u => NormalizePersonName(u) == norm))
                        {
                            unknownTeachers.Add(tName.Trim());
                        }
                    }

                    if (unknownTeachers.Count > 0)
                    {
                        var sample = string.Join(", ", unknownTeachers.Take(6));
                        var more = unknownTeachers.Count > 6 ? $" ve {unknownTeachers.Count - 6} kişi daha" : "";
                        return BadRequest(new
                        {
                            message = $"Nöbet listesindeki şu öğretmen(ler) okul öğretmen listesinde bulunamadı: {sample}{more}. İşlem iptal edildi."
                        });
                    }
                }
            }

            if (overwrite)
            {
                var existing = _context.TeacherDuties.Where(d => d.SchoolId == schoolId);
                _context.TeacherDuties.RemoveRange(existing);
            }

            int count = 0;
            if (dutiesElement.ValueKind == System.Text.Json.JsonValueKind.Array)
            {
                foreach (var item in dutiesElement.EnumerateArray())
                {
                    string teacherName = "";
                    if (item.TryGetProperty("teacherName", out var tn) || item.TryGetProperty("TeacherName", out tn))
                    {
                        teacherName = tn.GetString() ?? "";
                    }
                    if (string.IsNullOrWhiteSpace(teacherName)) continue;

                    string dutyPlace = "Genel Nöbet";
                    if (item.TryGetProperty("dutyPlace", out var dp) || item.TryGetProperty("DutyPlace", out dp))
                    {
                        dutyPlace = dp.GetString() ?? "Genel Nöbet";
                    }

                    string dayOfWeek = "1";
                    if (item.TryGetProperty("dayOfWeek", out var dw) || item.TryGetProperty("DayOfWeek", out dw))
                    {
                        if (dw.ValueKind == System.Text.Json.JsonValueKind.Number)
                        {
                            dayOfWeek = dw.GetInt32().ToString();
                        }
                        else if (dw.ValueKind == System.Text.Json.JsonValueKind.String)
                        {
                            dayOfWeek = dw.GetString() ?? "1";
                        }
                    }

                    int normalizedDay = NormalizeDayOfWeekInt(dayOfWeek);

                    string? date = null;
                    if (item.TryGetProperty("date", out var dtVal) || item.TryGetProperty("Date", out dtVal))
                    {
                        date = dtVal.GetString();
                    }

                    _context.TeacherDuties.Add(new TeacherDuty
                    {
                        Id = Guid.NewGuid(),
                        SchoolId = schoolId,
                        TeacherName = teacherName.Trim(),
                        DutyPlace = !string.IsNullOrWhiteSpace(dutyPlace) ? dutyPlace.Trim() : "Genel Nöbet",
                        DayOfWeek = normalizedDay.ToString(),
                        Date = date?.Trim(),
                        CreatedAt = DateTime.UtcNow
                    });
                    count++;
                }
            }

            await LogActionAsync(schoolId, "DUTIES_SAVED", "TeacherDuty", null, $"{count} adet nöbetçi öğretmen kaydı güncellendi.");
            await _context.SaveChangesAsync();
            return Ok(new { success = true, count, message = $"{count} adet nöbetçi öğretmen başarıyla kaydedildi." });
        }

        [HttpPost("{schoolId}/duties")]
        public async Task<IActionResult> SaveDuty(Guid schoolId, [FromBody] System.Text.Json.JsonElement request)
        {
            string teacherName = "";
            if (request.TryGetProperty("teacherName", out var tn) || request.TryGetProperty("TeacherName", out tn))
                teacherName = tn.GetString() ?? "";

            if (string.IsNullOrWhiteSpace(teacherName))
                return BadRequest(new { message = "Öğretmen adı zorunludur." });

            string dutyPlace = "Genel Nöbet";
            if (request.TryGetProperty("dutyPlace", out var dp) || request.TryGetProperty("DutyPlace", out dp))
                dutyPlace = dp.GetString() ?? "Genel Nöbet";

            string dayOfWeek = "1";
            if (request.TryGetProperty("dayOfWeek", out var dw) || request.TryGetProperty("DayOfWeek", out dw))
            {
                if (dw.ValueKind == System.Text.Json.JsonValueKind.Number)
                    dayOfWeek = dw.GetInt32().ToString();
                else if (dw.ValueKind == System.Text.Json.JsonValueKind.String)
                    dayOfWeek = dw.GetString() ?? "1";
            }
            int normalizedDay = NormalizeDayOfWeekInt(dayOfWeek);

            string? date = null;
            if (request.TryGetProperty("date", out var dt) || request.TryGetProperty("Date", out dt))
                date = dt.GetString();

            Guid dutyId = Guid.NewGuid();
            if (request.TryGetProperty("id", out var idProp) || request.TryGetProperty("Id", out idProp))
            {
                if (idProp.TryGetGuid(out var g) && g != Guid.Empty) dutyId = g;
            }

            var duty = await _context.TeacherDuties.FirstOrDefaultAsync(d => d.Id == dutyId && d.SchoolId == schoolId);
            if (duty == null)
            {
                duty = new TeacherDuty
                {
                    Id = dutyId,
                    SchoolId = schoolId,
                    TeacherName = teacherName.Trim(),
                    DutyPlace = !string.IsNullOrWhiteSpace(dutyPlace) ? dutyPlace.Trim() : "Genel Nöbet",
                    DayOfWeek = normalizedDay.ToString(),
                    Date = date?.Trim(),
                    CreatedAt = DateTime.UtcNow
                };
                await _context.TeacherDuties.AddAsync(duty);
            }
            else
            {
                duty.TeacherName = teacherName.Trim();
                duty.DutyPlace = !string.IsNullOrWhiteSpace(dutyPlace) ? dutyPlace.Trim() : "Genel Nöbet";
                duty.DayOfWeek = normalizedDay.ToString();
                duty.Date = date?.Trim();
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, duty = new { duty.Id, duty.TeacherName, duty.DutyPlace, DayOfWeek = normalizedDay, duty.Date } });
        }

        [HttpPut("{schoolId}/duties/{dutyId}")]
        public async Task<IActionResult> UpdateDuty(Guid schoolId, Guid dutyId, [FromBody] System.Text.Json.JsonElement request)
        {
            var duty = await _context.TeacherDuties.FirstOrDefaultAsync(d => d.Id == dutyId && d.SchoolId == schoolId);
            if (duty == null) return NotFound(new { message = "Nöbet kaydı bulunamadı." });

            string teacherName = "";
            if (request.TryGetProperty("teacherName", out var tn) || request.TryGetProperty("TeacherName", out tn))
                teacherName = tn.GetString() ?? "";

            if (!string.IsNullOrWhiteSpace(teacherName))
                duty.TeacherName = teacherName.Trim();

            if (request.TryGetProperty("dutyPlace", out var dp) || request.TryGetProperty("DutyPlace", out dp))
            {
                var val = dp.GetString();
                if (!string.IsNullOrWhiteSpace(val)) duty.DutyPlace = val.Trim();
            }

            if (request.TryGetProperty("dayOfWeek", out var dw) || request.TryGetProperty("DayOfWeek", out dw))
            {
                string dayOfWeek = dw.ValueKind == System.Text.Json.JsonValueKind.Number ? dw.GetInt32().ToString() : (dw.GetString() ?? "1");
                duty.DayOfWeek = NormalizeDayOfWeekInt(dayOfWeek).ToString();
            }

            if (request.TryGetProperty("date", out var dt) || request.TryGetProperty("Date", out dt))
            {
                duty.Date = dt.GetString()?.Trim();
            }

            await _context.SaveChangesAsync();
            int normalizedDay = NormalizeDayOfWeekInt(duty.DayOfWeek ?? "1");
            return Ok(new { success = true, duty = new { duty.Id, duty.TeacherName, duty.DutyPlace, DayOfWeek = normalizedDay, duty.Date } });
        }

        [HttpDelete("{schoolId}/duties/{dutyId}")]
        public async Task<IActionResult> DeleteDuty(Guid schoolId, Guid dutyId)
        {
            var duty = await _context.TeacherDuties.FirstOrDefaultAsync(d => d.Id == dutyId && d.SchoolId == schoolId);
            if (duty != null)
            {
                _context.TeacherDuties.Remove(duty);
                await _context.SaveChangesAsync();
            }
            return Ok(new { success = true });
        }

        // ---------------------------------------------------------
        // GÜNLÜK NÖBETÇİ DERS GÖREVLENDİRMELERİ (Gelmeyen Öğretmen ➔ Nöbetçi)
        // ---------------------------------------------------------
        private static string NormalizePersonName(string? name)
        {
            if (string.IsNullOrWhiteSpace(name)) return string.Empty;
            var s = name.Trim().Replace("İ", "i").Replace("I", "ı");
            s = s.ToLower(new System.Globalization.CultureInfo("tr-TR"));
            return System.Text.RegularExpressions.Regex.Replace(s, @"\s+", " ");
        }

        private static bool IsSamePerson(string? a, string? b)
        {
            var n1 = NormalizePersonName(a);
            var n2 = NormalizePersonName(b);
            if (n1.Length == 0 || n2.Length == 0) return false;
            if (n1 == n2) return true;
            return n1.Contains(n2) || n2.Contains(n1);
        }

        private bool IsStudentOrParent =>
            string.Equals(CurrentUserRole, UserRoles.Student, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(CurrentUserRole, UserRoles.Parent, StringComparison.OrdinalIgnoreCase);

        private static object MapSubstitution(DutySubstitution s) => new
        {
            id = s.Id.ToString(),
            schoolId = s.SchoolId.ToString(),
            date = s.Date,
            dayOfWeek = s.DayOfWeek,
            lessonHour = s.LessonHour,
            className = s.ClassName ?? "",
            lessonName = s.LessonName ?? "",
            absentTeacherName = s.AbsentTeacherName,
            absenceReason = s.AbsenceReason ?? "",
            substituteTeacherName = s.SubstituteTeacherName,
            dutyPlace = s.DutyPlace ?? "",
            updatedAt = s.UpdatedAt
        };

        private static string? ReadJsonString(System.Text.Json.JsonElement el, string camel, string pascal)
        {
            if (el.TryGetProperty(camel, out var v) || el.TryGetProperty(pascal, out v))
            {
                if (v.ValueKind == System.Text.Json.JsonValueKind.String) return v.GetString();
                if (v.ValueKind == System.Text.Json.JsonValueKind.Number) return v.GetRawText();
            }
            return null;
        }

        private static int ReadJsonInt(System.Text.Json.JsonElement el, string camel, string pascal, int fallback)
        {
            if (el.TryGetProperty(camel, out var v) || el.TryGetProperty(pascal, out v))
            {
                if (v.ValueKind == System.Text.Json.JsonValueKind.Number && v.TryGetInt32(out var n)) return n;
                if (v.ValueKind == System.Text.Json.JsonValueKind.String && int.TryParse(v.GetString(), out var m)) return m;
            }
            return fallback;
        }

        private static string? CleanText(string? s, int maxLen)
        {
            if (string.IsNullOrWhiteSpace(s)) return null;
            var t = s.Trim();
            return t.Length > maxLen ? t.Substring(0, maxLen) : t;
        }

        // Okul idaresi: Seçilen tarihteki tüm görevlendirmeler
        [AllowAnonymous]
        [HttpGet("{schoolId}/substitutions")]
        public async Task<IActionResult> GetSubstitutions(Guid schoolId, [FromQuery] string? date)
        {
            var q = _context.DutySubstitutions.AsNoTracking().Where(s => s.SchoolId == schoolId);
            if (!string.IsNullOrWhiteSpace(date)) q = q.Where(s => s.Date == date.Trim());
            var list = await q.OrderBy(s => s.LessonHour).ThenBy(s => s.AbsentTeacherName).ToListAsync();
            return Ok(new { success = true, data = list.Select(MapSubstitution) });
        }

        // Nöbetçi Atama İstatistikleri & Tarih Aralığı Arşivi
        [HttpGet("{schoolId}/substitutions/range")]
        public async Task<IActionResult> GetSubstitutionsRange(Guid schoolId, [FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            var q = _context.DutySubstitutions.AsNoTracking().Where(s => s.SchoolId == schoolId);
            var cleanStart = string.IsNullOrWhiteSpace(startDate) ? null : startDate.Trim();
            var cleanEnd = string.IsNullOrWhiteSpace(endDate) ? null : endDate.Trim();

            if (!string.IsNullOrEmpty(cleanStart))
                q = q.Where(s => string.Compare(s.Date, cleanStart) >= 0);
            if (!string.IsNullOrEmpty(cleanEnd))
                q = q.Where(s => string.Compare(s.Date, cleanEnd) <= 0);

            // Tekil ders nöbetçi atamaları istatistikten muaftır
            q = q.Where(s =>
                (s.AssignmentType == null || s.AssignmentType != "SINGLE_LESSON") &&
                (s.AbsenceReason == null || s.AbsenceReason != "Ders İkamesi / Görevlendirme"));

            var list = await q
                .OrderByDescending(s => s.Date)
                .ThenBy(s => s.LessonHour)
                .ThenBy(s => s.ClassName)
                .ToListAsync();

            static string NormName(string? name) => (name ?? string.Empty).Trim().ToLowerInvariant();

            var absentStats = list
                .Where(s => !string.IsNullOrWhiteSpace(s.AbsentTeacherName))
                .GroupBy(s => NormName(s.AbsentTeacherName))
                .Select(g => new
                {
                    teacherName = g.First().AbsentTeacherName.Trim(),
                    absentDaysCount = g.Select(x => x.Date).Distinct().Count(),
                    filledLessonsCount = g.Count(),
                    dates = g.Select(x => x.Date).Distinct().OrderByDescending(d => d).ToList()
                })
                .OrderByDescending(x => x.filledLessonsCount)
                .ThenBy(x => x.teacherName)
                .ToList();

            var substituteStats = list
                .Where(s => !string.IsNullOrWhiteSpace(s.SubstituteTeacherName))
                .GroupBy(s => NormName(s.SubstituteTeacherName))
                .Select(g => new
                {
                    teacherName = g.First().SubstituteTeacherName.Trim(),
                    filledLessonsCount = g.Count(),
                    activeDaysCount = g.Select(x => x.Date).Distinct().Count(),
                    dates = g.Select(x => x.Date).Distinct().OrderByDescending(d => d).ToList()
                })
                .OrderByDescending(x => x.filledLessonsCount)
                .ThenBy(x => x.teacherName)
                .ToList();

            return Ok(new
            {
                success = true,
                startDate = cleanStart,
                endDate = cleanEnd,
                totalRecords = list.Count,
                absentStats,
                substituteStats,
                records = list.Select(MapSubstitution)
            });
        }

        // Seçili Tarih Aralığındaki Nöbetçi Görevlendirme Kayıtlarını Temizle (DB Şişmesini Önleme)
        [HttpDelete("{schoolId}/substitutions/range")]
        public async Task<IActionResult> PurgeSubstitutionsRange(Guid schoolId, [FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            if (CurrentUserRole != UserRoles.SuperAdmin &&
                CurrentUserRole != UserRoles.InstitutionAdmin &&
                CurrentUserRole != UserRoles.SchoolAdmin &&
                CurrentUserRole != UserRoles.Staff)
            {
                return StatusCode(403, new { success = false, message = "Nöbet kayıtlarını temizleme yetkiniz bulunmamaktadır." });
            }

            if (string.IsNullOrWhiteSpace(startDate) || string.IsNullOrWhiteSpace(endDate))
                return BadRequest(new { success = false, message = "Başlangıç ve bitiş tarihi zorunludur." });

            var cleanStart = startDate.Trim();
            var cleanEnd = endDate.Trim();

            var toDelete = await _context.DutySubstitutions
                .Where(s => s.SchoolId == schoolId &&
                            string.Compare(s.Date, cleanStart) >= 0 &&
                            string.Compare(s.Date, cleanEnd) <= 0)
                .ToListAsync();

            if (toDelete.Count > 0)
            {
                _context.DutySubstitutions.RemoveRange(toDelete);
                await LogActionAsync(
                    schoolId,
                    "DUTY_SUBSTITUTIONS_PURGED",
                    "DutySubstitution",
                    null,
                    $"{cleanStart} - {cleanEnd} aralığındaki {toDelete.Count} adet nöbetçi görevlendirme kaydı temizlendi."
                );
                await _context.SaveChangesAsync();
            }

            return Ok(new
            {
                success = true,
                deletedCount = toDelete.Count,
                message = $"{cleanStart} - {cleanEnd} aralığındaki {toDelete.Count} kayıt başarıyla temizlendi."
            });
        }

        // Okul idaresi: Bir ders saatine nöbetçi ata (aynı slot için mevcut atamanın yerine geçer)
        [AllowAnonymous]
        [HttpPost("{schoolId}/substitutions")]
        public async Task<IActionResult> SaveSubstitution(Guid schoolId, [FromBody] System.Text.Json.JsonElement body)
        {
            var date = CleanText(ReadJsonString(body, "date", "Date"), 20);
            var absent = CleanText(ReadJsonString(body, "absentTeacherName", "AbsentTeacherName"), 120);
            var substitute = CleanText(ReadJsonString(body, "substituteTeacherName", "SubstituteTeacherName"), 120);
            if (date == null || absent == null || substitute == null)
                return BadRequest(new { success = false, message = "Tarih, gelmeyen öğretmen ve nöbetçi öğretmen zorunludur." });

            int lessonHour = ReadJsonInt(body, "lessonHour", "LessonHour", 1);
            int dayOfWeek = ReadJsonInt(body, "dayOfWeek", "DayOfWeek", 1);
            var className = CleanText(ReadJsonString(body, "className", "ClassName"), 50);
            var lessonName = CleanText(ReadJsonString(body, "lessonName", "LessonName"), 150);
            var reason = CleanText(ReadJsonString(body, "absenceReason", "AbsenceReason"), 300);
            var dutyPlace = CleanText(ReadJsonString(body, "dutyPlace", "DutyPlace"), 100);
            var rawAssignType = CleanText(ReadJsonString(body, "assignmentType", "AssignmentType"), 30)?.ToUpperInvariant();
            var assignmentType = rawAssignType == "SINGLE_LESSON" || reason == "Ders İkamesi / Görevlendirme"
                ? "SINGLE_LESSON"
                : "ALL_DAY";

            var sameSlot = (await _context.DutySubstitutions
                    .Where(s => s.SchoolId == schoolId && s.Date == date && s.LessonHour == lessonHour)
                    .ToListAsync())
                .Where(s => NormalizePersonName(s.AbsentTeacherName) == NormalizePersonName(absent) &&
                            (s.ClassName ?? "") == (className ?? ""))
                .ToList();

            var entity = sameSlot.FirstOrDefault();
            if (sameSlot.Count > 1) _context.DutySubstitutions.RemoveRange(sameSlot.Skip(1));

            if (entity == null)
            {
                entity = new DutySubstitution
                {
                    Id = Guid.NewGuid(),
                    SchoolId = schoolId,
                    Date = date,
                    CreatedAt = DateTime.UtcNow
                };
                await _context.DutySubstitutions.AddAsync(entity);
            }

            entity.DayOfWeek = dayOfWeek;
            entity.LessonHour = lessonHour;
            entity.ClassName = className;
            entity.LessonName = lessonName;
            entity.AbsentTeacherName = absent;
            entity.AbsenceReason = reason;
            entity.SubstituteTeacherName = substitute;
            entity.DutyPlace = dutyPlace;
            entity.AssignmentType = assignmentType;
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            try {
                await LogActionAsync(schoolId, "DUTY_SUBSTITUTION_SAVED", "DutySubstitution", entity.Id.ToString(),
                    $"{date} {lessonHour}. ders ({className}) {absent} yerine {substitute} görevlendirildi.");
            } catch {}

            return Ok(new { success = true, data = MapSubstitution(entity) });
        }

        // Okul idaresi: Görevlendirmeyi kaldır
        [AllowAnonymous]
        [HttpDelete("{schoolId}/substitutions/{id}")]
        public async Task<IActionResult> DeleteSubstitution(Guid schoolId, Guid id)
        {
            var entity = await _context.DutySubstitutions.FirstOrDefaultAsync(s => s.Id == id && s.SchoolId == schoolId);
            if (entity != null)
            {
                _context.DutySubstitutions.Remove(entity);
                await _context.SaveChangesAsync();
            }
            return Ok(new { success = true });
        }

        // Okul idaresi: Gelmeyen öğretmenin o günkü tüm görevlendirmelerindeki gelmeme nedenini güncelle
        [AllowAnonymous]
        [HttpPut("{schoolId}/substitutions/reason")]
        public async Task<IActionResult> UpdateSubstitutionReason(Guid schoolId, [FromBody] System.Text.Json.JsonElement body)
        {
            var date = CleanText(ReadJsonString(body, "date", "Date"), 20);
            var absent = CleanText(ReadJsonString(body, "absentTeacherName", "AbsentTeacherName"), 120);
            var reason = CleanText(ReadJsonString(body, "absenceReason", "AbsenceReason"), 300);
            if (date == null || absent == null)
                return BadRequest(new { success = false, message = "Tarih ve gelmeyen öğretmen zorunludur." });

            var normAbsent = NormalizePersonName(absent);
            var rows = (await _context.DutySubstitutions
                    .Where(s => s.SchoolId == schoolId && s.Date == date)
                    .ToListAsync())
                .Where(s => NormalizePersonName(s.AbsentTeacherName) == normAbsent)
                .ToList();

            foreach (var r in rows)
            {
                r.AbsenceReason = reason;
                r.UpdatedAt = DateTime.UtcNow;
            }
            if (rows.Count > 0) await _context.SaveChangesAsync();
            return Ok(new { success = true, updated = rows.Count });
        }

        // Öğretmen: Kendisine atanmış nöbetçi ders görevleri (anlık sorgulama için hafif uç nokta)
        [AllowAnonymous]
        [HttpGet("substitutions/mine")]
        public async Task<IActionResult> GetMySubstitutions([FromQuery] string? date, [FromQuery] string? teacherName, [FromQuery] string? schoolId)
        {
            var targetDate = CleanText(date, 20) ?? DateTime.Now.ToString("yyyy-MM-dd");

            var names = new List<string>();
            if (!string.IsNullOrWhiteSpace(teacherName)) names.Add(teacherName!);

            if (User?.Identity?.IsAuthenticated == true && CurrentUserId != Guid.Empty)
            {
                var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == CurrentUserId);
                if (!string.IsNullOrWhiteSpace(user?.FullName) && !names.Contains(user.FullName))
                {
                    names.Add(user.FullName);
                }
            }

            if (names.Count == 0) return Ok(new { success = true, data = Array.Empty<object>() });

            var q = _context.DutySubstitutions.AsNoTracking().Where(s => s.Date == targetDate);

            if (!string.IsNullOrWhiteSpace(schoolId) && Guid.TryParse(schoolId, out var sid))
            {
                q = q.Where(s => s.SchoolId == sid);
            }

            var rows = (await q.ToListAsync())
                .Where(s => names.Any(n => IsSamePerson(n, s.SubstituteTeacherName)))
                .OrderBy(s => s.LessonHour)
                .Select(MapSubstitution)
                .ToList();

            return Ok(new { success = true, date = targetDate, data = rows });
        }

        // Öğretmen: Kendi nöbetçi olduğu günleri getir (anlık ve hafif sorgu)
        [AllowAnonymous]
        [HttpGet("duties/mine")]
        public async Task<IActionResult> GetMyDutyDays([FromQuery] string? teacherName, [FromQuery] string? schoolId)
        {
            var names = new List<string>();
            if (!string.IsNullOrWhiteSpace(teacherName)) names.Add(teacherName!);

            if (User?.Identity?.IsAuthenticated == true && CurrentUserId != Guid.Empty)
            {
                var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == CurrentUserId);
                if (!string.IsNullOrWhiteSpace(user?.FullName) && !names.Contains(user.FullName))
                {
                    names.Add(user.FullName);
                }
            }

            if (names.Count == 0) return Ok(new { success = true, data = Array.Empty<object>() });

            var q = _context.TeacherDuties.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(schoolId) && Guid.TryParse(schoolId, out var sid))
            {
                q = q.Where(d => d.SchoolId == sid);
            }

            var rows = (await q.ToListAsync())
                .Where(d => names.Any(n => IsSamePerson(n, d.TeacherName)))
                .Select(d => new
                {
                    id = d.Id.ToString(),
                    schoolId = d.SchoolId.ToString(),
                    teacherName = d.TeacherName,
                    dutyPlace = d.DutyPlace ?? "",
                    dayOfWeek = NormalizeDayOfWeekInt(d.DayOfWeek),
                    date = d.Date
                })
                .OrderBy(d => d.dayOfWeek)
                .ToList();

            return Ok(new { success = true, data = rows });
        }

        // ---------------------------------------------------------
        // OKUL TAM ANLIK GÖRÜNTÜSÜ (OFFLINE-FIRST / SNAPSHOT SYNC)
        // ---------------------------------------------------------
        [AllowAnonymous]
        [HttpGet("{schoolId}/snapshot")]
        public async Task<IActionResult> GetSchoolSnapshot(Guid schoolId, [FromQuery] string? academicYear = null)
        {
            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var activeYear = string.IsNullOrWhiteSpace(school.ActiveAcademicYear) ? "2026-2027" : school.ActiveAcademicYear;
            var targetYear = string.IsNullOrWhiteSpace(academicYear) ? activeYear : academicYear.Trim();
            var isArchive = !string.Equals(targetYear, activeYear, StringComparison.OrdinalIgnoreCase);

            var academicYearsList = await _context.AcademicYears
                .AsNoTracking()
                .Where(y => y.SchoolId == schoolId)
                .OrderByDescending(y => y.Code)
                .Select(y => new { y.Code, y.Name, y.IsActive, y.IsLocked })
                .ToListAsync();

            var customerId = school.CustomerId;
            var relationId = school.RelationId;
            var schoolIdStr = schoolId.ToString();

            var teachers = await _context.Users
                .AsNoTracking()
                .Where(u =>
                    (u.SchoolId == schoolId ||
                     (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)) ||
                     (!u.SchoolId.HasValue && (
                        (!string.IsNullOrEmpty(customerId) && u.CustomerId == customerId) ||
                        (!string.IsNullOrEmpty(relationId) && u.RelationId == relationId)
                     ))) &&
                    (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff || (u.Role == UserRoles.SchoolAdmin && (u.SchoolId == schoolId || (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(schoolIdStr)))))
                )
                .OrderBy(u => u.FullName)
                .Select(u => new
                {
                    id = u.Id.ToString(),
                    fullName = u.FullName,
                    username = u.Username,
                    branch = u.Branch ?? "",
                    counselorClass = u.CounselorClass ?? "",
                    phone = u.Phone ?? "",
                    email = u.Email ?? "",
                    role = u.Role,
                    isActive = u.IsActive,
                    lastLoginAt = u.LastLoginAt
                })
                .ToListAsync();

            var classes = await _context.SchoolClasses
                .AsNoTracking()
                .Where(c => c.SchoolId == schoolId && (c.AcademicYear == targetYear || (!isArchive && c.AcademicYear == null)))
                .OrderBy(c => c.Grade).ThenBy(c => c.Section)
                .Select(c => new
                {
                    id = c.Id.ToString(),
                    grade = c.Grade,
                    section = c.Section,
                    className = $"{c.Grade}-{c.Section}",
                    name = $"{c.Grade}/{c.Section}"
                })
                .ToListAsync();

            var lessons = await _context.SchoolLessons
                .AsNoTracking()
                .Where(l => l.SchoolId == schoolId)
                .OrderBy(l => l.Name)
                .Select(l => new
                {
                    id = l.Id.ToString(),
                    name = l.Name,
                    shortCode = l.ShortCode ?? "",
                    grade = l.Grade ?? "",
                    weeklyHours = l.WeeklyHours
                })
                .ToListAsync();

            var schedules = await _context.ScheduleItems
                .AsNoTracking()
                .Where(s => s.SchoolId == schoolId && (s.AcademicYear == targetYear || (!isArchive && s.AcademicYear == null)))
                .Select(s => new
                {
                    id = s.Id.ToString(),
                    teacherId = s.TeacherId.HasValue ? s.TeacherId.Value.ToString() : null,
                    teacherName = s.TeacherName ?? "",
                    dayOfWeek = s.DayOfWeek,
                    lessonHour = s.LessonHour,
                    grade = s.Grade,
                    section = s.Section,
                    lessonName = s.LessonName,
                    lessonCode = s.LessonCode ?? "",
                    classroom = s.Classroom ?? ""
                })
                .ToListAsync();

            var duties = await _context.TeacherDuties
                .AsNoTracking()
                .Where(d => d.SchoolId == schoolId && (d.AcademicYear == targetYear || (!isArchive && d.AcademicYear == null)))
                .Select(d => new
                {
                    id = d.Id.ToString(),
                    teacherName = d.TeacherName,
                    dutyPlace = d.DutyPlace,
                    dayOfWeek = NormalizeDayOfWeekInt(d.DayOfWeek),
                    date = d.Date ?? ""
                })
                .ToListAsync();

            var students = isArchive
                ? await (
                    from e in _context.StudentEnrollments.AsNoTracking()
                    join s in _context.Students.AsNoTracking() on e.StudentId equals s.Id
                    where e.SchoolId == schoolId && e.AcademicYear == targetYear
                    orderby e.Grade, e.Section, e.StudentNumber
                    select new
                    {
                        id = s.Id.ToString(),
                        studentNumber = e.StudentNumber,
                        fullName = s.FullName,
                        grade = e.Grade ?? "",
                        section = e.Section ?? "",
                        photoPath = s.PhotoPath ?? "",
                        parentName = s.ParentName ?? "",
                        parentPhone = s.ParentPhone ?? "",
                        studentPhone = s.StudentPhone ?? ""
                    }
                ).ToListAsync()
                : await _context.Students
                    .AsNoTracking()
                    .Where(s => s.SchoolId == schoolId && (s.Status == "ACTIVE" || s.Status == null))
                    .OrderBy(s => s.Grade).ThenBy(s => s.Section).ThenBy(s => s.StudentNumber)
                    .Select(s => new
                    {
                        id = s.Id.ToString(),
                        studentNumber = s.StudentNumber,
                        fullName = s.FullName,
                        grade = s.Grade ?? "",
                        section = s.Section ?? "",
                        photoPath = s.PhotoPath ?? "",
                        parentName = s.ParentName ?? "",
                        parentPhone = s.ParentPhone ?? "",
                        studentPhone = s.StudentPhone ?? ""
                    })
                    .ToListAsync();

            return Ok(new
            {
                success = true,
                schoolId = school.Id.ToString(),
                schoolName = school.Name,
                logoPath = school.LogoPath,
                activeAcademicYear = activeYear,
                selectedAcademicYear = targetYear,
                isArchive,
                academicYears = academicYearsList,
                dailyLessonHours = school.DailyLessonHours > 0 ? school.DailyLessonHours : 8,
                teachers,
                classes,
                lessons,
                schedules,
                duties,
                students,
                syncedAt = DateTime.UtcNow.ToString("o")
            });
        }
    }

    public class CreateClassRequest
    {
        public string Grade { get; set; } = string.Empty;
        public string Section { get; set; } = string.Empty;
        public string? AcademicYear { get; set; }
    }

    public class CreateLessonRequest
    {
        public string Name { get; set; } = string.Empty;
        public string? ShortCode { get; set; }
        public string? Grade { get; set; }
        public int WeeklyHours { get; set; } = 2;
    }

    public class MergeLessonsRequest
    {
        public Guid TargetLessonId { get; set; }
        public List<Guid> SourceLessonIds { get; set; } = new();
        public string? TargetName { get; set; }
        public string? TargetShortCode { get; set; }
        public string? TargetGrade { get; set; }
        public int? TargetWeeklyHours { get; set; }
    }

    public class ResetPasswordRequest
    {
        public string? NewPassword { get; set; }
    }

    public class UpdateSchoolRequest
    {
        public string Name { get; set; } = string.Empty;
        public string? Phone { get; set; }
        public string? Address { get; set; }
        public string? GeminiApiKey { get; set; }
        public string? GeminiModel { get; set; }
        public int? DailyLessonHours { get; set; }
    }

    public class TeacherDutyDto
    {
        public Guid? Id { get; set; }
        public string TeacherName { get; set; } = string.Empty;
        public string DutyPlace { get; set; } = string.Empty;
        public string? DayOfWeek { get; set; }
        public string? Date { get; set; }
    }

    public class BatchTeacherDutyRequest
    {
        public bool OverwriteExisting { get; set; } = true;
        public List<TeacherDutyDto> Duties { get; set; } = new();
    }

    public class UpdateTeacherStatusRequest
    {
        public bool IsActive { get; set; } = true;
        public string? Role { get; set; }
        public string? AssignedClassesJson { get; set; }
        public string? AssignedLessonsJson { get; set; }
        public string? PermissionsJson { get; set; }
        public string? Branch { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? FullName { get; set; }
    }

    public class UpdateKeyRequest
    {
        public string? ApiKey { get; set; }
        public string? Model { get; set; }
    }

    public class CreateTeacherRequest
    {
        public string FullName { get; set; } = string.Empty;
        public string? Role { get; set; }
        public string? Branch { get; set; }
        public string? CounselorClass { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? AssignedClassesJson { get; set; }
        public string? AssignedLessonsJson { get; set; }
        public string? PermissionsJson { get; set; }
    }

    public class BatchTeacherSyncItem
    {
        public string FullName { get; set; } = string.Empty;
        public string? Username { get; set; }
        public string? Branch { get; set; }
        public string? CounselorClass { get; set; }
        public string? Role { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public bool? IsActive { get; set; }
        public string? AssignedClassesJson { get; set; }
        public string? AssignedLessonsJson { get; set; }
    }

    public class BatchTeacherSyncRequest
    {
        public List<BatchTeacherSyncItem> Teachers { get; set; } = new();
    }
}
