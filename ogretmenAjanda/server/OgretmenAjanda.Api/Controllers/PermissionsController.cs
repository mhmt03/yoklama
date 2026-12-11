using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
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
    public class PermissionsController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;
        private readonly IMgtestSyncService _mgtestSync;

        public PermissionsController(
            AppDbContext context,
            IAuditLogService auditLogService,
            IMgtestSyncService mgtestSync)
        {
            _context = context;
            _auditLogService = auditLogService;
            _mgtestSync = mgtestSync;
        }

        private const int MaxAdminsPerSchool = 5;

        private Guid CurrentUserId =>
            Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        private string CurrentUserRole =>
            User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

        private static bool IsAdminCapDisabled(string? permissionsJson, string capKey)
        {
            if (string.IsNullOrWhiteSpace(permissionsJson)) return false;
            try
            {
                using var doc = JsonDocument.Parse(permissionsJson);
                if (doc.RootElement.TryGetProperty(capKey, out var prop) && prop.ValueKind == JsonValueKind.False)
                    return true;
            }
            catch { }
            return false;
        }

        private static string PreserveSuperAdminFlags(string? existingJson, string incomingJson)
        {
            try
            {
                var incoming = JsonSerializer.Deserialize<Dictionary<string, object>>(incomingJson) ?? new Dictionary<string, object>();
                var keysToStrip = incoming.Keys.Where(k => k.StartsWith("adminCap.", StringComparison.OrdinalIgnoreCase) || string.Equals(k, "superAdminProtected", StringComparison.OrdinalIgnoreCase)).ToList();
                foreach (var k in keysToStrip) incoming.Remove(k);

                if (!string.IsNullOrWhiteSpace(existingJson))
                {
                    var existing = JsonSerializer.Deserialize<Dictionary<string, object>>(existingJson);
                    if (existing != null)
                    {
                        foreach (var kv in existing)
                        {
                            if (kv.Key.StartsWith("adminCap.", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(kv.Key, "superAdminProtected", StringComparison.OrdinalIgnoreCase))
                            {
                                incoming[kv.Key] = kv.Value;
                            }
                        }
                    }
                }
                return JsonSerializer.Serialize(incoming);
            }
            catch
            {
                return incomingJson;
            }
        }

        private async Task<(bool isAuthorized, User? currentUser, List<School> schools)> GetAuthorizedInstitutionContextAsync()
        {
            var user = await _context.Users.FindAsync(CurrentUserId);
            if (user == null) return (false, null, new List<School>());

            var customerId = user.CustomerId;
            var relationId = user.RelationId;

            bool isSuper = CurrentUserRole == UserRoles.SuperAdmin;
            bool isSchoolOrInstAdmin = user.Role == UserRoles.SchoolAdmin || user.Role == UserRoles.InstitutionAdmin;

            // Süper Admin bu adminin yetki yönetimi erişimini kapattıysa engelle
            if (!isSuper && isSchoolOrInstAdmin && IsAdminCapDisabled(user.PermissionsJson, "adminCap.managePermissions"))
            {
                return (false, user, new List<School>());
            }

            bool hasPermManageFlag = !string.IsNullOrEmpty(user.PermissionsJson) &&
                (user.PermissionsJson.Contains("\"ayar.yetki_yonetimi\":true") ||
                 user.PermissionsJson.Contains("\"ayar.yetki_yonetimi\": true") ||
                 user.PermissionsJson.Contains("\"yetki.manage\":true") ||
                 user.PermissionsJson.Contains("\"yetki.manage\": true"));

            if (!isSuper && !isSchoolOrInstAdmin && !hasPermManageFlag)
            {
                return (false, user, new List<School>());
            }

            IQueryable<School> schoolQuery = _context.Schools.Where(s => s.IsActive);
            if (!isSuper)
            {
                schoolQuery = schoolQuery.Where(s =>
                    s.AdminUserId == user.Id ||
                    (user.SchoolId.HasValue && s.Id == user.SchoolId.Value) ||
                    (!string.IsNullOrEmpty(customerId) && s.CustomerId == customerId) ||
                    (!string.IsNullOrEmpty(relationId) && s.RelationId == relationId)
                );
            }

            var schools = await schoolQuery.OrderBy(s => s.Name).ToListAsync();
            return (true, user, schools);
        }

        // 0. Giriş yapmış kullanıcının güncel yetki nesnesini getir
        [HttpGet("me")]
        public async Task<IActionResult> GetMyPermissions()
        {
            var user = await _context.Users.FindAsync(CurrentUserId);
            if (user == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            object? permsObj = null;
            if (!string.IsNullOrEmpty(user.PermissionsJson))
            {
                try { permsObj = JsonSerializer.Deserialize<object>(user.PermissionsJson); } catch { }
            }

            return Ok(new
            {
                userId = user.Id,
                username = user.Username,
                fullName = user.FullName,
                role = user.Role,
                schoolId = user.SchoolId,
                permissionsJson = user.PermissionsJson,
                permissions = permsObj
            });
        }

        // 1. Kurumun tüm kullanıcılarını, okullarını ve yetki özetini getir
        [HttpGet("overview")]
        public async Task<IActionResult> GetPermissionsOverview()
        {
            var (isAuthorized, currentUser, schools) = await GetAuthorizedInstitutionContextAsync();
            if (!isAuthorized)
            {
                return Forbid();
            }

            var schoolIds = schools.Select(s => s.Id).ToList();
            var customerId = currentUser?.CustomerId;
            var relationId = currentUser?.RelationId;

            // Kuruma bağlı tüm personeli (öğretmenler + idareciler) çek
            var allUsersQuery = _context.Users.Where(u =>
                u.Role != UserRoles.SuperAdmin &&
                u.Role != UserRoles.Student &&
                u.Id != CurrentUserId // Kurum admininin kendisini ayır
            );

            if (CurrentUserRole != UserRoles.SuperAdmin)
            {
                allUsersQuery = allUsersQuery.Where(u =>
                    (u.SchoolId.HasValue && schoolIds.Contains(u.SchoolId.Value)) ||
                    (!string.IsNullOrEmpty(customerId) && u.CustomerId == customerId) ||
                    (!string.IsNullOrEmpty(relationId) && u.RelationId == relationId)
                );
            }

            var usersList = await allUsersQuery
                .OrderBy(u => u.FullName)
                .ToListAsync();

            // Okul isim eşleştirmesi ve Süper Admin tarafından belirlenen birincil sahip ID'leri
            var schoolMap = schools.ToDictionary(s => s.Id, s => s.Name);
            var protectedOwnerIds = new HashSet<Guid>(
                await _context.Institutions.Where(i => i.AdminUserId.HasValue).Select(i => i.AdminUserId!.Value).ToListAsync()
            );
            foreach (var s in schools)
            {
                if (s.AdminUserId.HasValue) protectedOwnerIds.Add(s.AdminUserId.Value);
            }

            var administrators = new List<object>();
            var teachers = new List<object>();

            foreach (var u in usersList)
            {
                var assignedSchoolIds = new List<string>();
                if (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson))
                {
                    try
                    {
                        var parsed = JsonSerializer.Deserialize<List<string>>(u.AssignedSchoolIdsJson);
                        if (parsed != null) assignedSchoolIds = parsed;
                    }
                    catch { }
                }

                if (u.SchoolId.HasValue && !assignedSchoolIds.Contains(u.SchoolId.Value.ToString()))
                {
                    assignedSchoolIds.Add(u.SchoolId.Value.ToString());
                }

                var schoolName = u.SchoolId.HasValue && schoolMap.ContainsKey(u.SchoolId.Value)
                    ? schoolMap[u.SchoolId.Value]
                    : "Atanmamış / Genel";

                object? permissionsObj = null;
                if (!string.IsNullOrEmpty(u.PermissionsJson))
                {
                    try { permissionsObj = JsonSerializer.Deserialize<object>(u.PermissionsJson); } catch { }
                }

                bool isSuperAdminProtected =
                    protectedOwnerIds.Contains(u.Id) ||
                    (!string.IsNullOrEmpty(u.PermissionsJson) &&
                        (u.PermissionsJson.Contains("\"superAdminProtected\":true") ||
                         u.PermissionsJson.Contains("\"superAdminProtected\": true")));

                var dto = new
                {
                    id = u.Id,
                    username = u.Username,
                    fullName = u.FullName,
                    role = u.Role,
                    schoolId = u.SchoolId,
                    schoolName,
                    branch = u.Branch,
                    phone = u.Phone,
                    email = u.Email,
                    assignedClassesJson = u.AssignedClassesJson,
                    assignedLessonsJson = u.AssignedLessonsJson,
                    assignedSchoolIds,
                    permissions = permissionsObj,
                    isActive = u.IsActive,
                    isSuperAdminProtected
                };

                if (u.Role == UserRoles.Staff || u.Role == UserRoles.SchoolAdmin)
                {
                    administrators.Add(dto);
                }
                else
                {
                    teachers.Add(dto);
                }
            }

            object? customTemplates = null;
            if (currentUser != null && !string.IsNullOrEmpty(currentUser.PermissionsJson))
            {
                try
                {
                    var adminPermsDict = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(currentUser.PermissionsJson);
                    if (adminPermsDict != null && adminPermsDict.TryGetValue("_customTemplates", out var tmplElem))
                    {
                        customTemplates = tmplElem;
                    }
                }
                catch { }
            }

            return Ok(new
            {
                schools = schools.Select(s => new { id = s.Id, name = s.Name, code = s.Code }),
                administrators,
                teachers,
                totalAdminCount = administrators.Count,
                totalTeacherCount = teachers.Count,
                customTemplates
            });
        }

        // 2. Tek bir kullanıcının yetkilerini ve atandığı okulları güncelle
        [HttpPut("user/{userId}")]
        public async Task<IActionResult> UpdateUserPermissions(Guid userId, [FromBody] UpdateUserPermissionsRequest request)
        {
            var (isAuthorized, currentUser, schools) = await GetAuthorizedInstitutionContextAsync();
            if (!isAuthorized) return Forbid();

            var targetUser = await _context.Users.FindAsync(userId);
            if (targetUser == null) return NotFound(new { message = "Kullanıcı bulunamadı." });

            // Süper Admin tarafından belirlenen yönetici koruması (yalnızca Süper Admin değiştirebilir)
            if (CurrentUserRole != UserRoles.SuperAdmin)
            {
                bool isProtectedTarget =
                    targetUser.Role == UserRoles.SuperAdmin ||
                    await _context.Institutions.AnyAsync(i => i.AdminUserId == targetUser.Id) ||
                    await _context.Schools.AnyAsync(s => s.AdminUserId == targetUser.Id) ||
                    (!string.IsNullOrEmpty(targetUser.PermissionsJson) &&
                        (targetUser.PermissionsJson.Contains("\"superAdminProtected\":true") ||
                         targetUser.PermissionsJson.Contains("\"superAdminProtected\": true")));

                if (isProtectedTarget)
                {
                    return StatusCode(403, new
                    {
                        message = "Süper Admin tarafından belirlenen yönetici hesabı, Süper Admin dışında hiç kimse tarafından değiştirilemez veya kaldırılamaz."
                    });
                }
            }

            if (!string.IsNullOrEmpty(request.Role))
            {
                var nextRole = request.Role.Trim().ToUpperInvariant();
                if (nextRole == UserRoles.SchoolAdmin || targetUser.Role == UserRoles.SchoolAdmin)
                {
                    if (CurrentUserRole != UserRoles.SuperAdmin &&
                        CurrentUserRole != UserRoles.InstitutionAdmin &&
                        CurrentUserRole != UserRoles.SchoolAdmin)
                    {
                        return StatusCode(403, new { message = "Başka bir kullanıcıya Okul Admini yetkisi verme/kaldırma işlemini yalnızca Admin yapabilir." });
                    }

                    if (CurrentUserRole != UserRoles.SuperAdmin &&
                        IsAdminCapDisabled(currentUser?.PermissionsJson, "adminCap.manageAdmins"))
                    {
                        return StatusCode(403, new { message = "Başka admin tanımlama veya adminlik kaldırma yetkiniz Süper Admin tarafından kapatılmıştır." });
                    }
                }

                if (nextRole == UserRoles.SchoolAdmin)
                {

                    var targetSchoolIds = new List<Guid>();
                    if (request.AssignedSchoolIds != null)
                    {
                        foreach (var sidStr in request.AssignedSchoolIds)
                        {
                            if (Guid.TryParse(sidStr, out var g) && !targetSchoolIds.Contains(g))
                                targetSchoolIds.Add(g);
                        }
                    }
                    if (request.SchoolId.HasValue && !targetSchoolIds.Contains(request.SchoolId.Value))
                        targetSchoolIds.Add(request.SchoolId.Value);
                    if (targetSchoolIds.Count == 0 && targetUser.SchoolId.HasValue)
                        targetSchoolIds.Add(targetUser.SchoolId.Value);

                    foreach (var sid in targetSchoolIds)
                    {
                        var sidStr = sid.ToString();
                        var currentAdminCount = await _context.Users.CountAsync(u =>
                            u.IsActive &&
                            u.Id != targetUser.Id &&
                            (u.Role == UserRoles.SchoolAdmin || u.Role == UserRoles.InstitutionAdmin) &&
                            (u.SchoolId == sid || (!string.IsNullOrEmpty(u.AssignedSchoolIdsJson) && u.AssignedSchoolIdsJson.Contains(sidStr))));

                        if (currentAdminCount >= MaxAdminsPerSchool)
                        {
                            var schName = await _context.Schools.Where(s => s.Id == sid).Select(s => s.Name).FirstOrDefaultAsync() ?? "Okul";
                            return BadRequest(new { message = $"'{schName}' okulunda en fazla {MaxAdminsPerSchool} admin bulunabilir. Yeni admin atamak için önce mevcut bir adminin yetkisini kaldırın." });
                        }
                    }
                }
                else
                {
                    var isPrimaryOwner = await _context.Institutions.AnyAsync(i => i.AdminUserId == targetUser.Id);
                    if (isPrimaryOwner)
                    {
                        return BadRequest(new { message = "Kurumun ana yöneticisinin admin rolü değiştirilemez." });
                    }
                }

                targetUser.Role = nextRole;
            }

            if (request.SchoolId.HasValue)
            {
                targetUser.SchoolId = request.SchoolId.Value;
            }

            if (request.AssignedSchoolIds != null)
            {
                targetUser.AssignedSchoolIdsJson = JsonSerializer.Serialize(request.AssignedSchoolIds);
                if (request.AssignedSchoolIds.Count > 0 && !targetUser.SchoolId.HasValue)
                {
                    if (Guid.TryParse(request.AssignedSchoolIds[0], out var firstG))
                    {
                        targetUser.SchoolId = firstG;
                    }
                }
            }

            if (request.PermissionsJson != null)
            {
                // Süper Admin dışındaki kullanıcılar adminCap.* veya superAdminProtected bayraklarını değiştiremez
                if (CurrentUserRole != UserRoles.SuperAdmin)
                {
                    targetUser.PermissionsJson = PreserveSuperAdminFlags(targetUser.PermissionsJson, request.PermissionsJson);
                }
                else
                {
                    targetUser.PermissionsJson = request.PermissionsJson;
                }
            }

            if (request.AssignedClassesJson != null)
            {
                targetUser.AssignedClassesJson = request.AssignedClassesJson;
            }
            try { await _mgtestSync.EnsureMgtestUserAsync(targetUser); } catch { }

            // Müşteri No ve İlişki ID güvencesi
            if (currentUser != null)
            {
                if (string.IsNullOrEmpty(targetUser.CustomerId)) targetUser.CustomerId = currentUser.CustomerId;
                if (string.IsNullOrEmpty(targetUser.RelationId)) targetUser.RelationId = currentUser.RelationId;
            }

            var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
            await _auditLogService.LogAsync(
                _context,
                targetUser.SchoolId,
                CurrentUserId,
                currentUser?.Username,
                currentUser?.FullName,
                currentUser?.Role,
                "PERMISSIONS_UPDATED",
                "User",
                targetUser.Id.ToString(),
                $"{targetUser.FullName} kullanıcısının rolü ({targetUser.Role}) ve yetkileri güncellendi.",
                $"{{\"role\":\"{targetUser.Role}\", \"assignedSchools\":{targetUser.AssignedSchoolIdsJson ?? "[]"}}}",
                clientIp
            );

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Kullanıcı yetkileri başarıyla güncellendi." });
        }

        // 3. Toplu Yetki Atama (Batch Update)
        [HttpPost("batch-update")]
        public async Task<IActionResult> BatchUpdatePermissions([FromBody] BatchPermissionsRequest request)
        {
            var (isAuthorized, currentUser, schools) = await GetAuthorizedInstitutionContextAsync();
            if (!isAuthorized) return Forbid();

            if (request.UserIds == null || request.UserIds.Count == 0)
            {
                return BadRequest(new { message = "Lütfen en az bir kullanıcı seçiniz." });
            }

            var targetUsers = await _context.Users
                .Where(u => request.UserIds.Contains(u.Id))
                .ToListAsync();

            if (targetUsers.Count == 0)
            {
                return NotFound(new { message = "Seçilen kullanıcılar bulunamadı." });
            }

            int updatedCount = 0;
            foreach (var user in targetUsers)
            {
                if (!string.IsNullOrEmpty(request.Role))
                {
                    user.Role = request.Role.Trim().ToUpperInvariant();
                }

                if (request.AssignedSchoolIds != null && request.AssignedSchoolIds.Count > 0)
                {
                    user.AssignedSchoolIdsJson = JsonSerializer.Serialize(request.AssignedSchoolIds);
                    if (Guid.TryParse(request.AssignedSchoolIds[0], out var g))
                    {
                        user.SchoolId = g;
                    }
                }

                // Mevcut izinlerle yeni izinleri birleştir (Merge)
                if (request.Permissions != null)
                {
                    Dictionary<string, object> currentPerms = new();
                    if (!string.IsNullOrEmpty(user.PermissionsJson))
                    {
                        try
                        {
                            var parsed = JsonSerializer.Deserialize<Dictionary<string, object>>(user.PermissionsJson);
                            if (parsed != null) currentPerms = parsed;
                        }
                        catch { }
                    }

                    foreach (var kvp in request.Permissions)
                    {
                        currentPerms[kvp.Key] = kvp.Value;
                    }

                    user.PermissionsJson = JsonSerializer.Serialize(currentPerms);
                }

                try { await _mgtestSync.EnsureMgtestUserAsync(user); } catch { }

                if (currentUser != null)
                {
                    if (string.IsNullOrEmpty(user.CustomerId)) user.CustomerId = currentUser.CustomerId;
                    if (string.IsNullOrEmpty(user.RelationId)) user.RelationId = currentUser.RelationId;
                }

                updatedCount++;
            }

            var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
            await _auditLogService.LogAsync(
                _context,
                targetUsers.FirstOrDefault()?.SchoolId,
                CurrentUserId,
                currentUser?.Username,
                currentUser?.FullName,
                currentUser?.Role,
                "BATCH_PERMISSIONS_UPDATED",
                "User",
                $"{updatedCount}_users",
                $"{updatedCount} kullanıcı için toplu yetki güncellemesi yapıldı.",
                JsonSerializer.Serialize(new { count = updatedCount, role = request.Role }),
                clientIp
            );

            await _context.SaveChangesAsync();
            return Ok(new
            {
                success = true,
                message = $"{updatedCount} personelin yetkileri başarıyla güncellendi.",
                updatedCount
            });
        }

        // 4. Özel Görev / Yetki Şablonlarını Kaydet
        [HttpPost("templates")]
        public async Task<IActionResult> SavePermissionTemplates([FromBody] SavePermissionTemplatesRequest request)
        {
            var (isAuthorized, currentUser, schools) = await GetAuthorizedInstitutionContextAsync();
            if (!isAuthorized || currentUser == null) return Forbid();

            Dictionary<string, object?> adminPerms = new();
            if (!string.IsNullOrEmpty(currentUser.PermissionsJson))
            {
                try
                {
                    var parsed = JsonSerializer.Deserialize<Dictionary<string, object?>>(currentUser.PermissionsJson);
                    if (parsed != null) adminPerms = parsed;
                }
                catch { }
            }

            adminPerms["_customTemplates"] = request.Templates;
            currentUser.PermissionsJson = JsonSerializer.Serialize(adminPerms);

            await _context.SaveChangesAsync();
            return Ok(new
            {
                success = true,
                message = "Yetki ve görev şablonları başarıyla kaydedildi."
            });
        }
    }

    public class SavePermissionTemplatesRequest
    {
        public object? Templates { get; set; }
    }

    public class UpdateUserPermissionsRequest
    {
        public string? Role { get; set; }
        public Guid? SchoolId { get; set; }
        public List<string>? AssignedSchoolIds { get; set; }
        public string? PermissionsJson { get; set; }
        public string? AssignedClassesJson { get; set; }
    }

    public class BatchPermissionsRequest
    {
        public List<Guid> UserIds { get; set; } = new();
        public string? Role { get; set; }
        public List<string>? AssignedSchoolIds { get; set; }
        public Dictionary<string, object>? Permissions { get; set; }
    }
}
