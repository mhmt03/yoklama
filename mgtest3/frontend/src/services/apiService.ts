import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Ders, ExportAyarlari, Kazanim, Konu, KullaniciProfili, Soru } from '../types/models';

const STORAGE_API_URL = 'mgtest_api_base_url';
const STORAGE_USER = 'mgtest_current_user';
export const DEFAULT_API_BASE_URL = 'http://mehmetg.tryasp.net';

export function getApiPrefix(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname.startsWith('/mgtest')) {
    return '/api/mgtest';
  }
  return '/api';
}

export async function getApiBaseUrl(): Promise<string> {
  const saved = await AsyncStorage.getItem(STORAGE_API_URL);
  if (saved) return saved.replace(/\/+$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_API_BASE_URL;
}

export async function setApiBaseUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_API_URL, url.trim().replace(/\/+$/, ''));
}

export async function getSavedUser(): Promise<KullaniciProfili | null> {
  const raw = await AsyncStorage.getItem(STORAGE_USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as KullaniciProfili;
  } catch {
    return null;
  }
}

export async function saveUser(user: KullaniciProfili | null): Promise<void> {
  if (!user) {
    await AsyncStorage.removeItem(STORAGE_USER);
  } else {
    await AsyncStorage.setItem(STORAGE_USER, JSON.stringify(user));
  }
}

export async function apiLogin(kullaniciAdi: string, sifre: string): Promise<KullaniciProfili> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciAdi, sifre }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Giriş başarısız (${res.status})`);
  }
  await saveUser(data);
  return data;
}

export async function apiRegister(payload: {
  kullaniciAdi: string;
  sifre: string;
  ad: string;
  soyad: string;
  email: string;
}): Promise<KullaniciProfili> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Kayıt başarısız (${res.status})`);
  }
  await saveUser(data);
  return data;
}

export async function apiUpdateProfile(payload: {
  id: number;
  kullaniciAdi: string;
  ad: string;
  soyad: string;
  email: string;
  yeniSifre?: string;
}): Promise<KullaniciProfili> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/auth/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Profil güncellenemedi (${res.status})`);
  }
  await saveUser(data);
  return data;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function exportWordFromServer(
  sorular: Soru[],
  ayarlar: ExportAyarlari,
  grupHarfi?: string
): Promise<void> {
  const baseUrl = await getApiBaseUrl();

  const mappedSorular = sorular.map((s) => ({
    id: s.id || 0,
    soruMetni: s.soruMetni || '',
    soruResmi: s.soruResmi || null,
    soruMetniAyriMi: s.soruMetniAyriMi,
    sikkarAyriMi: s.sikkarAyriMi,
    dogruCevapSikki: s.dogruSik || 'A',
    aSikkiMetni: s.siklar?.A || '',
    bSikkiMetni: s.siklar?.B || '',
    cSikkiMetni: s.siklar?.C || '',
    dSikkiMetni: s.siklar?.D || '',
    eSikkiMetni: s.siklar?.E || '',
    zorlukSeviye: s.zorlukSeviye || 'orta',
    kaynak: s.kaynak || '',
    dersId: s.dersId || 1,
    konuId: s.konuId || 1,
    kazanimId: s.kazanimId || 1,
    Ders: { DersAdi: s.dersAdi || '' },
    Konu: { KonuAdi: s.konuAdi || '' },
    Kazanim: { KazanimAdi: s.kazanimAdi || '' },
  }));

  const baslik = grupHarfi ? `${ayarlar.baslik} - ${grupHarfi} KİTAPÇIĞI` : ayarlar.baslik;
  const payload = {
    Sorular: mappedSorular,
    Type: 'docx',
    SutunSayisi: ayarlar.sutunSayisi,
    Baslik: baslik,
    AltBilgi: ayarlar.altBilgi || '',
    AnahtarEkle: ayarlar.anahtarli,
    DetayliCevapAnahtari: ayarlar.detayliCevapAnahtari,
    GosterOgrenciBilgi: ayarlar.gosterOgrenciBilgi,
    GosterSayfaNo: ayarlar.gosterSayfaNo,
    GosterUstAltBilgi: ayarlar.gosterUstAltBilgi,
    Hizalama: ayarlar.hizalama,
    ResimBoyutu: ayarlar.resimBoyutu,
    OptimizasyonOlsunMu: false,
    SoruBoslukSatir: ayarlar.soruBoslukSatir || 0,
    AnahtarKonum: ayarlar.anahtarKonum || 'yeniSayfa',
    LogoBase64: ayarlar.logoBase64 || null,
  };

  const res = await fetch(`${baseUrl}/mgtest/ExportCart`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Sunucu Hatası (${res.status}): ${errText || res.statusText}`);
  }

  const safeTitle = (ayarlar.baslik || 'Sinav').replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_');
  const suffix = grupHarfi ? `_Grup_${grupHarfi}` : '';
  const fileName = `${safeTitle}_${ayarlar.sutunSayisi}Sutun${suffix}_${Date.now()}.docx`;

  if (Platform.OS === 'web') {
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } else {
    const buffer = await res.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const localUri = `${FileSystem.documentDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(localUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(localUri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        dialogTitle: 'Word Sınav Belgesini Paylaş / Kaydet',
      });
    }
  }
}

function adminHeaders(user: KullaniciProfili, json = true): Record<string, string> {
  const h: Record<string, string> = {
    'X-Admin-Id': String(user.id),
    'X-Admin-User': user.kullaniciAdi,
  };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

export interface AdminUserItem {
  id: number;
  kullaniciAdi: string;
  ad: string;
  soyad: string;
  email: string;
  kullaniciTuru: string;
  aktifMi: boolean;
  kayitTarihi: string;
  sonKullanmaTarihi: string;
  veriTabanSifresi: string;
  soruBankasiYetkisi?: boolean;
  optikTasarimYetkisi?: boolean;
  optikOkumaYetkisi?: boolean;
}

export async function adminGetUsers(admin: KullaniciProfili): Promise<AdminUserItem[]> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/users`, { headers: adminHeaders(admin) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kullanıcılar alınamadı (${res.status})`);
  return data;
}

export async function adminSaveUser(
  admin: KullaniciProfili,
  payload: {
    id?: number;
    kullaniciAdi: string;
    ad: string;
    soyad: string;
    email: string;
    kullaniciTuru: string;
    aktifMi: boolean;
    sonKullanmaTarihi?: string;
    yeniSifre?: string;
    soruBankasiYetkisi?: boolean;
    optikTasarimYetkisi?: boolean;
    optikOkumaYetkisi?: boolean;
  }
): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/users`, {
    method: 'POST',
    headers: adminHeaders(admin),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kullanıcı kaydedilemedi (${res.status})`);
}

export async function adminExtendUser(admin: KullaniciProfili, id: number, ay: number, gun?: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/users/${id}/extend`, {
    method: 'POST',
    headers: adminHeaders(admin),
    body: JSON.stringify({ ay, gun }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Süre uzatılamadı (${res.status})`);
}

export async function adminDeleteUser(admin: KullaniciProfili, id: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/users/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(admin),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kullanıcı silinemedi (${res.status})`);
}

export async function adminGetLogs(admin: KullaniciProfili, type: 'site' | 'files'): Promise<string> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/logs/${type}`, { headers: adminHeaders(admin) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Loglar alınamadı (${res.status})`);
  return data.content || '';
}

export async function adminClearLogs(admin: KullaniciProfili, type: 'site' | 'files'): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/logs/${type}/clear`, {
    method: 'POST',
    headers: adminHeaders(admin),
  });
  if (!res.ok) throw new Error(`Loglar temizlenemedi (${res.status})`);
}

export async function adminUpdateFilePassword(
  admin: KullaniciProfili,
  dosyaId: string,
  yeniSifre: string
): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/logs/files/password`, {
    method: 'POST',
    headers: adminHeaders(admin),
    body: JSON.stringify({ dosyaId, yeniSifre }),
  });
  if (!res.ok) throw new Error(`Dosya şifresi güncellenemedi (${res.status})`);
}

export async function adminGetAllBanks(admin: KullaniciProfili): Promise<any[]> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/banks`, { headers: adminHeaders(admin) });
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error(data.message || `Bankalar alınamadı (${res.status})`);
  return data;
}

export async function adminOpenMgFile(
  admin: KullaniciProfili,
  formData: FormData
): Promise<any> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/banks/open-mg`, {
    method: 'POST',
    headers: adminHeaders(admin, false),
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Banka açılamadı (${res.status})`);
  return data;
}

export async function adminAnalyzeSchema(
  admin: KullaniciProfili,
  formData: FormData
): Promise<any> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/convert/analyze`, {
    method: 'POST',
    headers: adminHeaders(admin, false),
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.mesaj || data.message || `Şema analiz edilemedi (${res.status})`);
  return data;
}

export async function adminConvertBank(
  admin: KullaniciProfili,
  formData: FormData
): Promise<any> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/convert/run`, {
    method: 'POST',
    headers: adminHeaders(admin, false),
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.mesaj || data.message || `Dönüştürme başarısız (${res.status})`);
  return data;
}

export async function adminDownloadConvertedBank(
  admin: KullaniciProfili,
  dosyaId: string,
  fileName: string
): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/admin/convert/download/${dosyaId}`, {
    headers: adminHeaders(admin, false),
  });
  if (!res.ok) throw new Error(`Dosya indirilemedi (${res.status})`);

  if (Platform.OS === 'web') {
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.mg') ? fileName : `${fileName}.mg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } else {
    const buffer = await res.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const safeName = fileName.endsWith('.mg') ? fileName : `${fileName}.mg`;
    const localUri = `${FileSystem.documentDirectory}${safeName}`;
    await FileSystem.writeAsStringAsync(localUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(localUri);
    }
  }
}

export interface UserCurriculum {
  dersler: Ders[];
  konular: Konu[];
  kazanimlar: Kazanim[];
}

const curriculumCacheKey = (kullaniciId: number) => `mgtest_user_curriculum_${kullaniciId}`;

export async function getCachedUserCurriculum(kullaniciId: number): Promise<UserCurriculum | null> {
  const raw = await AsyncStorage.getItem(curriculumCacheKey(kullaniciId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserCurriculum;
  } catch {
    return null;
  }
}

async function setCachedUserCurriculum(kullaniciId: number, data: UserCurriculum): Promise<void> {
  await AsyncStorage.setItem(curriculumCacheKey(kullaniciId), JSON.stringify(data));
}

export async function fetchUserCurriculum(kullaniciId: number): Promise<UserCurriculum> {
  try {
    const baseUrl = await getApiBaseUrl();
    const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/${kullaniciId}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Müfredat alınamadı (${res.status})`);
    const result: UserCurriculum = {
      dersler: Array.isArray(data.dersler) ? data.dersler : [],
      konular: Array.isArray(data.konular) ? data.konular : [],
      kazanimlar: Array.isArray(data.kazanimlar)
        ? data.kazanimlar.map((kz: any) => ({ id: kz.id, konuId: kz.konuId, kazanimAdi: kz.kazanimAdi }))
        : [],
    };
    await setCachedUserCurriculum(kullaniciId, result);
    return result;
  } catch (err) {
    const cached = await getCachedUserCurriculum(kullaniciId);
    if (cached) return cached;
    throw err;
  }
}

export async function apiAddDers(kullaniciId: number, dersAdi: string): Promise<Ders> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/ders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, dersAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Ders eklenemedi (${res.status})`);
  return data;
}

export async function apiUpdateDers(id: number, kullaniciId: number, dersAdi: string): Promise<Ders> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/ders/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, dersAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Ders güncellenemedi (${res.status})`);
  return data;
}

export async function apiDeleteDers(id: number, kullaniciId: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/ders/${id}?kullaniciId=${kullaniciId}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Ders silinemedi (${res.status})`);
}

export async function apiAddKonu(kullaniciId: number, dersId: number, konuAdi: string): Promise<Konu> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/konu`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, dersId, konuAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Konu eklenemedi (${res.status})`);
  return data;
}

export async function apiUpdateKonu(id: number, kullaniciId: number, konuAdi: string): Promise<Konu> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/konu/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, konuAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Konu güncellenemedi (${res.status})`);
  return data;
}

export async function apiDeleteKonu(id: number, kullaniciId: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/konu/${id}?kullaniciId=${kullaniciId}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Konu silinemedi (${res.status})`);
}

export async function apiAddKazanim(
  kullaniciId: number,
  dersId: number,
  konuId: number,
  kazanimAdi: string
): Promise<Kazanim> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/kazanim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, dersId, konuId, kazanimAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kazanım eklenemedi (${res.status})`);
  return { id: data.id, konuId: data.konuId, kazanimAdi: data.kazanimAdi };
}

export async function apiUpdateKazanim(id: number, kullaniciId: number, kazanimAdi: string): Promise<Kazanim> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/kazanim/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kullaniciId, kazanimAdi }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kazanım güncellenemedi (${res.status})`);
  return { id: data.id, konuId: data.konuId, kazanimAdi: data.kazanimAdi };
}

export async function apiDeleteKazanim(id: number, kullaniciId: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/curriculum/kazanim/${id}?kullaniciId=${kullaniciId}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Kazanım silinemedi (${res.status})`);
}

export interface SavedTestItem {
  id: number;
  kullaniciId: number;
  testAdi: string;
  dersAdi?: string | null;
  soruSayisi: number;
  grupSayisi: number;
  cevapAnahtariA: string;
  cevapAnahtariB?: string | null;
  cevapAnahtariC?: string | null;
  cevapAnahtariD?: string | null;
  olusturmaTarihi?: string;
  guncellemeTarihi?: string;
  soruDetaylari?: {
    soruNo: number;
    dersAdi: string;
    konuAdi: string;
    kazanimAdi: string;
    dogruSik: string;
  }[];
}

export async function getSavedTests(kullaniciId: number): Promise<SavedTestItem[]> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/tests?kullaniciId=${kullaniciId}`);
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error(data.message || `Kayıtlı testler alınamadı (${res.status})`);
  return Array.isArray(data) ? data : [];
}

export async function saveSavedTest(payload: {
  id?: number;
  kullaniciId: number;
  testAdi: string;
  dersAdi?: string;
  soruSayisi: number;
  grupSayisi: number;
  cevapAnahtariA: string;
  cevapAnahtariB?: string;
  cevapAnahtariC?: string;
  cevapAnahtariD?: string;
}): Promise<SavedTestItem> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/tests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Test kaydedilemedi (${res.status})`);
  return data as SavedTestItem;
}

export async function deleteSavedTest(id: number, kullaniciId: number): Promise<void> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/tests/${id}?kullaniciId=${kullaniciId}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Test silinemedi (${res.status})`);
}

export async function parseTestFromMgFile(
  asset: { uri: string; name?: string; mimeType?: string; file?: any },
  sifre?: string
): Promise<SavedTestItem> {
  const baseUrl = await getApiBaseUrl();
  const form = new FormData();
  if (Platform.OS === 'web') {
    if (asset.file) {
      form.append('dosya', asset.file);
    } else {
      const blob = await (await fetch(asset.uri)).blob();
      form.append('dosya', blob, asset.name || 'test.mg');
    }
  } else {
    form.append('dosya', {
      uri: asset.uri,
      name: asset.name || 'test.mg',
      type: asset.mimeType || 'application/octet-stream',
    } as any);
  }
  if (sifre && sifre.trim()) {
    form.append('sifre', sifre.trim());
  }

  const res = await fetch(`${baseUrl}${getApiPrefix()}/tests/from-mg`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `.mg dosyası okunamadı (${res.status})`);
  return data as SavedTestItem;
}


