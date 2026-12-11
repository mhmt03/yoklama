import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

export const getPlatformDefaultApiUrl = (): string => {
  // Web Ortamı
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const port = window.location.port;
      const hostname = window.location.hostname;
      const isLocalWeb = ['8081', '19006', '3000'].includes(port) || hostname === 'localhost' || hostname === '127.0.0.1';
      if (isLocalWeb) {
        // Yerel web geliştirme (localhost:8081): Yerel .NET API'sine bağlan (localhost:5079)
        return 'http://localhost:5079/api';
      }
      // Production web: her zaman https:// kullan (IIS HTTP->HTTPS yönlendirmesinde Authorization başlığı silinmesini önler)
      const proto = window.location.protocol === 'https:' ? 'https:' : (hostname.includes('runasp.net') || hostname.includes('siteasp.net') ? 'https:' : window.location.protocol);
      return `${proto}//${window.location.host}/api`;
    }
    return 'http://localhost:5079/api';
  }

  // Mobil Geliştirme (Expo Go / Emülatör / BlueStacks / Gerçek Cihaz) Modu
  if (isDev) {
    // Expo Go ile bağlanan bilgisayarın yerel IP adresini tespit et (BlueStacks, telefon ve tüm cihazlar için)
    const hostUri = Constants.expoConfig?.hostUri || (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const hostIp = hostUri.split(':')[0];
      if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
        return `http://${hostIp}:5079/api`;
      }
    }

    if (Platform.OS === 'android') {
      // Android Studio QEMU fallback
      return 'http://10.0.2.2:5079/api';
    }
    return 'http://localhost:5079/api';
  }

  // Canlı / Canlı Yayın (Release APK / Prod)
  return 'https://ogretmenajanda.runasp.net/api';
};

// Varsayılan API URL'i
export const DEFAULT_API_URL = getPlatformDefaultApiUrl();


const TOKEN_KEY = '@ogretmen_ajanda_jwt_token';
const USER_KEY = '@ogretmen_ajanda_active_user';
const API_URL_KEY = '@ogretmen_ajanda_api_url';

export interface AffiliatedSchool {
  id: string;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export interface UserSession {
  userId: string;
  username: string;
  fullName: string;
  role: 'SUPERADMIN' | 'SCHOOL_ADMIN' | 'STAFF' | 'TEACHER' | 'STUDENT' | 'PARENT';
  schoolId?: string;
  schoolCode?: string;
  schoolName?: string;
  customerId?: string;
  relationId?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  licenseExpiresAt?: string;
  assignedClasses?: string[] | string;
  assignedLessons?: string[] | string;
  permissionsJson?: string;
  permissions?: Record<string, any>;
  isInstitutionAdmin?: boolean;
  isIndependent?: boolean;
  affiliatedSchools?: AffiliatedSchool[];
}

export async function getBaseApiUrl(): Promise<string> {
  const customUrl = await AsyncStorage.getItem(API_URL_KEY);
  let url = customUrl || getPlatformDefaultApiUrl();
  // HTTP -> HTTPS otomatik yükseltme (Sunucu 307/301 yönlendirmesinde Authorization başlığı düşmesini önler)
  if (url.startsWith('http://') && !url.includes('localhost') && !url.includes('127.0.0.1') && !url.includes('10.0.2.2') && !url.includes(':5079')) {
    url = url.replace('http://', 'https://');
  }
  return url;
}

export async function setBaseApiUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(API_URL_KEY, url);
}

export async function saveAuthToken(token: string, user: UserSession): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
}

export async function getAuthToken(): Promise<string | null> {
  return await AsyncStorage.getItem(TOKEN_KEY);
}

export async function getActiveUserSession(): Promise<UserSession | null> {
  const json = await AsyncStorage.getItem(USER_KEY);
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function updateActiveUserSession(
  updater: (prev: UserSession) => UserSession
): Promise<UserSession | null> {
  const current = await getActiveUserSession();
  if (!current) return null;
  const updated = updater(current);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(updated));
  return updated;
}

export async function clearAuthSession(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY);
  await AsyncStorage.removeItem(USER_KEY);
  await AsyncStorage.removeItem('active_teacher_name').catch(() => { });
}

const IMPERSONATION_BACKUP_KEY = '@ogretmen_ajanda_impersonator_backup';

export interface ImpersonationBackup {
  token: string;
  user: UserSession;
  role: string;
  targetName: string;
  targetRole: string;
}

export async function saveImpersonationBackup(backup: ImpersonationBackup): Promise<void> {
  await AsyncStorage.setItem(IMPERSONATION_BACKUP_KEY, JSON.stringify(backup));
}

export async function getImpersonationBackup(): Promise<ImpersonationBackup | null> {
  try {
    const raw = await AsyncStorage.getItem(IMPERSONATION_BACKUP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function clearImpersonationBackup(): Promise<void> {
  await AsyncStorage.removeItem(IMPERSONATION_BACKUP_KEY).catch(() => { });
}

export function isLocalIndependentToken(token: string | null | undefined): boolean {
  return token === 'independent_teacher_local' || token === 'independent_token';
}

export function isJwtExpired(token: string | null | undefined): boolean {
  if (!token || token === 'offline_token') return true;
  if (isLocalIndependentToken(token)) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    let decoded = '';
    if (typeof atob === 'function') {
      decoded = atob(base64);
    } else {
      const globalBuffer = (globalThis as any)?.Buffer;
      if (globalBuffer) {
        decoded = globalBuffer.from(base64, 'base64').toString('binary');
      }
    }
    if (!decoded) return false;
    const payload = JSON.parse(decoded);
    if (payload.exp && typeof payload.exp === 'number') {
      return Date.now() >= (payload.exp - 30) * 1000;
    }
    return false;
  } catch {
    return false;
  }
}

export function getClientDeviceInfo(): { device: 'PC' | 'Mobil'; platform: string } {
  let device: 'PC' | 'Mobil' = 'PC';
  let platform = 'PC (Web)';

  if (Platform.OS === 'android') {
    device = 'Mobil';
    platform = 'Mobil (Android Uygulaması)';
  } else if (Platform.OS === 'ios') {
    device = 'Mobil';
    platform = 'Mobil (iOS Uygulaması)';
  } else if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const isMobileWeb = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
      if (isMobileWeb) {
        device = 'Mobil';
        if (/Android/i.test(ua)) platform = 'Mobil (Android Web)';
        else if (/iPhone|iPad|iPod/i.test(ua)) platform = 'Mobil (iOS Web)';
        else platform = 'Mobil (Mobil Tarayıcı)';
      } else {
        device = 'PC';
        if (/Windows/i.test(ua)) platform = 'PC (Windows Web)';
        else if (/Macintosh|Mac OS/i.test(ua)) platform = 'PC (macOS Web)';
        else if (/Linux/i.test(ua)) platform = 'PC (Linux Web)';
        else platform = 'PC (Web Tarayıcı)';
      }
    } else {
      device = 'PC';
      platform = 'PC (Web)';
    }
  } else if (Platform.OS === 'windows') {
    device = 'PC';
    platform = 'PC (Windows Masaüstü)';
  } else if (Platform.OS === 'macos') {
    device = 'PC';
    platform = 'PC (macOS Masaüstü)';
  }

  return { device, platform };
}

let lastPingTimestamp = 0;
export async function pingSessionHeartbeat(): Promise<void> {
  const now = Date.now();
  // 15 dakikada en fazla bir kez sinyal gönder
  if (now - lastPingTimestamp < 15 * 60 * 1000) return;

  const token = await getAuthToken();
  if (!token || token === 'offline_token' || isLocalIndependentToken(token) || isJwtExpired(token)) return;
  const session = await getActiveUserSession();
  if (!session?.userId || session?.isIndependent) return;

  lastPingTimestamp = now;
  try {
    await apiRequest('auth/session-ping', 'POST', undefined, false, true);
  } catch {}
}

// Genel API İstek Yöneticisi
export async function apiRequest<T = any>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: any,
  isFormData = false,
  silent = false
): Promise<{ success: boolean; data?: T; error?: string }> {
  try {
    const baseUrl = await getBaseApiUrl();
    const token = await getAuthToken();

    const url = `${baseUrl.replace(/\/+$/, '')}/${endpoint.replace(/^\/+/, '')}`;

    const headers: Record<string, string> = {};

    const devInfo = getClientDeviceInfo();
    headers['X-Client-Device'] = devInfo.device;
    headers['X-Client-Platform'] = devInfo.platform
      .replace(/ı/g, 'i')
      .replace(/İ/g, 'I')
      .replace(/ğ/g, 'g')
      .replace(/Ğ/g, 'G')
      .replace(/ü/g, 'u')
      .replace(/Ü/g, 'U')
      .replace(/ş/g, 's')
      .replace(/Ş/g, 'S')
      .replace(/ö/g, 'o')
      .replace(/Ö/g, 'O')
      .replace(/ç/g, 'c')
      .replace(/Ç/g, 'C')
      .replace(/[^\x20-\x7E]/g, '');

    if (isLocalIndependentToken(token)) {
      const cleanEp = endpoint.replace(/^\/+/, '').toLowerCase();
      const isPublicEndpoint =
        cleanEp.startsWith('version') ||
        cleanEp.startsWith('auth/login') ||
        cleanEp.startsWith('auth/student-login') ||
        cleanEp.startsWith('auth/lookup-institution') ||
        cleanEp.startsWith('health');
      if (!isPublicEndpoint) {
        return {
          success: false,
          error: 'Bağımsız yerel modda sunucu bağlantısı kullanılmaz.',
        };
      }
    }

    if (token && token !== 'offline_token' && !isLocalIndependentToken(token)) {
      if (isJwtExpired(token)) {
        await clearAuthSession();
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          await AsyncStorage.removeItem('@ogretmen_ajanda_user_role').catch(() => { });
          try { window.dispatchEvent(new CustomEvent('session-expired')); } catch { }
        }
        return {
          success: false,
          error: 'Sunucu oturumunuzun süresi doldu (401). Lütfen tekrar giriş yapınız.',
        };
      }
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (!isFormData) {
      headers['Content-Type'] = 'application/json';
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const isHeavyEndpoint = endpoint.includes('Backup') || endpoint.includes('Optik') || endpoint.includes('sync/');
    const timeoutMs = isHeavyEndpoint ? 30000 : 8000;
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: isFormData ? body : body ? JSON.stringify(body) : undefined,
        signal: controller ? controller.signal : undefined,
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    const text = await response.text();
    let data: any;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { rawText: text };
    }

    if (!response.ok) {
      if (!silent && !endpoint.includes('ai-usage')) {
        console.error(`[API HATA ${response.status}] ${method} ${url}:`, data?.message || data?.rawText || 'Detaysız yanıt');
      }
      if (response.status === 401) {
        if (isLocalIndependentToken(token)) {
          return {
            success: false,
            error: 'Bağımsız yerel modda sunucu oturumu gerekmez.',
          };
        }
        // Oturum süresi dolmuş veya token geçersiz
        await clearAuthSession();
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          await AsyncStorage.removeItem('@ogretmen_ajanda_user_role').catch(() => { });
          try { window.dispatchEvent(new CustomEvent('session-expired')); } catch { }
        }
        return {
          success: false,
          error: data.message || 'Sunucu oturumunuz doğrulanamadı veya süresi doldu (401). Lütfen tekrar giriş yapınız.',
        };
      }
      return {
        success: false,
        error: data.message || `Sunucu Hatası (${response.status})`,
      };
    }

    return { success: true, data };
  } catch (err: any) {
    console.error(`[API BAĞLANTI HATASI] ${method} ${endpoint}:`, err?.message || err);
    return {
      success: false,
      error: err.message || 'Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol edin.',
    };
  }
}

export async function getActiveSchoolId(): Promise<string | undefined> {
  const session = await getActiveUserSession();
  if (session?.schoolId) return session.schoolId;
  if (session?.affiliatedSchools && session.affiliatedSchools.length > 0) {
    return session.affiliatedSchools[0].id;
  }
  return undefined;
}

export async function apiGet<T = any>(endpoint: string): Promise<T | null> {
  const res = await apiRequest<T>(endpoint.replace(/^\//, ''), 'GET');
  if (res.success && res.data !== undefined) return res.data as T;
  return null;
}

export async function apiPost<T = any>(endpoint: string, body?: any): Promise<T | null> {
  const res = await apiRequest<T>(endpoint.replace(/^\//, ''), 'POST', body);
  if (res.success && res.data !== undefined) return res.data as T;
  return null;
}

export async function apiPut<T = any>(endpoint: string, body?: any): Promise<T | null> {
  const res = await apiRequest<T>(endpoint.replace(/^\//, ''), 'PUT', body);
  if (res.success && res.data !== undefined) return res.data as T;
  return null;
}

export async function apiDelete<T = any>(endpoint: string): Promise<T | null> {
  const res = await apiRequest<T>(endpoint.replace(/^\//, ''), 'DELETE');
  if (res.success && res.data !== undefined) return res.data as T;
  return null;
}

