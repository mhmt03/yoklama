export type ZorlukSeviye = 'cokKolay' | 'kolay' | 'orta' | 'zor' | 'cokZor';

export type DogruSik = 'A' | 'B' | 'C' | 'D' | 'E';

export interface KullaniciProfili {
  id: number;
  kullaniciAdi: string;
  ad: string;
  soyad: string;
  email: string;
  kullaniciTuru: string;
  veriTabanSifresi: string;
  sonKullanmaTarihi: string;
  isOffline?: boolean;
  soruBankasiYetkisi?: boolean;
  optikTasarimYetkisi?: boolean;
  optikOkumaYetkisi?: boolean;
}

export interface BridgeExamSession {
  sessionToken: string;
  mode: 'optik-design' | 'optik-scan' | 'bank';
  sinavId?: string;
  sinavAdi?: string;
  okulAdi?: string;
  kitapcikTurleri?: string;
  kisiyeOzelMi?: boolean;
  sablonKodu?: string;
  sablonJson?: string;
  callbackBaseUrl?: string;
  dersler: { ad: string; dersGrubu?: string | null; soruSayisi: number }[];
  students: { ad: string; soyad: string; numara: string; sinif?: string; sube?: string }[];
  user?: KullaniciProfili;
}

export interface Ders {
  id: number;
  dersAdi: string;
}

export interface Konu {
  id: number;
  dersId: number;
  konuAdi: string;
}

export interface Kazanim {
  id: number;
  konuId: number;
  kazanimAdi: string;
}

export interface Soru {
  id: number;
  sira: number;
  soruMetni: string;
  soruResmi: string | null;
  soruMetniAyriMi: boolean;
  sikkarAyriMi: boolean;
  dogruSik: DogruSik;
  siklar: {
    A: string;
    B: string;
    C: string;
    D: string;
    E: string;
  };
  zorlukSeviye: ZorlukSeviye;
  dersId: number;
  dersAdi: string;
  konuId: number;
  konuAdi: string;
  kazanimId: number;
  kazanimAdi: string;
  kaynak: string;
  etiket: string;
  aciklama: string;
  cozumLinki: string;
  tarihOlusturma: string;
  tarihDuzenleme?: string;
}

export interface BankaOzeti {
  id: string;
  bankaAdi: string;
  aciklama: string;
  dosyaAdi: string;
  soruSayisi: number;
  olusturmaTarihi: string;
  sonDuzenleme: string;
}

export interface BankaDetay extends BankaOzeti {
  dersler: Ders[];
  konular: Konu[];
  kazanimlar: Kazanim[];
  sorular: Soru[];
}

export interface SepetSoru extends Soru {
  sepetId: string;
  bankaAdi?: string;
}

export interface ExportAyarlari {
  format: 'pdf' | 'word';
  sutunSayisi: 1 | 2 | 3;
  baslik: string;
  altBilgi: string;
  anahtarli: boolean;
  anahtarKonum: 'yeniSayfa' | 'sonSayfaAlti';
  detayliCevapAnahtari: boolean;
  gosterOgrenciBilgi: boolean;
  gosterSayfaNo: boolean;
  gosterUstAltBilgi: boolean;
  grupSayisi: 1 | 2 | 3 | 4;
  soruBoslukSatir: number;
  hizalama: 'left' | 'center' | 'justify';
  resimBoyutu: 'optimize' | 'fit' | 'original';
  logoBase64?: string | null;
}

export const ZORLUK_LISTESI: { value: ZorlukSeviye; label: string; color: string; short: string }[] = [
  { value: 'cokKolay', label: 'Çok Kolay', color: '#16a34a', short: '1' },
  { value: 'kolay', label: 'Kolay', color: '#0284c7', short: '2' },
  { value: 'orta', label: 'Orta', color: '#4f46e5', short: '3' },
  { value: 'zor', label: 'Zor', color: '#d97706', short: '4' },
  { value: 'cokZor', label: 'Çok Zor', color: '#dc2626', short: '5' },
];

