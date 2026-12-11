using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Models;
using OgretmenAjanda.Api.Services;

namespace OgretmenAjanda.Api.Controllers
{
    [ApiController]
    [Route("api/schools/{schoolId}")]
    [Authorize]
    public class AcademicYearsController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IAuditLogService _auditLogService;
        private readonly IBackupService _backupService;

        public AcademicYearsController(
            AppDbContext context,
            IAuditLogService auditLogService,
            IBackupService backupService)
        {
            _context = context;
            _auditLogService = auditLogService;
            _backupService = backupService;
        }

        private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        private string CurrentUserRole => User.FindFirstValue(ClaimTypes.Role) ?? "";
        private string? CurrentUserName => User.FindFirstValue(ClaimTypes.Name) ?? User.Identity?.Name;

        private bool IsAdmin =>
            string.Equals(CurrentUserRole, UserRoles.SchoolAdmin, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(CurrentUserRole, UserRoles.InstitutionAdmin, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(CurrentUserRole, UserRoles.SuperAdmin, StringComparison.OrdinalIgnoreCase);

        private async Task LogActionAsync(Guid schoolId, string actionType, string entityName, string? entityId, string description, string? detailsJson = null)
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
            catch { }
        }

        // ==================== EĞİTİM-ÖĞRETİM YILLARI LİSTESİ ====================

        [HttpGet("academic-years")]
        public async Task<IActionResult> GetAcademicYears(Guid schoolId)
        {
            var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var years = await _context.AcademicYears
                .AsNoTracking()
                .Where(y => y.SchoolId == schoolId)
                .OrderByDescending(y => y.Code)
                .ToListAsync();

            var enrollmentCounts = await _context.StudentEnrollments
                .AsNoTracking()
                .Where(e => e.SchoolId == schoolId)
                .GroupBy(e => e.AcademicYear)
                .Select(g => new { Year = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Year, x => x.Count);

            var classCounts = await _context.SchoolClasses
                .AsNoTracking()
                .Where(c => c.SchoolId == schoolId && c.AcademicYear != null)
                .GroupBy(c => c.AcademicYear!)
                .Select(g => new { Year = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Year, x => x.Count);

            var activeYear = string.IsNullOrWhiteSpace(school.ActiveAcademicYear) ? "2026-2027" : school.ActiveAcademicYear;

            return Ok(new
            {
                activeAcademicYear = activeYear,
                years = years.Select(y => new
                {
                    y.Id,
                    y.Code,
                    y.Name,
                    isActive = string.Equals(y.Code, activeYear, StringComparison.OrdinalIgnoreCase),
                    y.IsLocked,
                    y.StartDate,
                    y.EndDate,
                    studentCount = enrollmentCounts.TryGetValue(y.Code, out var sc) ? sc : 0,
                    classCount = classCounts.TryGetValue(y.Code, out var cc) ? cc : 0,
                    y.CreatedAt
                })
            });
        }

        [HttpPost("academic-years")]
        public async Task<IActionResult> CreateAcademicYear(Guid schoolId, [FromBody] CreateAcademicYearRequest req)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bu işlem yalnızca okul yöneticisi (Admin) tarafından yapılabilir." });

            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var code = (req.Code ?? "").Trim();
            if (string.IsNullOrWhiteSpace(code))
                return BadRequest(new { message = "Eğitim-öğretim yılı kodu gereklidir (örn: 2027-2028)." });

            var exists = await _context.AcademicYears.AnyAsync(y => y.SchoolId == schoolId && y.Code == code);
            if (exists)
                return Conflict(new { message = $"{code} dönemi zaten tanımlı." });

            var newYear = new AcademicYear
            {
                SchoolId = schoolId,
                Code = code,
                Name = string.IsNullOrWhiteSpace(req.Name) ? $"{code} Eğitim Öğretim Yılı" : req.Name.Trim(),
                IsActive = req.SetActive,
                IsLocked = false
            };

            _context.AcademicYears.Add(newYear);

            if (req.SetActive)
            {
                var others = await _context.AcademicYears.Where(y => y.SchoolId == schoolId && y.IsActive).ToListAsync();
                foreach (var o in others) o.IsActive = false;
                school.ActiveAcademicYear = code;
            }

            await _context.SaveChangesAsync();
            await LogActionAsync(schoolId, "CREATE", "AcademicYear", newYear.Id.ToString(), $"Yeni eğitim-öğretim yılı oluşturuldu: {code}");

            return Ok(new { message = $"{code} dönemi oluşturuldu.", year = newYear });
        }

        [HttpPut("academic-years/{yearCode}/activate")]
        public async Task<IActionResult> ActivateAcademicYear(Guid schoolId, string yearCode)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Aktif dönem yalnızca okul yöneticisi (Admin) tarafından değiştirilebilir." });

            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var code = Uri.UnescapeDataString(yearCode).Trim();
            var target = await _context.AcademicYears.FirstOrDefaultAsync(y => y.SchoolId == schoolId && y.Code == code);
            if (target == null) return NotFound(new { message = $"{code} dönemi bulunamadı." });

            var allYears = await _context.AcademicYears.Where(y => y.SchoolId == schoolId).ToListAsync();
            foreach (var y in allYears) y.IsActive = (y.Id == target.Id);

            school.ActiveAcademicYear = target.Code;
            await _context.SaveChangesAsync();

            await LogActionAsync(schoolId, "UPDATE", "AcademicYear", target.Id.ToString(), $"Okulun aktif eğitim-öğretim yılı {target.Code} olarak değiştirildi.");
            return Ok(new { message = $"Aktif dönem {target.Code} olarak güncellendi.", activeAcademicYear = target.Code });
        }

        [HttpPut("academic-years/{yearCode}/lock")]
        public async Task<IActionResult> ToggleLockAcademicYear(Guid schoolId, string yearCode, [FromBody] ToggleLockRequest req)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bu işlem yalnızca okul yöneticisi (Admin) tarafından yapılabilir." });

            var code = Uri.UnescapeDataString(yearCode).Trim();
            var target = await _context.AcademicYears.FirstOrDefaultAsync(y => y.SchoolId == schoolId && y.Code == code);
            if (target == null) return NotFound(new { message = $"{code} dönemi bulunamadı." });

            target.IsLocked = req.IsLocked;
            await _context.SaveChangesAsync();

            return Ok(new { message = target.IsLocked ? $"{code} arşivi salt-okunur kilitlendi." : $"{code} kilidi açıldı.", isLocked = target.IsLocked });
        }

        // ==================== YIL SONU AKTARIM SİHİRBAZI (ÖNİZLEME & UYGULAMA) ====================

        [HttpGet("academic-years/transition-preview")]
        public async Task<IActionResult> GetTransitionPreview(Guid schoolId, [FromQuery] string? sourceYear = null, [FromQuery] string? targetYear = null)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Yıl sonu aktarım işlemleri yalnızca okul yöneticisi (Admin) tarafından yapılabilir." });

            var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var src = string.IsNullOrWhiteSpace(sourceYear) ? (school.ActiveAcademicYear ?? "2026-2027") : sourceYear.Trim();
            var tgt = string.IsNullOrWhiteSpace(targetYear) ? SuggestNextAcademicYear(src) : targetYear.Trim();

            var activeStudents = await _context.Students
                .AsNoTracking()
                .Where(s => s.SchoolId == schoolId && s.Status == "ACTIVE")
                .OrderBy(s => s.Grade).ThenBy(s => s.Section).ThenBy(s => s.StudentNumber)
                .ToListAsync();

            var sourceClasses = await _context.SchoolClasses
                .AsNoTracking()
                .Where(c => c.SchoolId == schoolId && (c.AcademicYear == src || c.AcademicYear == null))
                .OrderBy(c => c.Grade).ThenBy(c => c.Section)
                .ToListAsync();

            // Sınıfları ve öğrencileri hedef sınıflara eşle
            var classGroups = activeStudents
                .GroupBy(s => new { s.Grade, s.Section })
                .Select(g =>
                {
                    var nextGrade = ComputeNextGrade(g.Key.Grade);
                    var isGraduating = nextGrade == "GRADUATED";
                    return new
                    {
                        sourceClass = $"{g.Key.Grade}-{g.Key.Section}",
                        sourceGrade = g.Key.Grade,
                        sourceSection = g.Key.Section,
                        targetGrade = isGraduating ? "MEZUN" : nextGrade,
                        targetSection = isGraduating ? "" : g.Key.Section,
                        targetClass = isGraduating ? "Mezunlar Havuzu" : $"{nextGrade}-{g.Key.Section}",
                        isGraduating,
                        studentCount = g.Count(),
                        students = g.Select(st => new
                        {
                            st.Id,
                            st.StudentNumber,
                            st.FullName,
                            st.Grade,
                            st.Section
                        }).ToList()
                    };
                })
                .OrderBy(x => int.TryParse(x.sourceGrade, out var n) ? n : 999)
                .ThenBy(x => x.sourceSection)
                .ToList();

            var teacherCount = await _context.Users.CountAsync(u => u.SchoolId == schoolId && (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff) && u.IsActive);
            var scheduleCount = await _context.ScheduleItems.CountAsync(s => s.SchoolId == schoolId && (s.AcademicYear == src || s.AcademicYear == null));
            var dutyCount = await _context.TeacherDuties.CountAsync(d => d.SchoolId == schoolId && (d.AcademicYear == src || d.AcademicYear == null));
            var yearlyPlanCount = await _context.YearlyPlanItems.CountAsync(p => p.SchoolId == schoolId && (p.AcademicYear == src || p.AcademicYear == null));

            return Ok(new
            {
                sourceYear = src,
                targetYear = tgt,
                totalActiveStudents = activeStudents.Count,
                promoteCount = classGroups.Where(x => !x.isGraduating).Sum(x => x.studentCount),
                graduateCount = classGroups.Where(x => x.isGraduating).Sum(x => x.studentCount),
                sourceClassCount = sourceClasses.Count,
                teacherCount,
                scheduleCount,
                dutyCount,
                yearlyPlanCount,
                classMappings = classGroups
            });
        }

        [HttpPost("academic-years/transition")]
        public async Task<IActionResult> ExecuteYearTransition(Guid schoolId, [FromBody] YearTransitionRequest req)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Yıl sonu aktarım işlemleri yalnızca okul yöneticisi (Admin) tarafından yapılabilir." });

            var school = await _context.Schools.FindAsync(schoolId);
            if (school == null) return NotFound(new { message = "Okul bulunamadı." });

            var sourceYear = string.IsNullOrWhiteSpace(req.SourceYear) ? (school.ActiveAcademicYear ?? "2026-2027") : req.SourceYear.Trim();
            var targetYear = (req.TargetYear ?? "").Trim();

            if (string.IsNullOrWhiteSpace(targetYear))
                return BadRequest(new { message = "Hedef eğitim-öğretim yılı belirtilmelidir." });
            if (string.Equals(sourceYear, targetYear, StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { message = "Kaynak ve hedef eğitim-öğretim yılı aynı olamaz." });

            // İşlem öncesi otomatik güvenlik yedeği al
            try
            {
                await _backupService.CreateFullBackupAsync(_context, "pre_year_transition", $"{school.Name}: {sourceYear} -> {targetYear} yıl sonu aktarımı öncesi otomatik güvenlik yedeği");
            }
            catch { }

            using var tx = await _context.Database.BeginTransactionAsync();
            try
            {
                // 1. Kaynak ve Hedef AcademicYear kayıtlarını garanti altına al
                var srcYearRow = await _context.AcademicYears.FirstOrDefaultAsync(y => y.SchoolId == schoolId && y.Code == sourceYear);
                if (srcYearRow == null)
                {
                    srcYearRow = new AcademicYear
                    {
                        SchoolId = schoolId,
                        Code = sourceYear,
                        Name = $"{sourceYear} Eğitim Öğretim Yılı",
                        IsActive = false,
                        IsLocked = req.LockSourceYear
                    };
                    _context.AcademicYears.Add(srcYearRow);
                }
                else
                {
                    if (req.LockSourceYear) srcYearRow.IsLocked = true;
                    if (req.ActivateTargetYear) srcYearRow.IsActive = false;
                }

                var tgtYearRow = await _context.AcademicYears.FirstOrDefaultAsync(y => y.SchoolId == schoolId && y.Code == targetYear);
                if (tgtYearRow == null)
                {
                    tgtYearRow = new AcademicYear
                    {
                        SchoolId = schoolId,
                        Code = targetYear,
                        Name = $"{targetYear} Eğitim Öğretim Yılı",
                        IsActive = req.ActivateTargetYear,
                        IsLocked = false
                    };
                    _context.AcademicYears.Add(tgtYearRow);
                }
                else if (req.ActivateTargetYear)
                {
                    tgtYearRow.IsActive = true;
                }

                var excludedSet = new HashSet<Guid>(req.ExcludedStudentIds ?? new List<Guid>());
                var repeatingSet = new HashSet<Guid>(req.RepeatingStudentIds ?? new List<Guid>());
                var graduatingGrades = new HashSet<string>(
                    (req.GraduatingGrades != null && req.GraduatingGrades.Count > 0)
                        ? req.GraduatingGrades
                        : new List<string> { "12", "8", "4" }.Where(g => g == "12"), // Varsayılan lise son: 12
                    StringComparer.OrdinalIgnoreCase
                );

                // Eğer kullanıcı özel mezuniyet kademesi göndermediyse, okulda 12 varsa 12, yoksa yalnızca 12 varsayılır
                if (req.GraduatingGrades == null || req.GraduatingGrades.Count == 0)
                {
                    graduatingGrades = new HashSet<string>(new[] { "12" }, StringComparer.OrdinalIgnoreCase);
                }

                int promotedCount = 0;
                int graduatedCount = 0;
                int repeatedCount = 0;
                int createdClassesCount = 0;

                var activeStudents = await _context.Students
                    .Where(s => s.SchoolId == schoolId && s.Status == "ACTIVE")
                    .ToListAsync();

                // Kaynak yıl enrollment kayıtlarının var olduğundan emin ol
                var existingSrcEnrollments = await _context.StudentEnrollments
                    .Where(e => e.SchoolId == schoolId && e.AcademicYear == sourceYear)
                    .ToDictionaryAsync(e => e.StudentId);

                var existingTgtEnrollments = await _context.StudentEnrollments
                    .Where(e => e.SchoolId == schoolId && e.AcademicYear == targetYear)
                    .ToDictionaryAsync(e => e.StudentId);

                var newClassesNeeded = new HashSet<(string Grade, string Section)>();

                foreach (var st in activeStudents)
                {
                    if (!existingSrcEnrollments.TryGetValue(st.Id, out var srcEnr))
                    {
                        srcEnr = new StudentEnrollment
                        {
                            SchoolId = schoolId,
                            StudentId = st.Id,
                            AcademicYear = sourceYear,
                            Grade = st.Grade,
                            Section = st.Section,
                            StudentNumber = st.StudentNumber,
                            Status = "ACTIVE"
                        };
                        _context.StudentEnrollments.Add(srcEnr);
                    }

                    if (excludedSet.Contains(st.Id))
                    {
                        continue;
                    }

                    // Sınıf tekrarı (aynı sınıfta kalacak)
                    if (repeatingSet.Contains(st.Id))
                    {
                        srcEnr.Status = "REPEATED";
                        st.AcademicYear = targetYear;
                        st.UpdatedAt = DateTime.UtcNow;

                        if (!existingTgtEnrollments.ContainsKey(st.Id))
                        {
                            _context.StudentEnrollments.Add(new StudentEnrollment
                            {
                                SchoolId = schoolId,
                                StudentId = st.Id,
                                AcademicYear = targetYear,
                                Grade = st.Grade,
                                Section = st.Section,
                                StudentNumber = st.StudentNumber,
                                Status = "ACTIVE"
                            });
                        }
                        newClassesNeeded.Add((st.Grade, st.Section));
                        repeatedCount++;
                        continue;
                    }

                    // Mezuniyet kontrolü (12. sınıf vb.)
                    if (req.GraduateFinalGrade && graduatingGrades.Contains(st.Grade.Trim()))
                    {
                        srcEnr.Status = "GRADUATED";
                        st.Status = "GRADUATED";
                        st.GraduationYear = sourceYear;
                        st.GraduatedClass = $"{st.Grade}-{st.Section}";
                        st.AcademicYear = sourceYear;
                        st.UpdatedAt = DateTime.UtcNow;
                        graduatedCount++;
                        continue;
                    }

                    // Bir üst sınıfa terfi
                    if (req.PromoteStudents)
                    {
                        var nextGrade = ComputeNextGrade(st.Grade, graduatingGrades);
                        if (nextGrade == "GRADUATED")
                        {
                            srcEnr.Status = "GRADUATED";
                            st.Status = "GRADUATED";
                            st.GraduationYear = sourceYear;
                            st.GraduatedClass = $"{st.Grade}-{st.Section}";
                            st.AcademicYear = sourceYear;
                            st.UpdatedAt = DateTime.UtcNow;
                            graduatedCount++;
                        }
                        else
                        {
                            srcEnr.Status = "PROMOTED";
                            st.Grade = nextGrade;
                            st.AcademicYear = targetYear;
                            st.UpdatedAt = DateTime.UtcNow;

                            if (!existingTgtEnrollments.TryGetValue(st.Id, out var tgtEnr))
                            {
                                _context.StudentEnrollments.Add(new StudentEnrollment
                                {
                                    SchoolId = schoolId,
                                    StudentId = st.Id,
                                    AcademicYear = targetYear,
                                    Grade = nextGrade,
                                    Section = st.Section,
                                    StudentNumber = st.StudentNumber,
                                    Status = "ACTIVE"
                                });
                            }
                            else
                            {
                                tgtEnr.Grade = nextGrade;
                                tgtEnr.Section = st.Section;
                                tgtEnr.Status = "ACTIVE";
                            }

                            newClassesNeeded.Add((nextGrade, st.Section));
                            promotedCount++;
                        }
                    }
                }

                // 2. Hedef yılda şubeleri oluştur (hem terfi eden şubeler hem de seçiliyse eski şube yapısı)
                if (req.CopyClasses || req.PromoteStudents)
                {
                    if (req.CopyClasses)
                    {
                        var srcClasses = await _context.SchoolClasses
                            .Where(c => c.SchoolId == schoolId && (c.AcademicYear == sourceYear || c.AcademicYear == null))
                            .ToListAsync();
                        foreach (var c in srcClasses)
                        {
                            newClassesNeeded.Add((c.Grade, c.Section));
                        }
                    }

                    var existingTgtClasses = await _context.SchoolClasses
                        .Where(c => c.SchoolId == schoolId && c.AcademicYear == targetYear)
                        .Select(c => new { c.Grade, c.Section })
                        .ToListAsync();
                    var existingClassSet = new HashSet<(string, string)>(existingTgtClasses.Select(x => (x.Grade, x.Section)));

                    foreach (var (g, sec) in newClassesNeeded)
                    {
                        if (!existingClassSet.Contains((g, sec)))
                        {
                            _context.SchoolClasses.Add(new SchoolClass
                            {
                                SchoolId = schoolId,
                                Grade = g,
                                Section = sec,
                                AcademicYear = targetYear
                            });
                            existingClassSet.Add((g, sec));
                            createdClassesCount++;
                        }
                    }
                }

                // 3. İsteğe bağlı nöbet yerlerini kopyala
                int copiedDuties = 0;
                if (req.CopyDuties)
                {
                    var hasTgtDuties = await _context.TeacherDuties.AnyAsync(d => d.SchoolId == schoolId && d.AcademicYear == targetYear);
                    if (!hasTgtDuties)
                    {
                        var srcDuties = await _context.TeacherDuties
                            .Where(d => d.SchoolId == schoolId && (d.AcademicYear == sourceYear || d.AcademicYear == null))
                            .ToListAsync();
                        foreach (var d in srcDuties)
                        {
                            _context.TeacherDuties.Add(new TeacherDuty
                            {
                                SchoolId = schoolId,
                                TeacherName = d.TeacherName,
                                DutyPlace = d.DutyPlace,
                                DayOfWeek = d.DayOfWeek,
                                Date = d.Date,
                                AcademicYear = targetYear
                            });
                            copiedDuties++;
                        }
                    }
                }

                // 4. İsteğe bağlı yıllık planları kopyala
                int copiedPlans = 0;
                if (req.CopyYearlyPlans)
                {
                    var hasTgtPlans = await _context.YearlyPlanItems.AnyAsync(p => p.SchoolId == schoolId && p.AcademicYear == targetYear);
                    if (!hasTgtPlans)
                    {
                        var srcPlans = await _context.YearlyPlanItems
                            .Where(p => p.SchoolId == schoolId && (p.AcademicYear == sourceYear || p.AcademicYear == null))
                            .ToListAsync();
                        foreach (var p in srcPlans)
                        {
                            _context.YearlyPlanItems.Add(new YearlyPlanItem
                            {
                                SchoolId = schoolId,
                                LessonName = p.LessonName,
                                Grade = p.Grade,
                                WeekNumber = p.WeekNumber,
                                StartDate = p.StartDate?.AddYears(1),
                                EndDate = p.EndDate?.AddYears(1),
                                Subject = p.Subject,
                                LearningOutcomes = p.LearningOutcomes,
                                AcademicYear = targetYear
                            });
                            copiedPlans++;
                        }
                    }
                }

                // 5. İsteğe bağlı ders programını şablon olarak kopyala
                int copiedSchedules = 0;
                if (req.CopySchedules)
                {
                    var hasTgtSchedules = await _context.ScheduleItems.AnyAsync(s => s.SchoolId == schoolId && s.AcademicYear == targetYear);
                    if (!hasTgtSchedules)
                    {
                        var srcSchedules = await _context.ScheduleItems
                            .Where(s => s.SchoolId == schoolId && (s.AcademicYear == sourceYear || s.AcademicYear == null))
                            .ToListAsync();
                        foreach (var s in srcSchedules)
                        {
                            _context.ScheduleItems.Add(new ScheduleItem
                            {
                                SchoolId = schoolId,
                                TeacherId = s.TeacherId,
                                TeacherName = s.TeacherName,
                                DayOfWeek = s.DayOfWeek,
                                LessonHour = s.LessonHour,
                                Grade = s.Grade,
                                Section = s.Section,
                                LessonName = s.LessonName,
                                LessonCode = s.LessonCode,
                                Classroom = s.Classroom,
                                AcademicYear = targetYear
                            });
                            copiedSchedules++;
                        }
                    }
                }

                if (req.ActivateTargetYear)
                {
                    school.ActiveAcademicYear = targetYear;
                }

                await _context.SaveChangesAsync();
                await tx.CommitAsync();

                await LogActionAsync(
                    schoolId,
                    "YEAR_TRANSITION",
                    "AcademicYear",
                    targetYear,
                    $"{sourceYear} -> {targetYear} yıl sonu aktarımı tamamlandı: {promotedCount} terfi, {graduatedCount} mezun, {repeatedCount} sınıf tekrarı, {createdClassesCount} şube."
                );

                return Ok(new
                {
                    message = $"{sourceYear} → {targetYear} yıl sonu aktarımı başarıyla tamamlandı.",
                    sourceYear,
                    targetYear,
                    promotedCount,
                    graduatedCount,
                    repeatedCount,
                    createdClassesCount,
                    copiedDuties,
                    copiedPlans,
                    copiedSchedules
                });
            }
            catch (Exception ex)
            {
                await tx.RollbackAsync();
                return StatusCode(500, new { message = $"Yıl sonu aktarımı sırasında hata oluştu: {ex.Message}" });
            }
        }

        // ==================== MEZUNLAR (ALUMNI) YÖNETİMİ & FİLTRELEME ====================

        [HttpGet("alumni")]
        public async Task<IActionResult> GetAlumni(
            Guid schoolId,
            [FromQuery] string? graduationYear = null,
            [FromQuery] string? university = null,
            [FromQuery] string? department = null,
            [FromQuery] string? graduatedClass = null,
            [FromQuery] string? search = null)
        {
            var query = _context.Students
                .AsNoTracking()
                .Where(s => s.SchoolId == schoolId && s.Status == "GRADUATED");

            if (!string.IsNullOrWhiteSpace(graduationYear))
                query = query.Where(s => s.GraduationYear == graduationYear.Trim());

            if (!string.IsNullOrWhiteSpace(graduatedClass))
                query = query.Where(s => s.GraduatedClass == graduatedClass.Trim());

            if (!string.IsNullOrWhiteSpace(university))
            {
                var u = university.Trim().ToLower();
                query = query.Where(s => s.UniversityName != null && s.UniversityName.ToLower().Contains(u));
            }

            if (!string.IsNullOrWhiteSpace(department))
            {
                var d = department.Trim().ToLower();
                query = query.Where(s => s.DepartmentName != null && s.DepartmentName.ToLower().Contains(d));
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(s =>
                    s.FullName.ToLower().Contains(q) ||
                    s.StudentNumber.ToLower().Contains(q) ||
                    (s.UniversityName != null && s.UniversityName.ToLower().Contains(q)) ||
                    (s.DepartmentName != null && s.DepartmentName.ToLower().Contains(q))
                );
            }

            var alumni = await query
                .OrderByDescending(s => s.GraduationYear)
                .ThenBy(s => s.GraduatedClass)
                .ThenBy(s => s.FullName)
                .Select(s => new
                {
                    s.Id,
                    s.StudentNumber,
                    s.FullName,
                    s.PhotoPath,
                    s.GraduationYear,
                    s.GraduatedClass,
                    s.UniversityName,
                    s.DepartmentName,
                    alumniPhone = s.AlumniPhone ?? s.StudentPhone ?? s.ParentPhone,
                    s.AlumniEmail,
                    s.AlumniNotes,
                    s.ParentName,
                    s.ParentPhone
                })
                .ToListAsync();

            // Filtre dropdownları için özet
            var allGraduated = await _context.Students
                .AsNoTracking()
                .Where(s => s.SchoolId == schoolId && s.Status == "GRADUATED")
                .Select(s => new { s.GraduationYear, s.UniversityName, s.DepartmentName, s.GraduatedClass })
                .ToListAsync();

            return Ok(new
            {
                totalCount = alumni.Count,
                graduationYears = allGraduated.Select(x => x.GraduationYear).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().OrderByDescending(x => x).ToList(),
                universities = allGraduated.Select(x => x.UniversityName).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().OrderBy(x => x).ToList(),
                departments = allGraduated.Select(x => x.DepartmentName).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().OrderBy(x => x).ToList(),
                graduatedClasses = allGraduated.Select(x => x.GraduatedClass).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().OrderBy(x => x).ToList(),
                alumni
            });
        }

        [HttpPut("alumni/{studentId}")]
        public async Task<IActionResult> UpdateAlumni(Guid schoolId, Guid studentId, [FromBody] UpdateAlumniRequest req)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Mezun bilgileri yalnızca okul yöneticisi (Admin) tarafından düzenlenebilir." });

            var student = await _context.Students.FirstOrDefaultAsync(s => s.Id == studentId && s.SchoolId == schoolId);
            if (student == null) return NotFound(new { message = "Öğrenci/mezun kaydı bulunamadı." });

            if (req.GraduationYear != null) student.GraduationYear = req.GraduationYear.Trim();
            if (req.GraduatedClass != null) student.GraduatedClass = req.GraduatedClass.Trim();
            if (req.UniversityName != null) student.UniversityName = req.UniversityName.Trim();
            if (req.DepartmentName != null) student.DepartmentName = req.DepartmentName.Trim();
            if (req.AlumniPhone != null) student.AlumniPhone = req.AlumniPhone.Trim();
            if (req.AlumniEmail != null) student.AlumniEmail = req.AlumniEmail.Trim();
            if (req.AlumniNotes != null) student.AlumniNotes = req.AlumniNotes.Trim();

            if (!string.IsNullOrWhiteSpace(req.Status))
                student.Status = req.Status.Trim().ToUpperInvariant();

            student.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            await LogActionAsync(schoolId, "UPDATE", "Alumni", student.Id.ToString(), $"Mezun kaydı güncellendi: {student.FullName} ({student.UniversityName} - {student.DepartmentName})");
            return Ok(new { message = "Mezun bilgileri güncellendi." });
        }

        [HttpPost("alumni/mark-graduated")]
        public async Task<IActionResult> MarkStudentsGraduated(Guid schoolId, [FromBody] MarkGraduatedRequest req)
        {
            if (!IsAdmin) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bu işlem yalnızca okul yöneticisi (Admin) tarafından yapılabilir." });
            if (req.StudentIds == null || req.StudentIds.Count == 0)
                return BadRequest(new { message = "En az bir öğrenci seçilmelidir." });

            var school = await _context.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == schoolId);
            var gradYear = string.IsNullOrWhiteSpace(req.GraduationYear) ? (school?.ActiveAcademicYear ?? "2025-2026") : req.GraduationYear.Trim();

            var students = await _context.Students
                .Where(s => s.SchoolId == schoolId && req.StudentIds.Contains(s.Id))
                .ToListAsync();

            foreach (var st in students)
            {
                st.Status = "GRADUATED";
                st.GraduationYear = gradYear;
                st.GraduatedClass = $"{st.Grade}-{st.Section}";
                st.UpdatedAt = DateTime.UtcNow;
            }

            await _context.SaveChangesAsync();
            return Ok(new { message = $"{students.Count} öğrenci mezun olarak işaretlendi.", count = students.Count });
        }

        // ==================== YARDIMCILAR ====================

        private static string SuggestNextAcademicYear(string current)
        {
            var parts = current.Split('-');
            if (parts.Length == 2 && int.TryParse(parts[0], out var y1) && int.TryParse(parts[1], out var y2))
            {
                return $"{y1 + 1}-{y2 + 1}";
            }
            var now = DateTime.UtcNow.Year;
            return $"{now}-{now + 1}";
        }

        private static string ComputeNextGrade(string grade, HashSet<string>? graduatingGrades = null)
        {
            var g = (grade ?? "").Trim();
            if (graduatingGrades != null && graduatingGrades.Contains(g))
                return "GRADUATED";

            if (int.TryParse(g, out var num))
            {
                if (num >= 12) return "GRADUATED";
                return (num + 1).ToString();
            }

            if (string.Equals(g, "Hazırlık", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(g, "HZ", StringComparison.OrdinalIgnoreCase))
            {
                return "9";
            }

            return g;
        }
    }

    public class CreateAcademicYearRequest
    {
        public string Code { get; set; } = string.Empty;
        public string? Name { get; set; }
        public bool SetActive { get; set; } = false;
    }

    public class ToggleLockRequest
    {
        public bool IsLocked { get; set; }
    }

    public class YearTransitionRequest
    {
        public string? SourceYear { get; set; }
        public string TargetYear { get; set; } = string.Empty;
        public bool PromoteStudents { get; set; } = true;
        public bool GraduateFinalGrade { get; set; } = true;
        public List<string>? GraduatingGrades { get; set; }
        public bool CopyClasses { get; set; } = true;
        public bool CopyDuties { get; set; } = true;
        public bool CopyYearlyPlans { get; set; } = false;
        public bool CopySchedules { get; set; } = false;
        public bool LockSourceYear { get; set; } = true;
        public bool ActivateTargetYear { get; set; } = true;
        public List<Guid>? ExcludedStudentIds { get; set; }
        public List<Guid>? RepeatingStudentIds { get; set; }
    }

    public class UpdateAlumniRequest
    {
        public string? GraduationYear { get; set; }
        public string? GraduatedClass { get; set; }
        public string? UniversityName { get; set; }
        public string? DepartmentName { get; set; }
        public string? AlumniPhone { get; set; }
        public string? AlumniEmail { get; set; }
        public string? AlumniNotes { get; set; }
        public string? Status { get; set; }
    }

    public class MarkGraduatedRequest
    {
        public List<Guid> StudentIds { get; set; } = new();
        public string? GraduationYear { get; set; }
    }
}
