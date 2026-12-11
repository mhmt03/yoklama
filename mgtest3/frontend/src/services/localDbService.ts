import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { BankaDetay, BankaOzeti, Ders, Kazanim, Konu, SepetSoru, Soru } from '../types/models';
import { getApiBaseUrl, getApiPrefix, getSavedUser } from './apiService';
import {
  createNativeMgFile,
  getMgDirectory,
  readNativeMgFile,
  syncNativeMgFile,
} from './nativeSqlite';

const STORAGE_BANKS_INDEX = 'mgtest_local_banks_index';
const STORAGE_BANK_PREFIX = 'mgtest_bank_data_';
const STORAGE_CART = 'mgtest_sepet_sorular';

const WEB_IDB_NAME = 'mgtest2_storage';
const WEB_IDB_STORE = 'kv';

function openWebIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(WEB_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(WEB_IDB_STORE)) {
        db.createObjectStore(WEB_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storageGetLarge(key: string): Promise<string | null> {
  if (Platform.OS === 'web' && typeof indexedDB !== 'undefined') {
    try {
      const db = await openWebIdb();
      const val = await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction(WEB_IDB_STORE, 'readonly');
        const store = tx.objectStore(WEB_IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => reject(req.error);
      });
      if (val !== null) return val;
    } catch {
      // Fallback to AsyncStorage below
    }
  }
  return AsyncStorage.getItem(key);
}

async function storageSetLarge(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web' && typeof indexedDB !== 'undefined') {
    const db = await openWebIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WEB_IDB_STORE, 'readwrite');
      const store = tx.objectStore(WEB_IDB_STORE);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    // Eski localStorage kaydını temizle ki 5MB kota dolmasın
    AsyncStorage.removeItem(key).catch(() => {});
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function storageRemoveLarge(key: string): Promise<void> {
  if (Platform.OS === 'web' && typeof indexedDB !== 'undefined') {
    try {
      const db = await openWebIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(WEB_IDB_STORE, 'readwrite');
        const store = tx.objectStore(WEB_IDB_STORE);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {}
  }
  await AsyncStorage.removeItem(key);
}

function createEmptyBankDetail(id: string, bankaAdi: string, aciklama: string): BankaDetay {
  const now = new Date().toISOString();
  const dosyaAdi = `${bankaAdi.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_')}.mg`;
  return {
    id,
    bankaAdi,
    aciklama,
    dosyaAdi,
    soruSayisi: 0,
    olusturmaTarihi: now,
    sonDuzenleme: now,
    dersler: [{ id: 1, dersAdi: 'Genel' }],
    konular: [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
    kazanimlar: [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
    sorular: [],
  };
}

export async function listLocalBanks(): Promise<BankaOzeti[]> {
  const raw = await AsyncStorage.getItem(STORAGE_BANKS_INDEX);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as BankaOzeti[];
  } catch {
    return [];
  }
}

async function saveBanksIndex(list: BankaOzeti[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_BANKS_INDEX, JSON.stringify(list));
}

export async function createDraftBank(bankaAdi: string, aciklama = ''): Promise<BankaOzeti> {
  const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const detail = createEmptyBankDetail(id, bankaAdi.trim(), aciklama.trim());
  await storageSetLarge(`${STORAGE_BANK_PREFIX}${id}`, JSON.stringify(detail));

  return {
    id: detail.id,
    bankaAdi: detail.bankaAdi,
    aciklama: detail.aciklama,
    dosyaAdi: detail.dosyaAdi,
    soruSayisi: 0,
    olusturmaTarihi: detail.olusturmaTarihi,
    sonDuzenleme: detail.sonDuzenleme,
  };
}

export async function createLocalBank(bankaAdi: string, aciklama = ''): Promise<BankaOzeti> {
  const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const detail = createEmptyBankDetail(id, bankaAdi.trim(), aciklama.trim());

  if (Platform.OS !== 'web') {
    await createNativeMgFile(id, detail.bankaAdi);
  }

  await storageSetLarge(`${STORAGE_BANK_PREFIX}${id}`, JSON.stringify(detail));

  const summary: BankaOzeti = {
    id: detail.id,
    bankaAdi: detail.bankaAdi,
    aciklama: detail.aciklama,
    dosyaAdi: detail.dosyaAdi,
    soruSayisi: 0,
    olusturmaTarihi: detail.olusturmaTarihi,
    sonDuzenleme: detail.sonDuzenleme,
  };

  const list = await listLocalBanks();
  list.unshift(summary);
  await saveBanksIndex(list);
  return summary;
}

export async function loadLocalBank(bankId: string): Promise<BankaDetay | null> {
  const raw = await storageGetLarge(`${STORAGE_BANK_PREFIX}${bankId}`);
  if (raw) {
    try {
      return JSON.parse(raw) as BankaDetay;
    } catch {
      return null;
    }
  }
  return null;
}

export async function saveLocalBank(detail: BankaDetay): Promise<void> {
  detail.sonDuzenleme = new Date().toISOString();
  detail.soruSayisi = detail.sorular.length;
  await storageSetLarge(`${STORAGE_BANK_PREFIX}${detail.id}`, JSON.stringify(detail));

  const list = await listLocalBanks();
  const idx = list.findIndex((b) => b.id === detail.id);
  const shouldIndex = idx >= 0 || detail.sorular.length > 0;

  if (shouldIndex) {
    const summary: BankaOzeti = {
      id: detail.id,
      bankaAdi: detail.bankaAdi,
      aciklama: detail.aciklama,
      dosyaAdi: detail.dosyaAdi,
      soruSayisi: detail.sorular.length,
      olusturmaTarihi: detail.olusturmaTarihi,
      sonDuzenleme: detail.sonDuzenleme,
    };
    if (idx >= 0) {
      list[idx] = summary;
    } else {
      list.unshift(summary);
    }
    await saveBanksIndex(list);
  }

  if (Platform.OS !== 'web' && shouldIndex) {
    try {
      await syncNativeMgFile(detail);
    } catch (err) {
      console.warn('Native .mg SQLite sync warning:', err);
    }
  }
}

export async function deleteLocalBank(bankId: string): Promise<void> {
  const list = (await listLocalBanks()).filter((b) => b.id !== bankId);
  await saveBanksIndex(list);
  await storageRemoveLarge(`${STORAGE_BANK_PREFIX}${bankId}`);
  if (Platform.OS !== 'web') {
    const filePath = `${getMgDirectory()}${bankId}.mg`;
    const info = await FileSystem.getInfoAsync(filePath);
    if (info.exists) {
      await FileSystem.deleteAsync(filePath, { idempotent: true });
    }
  }
}

export async function exportQuestionsAsMg(
  bankaAdi: string,
  sorular: Soru[],
  dersler?: Ders[],
  konular?: Konu[],
  kazanimlar?: Kazanim[]
): Promise<void> {
  const safeTitle = (bankaAdi || 'SoruBankasi').trim();
  const mgFileName = `${safeTitle.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_')}.mg`;

  if (Platform.OS === 'web') {
    const baseUrl = await getApiBaseUrl();
    const user = await getSavedUser();
    const res = await fetch(`${baseUrl}${getApiPrefix()}/bank/export-mg`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kullaniciId: user?.id || 1,
        bankaAdi: safeTitle,
        dersler: dersler || [{ id: 1, dersAdi: 'Genel' }],
        konular: konular || [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
        kazanimlar: kazanimlar || [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
        sorular,
      }),
    });
    if (!res.ok) throw new Error(`Sunucu Hatası (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = mgFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const summary = await createLocalBank(safeTitle, `${sorular.length} soru`);
  const detail = await loadLocalBank(summary.id);
  if (detail) {
    if (dersler?.length) detail.dersler = dersler;
    if (konular?.length) detail.konular = konular;
    if (kazanimlar?.length) detail.kazanimlar = kazanimlar;
    detail.sorular = sorular;
    await saveLocalBank(detail);
  }
  await exportBankAsMg(summary.id);
}

export async function openMgFileFromWebFile(file: File, password?: string): Promise<BankaOzeti> {
  const fileName = file.name || `banka_${Date.now()}.mg`;
  const baseTitle = fileName.replace(/\.(mg|json|db|sqlite)$/i, '');
  let parsed: BankaDetay | null = null;

  const headBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const headText = new TextDecoder().decode(headBytes);
  const looksLikeJson = headText.trimStart().startsWith('{') || headText.trimStart().startsWith('[');

  if (!looksLikeJson) {
    const baseUrl = await getApiBaseUrl();
    const user = await getSavedUser();
    const fd = new FormData();
    fd.append('dosya', file, fileName);
    if (user?.id) fd.append('kullaniciId', String(user.id));
    if (password) fd.append('sifre', password);
    const res = await fetch(`${baseUrl}${getApiPrefix()}/bank/open-mg`, { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Dosya açılamadı (${res.status})`);
    }
    parsed = data as BankaDetay;
  } else {
    const text = await file.text();
    parsed = JSON.parse(text) as BankaDetay;
  }

  const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const detail: BankaDetay = {
    ...parsed,
    id,
    bankaAdi: parsed.bankaAdi || baseTitle,
    dosyaAdi: `${(parsed.bankaAdi || baseTitle).replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_')}.mg`,
    sorular: Array.isArray(parsed.sorular) ? parsed.sorular : [],
    dersler: Array.isArray(parsed.dersler) && parsed.dersler.length ? parsed.dersler : [{ id: 1, dersAdi: 'Genel' }],
    konular: Array.isArray(parsed.konular) && parsed.konular.length ? parsed.konular : [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
    kazanimlar: Array.isArray(parsed.kazanimlar) && parsed.kazanimlar.length ? parsed.kazanimlar : [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
  };
  await saveLocalBank(detail);
  return {
    id: detail.id,
    bankaAdi: detail.bankaAdi,
    aciklama: detail.aciklama || '',
    dosyaAdi: detail.dosyaAdi,
    soruSayisi: detail.sorular.length,
    olusturmaTarihi: detail.olusturmaTarihi,
    sonDuzenleme: detail.sonDuzenleme,
  };
}

export async function inspectMgFileMetadata(file: File): Promise<{ bankaAdi: string; soruSayisi: number }> {
  try {
    const baseUrl = await getApiBaseUrl();
    const user = await getSavedUser();
    const fd = new FormData();
    fd.append('dosya', file, file.name);
    if (user?.id) fd.append('kullaniciId', String(user.id));
    const res = await fetch(`${baseUrl}${getApiPrefix()}/bank/inspect-mg`, { method: 'POST', body: fd });
    if (res.ok) {
      return await res.json();
    }
  } catch {}
  return { bankaAdi: file.name.replace(/\.mg$/i, ''), soruSayisi: -1 };
}

export async function exportBankAsMg(bankId: string): Promise<void> {
  const detail = await loadLocalBank(bankId);
  if (!detail) throw new Error('Soru bankası bulunamadı.');

  const mgFileName = detail.dosyaAdi.endsWith('.mg') ? detail.dosyaAdi : `${detail.dosyaAdi}.mg`;

  if (Platform.OS === 'web') {
    const baseUrl = await getApiBaseUrl();
    const user = await getSavedUser();
    try {
      const res = await fetch(`${baseUrl}${getApiPrefix()}/bank/export-mg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kullaniciId: user?.id || 1,
          bankaAdi: detail.bankaAdi,
          dersler: detail.dersler,
          konular: detail.konular,
          kazanimlar: detail.kazanimlar,
          sorular: detail.sorular,
        }),
      });
      if (!res.ok) throw new Error(`Sunucu Hatası (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = mgFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    } catch (err) {
      console.warn('Sunucu üzerinden .mg üretilemedi, yerel .mg indiriliyor:', err);
      const blob = new Blob([JSON.stringify(detail, null, 2)], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = mgFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }
  }

  await saveLocalBank(detail);
  const sourcePath = `${getMgDirectory()}${bankId}.mg`;
  const sharePath = `${FileSystem.cacheDirectory}${detail.dosyaAdi}`;
  await FileSystem.copyAsync({ from: sourcePath, to: sharePath });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(sharePath, {
      mimeType: 'application/x-sqlite3',
      dialogTitle: `${detail.bankaAdi} (.mg) Dosyasını Paylaş`,
    });
  }
}

export async function importMgBankFile(): Promise<BankaOzeti | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const fileName = asset.name || `banka_${Date.now()}.mg`;
  const baseTitle = fileName.replace(/\.(mg|json|db|sqlite)$/i, '');

  if (fileName.toLowerCase().endsWith('.json') || Platform.OS === 'web') {
    let parsed: BankaDetay | null = null;
    if (Platform.OS === 'web' && asset.file) {
      const headBytes = new Uint8Array(await asset.file.slice(0, 16).arrayBuffer());
      const headText = new TextDecoder().decode(headBytes);
      if (headText.startsWith('SQLite format 3') || !fileName.toLowerCase().endsWith('.json')) {
        try {
          const baseUrl = await getApiBaseUrl();
          const user = await getSavedUser();
          const fd = new FormData();
          fd.append('dosya', asset.file, fileName);
          if (user?.id) fd.append('kullaniciId', String(user.id));
          const res = await fetch(`${baseUrl}${getApiPrefix()}/bank/open-mg`, { method: 'POST', body: fd });
          if (res.ok) {
            parsed = (await res.json()) as BankaDetay;
          }
        } catch {
          // fallback to JSON text parse below
        }
      }
      if (!parsed) {
        const text = await asset.file.text();
        const trimmed = text.trimStart();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          parsed = JSON.parse(text) as BankaDetay;
        } else {
          throw new Error('Banka dosyası sunucu üzerinden çözümlenemedi. Sunucunun güncel ve erişilebilir olduğundan emin olun.');
        }
      }
    } else {
      const text = await FileSystem.readAsStringAsync(asset.uri);
      parsed = JSON.parse(text) as BankaDetay;
    }
    const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const detail: BankaDetay = {
      ...parsed,
      id,
      bankaAdi: parsed.bankaAdi || baseTitle,
      dosyaAdi: `${(parsed.bankaAdi || baseTitle).replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]/g, '_')}.mg`,
      sorular: Array.isArray(parsed.sorular) ? parsed.sorular : [],
      dersler: Array.isArray(parsed.dersler) && parsed.dersler.length ? parsed.dersler : [{ id: 1, dersAdi: 'Genel' }],
      konular: Array.isArray(parsed.konular) && parsed.konular.length ? parsed.konular : [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
      kazanimlar: Array.isArray(parsed.kazanimlar) && parsed.kazanimlar.length ? parsed.kazanimlar : [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
    };
    await saveLocalBank(detail);
    return {
      id: detail.id,
      bankaAdi: detail.bankaAdi,
      aciklama: detail.aciklama || '',
      dosyaAdi: detail.dosyaAdi,
      soruSayisi: detail.sorular.length,
      olusturmaTarihi: detail.olusturmaTarihi,
      sonDuzenleme: detail.sonDuzenleme,
    };
  }

  const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const detail = await readNativeMgFile(id, fileName, baseTitle, asset.uri);
  await saveLocalBank(detail);
  return {
    id: detail.id,
    bankaAdi: detail.bankaAdi,
    aciklama: detail.aciklama,
    dosyaAdi: detail.dosyaAdi,
    soruSayisi: detail.sorular.length,
    olusturmaTarihi: detail.olusturmaTarihi,
    sonDuzenleme: detail.sonDuzenleme,
  };
}

export async function getCartQuestions(): Promise<SepetSoru[]> {
  const raw = await storageGetLarge(STORAGE_CART);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCartQuestions(list: SepetSoru[]): Promise<void> {
  await storageSetLarge(STORAGE_CART, JSON.stringify(list));
}
