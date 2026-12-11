/**
 * Günlük Nöbetçi Ders Görevlendirme Servisi
 * - Okul idaresi: gelmeyen öğretmenin dersine nöbetçi atar / kaldırır, gelmeme nedenini günceller.
 * - Öğretmen: kendisine atanan nöbetçi derslerini (veri eşitleme gerektirmeden) anlık sorgular.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, getAuthToken } from './apiClient';
import { loadSchoolSnapshotFromStorage } from './schoolSnapshotService';
import { isTeacherMatch } from '../utils/teacherUtils';

const MY_DUTY_DAYS_CACHE_KEY = '@my_duty_days_cache';

export interface MyDutyDayItem {
  id: string;
  schoolId: string;
  teacherName: string;
  dutyPlace: string;
  dayOfWeek: number; // 1=Pazartesi .. 7=Pazar
  date?: string | null;
}

export interface DutySubstitutionItem {
  id: string;
  schoolId: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: number;
  lessonHour: number;
  className: string;
  lessonName: string;
  absentTeacherName: string;
  absenceReason: string;
  substituteTeacherName: string;
  dutyPlace: string;
  assignmentType?: 'ALL_DAY' | 'SINGLE_LESSON';
  updatedAt?: string;
}

/**
 * Hafta içi gün indeksine (1=Pzt..5=Cuma) karşılık gelen tarihi (YYYY-MM-DD) döner.
 * Hafta sonu işlem yapılıyorsa bir sonraki haftanın ilgili günü kabul edilir.
 */
export function getDutyDateForWeekday(dayIndex: number, ref: Date = new Date()): string {
  const jsDay = ref.getDay(); // 0=Pazar
  const current = jsDay === 0 ? 7 : jsDay;
  const base = new Date(ref);
  if (current >= 6) {
    // Cumartesi / Pazar: gelecek haftanın Pazartesi'sini baz al
    base.setDate(base.getDate() + (8 - current));
    base.setDate(base.getDate() + (dayIndex - 1));
  } else {
    base.setDate(base.getDate() + (dayIndex - current));
  }
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function hasServerSession(): Promise<boolean> {
  const token = await getAuthToken();
  return !!token && token !== 'offline_token';
}

export async function fetchSchoolSubstitutions(schoolId: string, date: string): Promise<DutySubstitutionItem[]> {
  if (!schoolId) return [];
  const res = await apiRequest<any>(
    `schools/${schoolId}/substitutions?date=${encodeURIComponent(date)}`,
    'GET',
    undefined,
    false,
    true
  );
  const payload = res.data?.data ?? res.data;
  if (res.success && Array.isArray(payload)) return payload;
  return [];
}

export async function saveSubstitution(
  schoolId: string,
  payload: Omit<DutySubstitutionItem, 'id' | 'schoolId' | 'updatedAt'>
): Promise<{ success: boolean; data?: DutySubstitutionItem; error?: string }> {
  const res = await apiRequest<any>(`schools/${schoolId}/substitutions`, 'POST', payload);
  if (res.success && res.data?.data) return { success: true, data: res.data.data };
  return { success: false, error: res.error || 'Görevlendirme kaydedilemedi.' };
}

export async function deleteSubstitution(schoolId: string, id: string): Promise<boolean> {
  const res = await apiRequest<any>(`schools/${schoolId}/substitutions/${id}`, 'DELETE');
  return !!res.success;
}

const DUTY_STATS_START_KEY_PREFIX = '@duty_stats_start_date_';

export interface AbsentTeacherStatItem {
  teacherName: string;
  absentDaysCount: number;
  filledLessonsCount: number;
  dates: string[];
}

export interface SubstituteTeacherStatItem {
  teacherName: string;
  filledLessonsCount: number;
  activeDaysCount: number;
  dates: string[];
}

export interface DutyStatsRangeResponse {
  startDate: string;
  endDate: string;
  totalRecords: number;
  absentStats: AbsentTeacherStatItem[];
  substituteStats: SubstituteTeacherStatItem[];
  records: DutySubstitutionItem[];
}

export function getDefaultStatsStartDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function getSavedDutyStatsStartDate(schoolId?: string): Promise<string> {
  if (!schoolId) return getDefaultStatsStartDateStr();
  try {
    const saved = await AsyncStorage.getItem(`${DUTY_STATS_START_KEY_PREFIX}${schoolId}`);
    if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) return saved;
  } catch { }
  return getDefaultStatsStartDateStr();
}

export async function saveDutyStatsStartDate(schoolId: string, startDate: string): Promise<void> {
  if (!schoolId || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
  try {
    await AsyncStorage.setItem(`${DUTY_STATS_START_KEY_PREFIX}${schoolId}`, startDate);
  } catch { }
}

export async function fetchSubstitutionStatsRange(
  schoolId: string,
  startDate: string,
  endDate: string
): Promise<DutyStatsRangeResponse | null> {
  if (!schoolId) return null;
  const res = await apiRequest<any>(
    `schools/${schoolId}/substitutions/range?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
    'GET',
    undefined,
    false,
    true
  );
  if (res.success && res.data) {
    return {
      startDate: res.data.startDate || startDate,
      endDate: res.data.endDate || endDate,
      totalRecords: res.data.totalRecords || 0,
      absentStats: res.data.absentStats || [],
      substituteStats: res.data.substituteStats || [],
      records: res.data.records || [],
    };
  }
  return null;
}

export async function purgeSubstitutionsInRange(
  schoolId: string,
  startDate: string,
  endDate: string
): Promise<{ success: boolean; deletedCount: number; message?: string }> {
  if (!schoolId) return { success: false, deletedCount: 0, message: 'Okul seçilmedi.' };
  const res = await apiRequest<any>(
    `schools/${schoolId}/substitutions/range?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
    'DELETE'
  );
  if (res.success && res.data) {
    return {
      success: true,
      deletedCount: res.data.deletedCount ?? 0,
      message: res.data.message,
    };
  }
  return { success: false, deletedCount: 0, message: res.error || 'Kayıtlar temizlenemedi.' };
}

export async function updateSubstitutionReason(
  schoolId: string,
  date: string,
  absentTeacherName: string,
  absenceReason: string
): Promise<boolean> {
  if (!schoolId || !(await hasServerSession())) return false;
  const res = await apiRequest<any>(
    `schools/${schoolId}/substitutions/reason`,
    'PUT',
    { date, absentTeacherName, absenceReason },
    false,
    true
  );
  return !!res.success;
}

/**
 * Öğretmenin kendisine atanmış nöbetçi derslerini getirir (hafif, sessiz sorgu - polling için uygun).
 */
export async function fetchMySubstitutions(
  date: string,
  teacherName?: string,
  schoolId?: string
): Promise<DutySubstitutionItem[] | null> {
  if (!(await hasServerSession())) return [];
  const q = new URLSearchParams();
  q.append('date', date);
  if (teacherName) q.append('teacherName', teacherName.trim());
  if (schoolId) q.append('schoolId', schoolId);
  const res = await apiRequest<any>(`schools/substitutions/mine?${q.toString()}`, 'GET', undefined, false, true);
  if (res.success && res.data && Array.isArray(res.data.data)) return res.data.data;
  return null; // ağ hatası: mevcut listeyi koru
}

function normalizeDutyDayNumber(val: unknown): number {
  if (typeof val === 'number' && val >= 1 && val <= 7) return val;
  const s = String(val ?? '').trim().toLowerCase();
  const num = Number(s);
  if (!Number.isNaN(num) && num >= 1 && num <= 7) return num;
  if (s.includes('pazartesi') || s === 'pzt') return 1;
  if (s.includes('salı') || s.includes('sali') || s === 'sal') return 2;
  if (s.includes('çarşamba') || s.includes('carsamba') || s === 'çar') return 3;
  if (s.includes('perşembe') || s.includes('persembe') || s === 'per') return 4;
  if (s.includes('cuma') && !s.includes('cumartesi')) return 5;
  if (s.includes('cumartesi') || s === 'cmt') return 6;
  if (s.includes('pazar') || s === 'paz') return 7;
  return 1;
}

export async function loadCachedMyDutyDays(): Promise<MyDutyDayItem[]> {
  try {
    const raw = await AsyncStorage.getItem(MY_DUTY_DAYS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Öğretmenin kendi nöbetçi olduğu günleri sunucudan (yoksa yerel snapshot'tan) getirir.
 */
export async function fetchMyDutyDays(
  teacherName?: string,
  schoolId?: string
): Promise<MyDutyDayItem[] | null> {
  const saveCache = async (items: MyDutyDayItem[]) => {
    try {
      await AsyncStorage.setItem(MY_DUTY_DAYS_CACHE_KEY, JSON.stringify(items));
    } catch { }
  };

  if (await hasServerSession()) {
    const q = new URLSearchParams();
    if (teacherName) q.append('teacherName', teacherName.trim());
    if (schoolId) q.append('schoolId', schoolId);
    const res = await apiRequest<any>(`schools/duties/mine?${q.toString()}`, 'GET', undefined, false, true);
    if (res.success && res.data && Array.isArray(res.data.data)) {
      const normalized: MyDutyDayItem[] = res.data.data.map((d: any) => ({
        id: String(d.id ?? ''),
        schoolId: String(d.schoolId ?? schoolId ?? ''),
        teacherName: String(d.teacherName ?? ''),
        dutyPlace: String(d.dutyPlace ?? ''),
        dayOfWeek: normalizeDutyDayNumber(d.dayOfWeek),
        date: d.date ?? null,
      }));
      await saveCache(normalized);
      return normalized;
    }

    // Yedek: sunucuda yeni endpoint yoksa schoolId üzerinden genel nöbet listesini sorgula
    if (schoolId && teacherName) {
      const fallbackRes = await apiRequest<any[]>(`schools/${schoolId}/duties`, 'GET', undefined, false, true);
      if (fallbackRes.success && Array.isArray(fallbackRes.data)) {
        const filtered: MyDutyDayItem[] = fallbackRes.data
          .filter((d: any) => isTeacherMatch(teacherName, d.teacherName))
          .map((d: any) => ({
            id: String(d.id ?? ''),
            schoolId: String(d.schoolId ?? schoolId),
            teacherName: String(d.teacherName ?? ''),
            dutyPlace: String(d.dutyPlace ?? ''),
            dayOfWeek: normalizeDutyDayNumber(d.dayOfWeek),
            date: d.date ?? null,
          }));
        await saveCache(filtered);
        return filtered;
      }
    }
  }

  // Çevrimdışı / ağ hatası durumunda yerel okul snapshot'ına bak
  if (schoolId && teacherName) {
    try {
      const snap = await loadSchoolSnapshotFromStorage(schoolId);
      if (snap?.duties && snap.duties.length > 0) {
        const fromSnap: MyDutyDayItem[] = snap.duties
          .filter((d) => isTeacherMatch(teacherName, d.teacherName))
          .map((d) => ({
            id: String(d.id ?? ''),
            schoolId,
            teacherName: String(d.teacherName ?? ''),
            dutyPlace: String(d.dutyPlace ?? ''),
            dayOfWeek: normalizeDutyDayNumber(d.dayOfWeek),
            date: d.date ?? null,
          }));
        await saveCache(fromSnap);
        return fromSnap;
      }
    } catch { }
  }

  return null;
}

