using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace OgretmenAjanda.Api.Models
{
    public static class UserRoles
    {
        public const string SuperAdmin = "SUPERADMIN";
        public const string InstitutionAdmin = "INSTITUTION_ADMIN"; // Kurum Admini (Müşteri - 1 tane)
        public const string SchoolAdmin = "SCHOOL_ADMIN"; // Okul Admini (Birden fazla)
        public const string Staff = "STAFF"; // İdareci / Md. Yrd. (Birden fazla)
        public const string Teacher = "TEACHER";
        public const string Student = "STUDENT";
        public const string Parent = "PARENT";
    }

    public class Institution
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required, MaxLength(100)]
        public string Code { get; set; } = string.Empty; // Benzersiz Kurum Adı/Kodu (örn: zafer-egitim, MST-10001, afyonkoleji)

        [Required, MaxLength(200)]
        public string Name { get; set; } = string.Empty; // Kurum Resmi / Görünen Adı (örn: Zafer Eğitim Kurumları)

        public int MaxSchoolCount { get; set; } = 2; // Superadmin tarafından lisanslanan açabileceği max okul sayısı

        [MaxLength(100)]
        public string? ContactName { get; set; }

        [MaxLength(30)]
        public string? ContactPhone { get; set; }

        [MaxLength(150)]
        public string? ContactEmail { get; set; }

        public Guid? AdminUserId { get; set; } // Kurumun ana yönetici hesabı (Okul Admini)
        
        [MaxLength(100)]
        public string? AdminPassword { get; set; } // Yönetici şifresi (Süperadmin paneli için)

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? LicenseExpiresAt { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public class School
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required, MaxLength(150)]
        public string Name { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Code { get; set; } = string.Empty; // Benzersiz Okul Kodu örn: KML-2026-X8

        [MaxLength(250)]
        public string? Address { get; set; }

        [MaxLength(20)]
        public string? Phone { get; set; }

        public Guid? AdminUserId { get; set; }

        [MaxLength(50)]
        public string? CustomerId { get; set; } // Hangi müşteriye/admine ait olduğu (örn: MST-10001)

        [MaxLength(50)]
        public string? RelationId { get; set; } // İlişki ID (örn: ILK-10001)

        [MaxLength(200)]
        public string? GeminiApiKey { get; set; } // Okulun kurumsal ortak Gemini API Anahtarı

        [MaxLength(100)]
        public string? GeminiModel { get; set; } // Okulun kurumsal seçili AI modeli (örn: gemini-2.5-flash)

        // Okul Ortak TOTAL AI Kota Sayacı (Tüm öğretmenler ve admin havuzu)
        public int DailyAiRequests { get; set; } = 0;
        public int DailyAiTokens { get; set; } = 0;
        public string? LastAiUsageDate { get; set; }
        public string? LastAiRequestTime { get; set; }
        public int LastTokensUsed { get; set; } = 0;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? LicenseExpiresAt { get; set; } // Okul lisansı son kullanma tarihi
        public int DailyLessonHours { get; set; } = 8; // Okulun günlük ders saati (varsayılan 8, örn: 7, 8, 9, 10)
        [MaxLength(300)]
        public string? LogoPath { get; set; } // Okul logosu dosya yolu (/uploads/...)

        [MaxLength(50)]
        public string ActiveAcademicYear { get; set; } = "2026-2027"; // Okulun aktif eğitim-öğretim yılı

        public bool CanUseMgtest { get; set; } = true; // SuperAdmin okul bazlı mgtest kullanım yetkisi

        public bool IsActive { get; set; } = true;
    }

    public class AcademicYear
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [Required, MaxLength(50)]
        public string Code { get; set; } = string.Empty; // Örn: "2025-2026", "2026-2027"

        [MaxLength(100)]
        public string Name { get; set; } = string.Empty; // Örn: "2025-2026 Eğitim Öğretim Yılı"

        public bool IsActive { get; set; } = false;
        public bool IsLocked { get; set; } = false; // Eski dönemler salt-okunur kilitlenebilir

        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class StudentEnrollment
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }
        public Guid StudentId { get; set; }

        [Required, MaxLength(50)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Grade { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Section { get; set; } = string.Empty;

        [MaxLength(30)]
        public string StudentNumber { get; set; } = string.Empty;

        // ACTIVE, PROMOTED, REPEATED, GRADUATED, TRANSFERRED
        [MaxLength(20)]
        public string Status { get; set; } = "ACTIVE";

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class User
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required, MaxLength(100)]
        public string Username { get; set; } = string.Empty; // Süper admin için 'mehmet', öğrenci için öğrenci no

        [Required]
        public string PasswordHash { get; set; } = string.Empty;

        [Required, MaxLength(120)]
        public string FullName { get; set; } = string.Empty;

        [MaxLength(150)]
        public string? Email { get; set; }

        [MaxLength(30)]
        public string? Phone { get; set; }

        [Required, MaxLength(30)]
        public string Role { get; set; } = UserRoles.Teacher;

        public Guid? SchoolId { get; set; }

        [MaxLength(50)]
        public string? CustomerId { get; set; } // Müşteri No (Admin/Müşteri için, örn: MST-10001)

        [MaxLength(50)]
        public string? RelationId { get; set; } // İlişki ID (Admin ve bağlı öğretmen/öğrenci için, örn: ILK-10001)

        // Bireysel öğretmen veya okul lisansı için geçerlilik
        public DateTime? LicenseExpiresAt { get; set; }
        public bool IsActive { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? LastLoginAt { get; set; }

        // Öğretmenin sorumlu olduğu sınıflar/şubeler (JSON formatında: ["11-A", "11-B"])
        public string? AssignedClassesJson { get; set; }

        // Öğretmenin girdiği dersler (JSON formatında: ["Fizik", "Hedef Temelli Destek Eğitimi"])
        public string? AssignedLessonsJson { get; set; }

        [MaxLength(100)]
        public string? Branch { get; set; }

        [MaxLength(50)]
        public string? CounselorClass { get; set; } // Sınıf Rehber Öğretmenliği (Örn: "10-A")

        // Öğretmenin yetki kısıtlamaları (JSON: canMessageStudents, canMessageTeachers, canMessageParents, canViewAllClasses, canUseAiAssistant, canExportReports, canManageAttendance, canEditStudents)
        [MaxLength(2000)]
        public string? PermissionsJson { get; set; }

        // İdarecinin veya öğretmenin erişebileceği birden fazla okul (JSON formatında: ["guid-1", "guid-2"])
        [MaxLength(2000)]
        public string? AssignedSchoolIdsJson { get; set; }

        [MaxLength(300)]
        public string? PushToken { get; set; } // Expo Push Token (Kilitli ekran bildirimi için)
    }

    public class Student
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [MaxLength(50)]
        public string? RelationId { get; set; } // İlişki ID (Bağlı olduğu okulun ve müşterinin ilişki ID'si)

        [Required, MaxLength(30)]
        public string StudentNumber { get; set; } = string.Empty;

        [Required, MaxLength(120)]
        public string FullName { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Grade { get; set; } = string.Empty; // 9, 10, 11, 12 veya 1, 2, 3...

        [Required, MaxLength(20)]
        public string Section { get; set; } = string.Empty; // A, B, C...

        [MaxLength(300)]
        public string? PhotoPath { get; set; } // Sunucudaki göreli dosya yolu (/uploads/...)

        [MaxLength(100)]
        public string? ParentName { get; set; }

        [MaxLength(30)]
        public string? ParentPhone { get; set; }

        [MaxLength(30)]
        public string? StudentPhone { get; set; }

        public string? Notes { get; set; }

        [MaxLength(50)]
        public string? ParentUsername { get; set; } // Özel veli kullanıcı adı (boşsa öğrenci no veya tel)

        [MaxLength(255)]
        public string? ParentPasswordHash { get; set; } // Veli şifre hash'i (varsayılan: vvv_ogrencino)

        [MaxLength(50)]
        public string? ParentCustomPassword { get; set; } // Admin ekranında veli şifresini net görebilmek/sıfırlamak için

        [MaxLength(50)]
        public string? StudentCustomPassword { get; set; } // Admin ekranında öğrenci şifresini net görebilmek/sıfırlamak için

        public DateTime? MessagesClearedAt { get; set; } // Admin tarafından öğrencinin mesaj kutusunun en son temizlendiği tarih

        // Dönem & Mezuniyet (Alumni) Alanları
        [MaxLength(20)]
        public string Status { get; set; } = "ACTIVE"; // ACTIVE, GRADUATED, TRANSFERRED, PASSIVE

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        [MaxLength(50)]
        public string? GraduationYear { get; set; } // Örn: "2025-2026"

        [MaxLength(30)]
        public string? GraduatedClass { get; set; } // Örn: "12-A"

        [MaxLength(200)]
        public string? UniversityName { get; set; } // Kazandığı üniversite / okul

        [MaxLength(200)]
        public string? DepartmentName { get; set; } // Kazandığı bölüm

        [MaxLength(30)]
        public string? AlumniPhone { get; set; }

        [MaxLength(150)]
        public string? AlumniEmail { get; set; }

        [MaxLength(1000)]
        public string? AlumniNotes { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class Assignment
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }
        public Guid TeacherId { get; set; }

        [MaxLength(120)]
        public string TeacherName { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string LessonName { get; set; } = string.Empty;

        [Required, MaxLength(200)]
        public string Title { get; set; } = string.Empty;

        public string? Description { get; set; }

        public DateTime DueDate { get; set; }

        [MaxLength(30)]
        public string TargetGrade { get; set; } = string.Empty;

        [MaxLength(30)]
        public string TargetSection { get; set; } = string.Empty;

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class AssignmentSubmission
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid AssignmentId { get; set; }
        public Guid StudentId { get; set; }

        // DONE (Yapıldı), MISSING (Eksik), NOT_DONE (Yapılmadı), EXEMPT (Muaf)
        [MaxLength(20)]
        public string Status { get; set; } = "NOT_DONE";

        public string? Feedback { get; set; }
        public DateTime CheckedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class StudentEvaluation
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }
        public Guid TeacherId { get; set; }

        [MaxLength(120)]
        public string TeacherName { get; set; } = string.Empty;

        public Guid StudentId { get; set; }

        // NOTE (Görüş), OBSERVATION (Gözlem), QUIZ (Quiz/Not)
        [MaxLength(30)]
        public string Type { get; set; } = "NOTE";

        [MaxLength(150)]
        public string? Title { get; set; }

        [Required]
        public string Content { get; set; } = string.Empty;

        public double? Score { get; set; } // Quiz veya sınav notu ise

        public bool IsSharedWithParent { get; set; } = true; // Veli görebilir mi? (Varsayılan true)
        public bool IsSharedWithStudent { get; set; } = true; // Öğrenci görebilir mi? (Varsayılan true)

        [MaxLength(20)]
        public string TargetAudience { get; set; } = "BOTH"; // "BOTH", "PARENT", "STUDENT"

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class ScheduleItem
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }
        public Guid? TeacherId { get; set; }

        [MaxLength(120)]
        public string? TeacherName { get; set; }

        public int DayOfWeek { get; set; } // 1: Pazartesi, 5: Cuma...
        public int LessonHour { get; set; } // 1. ders, 2. ders...

        [MaxLength(30)]
        public string Grade { get; set; } = string.Empty;

        [MaxLength(30)]
        public string Section { get; set; } = string.Empty;

        [MaxLength(100)]
        public string LessonName { get; set; } = string.Empty;

        [MaxLength(50)]
        public string? LessonCode { get; set; } // Örn: MTMTK, S.MTMK, RHBYN vb.

        [MaxLength(50)]
        public string? Classroom { get; set; }

        [MaxLength(50)]
        public string? AcademicYear { get; set; }
    }

    public class YearlyPlanItem
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [MaxLength(100)]
        public string LessonName { get; set; } = string.Empty;

        [MaxLength(30)]
        public string Grade { get; set; } = string.Empty;

        public int WeekNumber { get; set; }

        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }

        [MaxLength(300)]
        public string Subject { get; set; } = string.Empty; // Ders Defterine yazılacak konu

        public string LearningOutcomes { get; set; } = string.Empty; // Kazanımlar

        [MaxLength(50)]
        public string? AcademicYear { get; set; }
    }

    public class AppMessage
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        public Guid SenderId { get; set; }

        [MaxLength(120)]
        public string SenderName { get; set; } = string.Empty;

        [MaxLength(30)]
        public string SenderRole { get; set; } = string.Empty;

        public Guid? ReceiverId { get; set; } // Bireysel ise

        [MaxLength(120)]
        public string? ReceiverName { get; set; }

        [MaxLength(30)]
        public string? TargetGrade { get; set; } // Sınıf geneliyse (örn: 10)

        [MaxLength(30)]
        public string? TargetSection { get; set; } // Şube geneliyse (örn: A)

        [MaxLength(50)]
        public string? TargetRole { get; set; } // "TEACHER", "STAFF", "MY_STUDENTS", "GRADE", "SECTION", "SPECIFIC_STUDENT", "SPECIFIC_TEACHER"

        [MaxLength(150)]
        public string? TargetDescription { get; set; }

        [MaxLength(20)]
        public string TargetAudience { get; set; } = "ALL"; // "ALL", "STUDENT", "PARENT"

        [Required]
        public string Content { get; set; } = string.Empty;

        public Guid? ReplyToMessageId { get; set; }

        public string? ReplyToContent { get; set; }

        [MaxLength(200)]
        public string? Subject { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public bool IsRead { get; set; } = false;
    }

    public class AuditLog
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid? SchoolId { get; set; }
        public Guid UserId { get; set; }

        [MaxLength(30)]
        public string UserRole { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? UserName { get; set; }

        [MaxLength(150)]
        public string? UserFullName { get; set; }

        [Required, MaxLength(50)]
        public string ActionType { get; set; } = string.Empty; // LOGIN, CREATE, UPDATE, DELETE, SCHEDULE_SYNC...

        [Required, MaxLength(50)]
        public string EntityName { get; set; } = string.Empty; // User, Student, Class, Lesson, ScheduleItem, YearlyPlanItem...

        [MaxLength(100)]
        public string? EntityId { get; set; }

        [MaxLength(1000)]
        public string? Description { get; set; }

        public string? DetailsJson { get; set; } // Ek parametreler veya eski/yeni değerler

        public DateTime Timestamp { get; set; } = DateTime.UtcNow;

        [MaxLength(60)]
        public string? IpAddress { get; set; }
    }

    public class SchoolClass
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [Required, MaxLength(30)]
        public string Grade { get; set; } = string.Empty; // 9, 10, 11, 12, 1, 2...

        [Required, MaxLength(30)]
        public string Section { get; set; } = string.Empty; // A, B, C, Fen, Say...

        [MaxLength(50)]
        public string? AcademicYear { get; set; } // 2026-2027

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class SchoolLesson
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [Required, MaxLength(100)]
        public string Name { get; set; } = string.Empty; // Fizik, Kimya, Biyoloji, Matematik...

        [MaxLength(30)]
        public string? ShortCode { get; set; } // FZK, MAT, KMY...

        [MaxLength(30)]
        public string? Grade { get; set; } // 9, 10 veya Tüm Kademeler

        public int WeeklyHours { get; set; } = 2;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class TeacherDuty
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(120)]
        public string TeacherName { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string DutyPlace { get; set; } = string.Empty; // 1. Kat, 2. Kat, Bahçe vb.

        [MaxLength(30)]
        public string? DayOfWeek { get; set; } // Pazartesi, Salı, Çarşamba, Perşembe, Cuma

        [MaxLength(20)]
        public string? Date { get; set; } // YYYY-MM-DD (Opsiyonel belirli bir gün için)

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    /// <summary>
    /// Günlük nöbetçi ders görevlendirmesi: Gelmeyen öğretmenin belirli bir ders saatine
    /// yerine giren nöbetçi öğretmen ataması (gelmeme nedeni ile birlikte).
    /// </summary>
    public class DutySubstitution
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(20)]
        public string Date { get; set; } = string.Empty; // YYYY-MM-DD

        public int DayOfWeek { get; set; } = 1; // 1=Pazartesi ... 5=Cuma

        public int LessonHour { get; set; } = 1;

        [MaxLength(50)]
        public string? ClassName { get; set; }

        [MaxLength(150)]
        public string? LessonName { get; set; }

        [Required, MaxLength(120)]
        public string AbsentTeacherName { get; set; } = string.Empty;

        [MaxLength(300)]
        public string? AbsenceReason { get; set; }

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        [Required, MaxLength(120)]
        public string SubstituteTeacherName { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? DutyPlace { get; set; }

        [MaxLength(30)]
        public string? AssignmentType { get; set; } = "ALL_DAY"; // ALL_DAY | SINGLE_LESSON

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class ExamHall
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(100)]
        public string RoomName { get; set; } = string.Empty; // Salon Adı (Örn: 9-A, Konferans Salonu, Salon 1)

        public int Capacity { get; set; } = 30;

        [Required, MaxLength(50)]
        public string Tag { get; set; } = "İkili Oturum"; // "İkili Oturum", "Tekli Oturum", "Laboratuvar" vb.

        public int OrderIndex { get; set; } = 0;

        public bool IsActive { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class WrittenExam
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(200)]
        public string Name { get; set; } = string.Empty; // Örn: 1. Dönem 1. Ortak Yazılı Sınavı

        public DateTime ExamDate { get; set; } = DateTime.Today;

        public int LessonHour { get; set; } = 3; // Yazılının yapılacağı ders saati (1..10)

        [MaxLength(10)]
        public string? StartTime { get; set; } // Örn: "09:50"

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        [MaxLength(50)]
        public string? Term { get; set; }

        public bool IsActive { get; set; } = true;

        public bool IsPublishedToStudents { get; set; } = true; // Sınav yerlerinin öğrenci ve velilere görünürlüğü

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class ExamSeating
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid WrittenExamId { get; set; }

        [Required]
        public Guid SchoolId { get; set; }

        public Guid? StudentId { get; set; }

        [Required, MaxLength(30)]
        public string StudentNumber { get; set; } = string.Empty;

        [Required, MaxLength(120)]
        public string FullName { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Grade { get; set; } = string.Empty;

        [Required, MaxLength(20)]
        public string Section { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string LessonName { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string RoomName { get; set; } = string.Empty;

        public int SeatNumber { get; set; }

        [MaxLength(120)]
        public string? ProctorTeacherName { get; set; } // O saatte o salonda görevli gözetmen öğretmen

        public Guid? ProctorTeacherId { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    // =========================================================================
    // FAZ 10: OPTİK OKUMA, SINAV DEĞERLENDİRME & KONU-KAZANIM ANALİZİ MODELLERİ
    // =========================================================================

    public class OptikForm
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(150)]
        public string FormAdi { get; set; } = string.Empty;

        public int NumaraBaslangic { get; set; } = 1;
        public int NumaraUzunluk { get; set; } = 5;

        public int AdSoyadBaslangic { get; set; } = 6;
        public int AdSoyadUzunluk { get; set; } = 20;

        public bool AdSoyadAyriMi { get; set; } = false; // true ise AdSoyadBaslangic/Uzunluk = Ad, SoyadBaslangic/Uzunluk = Soyad
        public int? SoyadBaslangic { get; set; } = 16;
        public int? SoyadUzunluk { get; set; } = 10;

        public int SinifBaslangic { get; set; } = 26;
        public int SinifUzunluk { get; set; } = 4;

        public int? KitapcikTuruBaslangic { get; set; } = 30;
        public int? KitapcikTuruUzunluk { get; set; } = 1;

        public string? FmtRawContent { get; set; }
        public string? SampleLine { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<OptikFormDers> Dersler { get; set; } = new List<OptikFormDers>();
    }

    public class OptikFormDers
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid OptikFormId { get; set; }

        [Required, MaxLength(100)]
        public string DersAdi { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? DersGrubu { get; set; } // Örn: Fen Bilimleri, Sosyal Bilimler

        public int BaslangicSutun { get; set; }
        public int KarakterSayisi { get; set; }
        public int SiraNo { get; set; } = 1;
    }

    public class OptikSinav
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(200)]
        public string SinavAdi { get; set; } = string.Empty;

        [MaxLength(30)]
        public string SinavTuru { get; set; } = "SERBEST"; // SERBEST, TYT, AYT, LGS

        public Guid? BagliTytSinavId { get; set; } // AYT sınavı ise puan hesabı için bağlı olduğu TYT sınavı ID'si

        public double VarsayilanTytPuani { get; set; } = 150.0; // Öğrenci bağlı TYT sınavına girmemişse kullanılacak varsayılan TYT taban puanı (örn: 100 veya 150)

        public DateTime UygulamaTarihi { get; set; } = DateTime.Today;

        public double YanlisDogruyuGotururSayisi { get; set; } = 4.0; // Örn: 4 yanlış 1 doğru, veya 0

        [MaxLength(500)]
        public string? HedefSiniflar { get; set; }

        public string? HedefOgrenciler { get; set; }

        [MaxLength(50)]
        public string? KitapcikTurleri { get; set; } = "A,B";

        public Guid? OptikFormId { get; set; }

        [MaxLength(100)]
        public string? MgtestSablonKodu { get; set; }

        public string? MgtestSablonJson { get; set; }

        public double TabanPuan { get; set; } = 100.0;
        public double ToplamPuan { get; set; } = 500.0;

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        // Görünürlük ve Yetki Anahtarları
        public bool IsPublishedToStudents { get; set; } = false; // Öğrenci ve Veli sınav sonucunu görsün mü?
        public bool ShowRankingToStudents { get; set; } = false; // Öğrenci/Veli ekranında okul/şube sırası görünsün mü?
        public bool IsVisibleToTeachers { get; set; } = true;    // Öğretmenler sınav sonuçlarını görebilsin mi? (Branş + Sınıf İzole)
    public bool IsVisibleToTeachersClassOnly { get; set; } = false; // Öğretmenler girdiği sınıfların tam sınav sonuçlarını (branş kısıtı olmadan) görebilsin mi?
        public bool HasKazanimAnalysis { get; set; } = false;    // Konu ve kazanım analizi aktif mi?

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<OptikSinavDers> Dersler { get; set; } = new List<OptikSinavDers>();
    }

    public class OptikSinavDers
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid OptikSinavId { get; set; }

        [Required, MaxLength(100)]
        public string DersAdi { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? DersGrubu { get; set; } // Örn: Fen Bilimleri, Sosyal Bilimler

        public int SoruSayisi { get; set; } = 20;
        public double Katsayi { get; set; } = 1.0;
        public int SiraNo { get; set; } = 1;

        [MaxLength(200)]
        public string CevapAnahtariA { get; set; } = string.Empty;

        [MaxLength(200)]
        public string? CevapAnahtariB { get; set; }

        [MaxLength(200)]
        public string? CevapAnahtariC { get; set; }

        [MaxLength(200)]
        public string? CevapAnahtariD { get; set; }
    }

    public class OptikSoruKazanim
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required]
        public Guid OptikSinavId { get; set; }

        [Required, MaxLength(100)]
        public string DersAdi { get; set; } = string.Empty;

        public int SoruNo { get; set; } // A Kitapçığındaki Soru No (1..N)
        public int? BSoruNo { get; set; } // B Kitapçığı karşılığı (opsiyonel, boşsa SoruNo ile aynı)
        public int? CSoruNo { get; set; }
        public int? DSoruNo { get; set; }

        [Required, MaxLength(200)]
        public string KonuAdi { get; set; } = string.Empty;

        [MaxLength(50)]
        public string? KazanimKodu { get; set; }

        [MaxLength(500)]
        public string? KazanimAciklamasi { get; set; }
    }

    public class OptikSinavSonuc
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required]
        public Guid OptikSinavId { get; set; }

        public Guid? StudentId { get; set; }

        [Required, MaxLength(30)]
        public string OgrenciNo { get; set; } = string.Empty;

        [Required, MaxLength(120)]
        public string AdSoyad { get; set; } = string.Empty;

        [MaxLength(30)]
        public string Sinif { get; set; } = string.Empty;

        [MaxLength(10)]
        public string KitapcikTuru { get; set; } = "A";

        public int ToplamDogru { get; set; }
        public int ToplamYanlis { get; set; }
        public int ToplamBos { get; set; }
        public double ToplamNet { get; set; }
        public double Puan { get; set; }

        // Derece ve Sıralama Alanları
        public int OkulSirasi { get; set; }
        public int SinifSirasi { get; set; }
        public int ToplamKatilimci { get; set; }
        public int SinifKatilimci { get; set; }

        public string? OrijinalSatir { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ICollection<OptikSinavSonucDers> DersSonuclari { get; set; } = new List<OptikSinavSonucDers>();
    }

    public class OptikSinavSonucDers
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid OptikSinavSonucId { get; set; }

        [Required, MaxLength(100)]
        public string DersAdi { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? DersGrubu { get; set; } // Örn: Fen Bilimleri, Sosyal Bilimler

        public int DogruSayisi { get; set; }
        public int YanlisSayisi { get; set; }
        public int BosSayisi { get; set; }
        public double Net { get; set; }

        [MaxLength(200)]
        public string OgrenciCevaplari { get; set; } = string.Empty;

        [MaxLength(200)]
        public string? CevapAnahtari { get; set; }
    }

    public class OptikSinavSonucKazanim
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required]
        public Guid OptikSinavId { get; set; }

        [Required]
        public Guid OptikSinavSonucId { get; set; }

        public Guid? StudentId { get; set; }

        [Required, MaxLength(30)]
        public string OgrenciNo { get; set; } = string.Empty;

        [MaxLength(30)]
        public string Sinif { get; set; } = string.Empty;

        [Required, MaxLength(100)]
        public string DersAdi { get; set; } = string.Empty;

        [Required, MaxLength(200)]
        public string KonuAdi { get; set; } = string.Empty;

        [MaxLength(50)]
        public string? KazanimKodu { get; set; }

        [MaxLength(500)]
        public string? KazanimAciklamasi { get; set; }

        public int ToplamSoru { get; set; }
        public int DogruSayisi { get; set; }
        public int YanlisSayisi { get; set; }
        public int BosSayisi { get; set; }
        public double BasariYuzdesi { get; set; }
    }

    public class ClassAttendanceDefinition
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(50)]
        public string ClassName { get; set; } = string.Empty;

        public int TotalLessonsPerDay { get; set; } = 8;

        public bool IsActive { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class DailyClassAttendance
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid SchoolId { get; set; }

        [Required, MaxLength(50)]
        public string ClassName { get; set; } = string.Empty;

        public DateTime Date { get; set; } = DateTime.Today;

        public int LessonHour { get; set; } = 1;

        public Guid? TeacherId { get; set; }

        [MaxLength(120)]
        public string? TeacherName { get; set; }

        [MaxLength(100)]
        public string? LessonName { get; set; }

        public string AbsentStudentNumbersJson { get; set; } = "[]";

        public string? Notes { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public class ClassicExamConfigEntity
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid SchoolId { get; set; }

        [MaxLength(60)]
        public string? SchoolCode { get; set; }

        [Required]
        public Guid TeacherId { get; set; }

        [MaxLength(120)]
        public string? TeacherName { get; set; }

        [Required, MaxLength(80)]
        public string ClassName { get; set; } = string.Empty;

        [Required, MaxLength(150)]
        public string CourseName { get; set; } = string.Empty;

        [Required, MaxLength(200)]
        public string ExamTitle { get; set; } = string.Empty;

        public int Term { get; set; } = 1;

        [MaxLength(30)]
        public string ExamType { get; set; } = "exam1";

        public int QuestionCount { get; set; } = 10;

        public string QuestionMaxScoresJson { get; set; } = "[]";

        public bool IsSharedWithStudent { get; set; }

        public bool IsSharedWithParent { get; set; }

        [MaxLength(50)]
        public string? AcademicYear { get; set; }

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        public List<ClassicExamScoreEntity> Scores { get; set; } = new();
    }

    public class ClassicExamScoreEntity
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        public Guid ClassicExamConfigId { get; set; }

        [Required, MaxLength(60)]
        public string StudentNumber { get; set; } = string.Empty;

        [MaxLength(150)]
        public string? StudentName { get; set; }

        public string ScoresJson { get; set; } = "{}";

        public double TotalScore { get; set; }

        public bool IsAbsent { get; set; }

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}


