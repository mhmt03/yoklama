using Microsoft.EntityFrameworkCore;
using OgretmenAjanda.Api.Models;

namespace OgretmenAjanda.Api.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        public DbSet<Institution> Institutions => Set<Institution>();
        public DbSet<School> Schools => Set<School>();
        public DbSet<AcademicYear> AcademicYears => Set<AcademicYear>();
        public DbSet<StudentEnrollment> StudentEnrollments => Set<StudentEnrollment>();
        public DbSet<User> Users => Set<User>();
        public DbSet<Student> Students => Set<Student>();
        public DbSet<Assignment> Assignments => Set<Assignment>();
        public DbSet<AssignmentSubmission> AssignmentSubmissions => Set<AssignmentSubmission>();
        public DbSet<StudentEvaluation> StudentEvaluations => Set<StudentEvaluation>();
        public DbSet<ScheduleItem> ScheduleItems => Set<ScheduleItem>();
        public DbSet<YearlyPlanItem> YearlyPlanItems => Set<YearlyPlanItem>();
        public DbSet<AppMessage> AppMessages => Set<AppMessage>();
        public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
        public DbSet<SchoolClass> SchoolClasses => Set<SchoolClass>();
        public DbSet<SchoolLesson> SchoolLessons => Set<SchoolLesson>();
        public DbSet<TeacherDuty> TeacherDuties => Set<TeacherDuty>();
        public DbSet<DutySubstitution> DutySubstitutions => Set<DutySubstitution>();
        public DbSet<ExamHall> ExamHalls => Set<ExamHall>();
        public DbSet<WrittenExam> WrittenExams => Set<WrittenExam>();
        public DbSet<ExamSeating> ExamSeatings => Set<ExamSeating>();
        public DbSet<OptikForm> OptikFormlar => Set<OptikForm>();
        public DbSet<OptikFormDers> OptikFormDersleri => Set<OptikFormDers>();
        public DbSet<OptikSinav> OptikSinavlar => Set<OptikSinav>();
        public DbSet<OptikSinavDers> OptikSinavDersleri => Set<OptikSinavDers>();
        public DbSet<OptikSoruKazanim> OptikSoruKazanimlari => Set<OptikSoruKazanim>();
        public DbSet<OptikSinavSonuc> OptikSinavSonuclari => Set<OptikSinavSonuc>();
        public DbSet<OptikSinavSonucDers> OptikSinavSonucDersleri => Set<OptikSinavSonucDers>();
        public DbSet<OptikSinavSonucKazanim> OptikSinavSonucKazanimlari => Set<OptikSinavSonucKazanim>();
        public DbSet<ClassAttendanceDefinition> ClassAttendanceDefinitions => Set<ClassAttendanceDefinition>();
        public DbSet<DailyClassAttendance> DailyClassAttendances => Set<DailyClassAttendance>();
        public DbSet<ClassicExamConfigEntity> ClassicExamConfigs => Set<ClassicExamConfigEntity>();
        public DbSet<ClassicExamScoreEntity> ClassicExamScores => Set<ClassicExamScoreEntity>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Kurum Kodu Benzersiz (Unique)
            modelBuilder.Entity<Institution>()
                .HasIndex(i => i.Code)
                .IsUnique();

            // Okul Kodu Benzersiz (Unique)
            modelBuilder.Entity<School>()
                .HasIndex(s => s.Code)
                .IsUnique();

            // Kullanıcı adı Kurum (CustomerId) bazında indeks
            modelBuilder.Entity<User>()
                .HasIndex(u => new { u.CustomerId, u.Username });

            // Öğrenci numarası aynı okul içinde benzersiz
            modelBuilder.Entity<Student>()
                .HasIndex(s => new { s.SchoolId, s.StudentNumber })
                .IsUnique();

            // Ödev teslim kaydı tekil olmalı
            modelBuilder.Entity<AssignmentSubmission>()
                .HasIndex(sub => new { sub.AssignmentId, sub.StudentId })
                .IsUnique();

            // Audit log için index
            modelBuilder.Entity<AuditLog>()
                .HasIndex(a => new { a.SchoolId, a.Timestamp });

            // Sınav salonları okul bazında indeks
            modelBuilder.Entity<ExamHall>()
                .HasIndex(h => new { h.SchoolId, h.RoomName });

            // Sınav oturma kayıtları indeks
            modelBuilder.Entity<ExamSeating>()
                .HasIndex(s => new { s.WrittenExamId, s.StudentNumber });

            modelBuilder.Entity<ExamSeating>()
                .HasIndex(s => new { s.SchoolId, s.WrittenExamId });

            // Optik Modül İlişkiler ve İndeksler
            modelBuilder.Entity<OptikForm>()
                .HasIndex(f => f.SchoolId);

            modelBuilder.Entity<OptikForm>()
                .HasMany(f => f.Dersler)
                .WithOne()
                .HasForeignKey(d => d.OptikFormId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<OptikSinav>()
                .HasIndex(s => new { s.SchoolId, s.UygulamaTarihi });

            modelBuilder.Entity<OptikSinav>()
                .HasMany(s => s.Dersler)
                .WithOne()
                .HasForeignKey(d => d.OptikSinavId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<OptikSoruKazanim>()
                .HasIndex(k => new { k.OptikSinavId, k.DersAdi, k.SoruNo });

            modelBuilder.Entity<OptikSinavSonuc>()
                .HasIndex(r => new { r.OptikSinavId, r.OgrenciNo });

            modelBuilder.Entity<OptikSinavSonuc>()
                .HasIndex(r => new { r.SchoolId, r.OptikSinavId });

            modelBuilder.Entity<OptikSinavSonuc>()
                .HasMany(r => r.DersSonuclari)
                .WithOne()
                .HasForeignKey(d => d.OptikSinavSonucId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<OptikSinavSonucKazanim>()
                .HasIndex(k => new { k.OptikSinavId, k.OgrenciNo });

            modelBuilder.Entity<ClassicExamConfigEntity>()
                .HasIndex(c => new { c.TeacherId, c.ClassName, c.CourseName, c.ExamTitle });

            modelBuilder.Entity<ClassicExamConfigEntity>()
                .HasMany(c => c.Scores)
                .WithOne()
                .HasForeignKey(s => s.ClassicExamConfigId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<ClassicExamScoreEntity>()
                .HasIndex(s => new { s.ClassicExamConfigId, s.StudentNumber });

            // Eğitim Öğretim Yılı & Mezuniyet İndeksleri
            modelBuilder.Entity<AcademicYear>()
                .HasIndex(a => new { a.SchoolId, a.Code })
                .IsUnique();

            modelBuilder.Entity<StudentEnrollment>()
                .HasIndex(e => new { e.SchoolId, e.AcademicYear, e.StudentId })
                .IsUnique();

            modelBuilder.Entity<StudentEnrollment>()
                .HasIndex(e => new { e.SchoolId, e.AcademicYear, e.Grade, e.Section });

            modelBuilder.Entity<Student>()
                .HasIndex(s => new { s.SchoolId, s.Status });

            modelBuilder.Entity<Student>()
                .HasIndex(s => new { s.SchoolId, s.GraduationYear });

            modelBuilder.Entity<SchoolClass>()
                .HasIndex(c => new { c.SchoolId, c.AcademicYear });

            modelBuilder.Entity<ScheduleItem>()
                .HasIndex(s => new { s.SchoolId, s.AcademicYear });

            modelBuilder.Entity<TeacherDuty>()
                .HasIndex(d => new { d.SchoolId, d.AcademicYear });

            modelBuilder.Entity<OptikSinav>()
                .HasIndex(o => new { o.SchoolId, o.AcademicYear });
        }

        public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            var addedWithAcademicYear = ChangeTracker.Entries()
                .Where(e => e.State == EntityState.Added && e.Metadata.FindProperty("AcademicYear") != null)
                .ToList();

            if (addedWithAcademicYear.Count > 0)
            {
                var schoolYearCache = new Dictionary<Guid, string>();
                foreach (var entry in addedWithAcademicYear)
                {
                    var currentVal = entry.Property("AcademicYear").CurrentValue as string;
                    if (!string.IsNullOrWhiteSpace(currentVal)) continue;

                    string resolvedYear = "2026-2027";
                    var schoolProp = entry.Metadata.FindProperty("SchoolId");
                    if (schoolProp != null && entry.Property("SchoolId").CurrentValue is Guid sid && sid != Guid.Empty)
                    {
                        if (!schoolYearCache.TryGetValue(sid, out var cached))
                        {
                            cached = await Schools.AsNoTracking()
                                .Where(s => s.Id == sid)
                                .Select(s => s.ActiveAcademicYear)
                                .FirstOrDefaultAsync(cancellationToken) ?? "2026-2027";
                            schoolYearCache[sid] = string.IsNullOrWhiteSpace(cached) ? "2026-2027" : cached;
                        }
                        resolvedYear = schoolYearCache[sid];
                    }

                    entry.Property("AcademicYear").CurrentValue = resolvedYear;
                }
            }

            return await base.SaveChangesAsync(cancellationToken);
        }
    }
}
