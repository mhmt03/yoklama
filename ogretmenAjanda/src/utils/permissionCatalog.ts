/**
 * MGFinans / Kurumsal Yetki Matrisi Mimarisi ile Uyumlu
 * Öğretmen Ajanda Detaylı Yetki Kataloğu, Şablonları ve Kontrol Yardımcıları
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CUSTOM_PRESETS_STORAGE_KEY = '@ogretmen_ajanda_custom_permission_presets_v1';

export interface PermissionDefinition {
  anahtar: string;
  grup: string;
  baslik: string;
  aciklama: string;
  legacyKey?: string; // Geriye dönük uyumluluk için eski boolean anahtar
  defaultForAdmin: boolean;
  defaultForStaff: boolean;
  defaultForTeacher: boolean;
}

export interface PermissionPreset {
  id: string;
  title: string;
  subtitle: string;
  badgeColor: string;
  badgeBg: string;
  icon: string;
  recommendedRole?: 'STAFF' | 'TEACHER';
  isCustom?: boolean;
  permissions: Record<string, any>;
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // ==================== 0. ÖĞRETMEN DERS, YILLIK PLAN & BİREYSEL PROGRAM YETKİLERİ ====================
  {
    anahtar: 'plan.upload',
    grup: '📚 Yıllık Plan & Ders Programı Yükleme (Öğretmen)',
    baslik: 'Yıllık Plan Yükleme, Düzenleme ve Silme (Word / Excel / PDF / AI)',
    aciklama: 'Öğretmen kendi dersleri için yıllık plan dosyası yükleyebilir, AI ile plan ayrıştırabilir veya mevcut yıllık planı düzenleyebilir. (Kapalıysa yalnızca okulun yüklediği planı görüntüler).',
    legacyKey: 'canUploadYearlyPlan',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'bireysel_program.upload',
    grup: '📚 Yıllık Plan & Ders Programı Yükleme (Öğretmen)',
    baslik: 'Bireysel Ders Programı Yükleme ve Değiştirme',
    aciklama: 'Öğretmen kendi haftalık ders programını fotoğraf/AI ile taratabilir veya manuel ders saati ekleyip değiştirebilir. (Kapalıysa yalnızca okul idaresinin atadığı ders programını kullanır).',
    legacyKey: 'canUploadSchedule',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'yoklama_odev.manage',
    grup: '📚 Yıllık Plan & Ders Programı Yükleme (Öğretmen)',
    baslik: 'Yoklama Alma, Ödev Verme ve Öğrenci Görüşü Yazma',
    aciklama: 'Canlı ders kokpiti ve şube ekranlarından yoklama alabilir, ödev tanımlayabilir ve öğrenci/veli pedagojik görüş notu ekleyebilir.',
    legacyKey: 'canManageAttendance',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'klasik_sinav.manage',
    grup: '📚 Yıllık Plan & Ders Programı Yükleme (Öğretmen)',
    baslik: 'Klasik Yazılı Sınav Okuma, Not Girişi ve Analiz',
    aciklama: 'Klasik yazılı sınav soru puanlarını girebilir, öğrenci/veli paylaşımını yönetebilir ve yazılı analiz PDF/Excel raporu alabilir.',
    legacyKey: 'canManageClassicExams',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },

  // ==================== 1. ÖĞRETMEN & KADRO İŞLEMLERİ ====================
  {
    anahtar: 'ogretmen.view',
    grup: '👨‍🏫 Öğretmen & Kadro İşlemleri',
    baslik: 'Öğretmenleri ve Ders Programlarını Görüntüleme',
    aciklama: 'Okuldaki öğretmen kadrosunu, branşlarını, sınıf rehberliklerini ve ders programlarını görebilir (düzenleme yapamaz).',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'ogretmen.manage',
    grup: '👨‍🏫 Öğretmen & Kadro İşlemleri',
    baslik: 'Öğretmen Ekleme, Düzenleme, Silme ve Şifre Sıfırlama',
    aciklama: 'Yeni öğretmen ekleyebilir, mevcut öğretmenin bilgilerini düzenleyebilir, silebilir, Excel yükleyebilir ve şifre sıfırlayabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },

  // ==================== 2. ÖĞRENCİ & SINIF İŞLEMLERİ ====================
  {
    anahtar: 'ogrenci.view',
    grup: '🎓 Öğrenci & Sınıf (Şube) İşlemleri',
    baslik: 'Tüm Sınıfları ve Öğrenci Listelerini Görüntüleme',
    aciklama: 'Okuldaki tüm şubeleri, öğrenci listelerini, öğrenci numaralarını, devamsızlık ve sınav karnelerini görüntüleyebilir.',
    legacyKey: 'canViewAllClasses',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'ogrenci.manage',
    grup: '🎓 Öğrenci & Sınıf (Şube) İşlemleri',
    baslik: 'Öğrenci Ekleme, Düzenleme, Silme ve Toplu Yükleme',
    aciklama: 'Yeni öğrenci kaydedebilir, öğrenci bilgilerini/fotoğraflarını değiştirebilir, silebilir ve Excel/PDF ile toplu öğrenci aktarabilir.',
    legacyKey: 'canEditStudents',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'sinif.manage',
    grup: '🎓 Öğrenci & Sınıf (Şube) İşlemleri',
    baslik: 'Sınıf / Şube ve Müfredat Dersi Ekleme / Silme',
    aciklama: 'Okula yeni sınıf/şube veya ders tanımlayabilir, mevcut sınıfları ve müfredat derslerini düzenleyebilir veya silebilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },

  // ==================== 3. SINAV, OPTİK & KELEBEK SİSTEMİ ====================
  {
    anahtar: 'sinav.sonuc.view',
    grup: '🎯 Sınav, Optik Okuma & Kelebek Sistemi',
    baslik: 'Sınav Sonuçlarını ve Analizleri Görüntüleme',
    aciklama: 'Optik deneme sınavları ile klasik yazılı sınav sonuçlarını, konu/kazanım analizlerini ve öğrenci karnelerini inceleyebilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'optik.okuma',
    grup: '🎯 Sınav, Optik Okuma & Kelebek Sistemi',
    baslik: 'Optik Sınav Okuma, Tanımlama ve Cevap Anahtarı Girişi',
    aciklama: 'Optik form (.FMT) tanımlayabilir, yeni deneme/sınav açabilir, cevap anahtarı girebilir ve optik TXT/DAT verisi okutabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'optik.mgtest',
    grup: '🎯 Sınav, Optik Okuma & Kelebek Sistemi',
    baslik: 'mgtest Köprüsü (Soru Bankası, Optik Form Tasarım & Okuma)',
    aciklama: 'Öğretmen veya idareci kendi mgtest hesabıyla soru bankası oluşturabilir, optik form tasarlayıp okutabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'kelebek.view',
    grup: '🎯 Sınav, Optik Okuma & Kelebek Sistemi',
    baslik: 'Kelebek Sınav ve Salon Oturma Planlarını Görüntüleme',
    aciklama: 'Ortak yazılı ve deneme sınavlarının salon listelerini ve öğrenci oturma düzenlerini görüntüleyebilir, çıktı alabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'kelebek.planlama',
    grup: '🎯 Sınav, Optik Okuma & Kelebek Sistemi',
    baslik: 'Kelebek Sınav Yerleşimi Yapma ve Salon Düzenleme',
    aciklama: 'Kelebek sınav oluşturabilir, öğrencileri salonlara dağıtabilir (yerleşim yapabilir), salon ve gözetmen ataması değiştirebilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },

  // ==================== 4. DERS PROGRAMI & NÖBET YÖNETİMİ ====================
  {
    anahtar: 'program.view',
    grup: '📅 Ders Programı, Radar & Nöbet Yönetimi',
    baslik: 'Okul Ders Programını ve Canlı Radarı Görüntüleme',
    aciklama: 'Okul genel çarşaf ders programını, anlık sınıf/öğretmen konum radarını ve boş dersleri görüntüleyebilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'program.manage',
    grup: '📅 Ders Programı, Radar & Nöbet Yönetimi',
    baslik: 'Ders Programı Değiştirme ve Çarşaf Liste Yükleme',
    aciklama: 'Haftalık ders programında ders/öğretmen değişikliği yapabilir, AI veya Excel ile toplu ders programı yükleyebilir ve sıfırlayabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
  {
    anahtar: 'nobet.view',
    grup: '📅 Ders Programı, Radar & Nöbet Yönetimi',
    baslik: 'Nöbetçi Öğretmen ve Görevlendirme Listesini Görme',
    aciklama: 'Günlük nöbetçi öğretmenleri ve boş dersler için yapılan nöbet görevlendirmelerini görüntüleyebilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'nobet.manage',
    grup: '📅 Ders Programı, Radar & Nöbet Yönetimi',
    baslik: 'Nöbetçi Atama ve Boş Ders Görevlendirmesi Yapma',
    aciklama: 'Gelmeyen öğretmenlerin derslerine veya tekil ders saatlerine nöbetçi öğretmen atayabilir ve görevlendirme belgesi basabilir.',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },

  // ==================== 5. RAPORLAMA, İLETİŞİM & SİSTEM ====================
  {
    anahtar: 'rapor.export',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Excel ve PDF Raporları Dışa Aktarma',
    aciklama: 'Öğrenci listeleri, sınav analizleri, ders programları ve yoklama raporlarını Excel veya PDF olarak indirebilir.',
    legacyKey: 'canExportReports',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'mesaj.send',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Öğrenci, Veli ve Öğretmenlere Mesaj / Duyuru Gönderme',
    aciklama: 'Okul içi mesajlaşma sisteminden öğrencilere, velilere ve öğretmenlere bildirim veya duyuru gönderebilir.',
    legacyKey: 'canMessageStudents',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'ai.use',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Kurumsal Yapay Zekâ (Gemini AI) Asistanı Kullanımı',
    aciklama: 'Okulun tanımlı yapay zekâ anahtarını kullanarak soru, analiz ve belge çözümleme araçlarını çalıştırabilir.',
    legacyKey: 'canUseAiAssistant',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: true,
  },
  {
    anahtar: 'sistem.log_backup',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Denetim Logları ve Veritabanı Yedekleme Yönetimi',
    aciklama: 'Kullanıcı güvenlik/işlem kayıtlarını (log) inceleyebilir ve okul veritabanı yedeğini indirebilir veya geri yükleyebilir.',
    defaultForAdmin: true,
    defaultForStaff: false,
    defaultForTeacher: false,
  },
  {
    anahtar: 'yetki.manage',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Yetki & Erişim Yönetimi ve Admin Atama',
    aciklama: 'Hamburger menüdeki Yetki & Erişim Yönetimi, Yetki Şablonları ve Yıl Sonu Aktarımı ekranlarına erişebilir; öğretmen ve idarecilerin yetkilerini düzenleyebilir.',
    defaultForAdmin: true,
    defaultForStaff: false,
    defaultForTeacher: false,
  },
  {
    anahtar: 'arsiv.view',
    grup: '🛠️ Raporlama, İletişim & Sistem Araçları',
    baslik: 'Geçmiş Eğitim-Öğretim Yılları Arşivini Görüntüleme',
    aciklama: 'Önceki eğitim-öğretim yıllarına ait sınıf, öğrenci, ders programı ve mezuniyet verilerini salt-okunur arşiv modunda görüntüleyebilir.',
    legacyKey: 'canViewPastAcademicYears',
    defaultForAdmin: true,
    defaultForStaff: true,
    defaultForTeacher: false,
  },
];

export const DEFAULT_PERMISSION_PRESETS: PermissionPreset[] = [
  {
    id: 'standart_ogretmen',
    title: '👨‍🏫 Standart Branş Öğretmeni',
    subtitle: 'Yıllık plan yükleme, kendi ders/şube işlemleri, klasik sınav okuma ve raporlamayı yapar; idari düzenleme yapamaz.',
    badgeColor: '#0284C7',
    badgeBg: '#E0F2FE',
    icon: 'school',
    recommendedRole: 'TEACHER',
    permissions: {
      'plan.upload': true,
      'bireysel_program.upload': false,
      'yoklama_odev.manage': true,
      'klasik_sinav.manage': true,
      'ogretmen.view': false,
      'ogretmen.manage': false,
      'ogrenci.view': true,
      'ogrenci.manage': false,
      'sinif.manage': false,
      'sinav.sonuc.view': true,
      'optik.okuma': false,
      'optik.mgtest': false,
      'kelebek.view': false,
      'kelebek.planlama': false,
      'program.view': true,
      'program.manage': false,
      'nobet.view': true,
      'nobet.manage': false,
      'rapor.export': true,
      'mesaj.send': true,
      'ai.use': true,
      'sistem.log_backup': false,
      canUploadYearlyPlan: true,
      canUploadSchedule: false,
      canManageAttendance: true,
      canManageClassicExams: true,
      canViewAllClasses: true,
      canEditStudents: false,
      canExportReports: true,
      canMessageStudents: true,
      canMessageParents: true,
      canMessageTeachers: true,
      canUseAiAssistant: true,
      examResultsScope: 'KENDI_SUBELERI',
      presetName: 'Branş Öğretmeni',
    },
  },
  {
    id: 'rehber_ogretmen',
    title: '🧭 Rehber Öğretmen (PDR)',
    subtitle: 'Tüm öğrencileri, öğretmenleri ve sınav sonuçlarını görür; sınav okuyamaz, kelebek yerleşim ve ekleme/silme yapamaz.',
    badgeColor: '#0D9488',
    badgeBg: '#CCFBF1',
    icon: 'compass',
    recommendedRole: 'STAFF',
    permissions: {
      'plan.upload': true,
      'bireysel_program.upload': true,
      'yoklama_odev.manage': true,
      'klasik_sinav.manage': false,
      'ogretmen.view': true,
      'ogretmen.manage': false,
      'ogrenci.view': true,
      'ogrenci.manage': false,
      'sinif.manage': false,
      'sinav.sonuc.view': true,
      'optik.okuma': false,
      'kelebek.view': true,
      'kelebek.planlama': false,
      'program.view': true,
      'program.manage': false,
      'nobet.view': true,
      'nobet.manage': false,
      'rapor.export': true,
      'mesaj.send': true,
      'ai.use': true,
      'sistem.log_backup': false,
      // Legacy keys sync
      canUploadYearlyPlan: true,
      canUploadSchedule: true,
      canManageAttendance: true,
      canManageClassicExams: false,
      canViewAllClasses: true,
      canEditStudents: false,
      canExportReports: true,
      canMessageStudents: true,
      canMessageParents: true,
      canMessageTeachers: true,
      canUseAiAssistant: true,
      examResultsScope: 'TUM_OKUL',
      presetName: 'Rehber Öğretmen (PDR)',
    },
  },
  {
    id: 'tam_idareci',
    title: '🛡️ Tam Yetkili İdareci (Md. Yrd.)',
    subtitle: 'Öğretmen, öğrenci, ders programı, nöbet, optik okuma ve kelebek sınav yerleşimi dahil tüm idari yetkilere sahiptir.',
    badgeColor: '#7C3AED',
    badgeBg: '#EDE9FE',
    icon: 'shield-checkmark',
    recommendedRole: 'STAFF',
    permissions: {
      'plan.upload': true,
      'bireysel_program.upload': true,
      'yoklama_odev.manage': true,
      'klasik_sinav.manage': true,
      'ogretmen.view': true,
      'ogretmen.manage': true,
      'ogrenci.view': true,
      'ogrenci.manage': true,
      'sinif.manage': true,
      'sinav.sonuc.view': true,
      'optik.okuma': true,
      'optik.mgtest': true,
      'kelebek.view': true,
      'kelebek.planlama': true,
      'program.view': true,
      'program.manage': true,
      'nobet.view': true,
      'nobet.manage': true,
      'rapor.export': true,
      'mesaj.send': true,
      'ai.use': true,
      'sistem.log_backup': false,
      canUploadYearlyPlan: true,
      canUploadSchedule: true,
      canManageAttendance: true,
      canManageClassicExams: true,
      canViewAllClasses: true,
      canEditStudents: true,
      canExportReports: true,
      canMessageStudents: true,
      canMessageParents: true,
      canMessageTeachers: true,
      canUseAiAssistant: true,
      examResultsScope: 'TUM_OKUL',
      presetName: 'Tam Yetkili İdareci',
    },
  },
  {
    id: 'sinav_optik_sorumlusu',
    title: '🎯 Sınav & Ölçme Sorumlusu',
    subtitle: 'Optik sınav okuma, cevap anahtarı ve kelebek oturma planı yerleşimi yapabilir; öğretmen/öğrenci silemez.',
    badgeColor: '#4F46E5',
    badgeBg: '#E0E7FF',
    icon: 'scan',
    recommendedRole: 'STAFF',
    permissions: {
      'plan.upload': true,
      'bireysel_program.upload': true,
      'yoklama_odev.manage': true,
      'klasik_sinav.manage': true,
      'ogretmen.view': true,
      'ogretmen.manage': false,
      'ogrenci.view': true,
      'ogrenci.manage': false,
      'sinif.manage': false,
      'sinav.sonuc.view': true,
      'optik.okuma': true,
      'optik.mgtest': true,
      'kelebek.view': true,
      'kelebek.planlama': true,
      'program.view': true,
      'program.manage': false,
      'nobet.view': true,
      'nobet.manage': false,
      'rapor.export': true,
      'mesaj.send': true,
      'ai.use': true,
      'sistem.log_backup': false,
      canUploadYearlyPlan: true,
      canUploadSchedule: true,
      canManageAttendance: true,
      canManageClassicExams: true,
      canViewAllClasses: true,
      canEditStudents: false,
      canExportReports: true,
      canMessageStudents: true,
      canMessageParents: true,
      canMessageTeachers: true,
      canUseAiAssistant: true,
      examResultsScope: 'TUM_OKUL',
      presetName: 'Sınav & Ölçme Sorumlusu',
    },
  },
  {
    id: 'nobetci_idareci',
    title: '📋 Nöbet & Günlük İşleyiş Sorumlusu',
    subtitle: 'Canlı radar, nöbetçi öğretmen atama ve günlük ders görevlendirmesi yapabilir; ana verileri değiştiremez.',
    badgeColor: '#EA580C',
    badgeBg: '#FFEDD5',
    icon: 'flash',
    recommendedRole: 'STAFF',
    permissions: {
      'plan.upload': true,
      'bireysel_program.upload': true,
      'yoklama_odev.manage': true,
      'klasik_sinav.manage': true,
      'ogretmen.view': true,
      'ogretmen.manage': false,
      'ogrenci.view': true,
      'ogrenci.manage': false,
      'sinif.manage': false,
      'sinav.sonuc.view': true,
      'optik.okuma': false,
      'kelebek.view': true,
      'kelebek.planlama': false,
      'program.view': true,
      'program.manage': false,
      'nobet.view': true,
      'nobet.manage': true,
      'rapor.export': true,
      'mesaj.send': true,
      'ai.use': true,
      'sistem.log_backup': false,
      canUploadYearlyPlan: true,
      canUploadSchedule: true,
      canManageAttendance: true,
      canManageClassicExams: true,
      canViewAllClasses: true,
      canEditStudents: false,
      canExportReports: true,
      canMessageStudents: true,
      canMessageParents: true,
      canMessageTeachers: true,
      canUseAiAssistant: true,
      examResultsScope: 'TUM_OKUL',
      presetName: 'Nöbet & Günlük İşleyiş',
    },
  },
];

// Aktif çalışma zamanı şablon listesi (Admin düzenlediğinde anında güncellenir)
export let PERMISSION_PRESETS: PermissionPreset[] = DEFAULT_PERMISSION_PRESETS.map((p) => ({
  ...p,
  permissions: { ...p.permissions },
}));

export async function loadSavedPermissionPresets(serverTemplates?: PermissionPreset[] | null): Promise<PermissionPreset[]> {
  try {
    let savedList: PermissionPreset[] | null = null;
    if (Array.isArray(serverTemplates) && serverTemplates.length > 0) {
      savedList = serverTemplates;
      await AsyncStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(serverTemplates));
    } else {
      const raw = await AsyncStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          savedList = parsed;
        }
      }
    }

    if (savedList && savedList.length > 0) {
      const merged: PermissionPreset[] = [];
      for (const def of DEFAULT_PERMISSION_PRESETS) {
        const custom = savedList.find((s) => s.id === def.id);
        if (custom) {
          merged.push({
            ...def,
            ...custom,
            permissions: {
              ...def.permissions,
              ...(custom.permissions || {}),
            },
          });
        } else {
          merged.push({ ...def, permissions: { ...def.permissions } });
        }
      }
      // Sonradan eklenen özel şablonları da ekle
      for (const s of savedList) {
        if (!merged.some((m) => m.id === s.id)) {
          merged.push({
            ...s,
            isCustom: true,
            permissions: { ...(s.permissions || {}) },
          });
        }
      }
      PERMISSION_PRESETS.splice(0, PERMISSION_PRESETS.length, ...merged);
      return [...PERMISSION_PRESETS];
    }
  } catch {}
  return [...PERMISSION_PRESETS];
}

export async function saveCustomPermissionPresets(presets: PermissionPreset[]): Promise<PermissionPreset[]> {
  try {
    await AsyncStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {}
  PERMISSION_PRESETS.splice(0, PERMISSION_PRESETS.length, ...presets);
  return [...PERMISSION_PRESETS];
}

export async function resetPermissionPresetsToDefault(): Promise<PermissionPreset[]> {
  try {
    await AsyncStorage.removeItem(CUSTOM_PRESETS_STORAGE_KEY);
  } catch {}
  const fresh = DEFAULT_PERMISSION_PRESETS.map((p) => ({
    ...p,
    permissions: { ...p.permissions },
  }));
  PERMISSION_PRESETS.splice(0, PERMISSION_PRESETS.length, ...fresh);
  return [...PERMISSION_PRESETS];
}

/**
 * Öğretmenin bir okula bağlı olmadan (bağımsız / bireysel) çalışıp çalışmadığını tespit eder.
 * Bağımsız öğretmenlerde hiçbir yetki kısıtlaması uygulanmaz!
 */
export function isIndependentTeacherSession(session?: any, activeSchool?: any): boolean {
  // 1. Eğer aktif okul yerel olarak öğretmenin kendi oluşturduğu (kurum kodu olmayan) bir okulsa bağımsızdır
  if (activeSchool && (!activeSchool.code || String(activeSchool.code).trim() === '')) {
    return true;
  }

  // 2. Oturum nesnesi yoksa veya açıkça bağımsız işaretlenmişse
  if (!session) return true;
  if (session.isIndependent === true || session.token === 'independent_token') return true;

  const role = String(session.role || 'TEACHER').toUpperCase();
  if (role === 'SUPERADMIN' || role === 'INSTITUTION_ADMIN' || role === 'SCHOOL_ADMIN' || role === 'ADMIN') {
    return false;
  }

  // 3. Öğretmen oturumunda bağlı bir okul ID'si, okul kodu veya bağlı okullar listesi yoksa bağımsızdır
  const hasSchoolId = !!session.schoolId && String(session.schoolId).trim() !== '';
  const hasSchoolCode = !!session.schoolCode && String(session.schoolCode).trim() !== '';
  const hasAffiliated = Array.isArray(session.affiliatedSchools) && session.affiliatedSchools.length > 0;

  if (!hasSchoolId && !hasSchoolCode && !hasAffiliated) {
    return true;
  }

  return false;
}

/**
 * Tüm yetkilerin açık olduğu (kısıtlamasız) izin nesnesi döndürür.
 */
export function getAllUnrestrictedPermissions(): Record<string, any> {
  const result: Record<string, any> = {
    presetName: 'Bağımsız Öğretmen (Tam Yetki)',
    examResultsScope: 'TUM_OKUL',
    canUploadYearlyPlan: true,
    canUploadSchedule: true,
    canManageAttendance: true,
    canManageClassicExams: true,
    canViewAllClasses: true,
    canEditStudents: true,
    canExportReports: true,
    canMessageStudents: true,
    canMessageParents: true,
    canMessageTeachers: true,
    canUseAiAssistant: true,
  };
  for (const def of PERMISSION_CATALOG) {
    result[def.anahtar] = true;
    if (def.legacyKey) result[def.legacyKey] = true;
  }
  return result;
}

/**
 * Öğretmen ekranlarında kullanılmak üzere oturum ve aktif okula göre
 * bağımsız öğretmen kontrolü yaparak efektif yetkileri hesaplar.
 */
export function resolveTeacherEffectivePermissions(
  session?: any,
  activeSchool?: any
): { isIndependent: boolean; permissions: Record<string, any> } {
  const independent = isIndependentTeacherSession(session, activeSchool);
  if (independent) {
    return {
      isIndependent: true,
      permissions: getAllUnrestrictedPermissions(),
    };
  }
  return {
    isIndependent: false,
    permissions: resolveEffectivePermissions(
      session?.role || 'TEACHER',
      session?.permissions ?? session?.permissionsJson,
      session?.isInstitutionAdmin
    ),
  };
}

/**
 * Kullanıcının ham permissions nesnesini veya JSON dizgesini ayrıştırır
 */
export function parsePermissionsObject(rawPermissions: any): Record<string, any> {
  if (!rawPermissions) return {};
  if (typeof rawPermissions === 'string') {
    try {
      const parsed = JSON.parse(rawPermissions);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof rawPermissions === 'object') {
    return { ...rawPermissions };
  }
  return {};
}

/**
 * Bir kullanıcının rolü ve tanımlı permissions nesnesine göre tüm anahtarlar için
 * efektif (geçerli) izin durumunu hesaplar.
 */
export function resolveEffectivePermissions(
  role?: string | null,
  rawPermissions?: any,
  isInstitutionAdmin?: boolean
): Record<string, any> {
  const normRole = String(role || 'TEACHER').toUpperCase();
  const isSuperOrInstAdmin =
    normRole === 'SUPERADMIN' ||
    normRole === 'INSTITUTION_ADMIN' ||
    (normRole === 'SCHOOL_ADMIN' && !!isInstitutionAdmin);

  const perms = parsePermissionsObject(rawPermissions);
  const result: Record<string, any> = { ...perms };

  // Eğer Standart Branş Öğretmeni şablonu özelleştirildiyse öğretmen varsayılanlarında onu baz al
  const teacherTemplate = PERMISSION_PRESETS.find((p) => p.id === 'standart_ogretmen');

  for (const def of PERMISSION_CATALOG) {
    if (isSuperOrInstAdmin) {
      result[def.anahtar] = true;
      if (def.legacyKey) result[def.legacyKey] = true;
      continue;
    }

    // 1. Açıkça yeni anahtar tanımlanmış mı?
    if (typeof perms[def.anahtar] === 'boolean') {
      result[def.anahtar] = perms[def.anahtar];
    }
    // 2. Eski (legacy) anahtar tanımlanmış mı?
    else if (def.legacyKey && typeof perms[def.legacyKey] === 'boolean') {
      result[def.anahtar] = perms[def.legacyKey];
    }
    // 3. Hiç tanımlanmamışsa role göre varsayılan (veya özelleştirilmiş öğretmen şablonu)
    else {
      if (normRole === 'SCHOOL_ADMIN' || normRole === 'ADMIN') {
        result[def.anahtar] = def.defaultForAdmin;
      } else if (normRole === 'STAFF') {
        result[def.anahtar] = def.defaultForStaff;
      } else {
        if (teacherTemplate && typeof teacherTemplate.permissions[def.anahtar] === 'boolean') {
          result[def.anahtar] = teacherTemplate.permissions[def.anahtar];
        } else {
          result[def.anahtar] = def.defaultForTeacher;
        }
      }
    }

    // Legacy key senkronizasyonu
    if (def.legacyKey && typeof result[def.legacyKey] !== 'boolean') {
      result[def.legacyKey] = result[def.anahtar];
    }
  }

  if (!result.examResultsScope) {
    result.examResultsScope =
      normRole === 'SUPERADMIN' || normRole === 'SCHOOL_ADMIN' || normRole === 'STAFF'
        ? 'TUM_OKUL'
        : teacherTemplate?.permissions?.examResultsScope || 'KENDI_SUBELERI';
  }

  return result;
}

/**
 * Belirli bir yetki anahtarının açık olup olmadığını kontrol eder.
 * Eğer bağımsız öğretmen oturumu ise her zaman true döner!
 */
export function hasPermissionKey(
  userSessionOrPerms: any,
  permissionKey: string,
  activeSchool?: any
): boolean {
  if (!userSessionOrPerms) return true; // Oturum bilgisi yoksa (yerel/bağımsız) kısıtlama yapma

  // Eğer doğrudan bir UserSession nesnesi geldiyse ve bağımsız öğretmense kısıtlama yok
  if (
    ('userId' in userSessionOrPerms || 'username' in userSessionOrPerms || 'isIndependent' in userSessionOrPerms) &&
    isIndependentTeacherSession(userSessionOrPerms, activeSchool)
  ) {
    return true;
  }

  const role = userSessionOrPerms.role;
  const isInstAdmin = userSessionOrPerms.isInstitutionAdmin;
  const rawPerms =
    userSessionOrPerms.permissions ??
    userSessionOrPerms.permissionsJson ??
    userSessionOrPerms;

  const effective = resolveEffectivePermissions(role, rawPerms, isInstAdmin);
  return effective[permissionKey] !== false;
}

/**
 * Bir izin anahtarı değiştirildiğinde ilişkili bağımlılıkları ve legacy anahtarları senkronize eder.
 * Örn: ogretmen.manage açılırsa ogretmen.view da otomatik açılır; ogretmen.view kapatılırsa ogretmen.manage da kapanır.
 */
export function togglePermissionWithDependencies(
  currentPerms: Record<string, any>,
  key: string,
  newValue: boolean,
  role: string = 'STAFF'
): Record<string, any> {
  const updated = resolveEffectivePermissions(role, currentPerms, false);
  updated[key] = newValue;

  // Legacy anahtar senkronizasyonu
  const def = PERMISSION_CATALOG.find((d) => d.anahtar === key);
  if (def?.legacyKey) {
    updated[def.legacyKey] = newValue;
    if (def.legacyKey === 'canMessageStudents') {
      updated.canMessageParents = newValue;
    }
  }

  // Bağımlılık kuralları (Manage açılırsa View da açılır; View kapanırsa Manage da kapanır)
  const pairs: Array<[string, string]> = [
    ['ogretmen.view', 'ogretmen.manage'],
    ['ogrenci.view', 'ogrenci.manage'],
    ['sinav.sonuc.view', 'optik.okuma'],
    ['kelebek.view', 'kelebek.planlama'],
    ['program.view', 'program.manage'],
    ['nobet.view', 'nobet.manage'],
  ];

  for (const [viewKey, manageKey] of pairs) {
    if (key === manageKey && newValue === true) {
      updated[viewKey] = true;
      const vDef = PERMISSION_CATALOG.find((d) => d.anahtar === viewKey);
      if (vDef?.legacyKey) updated[vDef.legacyKey] = true;
    } else if (key === viewKey && newValue === false) {
      updated[manageKey] = false;
      const mDef = PERMISSION_CATALOG.find((d) => d.anahtar === manageKey);
      if (mDef?.legacyKey) updated[mDef.legacyKey] = false;
    }
  }

  // Özel şablon etiketi manuel değişiklikte "Özel Yetki" olarak güncellenir
  updated.presetName = 'Özel Yetkilendirme';
  return updated;
}

/**
 * Gruplanmış yetki listesini döndürür
 */
export function getGroupedPermissionCatalog(): Array<{
  grup: string;
  items: PermissionDefinition[];
}> {
  const groupsMap = new Map<string, PermissionDefinition[]>();
  for (const item of PERMISSION_CATALOG) {
    const list = groupsMap.get(item.grup) || [];
    list.push(item);
    groupsMap.set(item.grup, list);
  }
  return Array.from(groupsMap.entries()).map(([grup, items]) => ({ grup, items }));
}

