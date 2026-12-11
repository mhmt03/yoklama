import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApiBaseUrl, getApiPrefix } from './apiService';
import { KullaniciProfili } from '../types/models';
import { OptikSablon, OptikScanResponse, createPresetSablon } from '../types/optik';

const STORAGE_OPTIK_TEMPLATES = 'mgtest_optik_templates_v1';

async function loadLocalTemplates(): Promise<OptikSablon[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_OPTIK_TEMPLATES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveLocalTemplates(list: OptikSablon[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_OPTIK_TEMPLATES, JSON.stringify(list));
}

export async function getOptikTemplates(user?: KullaniciProfili | null): Promise<OptikSablon[]> {
  try {
    const baseUrl = await getApiBaseUrl();
    const qs = user?.id ? `?kullaniciId=${user.id}` : '';
    const res = await fetch(`${baseUrl}${getApiPrefix()}/optik/templates${qs}`);
    if (res.ok) {
      const data = (await res.json()) as OptikSablon[];
      if (Array.isArray(data) && data.length > 0) {
        await saveLocalTemplates(data);
        return data;
      }
    }
  } catch {}

  const local = await loadLocalTemplates();
  if (local.length > 0) return local;
  return [createPresetSablon('quiz'), createPresetSablon('tyt')];
}

export async function saveOptikTemplate(
  sablon: OptikSablon,
  user?: KullaniciProfili | null
): Promise<OptikSablon> {
  let saved = { ...sablon };
  try {
    const baseUrl = await getApiBaseUrl();
    const res = await fetch(`${baseUrl}${getApiPrefix()}/optik/templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kullaniciId: user?.id && user.id > 0 ? user.id : null,
        sablon,
      }),
    });
    if (res.ok) {
      saved = (await res.json()) as OptikSablon;
    }
  } catch {}

  const local = await loadLocalTemplates();
  const idx = local.findIndex(
    (x) => (saved.id && x.id === saved.id) || x.sablonKodu === saved.sablonKodu
  );
  if (idx >= 0) local[idx] = saved;
  else local.unshift(saved);
  await saveLocalTemplates(local);
  return saved;
}

export async function deleteOptikTemplate(sablon: OptikSablon): Promise<void> {
  if (sablon.id) {
    try {
      const baseUrl = await getApiBaseUrl();
      await fetch(`${baseUrl}${getApiPrefix()}/optik/templates/${sablon.id}`, { method: 'DELETE' });
    } catch {}
  }
  const local = (await loadLocalTemplates()).filter(
    (x) => x.sablonKodu !== sablon.sablonKodu && (!sablon.id || x.id !== sablon.id)
  );
  await saveLocalTemplates(local);
}

export async function scanOptikImages(
  sablon: OptikSablon,
  images: { fileName: string; base64Data: string; qrData?: string }[],
  separator: string = ';',
  readStudentFromQr: boolean = true
): Promise<OptikScanResponse> {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/optik/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sablon,
      images,
      separator,
      readStudentFromQr,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Optik okuma hatası (${res.status})`);
  }
  return data as OptikScanResponse;
}

export async function getBridgeSession(token: string) {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/bridge/exam-session/${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Köprü oturumu alınamadı.');
  }
  return data;
}

export async function pushBridgeTemplate(
  sessionToken: string,
  sablonKodu: string,
  sablonJson: string
) {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/bridge/push-template`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken, sablonKodu, sablonJson }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Şablon Öğretmen Ajandasına bağlanamadı.');
  }
  return data;
}

export async function pushBridgeResults(
  sessionToken: string,
  sablonKodu: string,
  results: any[]
) {
  const baseUrl = await getApiBaseUrl();
  const res = await fetch(`${baseUrl}${getApiPrefix()}/bridge/push-results`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionToken, sablonKodu, results }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Sonuçlar Öğretmen Ajandasına aktarılamadı.');
  }
  return data;
}
