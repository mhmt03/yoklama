import * as SQLite from 'expo-sqlite';
import * as FileSystem from 'expo-file-system/legacy';
import { BankaDetay, DogruSik, Soru, ZorlukSeviye } from '../types/models';

const ZORLUK_ENUM_FROM_INT: ZorlukSeviye[] = ['cokKolay', 'kolay', 'orta', 'zor', 'cokZor'];

export function getMgDirectory(): string {
  return `${FileSystem.documentDirectory}mg_banks/`;
}

export async function ensureMgDirectory(): Promise<void> {
  const dir = getMgDirectory();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

async function initNativeSchema(db: SQLite.SQLiteDatabase, bankaAdi: string): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS DosyaMetadata (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      SifreliKullaniciId TEXT NOT NULL DEFAULT '',
      DosyaId TEXT NOT NULL DEFAULT '',
      BankaAdi TEXT NOT NULL DEFAULT '',
      OlusturmaTarihi TEXT NOT NULL DEFAULT '',
      SonDuzenleme TEXT NOT NULL DEFAULT '',
      DosyaHash TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS Dersler (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      DersAdi TEXT,
      EklemeTarihi TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS Konular (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      DersId INTEGER,
      KonuAdi TEXT NOT NULL DEFAULT '',
      EklemeTarihi TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS Kazanimlar (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      DersId INTEGER,
      KonuId INTEGER NOT NULL,
      KazanimAdi TEXT NOT NULL DEFAULT '',
      EklemeTarihi TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS Sorular (
      Id INTEGER PRIMARY KEY AUTOINCREMENT,
      SoruMetniAyriMi INTEGER NOT NULL DEFAULT 1,
      SikkarAyriMi INTEGER NOT NULL DEFAULT 1,
      SoruMetni TEXT,
      SoruResmi TEXT,
      ZorlukSeviye INTEGER NOT NULL DEFAULT 2,
      IsaretliMi INTEGER NOT NULL DEFAULT 0,
      DersId INTEGER NOT NULL DEFAULT 1,
      KonuId INTEGER NOT NULL DEFAULT 1,
      KazanimId INTEGER NOT NULL DEFAULT 1,
      DogruCevapMetni TEXT,
      DogruCevapSikki TEXT,
      ASikkiResmi TEXT,
      BSikkiResmi TEXT,
      CSikkiResmi TEXT,
      DSikkiResmi TEXT,
      ESikkiResmi TEXT,
      FSikkiResmi TEXT,
      ASikkiMetni TEXT,
      BSikkiMetni TEXT,
      CSikkiMetni TEXT,
      DSikkiMetni TEXT,
      ESikkiMetni TEXT,
      FSikkiMetni TEXT,
      YuklenmeTarihi TEXT NOT NULL DEFAULT '',
      Sira INTEGER NOT NULL DEFAULT 0,
      Notlar TEXT,
      TarihOlusturma TEXT,
      TarihDuzenleme TEXT,
      Aciklama TEXT,
      Kaynak TEXT,
      Etiket TEXT,
      CozumLinki TEXT
    );
  `);

  const metaCount = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) as cnt FROM DosyaMetadata');
  if (!metaCount || metaCount.cnt === 0) {
    const now = new Date().toISOString();
    await db.runAsync(
      'INSERT INTO DosyaMetadata (SifreliKullaniciId, DosyaId, BankaAdi, OlusturmaTarihi, SonDuzenleme, DosyaHash) VALUES (?, ?, ?, ?, ?, ?)',
      ['expo_user', `${Date.now()}`, bankaAdi, now, now, '']
    );
  }

  const dersCount = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) as cnt FROM Dersler');
  if (!dersCount || dersCount.cnt === 0) {
    const now = new Date().toISOString();
    await db.runAsync('INSERT INTO Dersler (Id, DersAdi, EklemeTarihi) VALUES (1, ?, ?)', ['Genel', now]);
    await db.runAsync('INSERT INTO Konular (Id, DersId, KonuAdi, EklemeTarihi) VALUES (1, 1, ?, ?)', ['Genel Konu', now]);
    await db.runAsync('INSERT INTO Kazanimlar (Id, DersId, KonuId, KazanimAdi, EklemeTarihi) VALUES (1, 1, 1, ?, ?)', ['Genel Kazanım', now]);
  }
}

export async function createNativeMgFile(bankId: string, bankaAdi: string): Promise<void> {
  await ensureMgDirectory();
  const db = await SQLite.openDatabaseAsync(`${bankId}.mg`, undefined, getMgDirectory());
  await initNativeSchema(db, bankaAdi);
  await db.closeAsync();
}

export async function syncNativeMgFile(detail: BankaDetay): Promise<void> {
  await ensureMgDirectory();
  const db = await SQLite.openDatabaseAsync(`${detail.id}.mg`, undefined, getMgDirectory());
  await initNativeSchema(db, detail.bankaAdi);
  await db.execAsync('DELETE FROM Sorular; DELETE FROM Kazanimlar; DELETE FROM Konular; DELETE FROM Dersler;');
  const now = detail.sonDuzenleme;

  for (const d of detail.dersler) {
    await db.runAsync('INSERT INTO Dersler (Id, DersAdi, EklemeTarihi) VALUES (?, ?, ?)', [d.id, d.dersAdi, now]);
  }
  for (const k of detail.konular) {
    await db.runAsync('INSERT INTO Konular (Id, DersId, KonuAdi, EklemeTarihi) VALUES (?, ?, ?, ?)', [k.id, k.dersId, k.konuAdi, now]);
  }
  for (const kz of detail.kazanimlar) {
    await db.runAsync('INSERT INTO Kazanimlar (Id, DersId, KonuId, KazanimAdi, EklemeTarihi) VALUES (?, ?, ?, ?, ?)', [kz.id, 1, kz.konuId, kz.kazanimAdi, now]);
  }
  for (const s of detail.sorular) {
    const zIdx = Math.max(0, ZORLUK_ENUM_FROM_INT.indexOf(s.zorlukSeviye || 'orta'));
    await db.runAsync(
      `INSERT INTO Sorular (
        Id, SoruMetniAyriMi, SikkarAyriMi, SoruMetni, SoruResmi, ZorlukSeviye,
        IsaretliMi, DersId, KonuId, KazanimId, DogruCevapSikki,
        ASikkiMetni, BSikkiMetni, CSikkiMetni, DSikkiMetni, ESikkiMetni,
        YuklenmeTarihi, Sira, TarihOlusturma, TarihDuzenleme, Aciklama, Kaynak, Etiket, CozumLinki
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.id,
        s.soruMetniAyriMi ? 1 : 0,
        s.sikkarAyriMi ? 1 : 0,
        s.soruMetni || '',
        s.soruResmi || null,
        zIdx,
        s.dersId || 1,
        s.konuId || 1,
        s.kazanimId || 1,
        s.dogruSik || 'A',
        s.siklar?.A || '',
        s.siklar?.B || '',
        s.siklar?.C || '',
        s.siklar?.D || '',
        s.siklar?.E || '',
        s.tarihOlusturma || now,
        s.sira || 0,
        s.tarihOlusturma || now,
        s.tarihDuzenleme || now,
        s.aciklama || '',
        s.kaynak || '',
        s.etiket || '',
        s.cozumLinki || '',
      ]
    );
  }
  await db.runAsync('UPDATE DosyaMetadata SET BankaAdi = ?, SonDuzenleme = ?', [detail.bankaAdi, now]);
  await db.closeAsync();
}

export async function readNativeMgFile(bankId: string, fileName: string, baseTitle: string, sourceUri: string): Promise<BankaDetay> {
  await ensureMgDirectory();
  const destPath = `${getMgDirectory()}${bankId}.mg`;
  await FileSystem.copyAsync({ from: sourceUri, to: destPath });

  const db = await SQLite.openDatabaseAsync(`${bankId}.mg`, undefined, getMgDirectory());
  const meta = await db.getFirstAsync<{ BankaAdi?: string }>('SELECT BankaAdi FROM DosyaMetadata LIMIT 1').catch(() => null);
  const dersRows = await db.getAllAsync<{ Id: number; DersAdi: string }>('SELECT Id, DersAdi FROM Dersler').catch(() => []);
  const konuRows = await db.getAllAsync<{ Id: number; DersId: number; KonuAdi: string }>('SELECT Id, DersId, KonuAdi FROM Konular').catch(() => []);
  const kazRows = await db.getAllAsync<{ Id: number; KonuId: number; KazanimAdi: string }>('SELECT Id, KonuId, KazanimAdi FROM Kazanimlar').catch(() => []);
  const soruRows = await db.getAllAsync<any>('SELECT * FROM Sorular ORDER BY Sira ASC, Id ASC').catch(() => []);
  await db.closeAsync();

  const dersMap = new Map<number, string>(dersRows.map((d) => [d.Id, d.DersAdi || '']));
  const konuMap = new Map<number, string>(konuRows.map((k) => [k.Id, k.KonuAdi || '']));
  const kazMap = new Map<number, string>(kazRows.map((k) => [k.Id, k.KazanimAdi || '']));

  const sorular: Soru[] = soruRows.map((r, idx) => ({
    id: r.Id || idx + 1,
    sira: r.Sira || idx + 1,
    soruMetni: r.SoruMetni || '',
    soruResmi: r.SoruResmi || null,
    soruMetniAyriMi: r.SoruMetniAyriMi !== 0,
    sikkarAyriMi: r.SikkarAyriMi !== 0,
    dogruSik: (r.DogruCevapSikki || 'A') as DogruSik,
    siklar: {
      A: r.ASikkiMetni || '',
      B: r.BSikkiMetni || '',
      C: r.CSikkiMetni || '',
      D: r.DSikkiMetni || '',
      E: r.ESikkiMetni || '',
    },
    zorlukSeviye: ZORLUK_ENUM_FROM_INT[r.ZorlukSeviye] || 'orta',
    dersId: r.DersId || 1,
    dersAdi: dersMap.get(r.DersId) || 'Genel',
    konuId: r.KonuId || 1,
    konuAdi: konuMap.get(r.KonuId) || 'Genel Konu',
    kazanimId: r.KazanimId || 1,
    kazanimAdi: kazMap.get(r.KazanimId) || 'Genel Kazanım',
    kaynak: r.Kaynak || '',
    etiket: r.Etiket || '',
    aciklama: r.Aciklama || '',
    cozumLinki: r.CozumLinki || '',
    tarihOlusturma: r.TarihOlusturma || new Date().toISOString(),
    tarihDuzenleme: r.TarihDuzenleme || undefined,
  }));

  return {
    id: bankId,
    bankaAdi: meta?.BankaAdi || baseTitle,
    aciklama: 'İçe aktarılan .mg soru bankası',
    dosyaAdi: fileName,
    soruSayisi: sorular.length,
    olusturmaTarihi: new Date().toISOString(),
    sonDuzenleme: new Date().toISOString(),
    dersler: dersRows.length ? dersRows.map((d) => ({ id: d.Id, dersAdi: d.DersAdi })) : [{ id: 1, dersAdi: 'Genel' }],
    konular: konuRows.length ? konuRows.map((k) => ({ id: k.Id, dersId: k.DersId || 1, konuAdi: k.KonuAdi })) : [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
    kazanimlar: kazRows.length ? kazRows.map((k) => ({ id: k.Id, konuId: k.KonuId, kazanimAdi: k.KazanimAdi })) : [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
    sorular,
  };
}

