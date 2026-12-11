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
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly ITokenService _tokenService;
        private readonly IAuditLogService _auditLogService;
        private readonly IMgtestSyncService _mgtestSync;

        public AuthController(
            AppDbContext context,
            ITokenService tokenService,
            IAuditLogService auditLogService,
            IMgtestSyncService mgtestSync)
        {
            _context = context;
            _tokenService = tokenService;
            _auditLogService = auditLogService;
            _mgtestSync = mgtestSync;
        }

        [AllowAnonymous]
        [HttpGet("lookup-institution/{code}")]
        public async Task<IActionResult> LookupInstitution(string code)
        {
            var clean = (code ?? string.Empty).Trim().ToLower();
            if (string.IsNullOrEmpty(clean))
            {
                return BadRequest(new { success = false, message = "Lütfen bir kurum kodu veya adı giriniz." });
            }

            var inst = await _context.Institutions
                .FirstOrDefaultAsync(i => i.Code.ToLower() == clean || i.Name.ToLower() == clean ||
                                         (clean == "mg-egitim" && (i.Code.ToLower() == "zafer-egitim" || i.Code == "MST-10001")) ||
                                         (clean == "zafer-egitim" && i.Code.ToLower() == "mg-egitim"));

            if (inst == null)
            {
                // Fallback: Belki CustomerId veya okul Code olarak okullarda kayıtlıdır
                var schoolMatch = await _context.Schools
                    .FirstOrDefaultAsync(s => (s.CustomerId != null && s.CustomerId.ToLower() == clean) ||
                                              (s.Code != null && s.Code.ToLower() == clean));
                if (schoolMatch != null)
                {
                    return Ok(new
                    {
                        success = true,
                        data = new
                        {
                            code = schoolMatch.CustomerId ?? schoolMatch.Code,
                            name = schoolMatch.Name,
                            schoolName = schoolMatch.Name,
                            logoPath = schoolMatch.LogoPath,
                            maxSchoolCount = 2,
                            isActive = schoolMatch.IsActive,
                            isExpired = schoolMatch.LicenseExpiresAt.HasValue && schoolMatch.LicenseExpiresAt.Value < DateTime.UtcNow
                        }
                    });
                }

                return NotFound(new { success = false, message = "Belirtilen ada veya koda sahip bir kurum bulunamadı. Lütfen kontrol ediniz." });
            }

            var isExpired = inst.LicenseExpiresAt.HasValue && inst.LicenseExpiresAt.Value < DateTime.UtcNow;
            var instSchool = await _context.Schools
                .Where(s => s.IsActive &&
                            ((s.CustomerId != null && s.CustomerId.ToLower() == inst.Code.ToLower()) ||
                             (inst.AdminUserId.HasValue && s.AdminUserId == inst.AdminUserId.Value)))
                .OrderByDescending(s => !string.IsNullOrEmpty(s.LogoPath))
                .Select(s => new { s.Name, s.LogoPath })
                .FirstOrDefaultAsync();

            return Ok(new
            {
                success = true,
                data = new
                {
                    code = inst.Code,
                    name = inst.Name,
                    schoolName = instSchool?.Name,
                    logoPath = instSchool?.LogoPath,
                    maxSchoolCount = inst.MaxSchoolCount,
                    isActive = inst.IsActive,
                    isExpired
                }
            });
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            var cleanUsername = request.Username.Trim().ToLower();
            var cleanInst = request.InstitutionCode?.Trim().ToLower();

            User? user = null;

            if (!string.IsNullOrEmpty(cleanInst))
            {
                var validCodes = new HashSet<string> { cleanInst };
                if (cleanInst == "mg-egitim" || cleanInst == "mg-eğitim kurumu")
                {
                    validCodes.Add("zafer-egitim");
                    validCodes.Add("mst-10001");
                    validCodes.Add("mg-egitim");
                }
                else if (cleanInst == "zafer-egitim")
                {
                    validCodes.Add("mg-egitim");
                }

                // Kurum Kodu ile eşleşen kullanıcı (SuperAdmin yalnızca 'ogretmenajanda' kurum koduyla eşleşebilir)
                user = await _context.Users.FirstOrDefaultAsync(u =>
                    u.Username.ToLower() == cleanUsername &&
                    ((u.Role == UserRoles.SuperAdmin && cleanInst == "ogretmenajanda") ||
                     (u.CustomerId != null && validCodes.Contains(u.CustomerId.ToLower())) ||
                     (u.RelationId != null && validCodes.Contains(u.RelationId.ToLower()))));

                if (user == null)
                {
                    // Okulun CustomerId'si üzerinden kontrol
                    var matchingSchoolIds = await _context.Schools
                        .Where(s => s.CustomerId != null && validCodes.Contains(s.CustomerId.ToLower()))
                        .Select(s => s.Id)
                        .ToListAsync();

                    user = await _context.Users.FirstOrDefaultAsync(u =>
                        u.Username.ToLower() == cleanUsername &&
                        ((u.SchoolId.HasValue && matchingSchoolIds.Contains(u.SchoolId.Value)) ||
                         (u.Role == UserRoles.SuperAdmin && cleanInst == "ogretmenajanda")));
                }
            }
            else
            {
                user = await _context.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == cleanUsername);
            }

            if (user == null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
            {
                return Unauthorized(new { message = "Kullanıcı adı veya şifre hatalı." });
            }

            if (user.Role == UserRoles.SuperAdmin && cleanInst != "ogretmenajanda")
            {
                return StatusCode(403, new { message = "Süper Admin girişi için kurum bağlama kısmında 'ogretmenajanda' kodu ile bağlanmanız zorunludur." });
            }

            // Güvenlik Önlemi: Öğrenci ve veliler genel personel/yönetici girişinden (POST /api/auth/login) giriş yapamaz!
            if (user.Role == UserRoles.Student || user.Role == UserRoles.Parent)
            {
                return StatusCode(403, new { message = "Bu giriş alanı yalnızca okul idaresi ve öğretmenler içindir. Öğrenci veya veli girişi için lütfen ana ekrandaki Öğrenci / Veli Girişi alanını kullanınız." });
            }

            if (!user.IsActive)
            {
                return StatusCode(403, new { message = "Hesabınız askıya alınmıştır. Lütfen yöneticinizle görüşün." });
            }

            School? school = null;
            if (user.SchoolId.HasValue)
            {
                school = await _context.Schools.FindAsync(user.SchoolId.Value);
            }

            // Hiyerarşik Lisans Kontrolü (İlişki ID -> Müşteri ID -> Admin Lisans Bitişi)
            if (user.Role != UserRoles.SuperAdmin)
            {
                if (user.Role == UserRoles.SchoolAdmin)
                {
                    // Okul Admini doğrudan lisans sahibidir (Müşteri)
                    if (user.LicenseExpiresAt.HasValue && user.LicenseExpiresAt.Value < DateTime.UtcNow)
                    {
                        return StatusCode(402, new { message = $"Müşteri hesabınızın (Müşteri No: {user.CustomerId ?? user.Username}) lisans süresi dolmuştur. Lütfen sistem yöneticisi ile iletişime geçiniz." });
                    }
                }
                else if (user.Role == UserRoles.Teacher || user.Role == UserRoles.Staff)
                {
                    // Öğretmen: İlişki ID -> Müşteri Admin
                    var relId = user.RelationId ?? school?.RelationId;
                    if (!string.IsNullOrEmpty(relId))
                    {
                        var adminCustomer = await _context.Users
                            .FirstOrDefaultAsync(u => u.Role == UserRoles.SchoolAdmin && u.RelationId == relId);

                        if (adminCustomer != null)
                        {
                            if (!adminCustomer.IsActive)
                            {
                                return StatusCode(403, new { message = $"Bağlı olduğunuz kurumun (Müşteri No: {adminCustomer.CustomerId}) hesabı askıya alınmıştır." });
                            }
                            if (adminCustomer.LicenseExpiresAt.HasValue && adminCustomer.LicenseExpiresAt.Value < DateTime.UtcNow)
                            {
                                return StatusCode(402, new { message = $"Bağlı olduğunuz kurumun (Müşteri No: {adminCustomer.CustomerId}) lisans süresi dolmuştur. Lütfen okul yöneticiniz ile iletişime geçiniz." });
                            }
                        }
                    }
                    else if (user.LicenseExpiresAt.HasValue && user.LicenseExpiresAt.Value < DateTime.UtcNow)
                    {
                        // Bireysel Öğretmen
                        return StatusCode(402, new { message = "Bireysel lisans süreniz dolmuştur. Lütfen yenileyiniz." });
                    }
                }
            }

            user.LastLoginAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            // Başarılı Kullanıcı Girişi Logu
            try
            {
                var (deviceType, platformDetail) = AuditLogService.DetectClientDevice(Request);
                var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();

                // user.SchoolId null ise kurum/ilişki üzerinden okul id'sini tespit et
                var effectiveSchoolId = user.SchoolId;
                if (!effectiveSchoolId.HasValue)
                {
                    var custId = user.CustomerId ?? school?.CustomerId;
                    var relId = user.RelationId ?? school?.RelationId;
                    var fallbackSchool = await _context.Schools.FirstOrDefaultAsync(s =>
                        (!string.IsNullOrEmpty(custId) && s.CustomerId == custId) ||
                        (!string.IsNullOrEmpty(relId) && s.RelationId == relId)
                    );
                    effectiveSchoolId = fallbackSchool?.Id;
                }

                var loginDetails = new
                {
                    device = deviceType,
                    platform = platformDetail,
                    institution = request.InstitutionCode ?? "",
                    ip = clientIp ?? "local"
                };

                await _auditLogService.LogAsync(
                    _context,
                    effectiveSchoolId,
                    user.Id,
                    user.Username,
                    user.FullName,
                    user.Role,
                    "LOGIN",
                    "User",
                    user.Id.ToString(),
                    $"{user.FullName} ({user.Username} - {AuditLogService.GetRoleLabel(user.Role)}) sisteme giriş yaptı. [{deviceType}]",
                    System.Text.Json.JsonSerializer.Serialize(loginDetails),
                    clientIp
                );
                await _context.SaveChangesAsync();
            }
            catch {}

            var token = _tokenService.GenerateToken(user, school?.Code);

            // Bağlı olduğu admin/kuruma ait tüm okulları bul (Admin birden fazla okul yönetiyorsa hepsi döner)
            var adminUserId = school?.AdminUserId ?? (user.Role == UserRoles.SchoolAdmin ? user.Id : (Guid?)null);
            var customerId = user.CustomerId ?? school?.CustomerId;
            var relationId = user.RelationId ?? school?.RelationId;

            bool isInstitutionAdmin = user.Role == UserRoles.SuperAdmin ||
                user.Role == UserRoles.InstitutionAdmin ||
                (user.Role == UserRoles.SchoolAdmin &&
                 (!user.SchoolId.HasValue || _context.Institutions.Any(i => i.AdminUserId == user.Id)));

            List<SchoolDto> affiliatedSchools;
            if (isInstitutionAdmin)
            {
                // Kurum Admini veya Süperadmin: Kuruma bağlı tüm okullar
                affiliatedSchools = await _context.Schools
                    .Where(s => s.IsActive && (
                        (adminUserId.HasValue && s.AdminUserId == adminUserId.Value) ||
                        (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                        (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId) ||
                        (school != null && s.Id == school.Id)
                    ))
                    .Select(s => new SchoolDto
                    {
                        Id = s.Id,
                        Name = s.Name,
                        Code = s.Code,
                        Address = s.Address,
                        Phone = s.Phone,
                        GeminiApiKey = s.GeminiApiKey,
                        GeminiModel = s.GeminiModel,
                        LogoPath = s.LogoPath
                    })
                    .ToListAsync();
            }
            else
            {
                // Okul Admini / İdareci / Öğretmen: Atanmış okullar veya birincil okul
                var targetSchoolIds = new List<Guid>();
                if (!string.IsNullOrEmpty(user.AssignedSchoolIdsJson))
                {
                    try
                    {
                        var parsed = System.Text.Json.JsonSerializer.Deserialize<List<string>>(user.AssignedSchoolIdsJson);
                        if (parsed != null)
                        {
                            foreach (var p in parsed)
                            {
                                if (Guid.TryParse(p, out var g)) targetSchoolIds.Add(g);
                            }
                        }
                    }
                    catch { }
                }

                if (user.SchoolId.HasValue && !targetSchoolIds.Contains(user.SchoolId.Value)) targetSchoolIds.Add(user.SchoolId.Value);
                if (school != null && !targetSchoolIds.Contains(school.Id)) targetSchoolIds.Add(school.Id);

                if (targetSchoolIds.Count > 0)
                {
                    affiliatedSchools = await _context.Schools
                        .Where(s => s.IsActive && targetSchoolIds.Contains(s.Id))
                        .Select(s => new SchoolDto
                        {
                            Id = s.Id,
                            Name = s.Name,
                            Code = s.Code,
                            Address = s.Address,
                            Phone = s.Phone,
                            GeminiApiKey = s.GeminiApiKey,
                            GeminiModel = s.GeminiModel,
                            LogoPath = s.LogoPath
                        })
                        .ToListAsync();
                }
                else
                {
                    // Fallback: Kuruma bağlı okullar
                    affiliatedSchools = await _context.Schools
                        .Where(s => s.IsActive && (
                            (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                            (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId)
                        ))
                        .Select(s => new SchoolDto
                        {
                            Id = s.Id,
                            Name = s.Name,
                            Code = s.Code,
                            Address = s.Address,
                            Phone = s.Phone,
                            GeminiApiKey = s.GeminiApiKey,
                            GeminiModel = s.GeminiModel,
                            LogoPath = s.LogoPath
                        })
                        .ToListAsync();
                }
            }

            try { await _mgtestSync.EnsureMgtestUserAsync(user, request.Password); } catch { }

            return Ok(new LoginResponse
            {
                Token = token,
                UserId = user.Id,
                Username = user.Username,
                FullName = user.FullName,
                Role = user.Role,
                SchoolId = user.SchoolId,
                SchoolCode = school?.Code,
                SchoolName = school?.Name,
                SchoolLogoPath = school?.LogoPath,
                CustomerId = user.CustomerId ?? school?.CustomerId,
                RelationId = user.RelationId ?? school?.RelationId,
                GeminiApiKey = school?.GeminiApiKey,
                LicenseExpiresAt = user.LicenseExpiresAt ?? school?.LicenseExpiresAt,
                AssignedClassesJson = user.AssignedClassesJson,
                AssignedLessonsJson = user.AssignedLessonsJson,
                PermissionsJson = user.PermissionsJson,
                IsInstitutionAdmin = isInstitutionAdmin,
                AffiliatedSchools = affiliatedSchools
            });
        }

        // KVKK Uyumlu Öğrenci & Veli Girişi (Okul Kodu + OgrenciNo + aaaa_ogrencino)
        [HttpPost("student-login")]
        public async Task<IActionResult> StudentLogin([FromBody] StudentLoginRequest request)
        {
            var school = await _context.Schools
                .FirstOrDefaultAsync(s => s.Code.ToUpper() == request.SchoolCode.Trim().ToUpper() && s.IsActive);

            if (school == null)
            {
                return NotFound(new { message = "Geçersiz okul kodu." });
            }

            var cleanInput = request.StudentNumber.Trim();
            var cleanPhone = cleanInput.Replace(" ", "").Replace("-", "").Replace("(", "").Replace(")", "");

            var student = await _context.Students
                .FirstOrDefaultAsync(s => s.SchoolId == school.Id && 
                    (s.StudentNumber == cleanInput || 
                     (!string.IsNullOrEmpty(s.ParentPhone) && s.ParentPhone.Replace(" ", "").Replace("-", "").Replace("(", "").Replace(")", "") == cleanPhone)));

            if (student == null)
            {
                return NotFound(new { message = "Bu okulda belirtilen öğrenci numarası veya veli telefon numarası bulunamadı." });
            }

            // Lisans Kontrolü: Öğrenci İlişki ID -> Müşteri ID -> Admin Lisansı
            var studentRelationId = student.RelationId ?? school.RelationId;
            if (!string.IsNullOrEmpty(studentRelationId))
            {
                var adminCustomer = await _context.Users
                    .FirstOrDefaultAsync(u => u.Role == UserRoles.SchoolAdmin && u.RelationId == studentRelationId);

                if (adminCustomer != null)
                {
                    if (!adminCustomer.IsActive)
                    {
                        return StatusCode(403, new { message = $"Okulunuzun (Müşteri No: {adminCustomer.CustomerId}) sistemi şu anda aktif değildir." });
                    }
                    if (adminCustomer.LicenseExpiresAt.HasValue && adminCustomer.LicenseExpiresAt.Value < DateTime.UtcNow)
                    {
                        return StatusCode(402, new { message = $"Okulunuzun (Müşteri No: {adminCustomer.CustomerId}) lisans süresi dolmuştur. Lütfen okul idaresine başvurunuz." });
                    }
                }
            }

            bool isParent = string.Equals(request.LoginType, "PARENT", StringComparison.OrdinalIgnoreCase);

            if (isParent)
            {
                // Veli Varsayılan Şifresi: vvv_{student.StudentNumber}
                string defaultParentPassword = $"vvv_{student.StudentNumber}";
                bool isPasswordValid = false;

                if (!string.IsNullOrEmpty(student.ParentPasswordHash))
                {
                    isPasswordValid = BCrypt.Net.BCrypt.Verify(request.Password, student.ParentPasswordHash);
                }
                else if (!string.IsNullOrEmpty(student.ParentCustomPassword))
                {
                    isPasswordValid = request.Password == student.ParentCustomPassword || request.Password == defaultParentPassword;
                }
                else
                {
                    isPasswordValid = request.Password == defaultParentPassword;
                }

                if (!isPasswordValid)
                {
                    return Unauthorized(new { message = $"Veli şifresi hatalı. (Varsayılan şifreniz: vvv_{student.StudentNumber})" });
                }

                // Veli User kaydı (Oturum / Token için)
                string parentUsername = $"v_{student.StudentNumber}";
                var parentUser = await _context.Users
                    .FirstOrDefaultAsync(u => u.SchoolId == school.Id && u.Username == parentUsername);

                if (parentUser == null)
                {
                    parentUser = new User
                    {
                        Id = Guid.NewGuid(),
                        Username = parentUsername,
                        PasswordHash = student.ParentPasswordHash ?? BCrypt.Net.BCrypt.HashPassword(request.Password),
                        FullName = !string.IsNullOrEmpty(student.ParentName) ? student.ParentName : $"{student.FullName} Velisi",
                        Role = UserRoles.Parent,
                        SchoolId = school.Id,
                        RelationId = studentRelationId,
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    await _context.Users.AddAsync(parentUser);
                }
                else
                {
                    parentUser.FullName = !string.IsNullOrEmpty(student.ParentName) ? student.ParentName : $"{student.FullName} Velisi";
                }

                // Eğer hash henüz kaydedilmemişse kaydet
                if (string.IsNullOrEmpty(student.ParentPasswordHash))
                {
                    student.ParentPasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);
                }
                await _context.SaveChangesAsync();

                var parentToken = _tokenService.GenerateToken(parentUser, school.Code);

                // Veli Giriş Logu
                try
                {
                    var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
                    await _auditLogService.LogAsync(
                        _context,
                        school.Id,
                        parentUser.Id,
                        parentUser.Username,
                        parentUser.FullName,
                        UserRoles.Parent,
                        "LOGIN",
                        "Parent",
                        student.Id.ToString(),
                        $"{student.FullName} öğrencisinin velisi ({parentUser.FullName}, Öğrenci No: {student.StudentNumber}) sisteme giriş yaptı.",
                        $"{{\"studentNumber\": \"{student.StudentNumber}\", \"parentName\": \"{parentUser.FullName}\", \"ip\": \"{clientIp ?? "local"}\"}}",
                        clientIp
                    );
                    await _context.SaveChangesAsync();
                }
                catch {}


            return Ok(new LoginResponse
                {
                    Token = parentToken,
                    UserId = student.Id, // Dashboard'ın studentId ile beslenmesi için
                    Username = student.StudentNumber,
                    FullName = parentUser.FullName,
                    Role = UserRoles.Parent,
                    SchoolId = school.Id,
                    SchoolCode = school.Code,
                    SchoolName = school.Name,
                    SchoolLogoPath = school.LogoPath,
                    CustomerId = school.CustomerId,
                    RelationId = studentRelationId
                });
            }

            // Öğrenci Girişi
            // Varsayılan şifre: ooo_ + ogrencino (veya geriye dönük uyumluluk için aaaa_ + ogrencino)
            string defaultStudentPassword = $"ooo_{student.StudentNumber}";
            string legacyStudentPassword = $"aaaa_{student.StudentNumber}";

            var studentUser = await _context.Users
                .FirstOrDefaultAsync(u => u.SchoolId == school.Id && u.Username == student.StudentNumber);

            if (studentUser == null)
            {
                if (request.Password != defaultStudentPassword && request.Password != legacyStudentPassword && request.Password != student.StudentCustomPassword)
                {
                    return Unauthorized(new { message = $"Şifre hatalı. (Varsayılan şifreniz: ooo_{student.StudentNumber})" });
                }

                studentUser = new User
                {
                    Id = student.Id, // Aynı UUID
                    Username = student.StudentNumber,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
                    FullName = student.FullName,
                    Role = UserRoles.Student,
                    SchoolId = school.Id,
                    RelationId = studentRelationId,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };
                await _context.Users.AddAsync(studentUser);
                await _context.SaveChangesAsync();
            }
            else
            {
                bool isPasswordValid = false;
                if (!string.IsNullOrEmpty(student.StudentCustomPassword) && request.Password == student.StudentCustomPassword)
                {
                    isPasswordValid = true;
                }
                else if (BCrypt.Net.BCrypt.Verify(request.Password, studentUser.PasswordHash))
                {
                    isPasswordValid = true;
                }
                else if (request.Password == defaultStudentPassword || request.Password == legacyStudentPassword)
                {
                    isPasswordValid = true;
                    studentUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);
                    await _context.SaveChangesAsync();
                }

                if (!isPasswordValid)
                {
                    return Unauthorized(new { message = "Şifre hatalı." });
                }
            }

            var token = _tokenService.GenerateToken(studentUser, school.Code);

            // Başarılı Öğrenci Giriş Logu
            try
            {
                var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
                await _auditLogService.LogAsync(
                    _context,
                    school.Id,
                    studentUser.Id,
                    studentUser.Username,
                    studentUser.FullName,
                    UserRoles.Student,
                    "LOGIN",
                    "Student",
                    student.Id.ToString(),
                    $"{student.FullName} (Öğrenci No: {student.StudentNumber}, Sınıf: {student.Grade}/{student.Section}) sisteme giriş yaptı.",
                    $"{{\"studentNumber\": \"{student.StudentNumber}\", \"grade\": \"{student.Grade}\", \"section\": \"{student.Section}\", \"ip\": \"{clientIp ?? "local"}\"}}",
                    clientIp
                );
                await _context.SaveChangesAsync();
            }
            catch {}


            return Ok(new LoginResponse
            {
                Token = token,
                UserId = studentUser.Id,
                Username = studentUser.Username,
                FullName = studentUser.FullName,
                Role = UserRoles.Student,
                SchoolId = school.Id,
                SchoolCode = school.Code,
                SchoolName = school.Name,
                SchoolLogoPath = school.LogoPath,
                CustomerId = school.CustomerId,
                RelationId = studentRelationId
            });
        }

        // Okul Kodu ile Öğretmen Kaydı
        [HttpPost("register-teacher")]
        public async Task<IActionResult> RegisterTeacher([FromBody] TeacherRegisterRequest request)
        {
            var school = await _context.Schools
                .FirstOrDefaultAsync(s => s.Code.ToUpper() == request.SchoolCode.Trim().ToUpper() && s.IsActive);

            if (school == null)
            {
                return NotFound(new { message = "Geçersiz veya aktif olmayan okul kodu." });
            }

            if (await _context.Users.AnyAsync(u => u.Username.ToLower() == request.Username.Trim().ToLower()))
            {
                return BadRequest(new { message = "Bu kullanıcı adı zaten kullanılıyor." });
            }

            var teacher = new User
            {
                Id = Guid.NewGuid(),
                Username = request.Username.Trim(),
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
                FullName = request.FullName.Trim(),
                Email = request.Email,
                Phone = request.Phone,
                Role = UserRoles.Teacher,
                SchoolId = school.Id,
                RelationId = school.RelationId,
                LicenseExpiresAt = school.LicenseExpiresAt, // Okulun lisans süresi kadar
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            };

            await _context.Users.AddAsync(teacher);

            // Audit Log: Detaylı Bilgilerle
            var regIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
            await _auditLogService.LogAsync(
                _context,
                school.Id,
                teacher.Id,
                teacher.Username,
                teacher.FullName,
                UserRoles.Teacher,
                "TEACHER_REGISTERED",
                "User",
                teacher.Id.ToString(),
                $"{teacher.FullName} ({teacher.Username}) okul kodu ({school.Code}) ile yeni öğretmen olarak kaydoldu.",
                $"{{\"email\": \"{teacher.Email ?? ""}\", \"phone\": \"{teacher.Phone ?? ""}\"}}",
                regIp
            );

            await _context.SaveChangesAsync();

            var token = _tokenService.GenerateToken(teacher, school.Code);


            return Ok(new LoginResponse
            {
                Token = token,
                UserId = teacher.Id,
                Username = teacher.Username,
                FullName = teacher.FullName,
                Role = UserRoles.Teacher,
                SchoolId = school.Id,
                SchoolCode = school.Code,
                SchoolName = school.Name,
                SchoolLogoPath = school.LogoPath,
                CustomerId = school.CustomerId,
                RelationId = school.RelationId,
                GeminiApiKey = school.GeminiApiKey,
                LicenseExpiresAt = school.LicenseExpiresAt
            });
        }

        [Authorize]
        [HttpPost("change-password")]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var userId)) return Unauthorized();

            var user = await _context.Users.FindAsync(userId);
            if (user == null) return NotFound();

            if (!BCrypt.Net.BCrypt.Verify(request.OldPassword, user.PasswordHash))
            {
                return BadRequest(new { message = "Mevcut şifreniz hatalı." });
            }

            var role = User.FindFirstValue(ClaimTypes.Role);
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
            try { await _mgtestSync.EnsureMgtestUserAsync(user, request.NewPassword); } catch { }

            // Veli ve Öğrenci Şifrelerinin Bağımsız Yönetimi (Öğrenci velininkini değiştiremez, veli öğrencininkini değiştiremez)
            if (string.Equals(role, UserRoles.Parent, StringComparison.OrdinalIgnoreCase))
            {
                var std = await _context.Students.FirstOrDefaultAsync(s => s.SchoolId == user.SchoolId && 
                    (s.StudentNumber == user.Username || "v_" + s.StudentNumber == user.Username));
                if (std != null)
                {
                    std.ParentPasswordHash = user.PasswordHash;
                    std.ParentCustomPassword = request.NewPassword;
                }
            }
            else if (string.Equals(role, UserRoles.Student, StringComparison.OrdinalIgnoreCase))
            {
                var std = await _context.Students.FirstOrDefaultAsync(s => s.SchoolId == user.SchoolId && s.StudentNumber == user.Username);
                if (std != null)
                {
                    std.StudentCustomPassword = request.NewPassword;
                }
            }

            await _context.SaveChangesAsync();

            return Ok(new { message = "Şifreniz başarıyla güncellendi." });
        }

        [Authorize]
        [HttpPost("update-credentials")]
        public async Task<IActionResult> UpdateCredentials([FromBody] UpdateCredentialsRequest request)
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var userId)) return Unauthorized();

            var user = await _context.Users.FindAsync(userId);
            if (user == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            // Kullanıcı adı güncelleme
            if (!string.IsNullOrWhiteSpace(request.NewUsername))
            {
                var newUsername = request.NewUsername.Trim();
                if (!string.Equals(user.Username, newUsername, StringComparison.OrdinalIgnoreCase))
                {
                    var exists = await _context.Users.AnyAsync(u => u.Id != userId && u.Username.ToLower() == newUsername.ToLower());
                    if (exists)
                    {
                        return BadRequest(new { message = $"'{newUsername}' kullanıcı adı zaten başka bir kullanıcı tarafından kullanılıyor." });
                    }
                    user.Username = newUsername;
                }
            }

            // Şifre güncelleme
            if (!string.IsNullOrEmpty(request.NewPassword))
            {
                var oldPass = !string.IsNullOrEmpty(request.OldPassword) ? request.OldPassword : request.CurrentPassword;
                if (string.IsNullOrEmpty(oldPass))
                {
                    return BadRequest(new { message = "Şifrenizi değiştirmek için mevcut şifrenizi girmelisiniz." });
                }

                if (!BCrypt.Net.BCrypt.Verify(oldPass, user.PasswordHash))
                {
                    return BadRequest(new { message = "Mevcut şifreniz hatalı." });
                }

                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
                try { await _mgtestSync.EnsureMgtestUserAsync(user, request.NewPassword); } catch { }
            }

            await _context.SaveChangesAsync();
            return Ok(new
            {
                message = "Bilgileriniz başarıyla güncellendi.",
                username = user.Username
            });
        }

        // Kullanıcı Oturum Sinyali (Uygulama açıldığında veya oturum devam ettiğinde denetim kaydı)
        [Authorize]
        [HttpPost("session-ping")]
        public async Task<IActionResult> SessionPing()
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var userId)) return Unauthorized();

            var user = await _context.Users.FindAsync(userId);
            if (user == null) return NotFound();

            user.LastLoginAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            // Okul ID belirleme
            var schoolId = user.SchoolId;
            if (!schoolId.HasValue)
            {
                var custId = user.CustomerId;
                var relId = user.RelationId;
                var school = await _context.Schools.FirstOrDefaultAsync(s =>
                    (!string.IsNullOrEmpty(custId) && s.CustomerId == custId) ||
                    (!string.IsNullOrEmpty(relId) && s.RelationId == relId)
                );
                schoolId = school?.Id;
            }

            // Son 30 dakika içinde LOGIN veya SESSION_ACTIVE kaydı yoksa oturum hareketini logla
            var threshold = DateTime.UtcNow.AddMinutes(-30);
            var recentLog = await _context.AuditLogs.AnyAsync(l =>
                l.UserId == user.Id &&
                (l.ActionType == "LOGIN" || l.ActionType == "SESSION_ACTIVE") &&
                l.Timestamp >= threshold
            );

            if (!recentLog)
            {
                var (deviceType, platformDetail) = AuditLogService.DetectClientDevice(Request);
                var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();

                var detailsObj = new
                {
                    device = deviceType,
                    platform = platformDetail,
                    ip = clientIp ?? "local"
                };

                await _auditLogService.LogAsync(
                    _context,
                    schoolId,
                    user.Id,
                    user.Username,
                    user.FullName,
                    user.Role,
                    "SESSION_ACTIVE",
                    "User",
                    user.Id.ToString(),
                    $"{user.FullName} ({user.Username} - {AuditLogService.GetRoleLabel(user.Role)}) uygulamayı açtı / oturum yeniledi. [{deviceType}]",
                    System.Text.Json.JsonSerializer.Serialize(detailsObj),
                    clientIp
                );
                await _context.SaveChangesAsync();
            }

            return Ok(new { success = true });
        }

        public class SuperAdminAccountUpdateRequest
        {
            public string CurrentPassword { get; set; } = string.Empty;
            public string? NewUsername { get; set; }
            public string? NewPassword { get; set; }
        }

        [Authorize(Roles = UserRoles.SuperAdmin)]
        [HttpPost("superadmin-account")]
        public async Task<IActionResult> UpdateSuperAdminAccount([FromBody] SuperAdminAccountUpdateRequest request)
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(userIdStr, out var userId)) return Unauthorized();

            var user = await _context.Users.FindAsync(userId);
            if (user == null || user.Role != UserRoles.SuperAdmin) return NotFound();

            if (string.IsNullOrWhiteSpace(request.CurrentPassword) || !BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
            {
                return BadRequest(new { message = "Mevcut şifreniz hatalı." });
            }

            var cleanNewUsername = request.NewUsername?.Trim();
            if (!string.IsNullOrWhiteSpace(cleanNewUsername) && !string.Equals(cleanNewUsername, user.Username, StringComparison.OrdinalIgnoreCase))
            {
                var exists = await _context.Users.AnyAsync(u => u.Id != user.Id && u.Username.ToLower() == cleanNewUsername.ToLower());
                if (exists)
                {
                    return BadRequest(new { message = "Bu kullanıcı adı zaten kullanımda." });
                }
                user.Username = cleanNewUsername;
            }

            if (!string.IsNullOrWhiteSpace(request.NewPassword))
            {
                if (request.NewPassword.Trim().Length < 4)
                {
                    return BadRequest(new { message = "Yeni şifre en az 4 karakter olmalıdır." });
                }
                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword.Trim());
                try { await _mgtestSync.EnsureMgtestUserAsync(user, request.NewPassword.Trim()); } catch { }
            }

            await _context.SaveChangesAsync();

            var token = _tokenService.GenerateToken(user, null);
            return Ok(new
            {
                message = "Süper Admin hesap bilgileri güncellendi.",
                token,
                userId = user.Id,
                username = user.Username,
                fullName = user.FullName,
                role = user.Role
            });
        }

        // ==================== ADMIN KULLANICI OLARAK GİRİŞ YAP (IMPERSONATE) ====================
        [Authorize]
        [HttpPost("impersonate")]
        public async Task<IActionResult> Impersonate([FromBody] ImpersonateRequest request)
        {
            var callerRole = (User.FindFirstValue(ClaimTypes.Role) ?? "").ToUpperInvariant();
            if (callerRole != UserRoles.SchoolAdmin &&
                callerRole != UserRoles.InstitutionAdmin &&
                callerRole != UserRoles.SuperAdmin)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bu işlem yalnızca Okul Admini veya Süper Admin tarafından yapılabilir." });
            }

            if (request == null || request.TargetId == Guid.Empty)
                return BadRequest(new { message = "Hedef kullanıcı bilgisi gereklidir." });

            var callerIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            Guid.TryParse(callerIdStr, out var callerId);
            var callerName = User.FindFirstValue(ClaimTypes.Name) ?? "Admin";

            if (callerRole != UserRoles.SuperAdmin && callerId != Guid.Empty)
            {
                var callerEntity = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == callerId);
                if (callerEntity != null && !string.IsNullOrWhiteSpace(callerEntity.PermissionsJson))
                {
                    try
                    {
                        using var doc = System.Text.Json.JsonDocument.Parse(callerEntity.PermissionsJson);
                        if (doc.RootElement.TryGetProperty("adminCap.impersonate", out var cap) && cap.ValueKind == System.Text.Json.JsonValueKind.False)
                        {
                            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Başka kullanıcı olarak giriş yapma yetkiniz Süper Admin tarafından kapatılmıştır." });
                        }
                    }
                    catch { }
                }
            }

            var school = request.SchoolId.HasValue
                ? await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.SchoolId.Value)
                : null;

            var targetType = (request.TargetType ?? "").Trim().ToUpperInvariant();
            var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();

            if (targetType == "STUDENT" || targetType == "PARENT")
            {
                var student = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s =>
                    s.Id == request.TargetId && (!request.SchoolId.HasValue || s.SchoolId == request.SchoolId.Value));
                if (student == null)
                    return NotFound(new { message = "Öğrenci kaydı bulunamadı." });

                school ??= await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == student.SchoolId);
                if (school == null)
                    return NotFound(new { message = "Öğrencinin okulu bulunamadı." });

                var targetRole = targetType == "PARENT" ? UserRoles.Parent : UserRoles.Student;
                var studentUser = new User
                {
                    Id = student.Id,
                    Username = student.StudentNumber,
                    FullName = student.FullName,
                    Role = targetRole,
                    SchoolId = school.Id
                };

                var token = _tokenService.GenerateToken(studentUser, school.Code);

                try
                {
                    await _auditLogService.LogAsync(
                        _context, school.Id, callerId, callerName, callerName, callerRole,
                        "IMPERSONATE", targetRole, student.Id.ToString(),
                        $"{callerName}, {student.FullName} ({student.StudentNumber}) adına {targetRole} paneline giriş yaptı.",
                        null, clientIp
                    );
                    await _context.SaveChangesAsync();
                }
                catch { }


            return Ok(new LoginResponse
                {
                    Token = token,
                    UserId = student.Id,
                    Username = student.StudentNumber,
                    FullName = student.FullName,
                    Role = targetRole,
                    SchoolId = school.Id,
                    SchoolCode = school.Code,
                    SchoolName = school.Name,
                    SchoolLogoPath = school.LogoPath,
                    CustomerId = school.CustomerId,
                    RelationId = student.RelationId ?? school.RelationId
                });
            }
            else
            {
                var targetUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == request.TargetId);
                if (targetUser == null)
                    return NotFound(new { message = "Kullanıcı bulunamadı." });

                if (targetUser.Role == UserRoles.SuperAdmin && callerRole != UserRoles.SuperAdmin)
                    return StatusCode(StatusCodes.Status403Forbidden, new { message = "Süper Admin hesabına geçiş yapılamaz." });

                var targetSchoolId = request.SchoolId ?? targetUser.SchoolId;
                if (school == null && targetSchoolId.HasValue)
                    school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == targetSchoolId.Value);

                var token = _tokenService.GenerateToken(targetUser, school?.Code);

                try
                {
                    await _auditLogService.LogAsync(
                        _context, school?.Id ?? targetUser.SchoolId, callerId, callerName, callerName, callerRole,
                        "IMPERSONATE", targetUser.Role, targetUser.Id.ToString(),
                        $"{callerName}, {targetUser.FullName} ({targetUser.Username}) adına paneline giriş yaptı.",
                        null, clientIp
                    );
                    await _context.SaveChangesAsync();
                }
                catch { }

                var affiliated = school != null
                    ? new List<SchoolDto>
                    {
                        new SchoolDto
                        {
                            Id = school.Id,
                            Name = school.Name,
                            Code = school.Code,
                            Address = school.Address,
                            Phone = school.Phone,
                            GeminiApiKey = school.GeminiApiKey,
                            GeminiModel = school.GeminiModel,
                            LogoPath = school.LogoPath
                        }
                    }
                    : new List<SchoolDto>();


            return Ok(new LoginResponse
                {
                    Token = token,
                    UserId = targetUser.Id,
                    Username = targetUser.Username,
                    FullName = targetUser.FullName,
                    Role = targetUser.Role,
                    SchoolId = school?.Id ?? targetUser.SchoolId,
                    SchoolCode = school?.Code,
                    SchoolName = school?.Name,
                    SchoolLogoPath = school?.LogoPath,
                    CustomerId = targetUser.CustomerId ?? school?.CustomerId,
                    RelationId = targetUser.RelationId ?? school?.RelationId,
                    GeminiApiKey = school?.GeminiApiKey,
                    LicenseExpiresAt = targetUser.LicenseExpiresAt ?? school?.LicenseExpiresAt,
                    AssignedClassesJson = targetUser.AssignedClassesJson,
                    AssignedLessonsJson = targetUser.AssignedLessonsJson,
                    PermissionsJson = targetUser.PermissionsJson,
                    IsInstitutionAdmin = false,
                    AffiliatedSchools = affiliated
                });
            }
        }
    }

    public class ImpersonateRequest
    {
        public Guid TargetId { get; set; }
        public string TargetType { get; set; } = "TEACHER"; // TEACHER, STAFF, STUDENT, PARENT
        public Guid? SchoolId { get; set; }
    }
}
