using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using OgretmenAjanda.Api.Models;

namespace OgretmenAjanda.Api.Data
{
    public static class DbInitializer
    {
        public static async Task InitializeAsync(AppDbContext context)
        {
            // Tabloları oluştur (varsa korur)
            await context.Database.EnsureCreatedAsync();

            // SQLite için yeni sütunları ve tabloları güvenle ekle
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"CustomerId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"RelationId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"CustomerId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"RelationId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"GeminiModel\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"DailyAiRequests\" INTEGER DEFAULT 0;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"DailyAiTokens\" INTEGER DEFAULT 0;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"DailyLessonHours\" INTEGER DEFAULT 8;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"LastAiUsageDate\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"LastAiRequestTime\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"LastTokensUsed\" INTEGER DEFAULT 0;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"RelationId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"ReceiverName\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"TargetDescription\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AuditLogs\" ADD COLUMN \"UserName\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AuditLogs\" ADD COLUMN \"UserFullName\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AuditLogs\" ADD COLUMN \"Description\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"Branch\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"CounselorClass\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"PermissionsJson\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"AssignedLessonsJson\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"AssignedClassesJson\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Users\" ADD COLUMN \"AssignedSchoolIdsJson\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"ScheduleItems\" ADD COLUMN \"LessonCode\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Institutions\" ADD COLUMN \"AdminPassword\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"ParentUsername\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"ParentPasswordHash\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"ParentCustomPassword\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"StudentCustomPassword\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"MessagesClearedAt\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"LogoPath\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"StudentEvaluations\" ADD COLUMN \"TargetAudience\" TEXT DEFAULT 'BOTH';"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"StudentEvaluations\" ADD COLUMN \"IsSharedWithStudent\" INTEGER DEFAULT 1;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"TargetAudience\" TEXT DEFAULT 'ALL';"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"ReplyToMessageId\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"ReplyToContent\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"AppMessages\" ADD COLUMN \"Subject\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"WrittenExams\" ADD COLUMN \"IsPublishedToStudents\" INTEGER NOT NULL DEFAULT 1;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Schools\" ADD COLUMN \"ActiveAcademicYear\" TEXT DEFAULT '2026-2027';"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"Status\" TEXT DEFAULT 'ACTIVE';"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"GraduationYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"GraduatedClass\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"UniversityName\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"DepartmentName\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"AlumniPhone\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"AlumniEmail\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Students\" ADD COLUMN \"AlumniNotes\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"Assignments\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"StudentEvaluations\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"ScheduleItems\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"YearlyPlanItems\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"TeacherDuties\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"DutySubstitutions\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"DutySubstitutions\" ADD COLUMN \"AssignmentType\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"OptikSinavlar\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("ALTER TABLE \"ClassicExamConfigs\" ADD COLUMN \"AcademicYear\" TEXT;"); } catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""AcademicYears"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""Code"" TEXT NOT NULL,
                        ""Name"" TEXT NOT NULL,
                        ""IsActive"" INTEGER NOT NULL DEFAULT 0,
                        ""IsLocked"" INTEGER NOT NULL DEFAULT 0,
                        ""StartDate"" TEXT,
                        ""EndDate"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
                await context.Database.ExecuteSqlRawAsync("CREATE UNIQUE INDEX IF NOT EXISTS \"IX_AcademicYears_School_Code\" ON \"AcademicYears\" (\"SchoolId\", \"Code\");");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""StudentEnrollments"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""StudentId"" TEXT NOT NULL,
                        ""AcademicYear"" TEXT NOT NULL,
                        ""Grade"" TEXT NOT NULL,
                        ""Section"" TEXT NOT NULL,
                        ""StudentNumber"" TEXT NOT NULL,
                        ""Status"" TEXT NOT NULL DEFAULT 'ACTIVE',
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
                await context.Database.ExecuteSqlRawAsync("CREATE UNIQUE INDEX IF NOT EXISTS \"IX_StudentEnrollments_School_Year_Student\" ON \"StudentEnrollments\" (\"SchoolId\", \"AcademicYear\", \"StudentId\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_StudentEnrollments_School_Year_Class\" ON \"StudentEnrollments\" (\"SchoolId\", \"AcademicYear\", \"Grade\", \"Section\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_Students_School_Status\" ON \"Students\" (\"SchoolId\", \"Status\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_Students_School_GradYear\" ON \"Students\" (\"SchoolId\", \"GraduationYear\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_SchoolClasses_School_Year\" ON \"SchoolClasses\" (\"SchoolId\", \"AcademicYear\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_ScheduleItems_School_Year\" ON \"ScheduleItems\" (\"SchoolId\", \"AcademicYear\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_TeacherDuties_School_Year\" ON \"TeacherDuties\" (\"SchoolId\", \"AcademicYear\");");
                await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_OptikSinavlar_School_Year\" ON \"OptikSinavlar\" (\"SchoolId\", \"AcademicYear\");");
            }
            catch { }
            try { await context.Database.ExecuteSqlRawAsync("UPDATE \"AppMessages\" SET \"TargetAudience\" = 'STAFF' WHERE \"TargetRole\" IN ('STAFF', 'ADMIN', 'SCHOOL_ADMIN') AND (\"TargetAudience\" = 'ALL' OR \"TargetAudience\" IS NULL);"); } catch { }
            try { await context.Database.ExecuteSqlRawAsync("UPDATE \"AppMessages\" SET \"TargetAudience\" = 'TEACHER' WHERE \"TargetRole\" IN ('TEACHER', 'TEACHERS', 'SPECIFIC_TEACHER') AND (\"TargetAudience\" = 'ALL' OR \"TargetAudience\" IS NULL);"); } catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""TeacherDuties"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""TeacherName"" TEXT NOT NULL,
                        ""DutyPlace"" TEXT NOT NULL,
                        ""DayOfWeek"" TEXT,
                        ""Date"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            // Günlük nöbetçi ders görevlendirmeleri (gelmeyen öğretmen -> nöbetçi öğretmen)
            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""DutySubstitutions"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""Date"" TEXT NOT NULL,
                        ""DayOfWeek"" INTEGER NOT NULL DEFAULT 1,
                        ""LessonHour"" INTEGER NOT NULL DEFAULT 1,
                        ""ClassName"" TEXT,
                        ""LessonName"" TEXT,
                        ""AbsentTeacherName"" TEXT NOT NULL,
                        ""AbsenceReason"" TEXT,
                        ""SubstituteTeacherName"" TEXT NOT NULL,
                        ""DutyPlace"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL,
                        ""UpdatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }
            try { await context.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS \"IX_DutySubstitutions_School_Date\" ON \"DutySubstitutions\" (\"SchoolId\", \"Date\");"); } catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""ExamHalls"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""RoomName"" TEXT NOT NULL,
                        ""Capacity"" INTEGER NOT NULL DEFAULT 30,
                        ""Tag"" TEXT NOT NULL DEFAULT 'İkili Oturum',
                        ""OrderIndex"" INTEGER NOT NULL DEFAULT 0,
                        ""IsActive"" INTEGER NOT NULL DEFAULT 1,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""WrittenExams"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""Name"" TEXT NOT NULL,
                        ""ExamDate"" TEXT NOT NULL,
                        ""LessonHour"" INTEGER NOT NULL DEFAULT 3,
                        ""StartTime"" TEXT,
                        ""AcademicYear"" TEXT,
                        ""Term"" TEXT,
                        ""IsActive"" INTEGER NOT NULL DEFAULT 1,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""ExamSeatings"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""WrittenExamId"" TEXT NOT NULL,
                        ""SchoolId"" TEXT NOT NULL,
                        ""StudentId"" TEXT,
                        ""StudentNumber"" TEXT NOT NULL,
                        ""FullName"" TEXT NOT NULL,
                        ""Grade"" TEXT NOT NULL,
                        ""Section"" TEXT NOT NULL,
                        ""LessonName"" TEXT NOT NULL,
                        ""RoomName"" TEXT NOT NULL,
                        ""SeatNumber"" INTEGER NOT NULL,
                        ""ProctorTeacherName"" TEXT,
                        ""ProctorTeacherId"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""SchoolClasses"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""Grade"" TEXT NOT NULL,
                        ""Section"" TEXT NOT NULL,
                        ""AcademicYear"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""SchoolLessons"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""Name"" TEXT NOT NULL,
                        ""ShortCode"" TEXT,
                        ""Grade"" TEXT,
                        ""WeeklyHours"" INTEGER NOT NULL DEFAULT 2,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""Institutions"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""Code"" TEXT NOT NULL,
                        ""Name"" TEXT NOT NULL,
                        ""MaxSchoolCount"" INTEGER NOT NULL DEFAULT 2,
                        ""ContactName"" TEXT,
                        ""ContactPhone"" TEXT,
                        ""ContactEmail"" TEXT,
                        ""AdminUserId"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL,
                        ""LicenseExpiresAt"" TEXT,
                        ""IsActive"" INTEGER NOT NULL DEFAULT 1
                    );
                ");
            }
            catch { }

            // FAZ 10: Optik Okuma ve Sınav Değerlendirme Tabloları
            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikFormlar"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""FormAdi"" TEXT NOT NULL,
                        ""NumaraBaslangic"" INTEGER NOT NULL DEFAULT 0,
                        ""NumaraUzunluk"" INTEGER NOT NULL DEFAULT 5,
                        ""AdSoyadBaslangic"" INTEGER NOT NULL DEFAULT 5,
                        ""AdSoyadUzunluk"" INTEGER NOT NULL DEFAULT 20,
                        ""SinifBaslangic"" INTEGER NOT NULL DEFAULT 25,
                        ""SinifUzunluk"" INTEGER NOT NULL DEFAULT 4,
                        ""KitapcikTuruBaslangic"" INTEGER,
                        ""KitapcikTuruUzunluk"" INTEGER,
                        ""FmtRawContent"" TEXT,
                        ""SampleLine"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikFormDersleri"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""OptikFormId"" TEXT NOT NULL,
                        ""DersAdi"" TEXT NOT NULL,
                        ""DersGrubu"" TEXT,
                        ""BaslangicSutun"" INTEGER NOT NULL DEFAULT 0,
                        ""KarakterSayisi"" INTEGER NOT NULL DEFAULT 20,
                        ""SiraNo"" INTEGER NOT NULL DEFAULT 1
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSinavlar"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""SinavAdi"" TEXT NOT NULL,
                        ""SinavTuru"" TEXT NOT NULL DEFAULT 'SERBEST',
                        ""BagliTytSinavId"" TEXT,
                        ""VarsayilanTytPuani"" REAL NOT NULL DEFAULT 150.0,
                        ""UygulamaTarihi"" TEXT NOT NULL,
                        ""YanlisDogruyuGotururSayisi"" REAL NOT NULL DEFAULT 4.0,
                        ""HedefSiniflar"" TEXT,
                        ""HedefOgrenciler"" TEXT,
                        ""KitapcikTurleri"" TEXT,
                        ""OptikFormId"" TEXT,
                        ""TabanPuan"" REAL NOT NULL DEFAULT 100.0,
                        ""ToplamPuan"" REAL NOT NULL DEFAULT 500.0,
                        ""IsPublishedToStudents"" INTEGER NOT NULL DEFAULT 0,
                        ""ShowRankingToStudents"" INTEGER NOT NULL DEFAULT 0,
                        ""IsVisibleToTeachers"" INTEGER NOT NULL DEFAULT 1,
                        ""IsVisibleToTeachersClassOnly"" INTEGER NOT NULL DEFAULT 0,
                        ""HasKazanimAnalysis"" INTEGER NOT NULL DEFAULT 0,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikFormlar"" ADD COLUMN ""AdSoyadAyriMi"" INTEGER NOT NULL DEFAULT 0;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikFormlar"" ADD COLUMN ""SoyadBaslangic"" INTEGER;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikFormlar"" ADD COLUMN ""SoyadUzunluk"" INTEGER;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavlar"" ADD COLUMN ""SinavTuru"" TEXT NOT NULL DEFAULT 'SERBEST';");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavlar"" ADD COLUMN ""BagliTytSinavId"" TEXT;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavlar"" ADD COLUMN ""VarsayilanTytPuani"" REAL NOT NULL DEFAULT 150.0;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavlar"" ADD COLUMN ""IsVisibleToTeachersClassOnly"" INTEGER NOT NULL DEFAULT 0;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikFormDersleri"" ADD COLUMN ""DersGrubu"" TEXT;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavDersleri"" ADD COLUMN ""DersGrubu"" TEXT;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"ALTER TABLE ""OptikSinavSonucDersleri"" ADD COLUMN ""DersGrubu"" TEXT;");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSinavDersleri"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""OptikSinavId"" TEXT NOT NULL,
                        ""DersAdi"" TEXT NOT NULL,
                        ""DersGrubu"" TEXT,
                        ""SoruSayisi"" INTEGER NOT NULL DEFAULT 20,
                        ""Katsayi"" REAL NOT NULL DEFAULT 1.0,
                        ""SiraNo"" INTEGER NOT NULL DEFAULT 1,
                        ""CevapAnahtariA"" TEXT NOT NULL,
                        ""CevapAnahtariB"" TEXT,
                        ""CevapAnahtariC"" TEXT,
                        ""CevapAnahtariD"" TEXT
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSoruKazanimlari"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""OptikSinavId"" TEXT NOT NULL,
                        ""DersAdi"" TEXT NOT NULL,
                        ""SoruNo"" INTEGER NOT NULL,
                        ""BSoruNo"" INTEGER,
                        ""CSoruNo"" INTEGER,
                        ""DSoruNo"" INTEGER,
                        ""KonuAdi"" TEXT NOT NULL,
                        ""KazanimKodu"" TEXT,
                        ""KazanimAciklamasi"" TEXT
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSinavSonuclari"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""OptikSinavId"" TEXT NOT NULL,
                        ""StudentId"" TEXT,
                        ""OgrenciNo"" TEXT NOT NULL,
                        ""AdSoyad"" TEXT NOT NULL,
                        ""Sinif"" TEXT NOT NULL,
                        ""KitapcikTuru"" TEXT NOT NULL DEFAULT 'A',
                        ""ToplamDogru"" INTEGER NOT NULL DEFAULT 0,
                        ""ToplamYanlis"" INTEGER NOT NULL DEFAULT 0,
                        ""ToplamBos"" INTEGER NOT NULL DEFAULT 0,
                        ""ToplamNet"" REAL NOT NULL DEFAULT 0,
                        ""Puan"" REAL NOT NULL DEFAULT 0,
                        ""OkulSirasi"" INTEGER NOT NULL DEFAULT 0,
                        ""SinifSirasi"" INTEGER NOT NULL DEFAULT 0,
                        ""ToplamKatilimci"" INTEGER NOT NULL DEFAULT 0,
                        ""SinifKatilimci"" INTEGER NOT NULL DEFAULT 0,
                        ""OrijinalSatir"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSinavSonucDersleri"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""OptikSinavSonucId"" TEXT NOT NULL,
                        ""DersAdi"" TEXT NOT NULL,
                        ""DersGrubu"" TEXT,
                        ""DogruSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""YanlisSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""BosSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""Net"" REAL NOT NULL DEFAULT 0,
                        ""OgrenciCevaplari"" TEXT NOT NULL,
                        ""CevapAnahtari"" TEXT
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""OptikSinavSonucKazanimlari"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""OptikSinavId"" TEXT NOT NULL,
                        ""OptikSinavSonucId"" TEXT NOT NULL,
                        ""StudentId"" TEXT,
                        ""OgrenciNo"" TEXT NOT NULL,
                        ""Sinif"" TEXT NOT NULL,
                        ""DersAdi"" TEXT NOT NULL,
                        ""KonuAdi"" TEXT NOT NULL,
                        ""KazanimKodu"" TEXT,
                        ""KazanimAciklamasi"" TEXT,
                        ""ToplamSoru"" INTEGER NOT NULL DEFAULT 0,
                        ""DogruSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""YanlisSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""BosSayisi"" INTEGER NOT NULL DEFAULT 0,
                        ""BasariYuzdesi"" REAL NOT NULL DEFAULT 0
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""ClassAttendanceDefinitions"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""ClassName"" TEXT NOT NULL,
                        ""TotalLessonsPerDay"" INTEGER NOT NULL DEFAULT 8,
                        ""IsActive"" INTEGER NOT NULL DEFAULT 1,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""DailyClassAttendances"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""ClassName"" TEXT NOT NULL,
                        ""Date"" TEXT NOT NULL,
                        ""LessonHour"" INTEGER NOT NULL DEFAULT 1,
                        ""TeacherId"" TEXT,
                        ""TeacherName"" TEXT,
                        ""LessonName"" TEXT,
                        ""AbsentStudentNumbersJson"" TEXT NOT NULL DEFAULT '[]',
                        ""Notes"" TEXT,
                        ""CreatedAt"" TEXT NOT NULL
                    );
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""ClassicExamConfigs"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""SchoolId"" TEXT NOT NULL,
                        ""SchoolCode"" TEXT,
                        ""TeacherId"" TEXT NOT NULL,
                        ""TeacherName"" TEXT,
                        ""ClassName"" TEXT NOT NULL,
                        ""CourseName"" TEXT NOT NULL,
                        ""ExamTitle"" TEXT NOT NULL,
                        ""Term"" INTEGER NOT NULL DEFAULT 1,
                        ""ExamType"" TEXT NOT NULL DEFAULT 'exam1',
                        ""QuestionCount"" INTEGER NOT NULL DEFAULT 10,
                        ""QuestionMaxScoresJson"" TEXT NOT NULL DEFAULT '[]',
                        ""IsSharedWithStudent"" INTEGER NOT NULL DEFAULT 0,
                        ""IsSharedWithParent"" INTEGER NOT NULL DEFAULT 0,
                        ""UpdatedAt"" TEXT NOT NULL
                    );
                ");
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE INDEX IF NOT EXISTS ""IX_ClassicExamConfigs_Teacher"" ON ""ClassicExamConfigs"" (""TeacherId"", ""ClassName"", ""CourseName"", ""ExamTitle"");
                ");
            }
            catch { }

            try
            {
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS ""ClassicExamScores"" (
                        ""Id"" TEXT NOT NULL PRIMARY KEY,
                        ""ClassicExamConfigId"" TEXT NOT NULL,
                        ""StudentNumber"" TEXT NOT NULL,
                        ""StudentName"" TEXT,
                        ""ScoresJson"" TEXT NOT NULL DEFAULT '{{}}',
                        ""TotalScore"" REAL NOT NULL DEFAULT 0,
                        ""IsAbsent"" INTEGER NOT NULL DEFAULT 0,
                        ""UpdatedAt"" TEXT NOT NULL,
                        FOREIGN KEY (""ClassicExamConfigId"") REFERENCES ""ClassicExamConfigs"" (""Id"") ON DELETE CASCADE
                    );
                ");
                await context.Database.ExecuteSqlRawAsync(@"
                    CREATE INDEX IF NOT EXISTS ""IX_ClassicExamScores_ConfigStudent"" ON ""ClassicExamScores"" (""ClassicExamConfigId"", ""StudentNumber"");
                ");
            }
            catch { }

            // 1. Süper Admin: mehmetsuper / 1234 (veya mehmet / 123456)
            var superAdmin = await context.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == "mehmetsuper");
            if (superAdmin == null)
            {
                var newSuperAdmin = new User
                {
                    Id = Guid.NewGuid(),
                    Username = "mehmetsuper",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("1234"),
                    FullName = "Süper Yönetici (Mehmet)",
                    Role = UserRoles.SuperAdmin,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    LicenseExpiresAt = DateTime.UtcNow.AddYears(50)
                };
                await context.Users.AddAsync(newSuperAdmin);
            }

            // 1.1. Varsayılan Kurum (Müşteri): mg-eğitim kurumu (mg-egitim)
            var defaultInst = await context.Institutions.FirstOrDefaultAsync(i => i.Code.ToLower() == "mg-egitim" || i.Code.ToLower() == "zafer-egitim" || i.Code == "MST-10001");
            if (defaultInst == null)
            {
                defaultInst = new Institution
                {
                    Id = Guid.NewGuid(),
                    Code = "mg-egitim",
                    Name = "mg-eğitim kurumu",
                    MaxSchoolCount = 5, // Lisanslanan okul hakkı
                    ContactName = "Mehmet Yönetici",
                    ContactPhone = "0555 123 4567",
                    ContactEmail = "info@mgegitim.k12.tr",
                    CreatedAt = DateTime.UtcNow,
                    LicenseExpiresAt = DateTime.UtcNow.AddYears(1),
                    IsActive = true
                };
                await context.Institutions.AddAsync(defaultInst);
            }
            else
            {
                defaultInst.Code = "mg-egitim";
                defaultInst.Name = "mg-eğitim kurumu";
            }

            // 2. Okul Admini (Müşteri): mehmetadmin / 1234 (1 Yıllık Deneme Lisansı)
            var schoolAdmin = await context.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == "mehmetadmin");
            if (schoolAdmin == null)
            {
                schoolAdmin = new User
                {
                    Id = Guid.NewGuid(),
                    Username = "mehmetadmin",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("1234"),
                    FullName = "Mehmet (Okul Müdürü & Müşteri)",
                    Role = UserRoles.SchoolAdmin,
                    CustomerId = "mg-egitim",
                    RelationId = "ILK-10001",
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    LicenseExpiresAt = DateTime.UtcNow.AddYears(1) // Deneme sürecinde 1 yıllık süre
                };
                await context.Users.AddAsync(schoolAdmin);
                defaultInst.AdminUserId = schoolAdmin.Id;
            }
            else
            {
                schoolAdmin.CustomerId = "mg-egitim";
                if (string.IsNullOrEmpty(schoolAdmin.RelationId)) schoolAdmin.RelationId = "ILK-10001";
                if (!schoolAdmin.LicenseExpiresAt.HasValue) schoolAdmin.LicenseExpiresAt = DateTime.UtcNow.AddYears(1);
                defaultInst.AdminUserId = schoolAdmin.Id;
            }

            // 3. Varsayılan Deneme Okulu 1: Atatürk Anadolu Lisesi (OKL-10001)
            var testSchool = await context.Schools.FirstOrDefaultAsync(s => s.Code == "OKL-10001");
            if (testSchool == null)
            {
                testSchool = new School
                {
                    Id = Guid.NewGuid(),
                    Name = "Atatürk Anadolu Lisesi",
                    Code = "OKL-10001",
                    AdminUserId = schoolAdmin.Id,
                    CustomerId = "mg-egitim",
                    RelationId = "ILK-10001",
                    Address = "Merkez Mah. Okul Cad. No:1",
                    Phone = "0212 555 0101",
                    CreatedAt = DateTime.UtcNow,
                    LicenseExpiresAt = DateTime.UtcNow.AddYears(1),
                    IsActive = true
                };
                await context.Schools.AddAsync(testSchool);
            }
            else
            {
                testSchool.CustomerId = "mg-egitim";
                if (string.IsNullOrEmpty(testSchool.RelationId)) testSchool.RelationId = "ILK-10001";
                testSchool.AdminUserId = schoolAdmin.Id;
            }

            // 3.1. Kullanıcının sildiği Cumhuriyet Fen Lisesi (OKL-10002) varsa kalıcı olarak temizle
            var testSchool2 = await context.Schools.FirstOrDefaultAsync(s => s.Code == "OKL-10002" || s.Name == "Cumhuriyet Fen Lisesi");
            if (testSchool2 != null)
            {
                context.Schools.Remove(testSchool2);
                // Mevcut okullar için varsayılan aktif eğitim-öğretim yılı ve dönemsel kayıt (backfill)
            try
            {
                var schools = await context.Schools.ToListAsync();
                foreach (var sch in schools)
                {
                    if (string.IsNullOrWhiteSpace(sch.ActiveAcademicYear))
                    {
                        sch.ActiveAcademicYear = "2026-2027";
                    }
                    var yearCode = sch.ActiveAcademicYear.Trim();
                    var existsYear = await context.AcademicYears.AnyAsync(a => a.SchoolId == sch.Id && a.Code == yearCode);
                    if (!existsYear)
                    {
                        context.AcademicYears.Add(new AcademicYear
                        {
                            SchoolId = sch.Id,
                            Code = yearCode,
                            Name = $"{yearCode} Eğitim Öğretim Yılı",
                            IsActive = true,
                            IsLocked = false
                        });
                    }
                }
                await context.SaveChangesAsync();

                // Mevcut verilerde AcademicYear null olanları okulun aktif yılına bağla
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"Status\" = 'ACTIVE' WHERE \"Status\" IS NULL OR \"Status\" = '';");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Students\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"SchoolClasses\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"SchoolClasses\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ScheduleItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ScheduleItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"TeacherDuties\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"TeacherDuties\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"DutySubstitutions\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"DutySubstitutions\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Assignments\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Assignments\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"StudentEvaluations\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"StudentEvaluations\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"YearlyPlanItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"YearlyPlanItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"WrittenExams\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"WrittenExams\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"OptikSinavlar\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"OptikSinavlar\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ClassicExamConfigs\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ClassicExamConfigs\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");

                // Aktif öğrencilerin mevcut dönem enrollment kayıtları yoksa oluştur
                await context.Database.ExecuteSqlRawAsync(@"
                    INSERT OR IGNORE INTO ""StudentEnrollments"" (""Id"", ""SchoolId"", ""StudentId"", ""AcademicYear"", ""Grade"", ""Section"", ""StudentNumber"", ""Status"", ""CreatedAt"")
                    SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
                           s.""SchoolId"",
                           s.""Id"",
                           COALESCE(s.""AcademicYear"", '2026-2027'),
                           s.""Grade"",
                           s.""Section"",
                           s.""StudentNumber"",
                           COALESCE(s.""Status"", 'ACTIVE'),
                           CURRENT_TIMESTAMP
                    FROM ""Students"" s
                    WHERE NOT EXISTS (
                        SELECT 1 FROM ""StudentEnrollments"" e
                        WHERE e.""SchoolId"" = s.""SchoolId""
                          AND e.""StudentId"" = s.""Id""
                          AND e.""AcademicYear"" = COALESCE(s.""AcademicYear"", '2026-2027')
                    );
                ");
            }
            catch { }

            await context.SaveChangesAsync();
            }

            // 4. Öğretmen: mehmetogretmen / 1234 (Fizik Öğretmeni) - Okul ve İlişki ID ile bağlı
            var teacher = await context.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == "mehmetogretmen");
            if (teacher == null)
            {
                teacher = new User
                {
                    Id = Guid.NewGuid(),
                    Username = "mehmetogretmen",
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword("1234"),
                    FullName = "Mehmet Öğretmen (Fizik)",
                    Role = UserRoles.Teacher,
                    SchoolId = testSchool.Id,
                    CustomerId = "mg-egitim",
                    RelationId = "ILK-10001",
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    LicenseExpiresAt = DateTime.UtcNow.AddYears(1)
                };
                await context.Users.AddAsync(teacher);
            }
            else
            {
                teacher.CustomerId = "mg-egitim";
                if (string.IsNullOrEmpty(teacher.RelationId)) teacher.RelationId = "ILK-10001";
                teacher.SchoolId = testSchool.Id;
            }

            // Okul bağı boşta kalan öğretmenleri kurumun ilk okuluna bağla
            var unassignedTeachers = await context.Users
                .Where(u => !u.SchoolId.HasValue && (u.Role == UserRoles.Teacher || u.Role == UserRoles.Staff))
                .ToListAsync();

            if (unassignedTeachers.Count > 0 && testSchool != null)
            {
                foreach (var t in unassignedTeachers)
                {
                    t.SchoolId = testSchool.Id;
                    if (string.IsNullOrEmpty(t.CustomerId)) t.CustomerId = testSchool.CustomerId ?? "mg-egitim";
                    if (string.IsNullOrEmpty(t.RelationId)) t.RelationId = testSchool.RelationId ?? "ILK-10001";
                }
                // Mevcut okullar için varsayılan aktif eğitim-öğretim yılı ve dönemsel kayıt (backfill)
            try
            {
                var schools = await context.Schools.ToListAsync();
                foreach (var sch in schools)
                {
                    if (string.IsNullOrWhiteSpace(sch.ActiveAcademicYear))
                    {
                        sch.ActiveAcademicYear = "2026-2027";
                    }
                    var yearCode = sch.ActiveAcademicYear.Trim();
                    var existsYear = await context.AcademicYears.AnyAsync(a => a.SchoolId == sch.Id && a.Code == yearCode);
                    if (!existsYear)
                    {
                        context.AcademicYears.Add(new AcademicYear
                        {
                            SchoolId = sch.Id,
                            Code = yearCode,
                            Name = $"{yearCode} Eğitim Öğretim Yılı",
                            IsActive = true,
                            IsLocked = false
                        });
                    }
                }
                await context.SaveChangesAsync();

                // Mevcut verilerde AcademicYear null olanları okulun aktif yılına bağla
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"Status\" = 'ACTIVE' WHERE \"Status\" IS NULL OR \"Status\" = '';");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Students\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"SchoolClasses\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"SchoolClasses\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ScheduleItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ScheduleItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"TeacherDuties\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"TeacherDuties\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"DutySubstitutions\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"DutySubstitutions\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Assignments\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Assignments\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"StudentEvaluations\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"StudentEvaluations\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"YearlyPlanItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"YearlyPlanItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"WrittenExams\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"WrittenExams\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"OptikSinavlar\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"OptikSinavlar\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ClassicExamConfigs\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ClassicExamConfigs\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");

                // Aktif öğrencilerin mevcut dönem enrollment kayıtları yoksa oluştur
                await context.Database.ExecuteSqlRawAsync(@"
                    INSERT OR IGNORE INTO ""StudentEnrollments"" (""Id"", ""SchoolId"", ""StudentId"", ""AcademicYear"", ""Grade"", ""Section"", ""StudentNumber"", ""Status"", ""CreatedAt"")
                    SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
                           s.""SchoolId"",
                           s.""Id"",
                           COALESCE(s.""AcademicYear"", '2026-2027'),
                           s.""Grade"",
                           s.""Section"",
                           s.""StudentNumber"",
                           COALESCE(s.""Status"", 'ACTIVE'),
                           CURRENT_TIMESTAMP
                    FROM ""Students"" s
                    WHERE NOT EXISTS (
                        SELECT 1 FROM ""StudentEnrollments"" e
                        WHERE e.""SchoolId"" = s.""SchoolId""
                          AND e.""StudentId"" = s.""Id""
                          AND e.""AcademicYear"" = COALESCE(s.""AcademicYear"", '2026-2027')
                    );
                ");
            }
            catch { }

            await context.SaveChangesAsync();
            }

            // 5. Varsayılan Sınıf & Şubeler (9-A, 9-B, 10-A, 11-A, 12-A)
            var hasClasses = await context.SchoolClasses.AnyAsync(c => c.SchoolId == testSchool.Id);
            if (!hasClasses)
            {
                var defaultClasses = new[]
                {
                    new SchoolClass { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Grade = "9", Section = "A", AcademicYear = "2026-2027" },
                    new SchoolClass { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Grade = "9", Section = "B", AcademicYear = "2026-2027" },
                    new SchoolClass { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Grade = "10", Section = "A", AcademicYear = "2026-2027" },
                    new SchoolClass { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Grade = "11", Section = "A", AcademicYear = "2026-2027" },
                    new SchoolClass { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Grade = "12", Section = "A", AcademicYear = "2026-2027" },
                };
                await context.SchoolClasses.AddRangeAsync(defaultClasses);
            }

            // 6. Varsayılan Dersler
            var hasLessons = await context.SchoolLessons.AnyAsync(l => l.SchoolId == testSchool.Id);
            if (!hasLessons)
            {
                var defaultLessons = new[]
                {
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Fizik", ShortCode = "FZK", Grade = "Tüm Kademeler", WeeklyHours = 2 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Kimya", ShortCode = "KMY", Grade = "Tüm Kademeler", WeeklyHours = 2 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Biyoloji", ShortCode = "BYL", Grade = "Tüm Kademeler", WeeklyHours = 2 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Matematik", ShortCode = "MAT", Grade = "Tüm Kademeler", WeeklyHours = 6 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Türk Dili ve Edebiyatı", ShortCode = "EDB", Grade = "Tüm Kademeler", WeeklyHours = 5 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "Tarih", ShortCode = "TRH", Grade = "Tüm Kademeler", WeeklyHours = 2 },
                    new SchoolLesson { Id = Guid.NewGuid(), SchoolId = testSchool.Id, Name = "İngilizce", ShortCode = "İNG", Grade = "Tüm Kademeler", WeeklyHours = 4 }
                };
                await context.SchoolLessons.AddRangeAsync(defaultLessons);
            }

            // 7. Örnek Öğrenciler
            var hasStudents = await context.Students.AnyAsync(s => s.SchoolId == testSchool.Id);
            if (!hasStudents)
            {
                var defaultStudents = new[]
                {
                    new Student
                    {
                        Id = Guid.NewGuid(),
                        SchoolId = testSchool.Id,
                        RelationId = "ILK-10001",
                        StudentNumber = "101",
                        FullName = "Ali Yılmaz",
                        Grade = "9",
                        Section = "A",
                        ParentName = "Kemal Yılmaz",
                        ParentPhone = "05551112233",
                        StudentPhone = "05552223344"
                    },
                    new Student
                    {
                        Id = Guid.NewGuid(),
                        SchoolId = testSchool.Id,
                        RelationId = "ILK-10001",
                        StudentNumber = "102",
                        FullName = "Ayşe Demir",
                        Grade = "9",
                        Section = "A",
                        ParentName = "Fatma Demir",
                        ParentPhone = "05553334455",
                        StudentPhone = "05554445566"
                    },
                    new Student
                    {
                        Id = Guid.NewGuid(),
                        SchoolId = testSchool.Id,
                        RelationId = "ILK-10001",
                        StudentNumber = "201",
                        FullName = "Can Yıldız",
                        Grade = "10",
                        Section = "A",
                        ParentName = "Mustafa Yıldız",
                        ParentPhone = "05555556677",
                        StudentPhone = "05556667788"
                    }
                };
                await context.Students.AddRangeAsync(defaultStudents);
            }

            // 7. Öğretmen kullanıcı adlarındaki son sayıları güvenle temizle
            try
            {
                var allUsers = await context.Users.ToListAsync();
                var allUsernames = new HashSet<string>(
                    allUsers.Where(u => !string.IsNullOrEmpty(u.Username)).Select(u => u.Username.Trim().ToLowerInvariant()),
                    StringComparer.OrdinalIgnoreCase
                );

                bool anyModified = false;
                foreach (var u in allUsers)
                {
                    if (u.Role != UserRoles.Teacher && u.Role != UserRoles.Staff) continue;
                    if (string.IsNullOrWhiteSpace(u.Username)) continue;

                    var trimmed = u.Username.Trim();
                    // Sadece sonu 1 veya daha fazla rakamla bitenleri hedefle (ör: ali.kaya1 -> ali.kaya)
                    var cleaned = System.Text.RegularExpressions.Regex.Replace(trimmed, @"\d+$", "");

                    // Eğer sayı yoksa veya temizlendiğinde boş kalıyorsa geç
                    if (string.Equals(trimmed, cleaned, StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(cleaned))
                    {
                        continue;
                    }

                    // Eğer temizlenmiş kullanıcı adı başka bir kullanıcı tarafından KULLANILMIYORSA güncelle
                    if (!allUsernames.Contains(cleaned.ToLowerInvariant()))
                    {
                        allUsernames.Remove(trimmed.ToLowerInvariant());
                        allUsernames.Add(cleaned.ToLowerInvariant());
                        u.Username = cleaned;
                        anyModified = true;
                    }
                    else
                    {
                        // Temizlenen ad zaten sistemde var. Bu hesap mükerrer ve ilişkisiz bir hayalet hesapsa güvenle sil:
                        var hasSchedules = await context.ScheduleItems.AnyAsync(s => s.TeacherId == u.Id);
                        if (!hasSchedules)
                        {
                            context.Users.Remove(u);
                            anyModified = true;
                        }
                    }
                }

                if (anyModified)
                {
                    // Mevcut okullar için varsayılan aktif eğitim-öğretim yılı ve dönemsel kayıt (backfill)
            try
            {
                var schools = await context.Schools.ToListAsync();
                foreach (var sch in schools)
                {
                    if (string.IsNullOrWhiteSpace(sch.ActiveAcademicYear))
                    {
                        sch.ActiveAcademicYear = "2026-2027";
                    }
                    var yearCode = sch.ActiveAcademicYear.Trim();
                    var existsYear = await context.AcademicYears.AnyAsync(a => a.SchoolId == sch.Id && a.Code == yearCode);
                    if (!existsYear)
                    {
                        context.AcademicYears.Add(new AcademicYear
                        {
                            SchoolId = sch.Id,
                            Code = yearCode,
                            Name = $"{yearCode} Eğitim Öğretim Yılı",
                            IsActive = true,
                            IsLocked = false
                        });
                    }
                }
                await context.SaveChangesAsync();

                // Mevcut verilerde AcademicYear null olanları okulun aktif yılına bağla
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"Status\" = 'ACTIVE' WHERE \"Status\" IS NULL OR \"Status\" = '';");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Students\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"SchoolClasses\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"SchoolClasses\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ScheduleItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ScheduleItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"TeacherDuties\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"TeacherDuties\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"DutySubstitutions\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"DutySubstitutions\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Assignments\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Assignments\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"StudentEvaluations\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"StudentEvaluations\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"YearlyPlanItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"YearlyPlanItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"WrittenExams\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"WrittenExams\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"OptikSinavlar\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"OptikSinavlar\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ClassicExamConfigs\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ClassicExamConfigs\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");

                // Aktif öğrencilerin mevcut dönem enrollment kayıtları yoksa oluştur
                await context.Database.ExecuteSqlRawAsync(@"
                    INSERT OR IGNORE INTO ""StudentEnrollments"" (""Id"", ""SchoolId"", ""StudentId"", ""AcademicYear"", ""Grade"", ""Section"", ""StudentNumber"", ""Status"", ""CreatedAt"")
                    SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
                           s.""SchoolId"",
                           s.""Id"",
                           COALESCE(s.""AcademicYear"", '2026-2027'),
                           s.""Grade"",
                           s.""Section"",
                           s.""StudentNumber"",
                           COALESCE(s.""Status"", 'ACTIVE'),
                           CURRENT_TIMESTAMP
                    FROM ""Students"" s
                    WHERE NOT EXISTS (
                        SELECT 1 FROM ""StudentEnrollments"" e
                        WHERE e.""SchoolId"" = s.""SchoolId""
                          AND e.""StudentId"" = s.""Id""
                          AND e.""AcademicYear"" = COALESCE(s.""AcademicYear"", '2026-2027')
                    );
                ");
            }
            catch { }

            await context.SaveChangesAsync();
                }
            }
            catch { }

            // Mevcut veritabanındaki tüm öğrencilerin sınıf düzeyi ve şube bilgilerini otomatik normalize et
            try
            {
                var allStudents = await context.Students.ToListAsync();
                bool studentModified = false;
                foreach (var st in allStudents)
                {
                    var (normGrade, normSection) = OgretmenAjanda.Api.Helpers.GradeSectionNormalizer.Normalize(st.Grade, st.Section);
                    if (st.Grade != normGrade || st.Section != normSection)
                    {
                        st.Grade = normGrade;
                        st.Section = normSection;
                        studentModified = true;
                    }
                }
                if (studentModified)
                {
                    // Mevcut okullar için varsayılan aktif eğitim-öğretim yılı ve dönemsel kayıt (backfill)
            try
            {
                var schools = await context.Schools.ToListAsync();
                foreach (var sch in schools)
                {
                    if (string.IsNullOrWhiteSpace(sch.ActiveAcademicYear))
                    {
                        sch.ActiveAcademicYear = "2026-2027";
                    }
                    var yearCode = sch.ActiveAcademicYear.Trim();
                    var existsYear = await context.AcademicYears.AnyAsync(a => a.SchoolId == sch.Id && a.Code == yearCode);
                    if (!existsYear)
                    {
                        context.AcademicYears.Add(new AcademicYear
                        {
                            SchoolId = sch.Id,
                            Code = yearCode,
                            Name = $"{yearCode} Eğitim Öğretim Yılı",
                            IsActive = true,
                            IsLocked = false
                        });
                    }
                }
                await context.SaveChangesAsync();

                // Mevcut verilerde AcademicYear null olanları okulun aktif yılına bağla
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"Status\" = 'ACTIVE' WHERE \"Status\" IS NULL OR \"Status\" = '';");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Students\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"SchoolClasses\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"SchoolClasses\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ScheduleItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ScheduleItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"TeacherDuties\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"TeacherDuties\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"DutySubstitutions\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"DutySubstitutions\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Assignments\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Assignments\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"StudentEvaluations\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"StudentEvaluations\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"YearlyPlanItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"YearlyPlanItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"WrittenExams\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"WrittenExams\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"OptikSinavlar\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"OptikSinavlar\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ClassicExamConfigs\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ClassicExamConfigs\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");

                // Aktif öğrencilerin mevcut dönem enrollment kayıtları yoksa oluştur
                await context.Database.ExecuteSqlRawAsync(@"
                    INSERT OR IGNORE INTO ""StudentEnrollments"" (""Id"", ""SchoolId"", ""StudentId"", ""AcademicYear"", ""Grade"", ""Section"", ""StudentNumber"", ""Status"", ""CreatedAt"")
                    SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
                           s.""SchoolId"",
                           s.""Id"",
                           COALESCE(s.""AcademicYear"", '2026-2027'),
                           s.""Grade"",
                           s.""Section"",
                           s.""StudentNumber"",
                           COALESCE(s.""Status"", 'ACTIVE'),
                           CURRENT_TIMESTAMP
                    FROM ""Students"" s
                    WHERE NOT EXISTS (
                        SELECT 1 FROM ""StudentEnrollments"" e
                        WHERE e.""SchoolId"" = s.""SchoolId""
                          AND e.""StudentId"" = s.""Id""
                          AND e.""AcademicYear"" = COALESCE(s.""AcademicYear"", '2026-2027')
                    );
                ");
            }
            catch { }

            await context.SaveChangesAsync();
                }
            }
            catch { }

            // Mevcut okullar için varsayılan aktif eğitim-öğretim yılı ve dönemsel kayıt (backfill)
            try
            {
                var schools = await context.Schools.ToListAsync();
                foreach (var sch in schools)
                {
                    if (string.IsNullOrWhiteSpace(sch.ActiveAcademicYear))
                    {
                        sch.ActiveAcademicYear = "2026-2027";
                    }
                    var yearCode = sch.ActiveAcademicYear.Trim();
                    var existsYear = await context.AcademicYears.AnyAsync(a => a.SchoolId == sch.Id && a.Code == yearCode);
                    if (!existsYear)
                    {
                        context.AcademicYears.Add(new AcademicYear
                        {
                            SchoolId = sch.Id,
                            Code = yearCode,
                            Name = $"{yearCode} Eğitim Öğretim Yılı",
                            IsActive = true,
                            IsLocked = false
                        });
                    }
                }
                await context.SaveChangesAsync();

                // Mevcut verilerde AcademicYear null olanları okulun aktif yılına bağla
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"Status\" = 'ACTIVE' WHERE \"Status\" IS NULL OR \"Status\" = '';");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Students\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Students\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"SchoolClasses\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"SchoolClasses\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ScheduleItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ScheduleItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"TeacherDuties\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"TeacherDuties\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"DutySubstitutions\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"DutySubstitutions\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"Assignments\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"Assignments\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"StudentEvaluations\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"StudentEvaluations\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"YearlyPlanItems\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"YearlyPlanItems\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"WrittenExams\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"WrittenExams\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"OptikSinavlar\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"OptikSinavlar\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");
                await context.Database.ExecuteSqlRawAsync("UPDATE \"ClassicExamConfigs\" SET \"AcademicYear\" = COALESCE((SELECT \"ActiveAcademicYear\" FROM \"Schools\" WHERE \"Schools\".\"Id\" = \"ClassicExamConfigs\".\"SchoolId\"), '2026-2027') WHERE \"AcademicYear\" IS NULL;");

                // Aktif öğrencilerin mevcut dönem enrollment kayıtları yoksa oluştur
                await context.Database.ExecuteSqlRawAsync(@"
                    INSERT OR IGNORE INTO ""StudentEnrollments"" (""Id"", ""SchoolId"", ""StudentId"", ""AcademicYear"", ""Grade"", ""Section"", ""StudentNumber"", ""Status"", ""CreatedAt"")
                    SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab',abs(random())%4+1,1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
                           s.""SchoolId"",
                           s.""Id"",
                           COALESCE(s.""AcademicYear"", '2026-2027'),
                           s.""Grade"",
                           s.""Section"",
                           s.""StudentNumber"",
                           COALESCE(s.""Status"", 'ACTIVE'),
                           CURRENT_TIMESTAMP
                    FROM ""Students"" s
                    WHERE NOT EXISTS (
                        SELECT 1 FROM ""StudentEnrollments"" e
                        WHERE e.""SchoolId"" = s.""SchoolId""
                          AND e.""StudentId"" = s.""Id""
                          AND e.""AcademicYear"" = COALESCE(s.""AcademicYear"", '2026-2027')
                    );
                ");
            }
            catch { }

            await context.SaveChangesAsync();
        }
    }
}
