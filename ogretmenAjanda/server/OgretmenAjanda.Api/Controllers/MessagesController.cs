using System;
using System.Linq;
using System.Security.Claims;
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
    public class MessagesController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;

        public MessagesController(AppDbContext context, IAuditLogService auditLogService)
        {
            _context = context;
            _auditLogService = auditLogService;
        }

        private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        private string CurrentUserRole => User.FindFirstValue(ClaimTypes.Role)!;

        private async Task<User?> ResolveCurrentActorAsync()
        {
            var user = await _context.Users.FindAsync(CurrentUserId);
            if (user != null) return user;

            var student = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == CurrentUserId);
            if (student != null)
            {
                return new User
                {
                    Id = student.Id,
                    Username = student.StudentNumber,
                    FullName = string.Equals(CurrentUserRole, UserRoles.Parent, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(student.ParentName)
                        ? $"{student.ParentName} (Veli: {student.FullName})"
                        : student.FullName,
                    Role = string.IsNullOrWhiteSpace(CurrentUserRole) ? UserRoles.Student : CurrentUserRole,
                    SchoolId = student.SchoolId,
                    RelationId = student.RelationId
                };
            }

            return null;
        }

        // Kullanıcının veya okulun mesajlarını listele (scope: personal/inbox, sent, all)
        [HttpGet]
        public async Task<IActionResult> GetMyMessages([FromQuery] Guid schoolId, [FromQuery] string? scope = null)
        {
            var user = await ResolveCurrentActorAsync();
            if (user == null) return Unauthorized();

            var sId = await ResolveSchoolIdAsync(schoolId != Guid.Empty ? schoolId.ToString() : null, user.SchoolId);
            if (sId == Guid.Empty && schoolId != Guid.Empty) sId = schoolId;

            var query = await BuildUserMessageQueryAsync(sId, user, false, scope);
            var messages = await query
                .OrderByDescending(m => m.CreatedAt)
                .Take(300)
                .ToListAsync();

            return Ok(messages);
        }

        // Yeni Mesaj Gönder (İç iletişim, veli veya sınıf geneli, yanıt verme)
        [HttpPost]
        public async Task<IActionResult> SendMessage([FromBody] SendMessageRequest request)
        {
            var sender = await ResolveCurrentActorAsync();
            if (sender == null) return Unauthorized();

            // Öğrenci ve Veli sadece TEKİL kişiye mesaj gönderebilir (toplu gönderim yasak)
            bool isStudentOrParentSender = string.Equals(sender.Role, UserRoles.Student, StringComparison.OrdinalIgnoreCase) ||
                                           string.Equals(sender.Role, UserRoles.Parent, StringComparison.OrdinalIgnoreCase) ||
                                           string.Equals(CurrentUserRole, UserRoles.Student, StringComparison.OrdinalIgnoreCase) ||
                                           string.Equals(CurrentUserRole, UserRoles.Parent, StringComparison.OrdinalIgnoreCase);

            if (isStudentOrParentSender)
            {
                if (!request.ReceiverId.HasValue || request.ReceiverId.Value == Guid.Empty)
                {
                    return BadRequest(new { message = "Öğrenci ve veliler toplu mesaj gönderemez. Lütfen yalnızca tekil bir alıcı (İdareci, Rehber veya Ders Öğretmeni) seçiniz." });
                }

                var recipient = await _context.Users.FindAsync(request.ReceiverId.Value);
                if (recipient == null || !recipient.IsActive ||
                    (recipient.Role != UserRoles.SchoolAdmin && recipient.Role != UserRoles.InstitutionAdmin &&
                     recipient.Role != UserRoles.Staff && recipient.Role != UserRoles.Teacher))
                {
                    return BadRequest(new { message = "Seçilen alıcıya mesaj gönderilemez." });
                }

                bool isStaffRecipient = recipient.Role == UserRoles.SchoolAdmin || recipient.Role == UserRoles.InstitutionAdmin || recipient.Role == UserRoles.Staff;
                request.TargetRole = isStaffRecipient ? "SPECIFIC_STAFF" : "SPECIFIC_TEACHER";
                request.TargetAudience = isStaffRecipient ? "STAFF" : "TEACHER";
                request.ReceiverName = recipient.FullName;
                if (string.IsNullOrWhiteSpace(request.TargetDescription))
                {
                    request.TargetDescription = $"{recipient.FullName} ({(isStaffRecipient ? "Okul İdaresi" : "Öğretmen")})";
                }
                if (request.SchoolId == Guid.Empty && sender.SchoolId.HasValue)
                {
                    request.SchoolId = sender.SchoolId.Value;
                }
            }

            // Öğretmen yetki kontrolü
            if (sender.Role == UserRoles.Teacher && !string.IsNullOrEmpty(sender.PermissionsJson))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(sender.PermissionsJson);
                    var root = doc.RootElement;
                    var target = (request.TargetRole ?? "").ToUpper();

                    if ((target.Contains("STUDENT") || target == "GRADE" || target == "SECTION" || target == "MY_STUDENTS") &&
                        root.TryGetProperty("canMessageStudents", out var canStudent) && !canStudent.GetBoolean())
                    {
                        return BadRequest(new { message = "Öğrencilere mesaj gönderme yetkiniz okul yönetimi tarafından sınırlandırılmıştır." });
                    }

                    if ((target.Contains("TEACHER") || target == "ALL_TEACHERS") &&
                        root.TryGetProperty("canMessageTeachers", out var canTeacher) && !canTeacher.GetBoolean())
                    {
                        return BadRequest(new { message = "Öğretmenlere mesaj gönderme yetkiniz okul yönetimi tarafından sınırlandırılmıştır." });
                    }

                    if (target.Contains("PARENT") &&
                        root.TryGetProperty("canMessageParents", out var canParent) && !canParent.GetBoolean())
                    {
                        return BadRequest(new { message = "Velilere mesaj gönderme yetkiniz okul yönetimi tarafından sınırlandırılmıştır." });
                    }
                }
                catch { }
            }

            string defaultAudience = "ALL";
            if (request.TargetRole != null)
            {
                var tr = request.TargetRole.ToUpperInvariant();
                if (tr == "STAFF" || tr == "ADMIN" || tr == "SCHOOL_ADMIN")
                    defaultAudience = "STAFF";
                else if (tr == "TEACHER" || tr == "TEACHERS" || tr == "SPECIFIC_TEACHER")
                    defaultAudience = "TEACHER";
                else if (tr.Contains("PARENT"))
                    defaultAudience = "PARENT";
                else if (tr.Contains("STUDENT"))
                    defaultAudience = "STUDENT";
            }

            var message = new AppMessage
            {
                Id = Guid.NewGuid(),
                SchoolId = request.SchoolId,
                SenderId = CurrentUserId,
                SenderName = sender.FullName,
                SenderRole = CurrentUserRole,
                ReceiverId = request.ReceiverId,
                ReceiverName = request.ReceiverName,
                TargetGrade = request.TargetGrade,
                TargetSection = request.TargetSection,
                TargetRole = request.TargetRole,
                TargetAudience = !string.IsNullOrEmpty(request.TargetAudience) 
                    ? request.TargetAudience.ToUpperInvariant() 
                    : defaultAudience,
                TargetDescription = request.TargetDescription,
                Content = request.Content.Trim(),
                ReplyToMessageId = request.ReplyToMessageId,
                ReplyToContent = request.ReplyToContent,
                Subject = request.Subject,
                CreatedAt = DateTime.UtcNow,
                IsRead = false
            };

            await _context.AppMessages.AddAsync(message);

            var user = await _context.Users.FindAsync(CurrentUserId);
            var clientIp = HttpContext?.Connection?.RemoteIpAddress?.ToString();
            var targetWho = request.TargetDescription ?? request.TargetRole ?? request.ReceiverName ?? "Alıcı";
            var snippet = message.Content.Length > 60 ? message.Content.Substring(0, 57) + "..." : message.Content;

            await _auditLogService.LogAsync(
                _context,
                request.SchoolId,
                CurrentUserId,
                user?.Username,
                user?.FullName,
                CurrentUserRole,
                "MESSAGE_SENT",
                "AppMessage",
                message.Id.ToString(),
                $"'{targetWho}' hedefine mesaj iletildi: \"{snippet}\"",
                $"{{\"target\": \"{targetWho}\", \"content\": \"{message.Content.Replace("\"", "\\\"")}\"}}",
                clientIp
            );

            await _context.SaveChangesAsync();
            return Ok(message);
        }

        // Expo Push Token Kaydet
        [HttpPost("register-push-token")]
        public async Task<IActionResult> RegisterPushToken([FromBody] RegisterPushTokenRequest request)
        {
            var user = await _context.Users.FindAsync(CurrentUserId);
            if (user == null) return Unauthorized();

            user.PushToken = request.Token;
            await _context.SaveChangesAsync();

            return Ok(new { message = "Push token kaydedildi." });
        }

        private async Task<Guid> ResolveSchoolIdAsync(string? schoolId, Guid? userSchoolId)
        {
            if (!string.IsNullOrWhiteSpace(schoolId))
            {
                if (Guid.TryParse(schoolId, out var parsedGuid) && parsedGuid != Guid.Empty)
                {
                    return parsedGuid;
                }
                var schoolByCode = await _context.Schools.FirstOrDefaultAsync(s => s.Code.ToUpper() == schoolId.Trim().ToUpper());
                if (schoolByCode != null)
                {
                    return schoolByCode.Id;
                }
            }
            return userSchoolId ?? Guid.Empty;
        }

        // Okunmamış mesaj sayısı (Ana sayfa baloncuk bildirimi)
        // Okunmamış mesaj sayısı (Ana sayfa baloncuk bildirimi)
        [HttpGet("unread-count")]
        public async Task<IActionResult> GetUnreadCount([FromQuery] string? schoolId, [FromQuery] string? scope = null)
        {
            var user = await ResolveCurrentActorAsync();
            if (user == null) return Ok(new { count = 0 });

            var sId = await ResolveSchoolIdAsync(schoolId, user.SchoolId);
            var isStaffOrAdmin = CurrentUserRole.Equals("ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("STAFF", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SCHOOL_ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SUPERADMIN", StringComparison.OrdinalIgnoreCase);

            var effectiveScope = scope ?? (isStaffOrAdmin ? "personal" : null);
            var query = await BuildUserMessageQueryAsync(sId, user, true, effectiveScope);
            var unread = await query.CountAsync();
            return Ok(new { count = unread });
        }

        // Mesajı okundu olarak işaretle
        [HttpPost("{messageId}/read")]
        public async Task<IActionResult> MarkMessageAsRead(Guid messageId)
        {
            var msg = await _context.AppMessages.FindAsync(messageId);
            if (msg == null) return NotFound();

            msg.IsRead = true;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // Tüm mesajları okundu yap
        [HttpPost("mark-all-read")]
        public async Task<IActionResult> MarkAllAsRead([FromQuery] string? schoolId)
        {
            var user = await ResolveCurrentActorAsync();
            if (user == null) return Unauthorized();

            var sId = await ResolveSchoolIdAsync(schoolId, user.SchoolId);
            var query = await BuildUserMessageQueryAsync(sId, user, true);
            var unreadMessages = await query.ToListAsync();

            foreach (var m in unreadMessages)
            {
                m.IsRead = true;
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, markedCount = unreadMessages.Count });
        }

        // Sistem Admini / Okul İdaresi: Tüm öğrencilerin veya seçilen öğrencilerin mesaj kutularını temizle
        [HttpPost("clear-student-inboxes")]
        public async Task<IActionResult> ClearStudentInboxes([FromBody] ClearStudentInboxesRequest request)
        {
            var isStaffOrAdmin = CurrentUserRole.Equals("ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("STAFF", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SCHOOL_ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SUPERADMIN", StringComparison.OrdinalIgnoreCase);

            if (!isStaffOrAdmin)
            {
                return StatusCode(403, new { message = "Öğrenci mesaj kutularını temizleme yetkiniz bulunmamaktadır." });
            }

            var callerUser = await _context.Users.FindAsync(CurrentUserId);
            var targetSchoolId = request.SchoolId.HasValue && request.SchoolId.Value != Guid.Empty
                ? request.SchoolId.Value
                : (callerUser?.SchoolId ?? Guid.Empty);

            var nowUtc = DateTime.UtcNow;
            int clearedStudentsCount = 0;
            int deletedMessagesCount = 0;

            if (request.ClearAllStudents)
            {
                var studentsQuery = _context.Students.AsQueryable();
                if (targetSchoolId != Guid.Empty)
                {
                    studentsQuery = studentsQuery.Where(s => s.SchoolId == targetSchoolId);
                }
                else if (!CurrentUserRole.Equals("SUPERADMIN", StringComparison.OrdinalIgnoreCase))
                {
                    return BadRequest(new { message = "Okul bilgisi bulunamadı." });
                }

                var studentsList = await studentsQuery.ToListAsync();
                foreach (var s in studentsList)
                {
                    s.MessagesClearedAt = nowUtc;
                }
                clearedStudentsCount = studentsList.Count;

                var studentMsgQuery = _context.AppMessages.Where(m =>
                    m.TargetRole != "STAFF" && m.TargetRole != "ADMIN" && m.TargetRole != "SCHOOL_ADMIN" &&
                    m.TargetRole != "TEACHER" && m.TargetRole != "TEACHERS" && m.TargetRole != "SPECIFIC_TEACHER" &&
                    m.TargetAudience != "STAFF" && m.TargetAudience != "ADMIN" && m.TargetAudience != "TEACHER");

                if (targetSchoolId != Guid.Empty)
                {
                    studentMsgQuery = studentMsgQuery.Where(m => m.SchoolId == targetSchoolId);
                }

                var msgsToDelete = await studentMsgQuery.ToListAsync();
                deletedMessagesCount = msgsToDelete.Count;
                if (deletedMessagesCount > 0)
                {
                    _context.AppMessages.RemoveRange(msgsToDelete);
                }
            }
            else if (request.StudentIds != null && request.StudentIds.Count > 0)
            {
                var targetStudentIds = request.StudentIds.Where(id => id != Guid.Empty).Distinct().ToList();
                var selectedStudents = await _context.Students
                    .Where(s => targetStudentIds.Contains(s.Id))
                    .ToListAsync();

                if (selectedStudents.Count == 0)
                {
                    return BadRequest(new { message = "Seçilen öğrenciler bulunamadı." });
                }

                foreach (var s in selectedStudents)
                {
                    s.MessagesClearedAt = nowUtc;
                }
                clearedStudentsCount = selectedStudents.Count;

                var studentIdsSet = selectedStudents.Select(s => s.Id).ToHashSet();
                var studentNumbers = selectedStudents
                    .Select(s => (s.StudentNumber ?? "").Trim())
                    .Where(n => !string.IsNullOrEmpty(n))
                    .Distinct()
                    .ToList();

                var possibleUsernames = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var no in studentNumbers)
                {
                    possibleUsernames.Add(no);
                    possibleUsernames.Add($"o_{no}");
                    possibleUsernames.Add($"v_{no}");
                    possibleUsernames.Add($"vo_{no}");
                }

                var schoolIds = selectedStudents.Select(s => s.SchoolId).Distinct().ToList();
                var relatedUsers = await _context.Users
                    .Where(u => u.SchoolId.HasValue && schoolIds.Contains(u.SchoolId.Value) && possibleUsernames.Contains(u.Username))
                    .Select(u => u.Id)
                    .ToListAsync();

                var allTargetGuidIds = studentIdsSet.Union(relatedUsers).ToList();

                var directMsgs = await _context.AppMessages
                    .Where(m => (m.ReceiverId.HasValue && allTargetGuidIds.Contains(m.ReceiverId.Value)) ||
                                allTargetGuidIds.Contains(m.SenderId))
                    .ToListAsync();

                deletedMessagesCount = directMsgs.Count;
                if (deletedMessagesCount > 0)
                {
                    _context.AppMessages.RemoveRange(directMsgs);
                }
            }
            else
            {
                return BadRequest(new { message = "Lütfen temizlenecek öğrencileri seçiniz veya 'Tüm Öğrenciler' seçeneğini kullanınız." });
            }

            await _auditLogService.LogAsync(
                _context,
                targetSchoolId != Guid.Empty ? targetSchoolId : null,
                CurrentUserId,
                callerUser?.Username,
                callerUser?.FullName,
                CurrentUserRole,
                "STUDENT_INBOX_CLEARED",
                "AppMessage",
                targetSchoolId != Guid.Empty ? targetSchoolId.ToString() : "ALL",
                request.ClearAllStudents
                    ? $"Tüm öğrencilerin ({clearedStudentsCount} öğrenci) mesaj kutuları temizlendi ({deletedMessagesCount} mesaj silindi)."
                    : $"Seçilen {clearedStudentsCount} öğrencinin mesaj kutusu temizlendi ({deletedMessagesCount} bireysel mesaj silindi)."
            );

            await _context.SaveChangesAsync();

            return Ok(new
            {
                success = true,
                clearedStudentsCount,
                deletedMessagesCount,
                message = request.ClearAllStudents
                    ? $"Tüm öğrencilerin ({clearedStudentsCount} öğrenci) mesaj kutuları başarıyla temizlendi."
                    : $"Seçilen {clearedStudentsCount} öğrencinin mesaj kutusu başarıyla temizlendi."
            });
        }

        // Tekil mesaj silme (İdare / Admin veya Gönderen)
        [HttpDelete("{messageId}")]
        public async Task<IActionResult> DeleteMessage(Guid messageId)
        {
            var msg = await _context.AppMessages.FindAsync(messageId);
            if (msg == null) return NotFound(new { message = "Mesaj bulunamadı." });

            var isStaffOrAdmin = CurrentUserRole.Equals("ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("STAFF", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SCHOOL_ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SUPERADMIN", StringComparison.OrdinalIgnoreCase);

            if (!isStaffOrAdmin && msg.SenderId != CurrentUserId)
            {
                return StatusCode(403, new { message = "Bu mesajı silme yetkiniz yok." });
            }

            _context.AppMessages.Remove(msg);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Mesaj silindi." });
        }

        private async Task<IQueryable<AppMessage>> BuildUserMessageQueryAsync(Guid schoolId, User user, bool unreadOnly, string? scope = null)
        {
            var isStaffOrAdmin = CurrentUserRole.Equals("ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("STAFF", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SCHOOL_ADMIN", StringComparison.OrdinalIgnoreCase) ||
                                 CurrentUserRole.Equals("SUPERADMIN", StringComparison.OrdinalIgnoreCase);

            var query = _context.AppMessages.AsQueryable();

            if (unreadOnly)
            {
                query = query.Where(m => !m.IsRead && m.SenderId != user.Id);
            }

            var cleanScope = (scope ?? "").ToLowerInvariant().Trim();

            // Gönderilen mesajlar
            if (cleanScope == "sent")
            {
                query = query.Where(m => m.SenderId == user.Id);
                if (schoolId != Guid.Empty) query = query.Where(m => m.SchoolId == schoolId);
                else if (user.SchoolId.HasValue) query = query.Where(m => m.SchoolId == user.SchoolId.Value);
                return query;
            }

            // İdareci / Admin Özel Filtrelemesi:
            if (isStaffOrAdmin)
            {
                // Admin'in şahsına veya idareye gelen mesajlar ("personal", "inbox", "direct", "me")
                if (cleanScope == "personal" || cleanScope == "inbox" || cleanScope == "direct" || cleanScope == "me")
                {
                    query = query.Where(m =>
                        m.ReceiverId == user.Id ||
                        m.TargetRole == "STAFF" ||
                        m.TargetRole == "ADMIN" ||
                        m.TargetRole == "SCHOOL_ADMIN");
                }
                // cleanScope == "all" veya boşsa: Tüm okul mesaj trafiği (denetim amaçlı)

                if (schoolId != Guid.Empty)
                {
                    query = query.Where(m => m.SchoolId == schoolId);
                }
                else if (user.SchoolId.HasValue)
                {
                    query = query.Where(m => m.SchoolId == user.SchoolId.Value);
                }
                return query;
            }

            var isParent = CurrentUserRole.Equals("PARENT", StringComparison.OrdinalIgnoreCase);
            var isStudent = CurrentUserRole.Equals("STUDENT", StringComparison.OrdinalIgnoreCase);

            if (isParent || isStudent)
            {
                var cleanNum = user.Username ?? "";
                if (cleanNum.StartsWith("vo_", StringComparison.OrdinalIgnoreCase)) cleanNum = cleanNum.Substring(3);
                else if (cleanNum.StartsWith("v_", StringComparison.OrdinalIgnoreCase)) cleanNum = cleanNum.Substring(2);
                else if (cleanNum.StartsWith("o_", StringComparison.OrdinalIgnoreCase)) cleanNum = cleanNum.Substring(2);

                var sId = schoolId != Guid.Empty ? schoolId : user.SchoolId;
                var student = await _context.Students.FirstOrDefaultAsync(s =>
                    (sId == null || s.SchoolId == sId) &&
                    (s.StudentNumber == cleanNum || s.StudentNumber == user.Username));

                var studentId = student?.Id;
                var studentGrade = student?.Grade;
                var studentSection = student?.Section;

                if (student?.MessagesClearedAt != null)
                {
                    var clearedAt = student.MessagesClearedAt.Value;
                    query = query.Where(m => m.CreatedAt > clearedAt);
                }

                // İdare veya öğretmenlere atılan dahili mesajlar asla öğrenci veya veliye gösterilmez (öğrencinin kendi gönderdiği mesajlar hariç)
                query = query.Where(m =>
                    m.SenderId == user.Id ||
                    (m.TargetRole != "STAFF" && m.TargetRole != "ADMIN" && m.TargetRole != "SCHOOL_ADMIN" &&
                     m.TargetRole != "SPECIFIC_STAFF" &&
                     m.TargetRole != "TEACHER" && m.TargetRole != "TEACHERS" && m.TargetRole != "SPECIFIC_TEACHER" &&
                     m.TargetAudience != "STAFF" && m.TargetAudience != "ADMIN" && m.TargetAudience != "TEACHER"));

                if (isParent)
                {
                    query = query.Where(m =>
                        (m.ReceiverId == user.Id ||
                         m.SenderId == user.Id ||
                         (studentId != null && m.ReceiverId == studentId) ||
                         (m.TargetRole == "ALL" && m.TargetAudience != "STUDENT") ||
                         (m.TargetRole == "PARENT" || m.TargetRole == "PARENTS") ||
                         (studentGrade != null && m.TargetRole == "GRADE" && m.TargetGrade == studentGrade && m.TargetAudience != "STUDENT") ||
                         (studentGrade != null && studentSection != null && m.TargetRole == "SECTION" && m.TargetGrade == studentGrade && m.TargetSection == studentSection && m.TargetAudience != "STUDENT") ||
                         (studentGrade != null && m.TargetRole == "MY_STUDENTS" && (m.TargetGrade == null || m.TargetGrade == studentGrade) && (m.TargetSection == null || m.TargetSection == studentSection) && m.TargetAudience != "STUDENT") ||
                         (studentId != null && m.TargetRole == "SPECIFIC_STUDENT" && m.ReceiverId == studentId)));
                }
                else // isStudent
                {
                    query = query.Where(m =>
                        (m.ReceiverId == user.Id ||
                         m.SenderId == user.Id ||
                         (studentId != null && m.ReceiverId == studentId) ||
                         (m.TargetRole == "ALL" && m.TargetAudience != "PARENT") ||
                         (m.TargetRole == "STUDENT" || m.TargetRole == "STUDENTS") ||
                         (studentGrade != null && m.TargetRole == "GRADE" && m.TargetGrade == studentGrade && m.TargetAudience != "PARENT") ||
                         (studentGrade != null && studentSection != null && m.TargetRole == "SECTION" && m.TargetGrade == studentGrade && m.TargetSection == studentSection && m.TargetAudience != "PARENT") ||
                         (studentGrade != null && m.TargetRole == "MY_STUDENTS" && (m.TargetGrade == null || m.TargetGrade == studentGrade) && (m.TargetSection == null || m.TargetSection == studentSection) && m.TargetAudience != "PARENT") ||
                         (studentId != null && m.TargetRole == "SPECIFIC_STUDENT" && m.ReceiverId == studentId)));
                }

                if (sId.HasValue && sId.Value != Guid.Empty)
                {
                    query = query.Where(m => m.SchoolId == sId.Value);
                }

                return query;
            }

            // Teacher / Other Role
            if (cleanScope == "personal" || cleanScope == "inbox")
            {
                query = query.Where(m =>
                    m.ReceiverId == user.Id ||
                    (m.TargetRole == "SPECIFIC_TEACHER" && m.ReceiverId == user.Id) ||
                    ((m.TargetRole == "ALL" || m.TargetRole == "TEACHER" || m.TargetRole == "TEACHERS") && (m.TargetAudience == "ALL" || m.TargetAudience == "TEACHER")));
            }
            else
            {
                query = query.Where(m =>
                    m.ReceiverId == user.Id ||
                    m.SenderId == user.Id ||
                    (m.TargetRole == "SPECIFIC_TEACHER" && m.ReceiverId == user.Id) ||
                    ((m.TargetRole == "ALL" || m.TargetRole == "TEACHER" || m.TargetRole == "TEACHERS") && (m.TargetAudience == "ALL" || m.TargetAudience == "TEACHER")));
            }

            if (schoolId != Guid.Empty)
            {
                query = query.Where(m => m.SchoolId == schoolId);
            }
            else if (user.SchoolId.HasValue)
            {
                query = query.Where(m => m.SchoolId == user.SchoolId.Value);
            }

            return query;
        }
    }

    public class SendMessageRequest
    {
        public Guid SchoolId { get; set; }
        public Guid? ReceiverId { get; set; }
        public string? ReceiverName { get; set; }
        public string? TargetGrade { get; set; }
        public string? TargetSection { get; set; }
        public string? TargetRole { get; set; } // "TEACHER", "STAFF", "MY_STUDENTS", "GRADE", "SECTION", "SPECIFIC_STUDENT", "SPECIFIC_TEACHER", "PARENT", "ALL"
        public string? TargetAudience { get; set; } // "ALL", "STUDENT", "PARENT"
        public string? TargetDescription { get; set; }
        public string Content { get; set; } = string.Empty;
        public Guid? ReplyToMessageId { get; set; }
        public string? ReplyToContent { get; set; }
        public string? Subject { get; set; }
    }

    public class RegisterPushTokenRequest
    {
        public string Token { get; set; } = string.Empty;
    }

    public class ClearStudentInboxesRequest
    {
        public Guid? SchoolId { get; set; }
        public bool ClearAllStudents { get; set; }
        public System.Collections.Generic.List<Guid>? StudentIds { get; set; }
    }
}
