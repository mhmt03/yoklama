import QRCode from 'qrcode';

export type KagitBoyutu = 'A4' | 'A5' | 'A4_YARIM';
export type SayfaYonu = 'dikey' | 'yatay';
export type BaloncukBoyutu = 'kucuk' | 'orta' | 'buyuk';
export type OptikPreset = 'quiz' | 'tyt' | 'ayt' | 'custom';
export type OptikBlokTip = 'alan' | 'soru' | 'metin' | 'ogrenci' | 'qr';
export type OptikFieldKey = 'ad' | 'soyad' | 'numara' | 'sinif' | 'kitapcik' | 'tc';

export interface OptikAlan {
  key: 'ad' | 'soyad' | 'numara' | 'sinif' | 'kitapcik';
  label: string;
  enabled: boolean;
  uzunluk: number;
  tur: 'harf' | 'rakam' | 'kitapcik';
}

export interface OptikBolum {
  ad: string;
  soruSayisi: number;
}

export interface OptikOgrenci {
  ad: string;
  soyad: string;
  numara: string;
  sinif?: string;
  sube?: string;
}

export interface OptikBlok {
  id: string;
  tip: OptikBlokTip;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
  label: string;
  fieldKey?: OptikFieldKey;
  tur?: 'harf' | 'rakam' | 'kitapcik';
  uzunluk?: number;
  soruSayisi?: number;
  baslangicNo?: number;
  secenekSayisi?: 4 | 5;
  metin?: string;
}

export interface OptikSablon {
  id?: number;
  sablonKodu: string;
  ad: string;
  preset: OptikPreset;
  kagitBoyutu: KagitBoyutu;
  sayfaYonu?: SayfaYonu;
  secenekSayisi: 4 | 5;
  baloncukBoyutu: BaloncukBoyutu;
  balonCapMm?: number;
  yatayBoslukMm?: number;
  duseyBoslukMm?: number;
  okulAdi?: string;
  bilgilendirmeNotu?: string;
  kisiyeOzelMi?: boolean;
  alanlar: OptikAlan[];
  bolumler: OptikBolum[];
  bloklar?: OptikBlok[];
}

export interface OptikBubblePoint {
  nx: number;
  ny: number;
  nr: number;
  value: string;
}

export interface OptikAlanColumnLayout {
  fieldKey: string;
  label: string;
  colIndex: number;
  bubbles: OptikBubblePoint[];
}

export interface OptikSoruRowLayout {
  bolumIndex: number;
  bolumAdi: string;
  soruNo: number;
  bubbles: OptikBubblePoint[];
}

export interface OptikComputedLayout {
  alanColumns: OptikAlanColumnLayout[];
  soruRows: OptikSoruRowLayout[];
  hasMultiRowHeader: boolean;
  qAreaTop: number;
}

export interface OptikBolumCevap {
  bolumAdi: string;
  cevaplar: string;
  doluSayisi: number;
  bosSayisi: number;
  ciftIsaretSayisi: number;
}

export interface OptikScanResult {
  dosyaAdi: string;
  basarili: boolean;
  hata?: string;
  ad: string;
  soyad: string;
  numara: string;
  sinif: string;
  kitapcik: string;
  bolumler: OptikBolumCevap[];
  tumCevaplar: string;
  tahminiEgimDerece: number;
  tersCevrildi: boolean;
  uyarilar: string[];
  onizlemeDataUrl?: string;
}

export interface OptikScanResponse {
  results: OptikScanResult[];
  fixedTxt: string;
  delimitedTxt: string;
}

export const TURKISH_ALPHABET = [
  'A','B','C','Ç','D','E','F','G','Ğ','H','I','İ','J','K','L','M','N','O','Ö','P','R','S','Ş','T','U','Ü','V','Y','Z',
];
export const DIGITS = ['0','1','2','3','4','5','6','7','8','9'];
export const BOOKLETS = ['A','B','C','D'];
export const OPTIONS = ['A','B','C','D','E'];

export function createDefaultAlanlar(): OptikAlan[] {
  return [
    { key: 'ad', label: 'Ad', enabled: true, uzunluk: 10, tur: 'harf' },
    { key: 'soyad', label: 'Soyad', enabled: true, uzunluk: 10, tur: 'harf' },
    { key: 'numara', label: 'Öğrenci No', enabled: true, uzunluk: 6, tur: 'rakam' },
    { key: 'sinif', label: 'Sınıf', enabled: false, uzunluk: 2, tur: 'rakam' },
    { key: 'kitapcik', label: 'Kitapçık', enabled: true, uzunluk: 1, tur: 'kitapcik' },
  ];
}

export function createPresetBloklar(preset: OptikPreset): OptikBlok[] {
  if (preset === 'custom') {
    return [
      { id: 'blk_title', tip: 'metin', x: 0.03, y: 0.02, w: 0.78, h: 0.07, label: 'Başlık', metin: 'SINAV CEVAP KAĞIDI' },
      { id: 'blk_qr', tip: 'qr', x: 0.83, y: 0.02, w: 0.14, h: 0.11, label: 'QR Kod' },
    ];
  }

  const headerBlocks: OptikBlok[] = [
    { id: 'blk_title', tip: 'metin', x: 0.03, y: 0.015, w: 0.78, h: 0.055, label: 'Başlık & Bilgi', metin: '' },
    { id: 'blk_qr', tip: 'qr', x: 0.83, y: 0.015, w: 0.14, h: 0.115, label: 'QR Kod' },
    { id: 'blk_ad', tip: 'alan', x: 0.03, y: 0.08, w: 0.28, h: 0.35, label: 'Ad', fieldKey: 'ad', tur: 'harf', uzunluk: 10 },
    { id: 'blk_soyad', tip: 'alan', x: 0.32, y: 0.08, w: 0.28, h: 0.35, label: 'Soyad', fieldKey: 'soyad', tur: 'harf', uzunluk: 10 },
    { id: 'blk_no', tip: 'alan', x: 0.61, y: 0.08, w: 0.15, h: 0.18, label: 'Öğrenci No', fieldKey: 'numara', tur: 'rakam', uzunluk: 6 },
    { id: 'blk_kit', tip: 'alan', x: 0.77, y: 0.08, w: 0.05, h: 0.11, label: 'Kitapçık', fieldKey: 'kitapcik', tur: 'kitapcik', uzunluk: 1 },
  ];

  if (preset === 'tyt') {
    return [
      ...headerBlocks,
      { id: 'blk_q1', tip: 'soru', x: 0.03, y: 0.445, w: 0.228, h: 0.53, label: 'Türkçe', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q2', tip: 'soru', x: 0.268, y: 0.445, w: 0.228, h: 0.30, label: 'Sosyal Bilimler', soruSayisi: 20, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q3', tip: 'soru', x: 0.506, y: 0.445, w: 0.228, h: 0.53, label: 'Temel Matematik', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q4', tip: 'soru', x: 0.744, y: 0.445, w: 0.228, h: 0.30, label: 'Fen Bilimleri', soruSayisi: 20, baslangicNo: 1, secenekSayisi: 5 },
    ];
  }

  if (preset === 'ayt') {
    return [
      ...headerBlocks,
      { id: 'blk_q1', tip: 'soru', x: 0.03, y: 0.445, w: 0.228, h: 0.53, label: 'Edebiyat-Sos1', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q2', tip: 'soru', x: 0.268, y: 0.445, w: 0.228, h: 0.53, label: 'Sosyal-2', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q3', tip: 'soru', x: 0.506, y: 0.445, w: 0.228, h: 0.53, label: 'Matematik', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
      { id: 'blk_q4', tip: 'soru', x: 0.744, y: 0.445, w: 0.228, h: 0.53, label: 'Fen Bilimleri', soruSayisi: 40, baslangicNo: 1, secenekSayisi: 5 },
    ];
  }

  // Quiz (20 Soru) - Sayfayı verimli dolduran büyük baloncuklar
  return [
    ...headerBlocks,
    { id: 'blk_q1', tip: 'soru', x: 0.03, y: 0.45, w: 0.45, h: 0.50, label: 'Genel Test', soruSayisi: 20, baslangicNo: 1, secenekSayisi: 5 },
  ];
}

export function getEffectiveBubbleParams(sablon?: Partial<OptikSablon>) {
  const capMm = Math.max(2.0, Math.min(7.0, sablon?.balonCapMm ?? 3.8));
  const yatayMm = Math.max(0.2, Math.min(5.0, sablon?.yatayBoslukMm ?? 1.0));
  const duseyMm = Math.max(0.2, Math.min(5.0, sablon?.duseyBoslukMm ?? 0.8));
  return { capMm, yatayMm, duseyMm };
}

export function computeAutoBlockDimensions(
  blk: OptikBlok,
  sablon: Pick<OptikSablon, 'kagitBoyutu' | 'sayfaYonu' | 'secenekSayisi' | 'balonCapMm' | 'yatayBoslukMm' | 'duseyBoslukMm'>
): { w: number; h: number } {
  if (blk.tip !== 'alan' && blk.tip !== 'soru') {
    return { w: blk.w, h: blk.h };
  }
  const dims = getPaperDimensions(sablon.kagitBoyutu, sablon.sayfaYonu);
  const { capMm, yatayMm, duseyMm } = getEffectiveBubbleParams(sablon);
  const stepX = capMm + yatayMm;
  const stepY = capMm + duseyMm;
  const headerMm = 5.0;
  const writeBoxMm = 5.5;
  const padYMm = 1.5;

  if (blk.tip === 'alan') {
    const charset =
      blk.tur === 'rakam' ? DIGITS : blk.tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET;
    const cols = Math.max(1, blk.uzunluk || 1);
    const hasWriteBox = blk.fieldKey !== 'kitapcik' && blk.tur !== 'kitapcik';
    const alanWriteMm = hasWriteBox ? writeBoxMm : 0;
    const padXMm = 1.5;
    const bwMm = padXMm * 2 + cols * stepX;
    const bhMm = headerMm + alanWriteMm + padYMm + charset.length * stepY;
    return {
      w: Number(Math.min(0.96, bwMm / dims.wMm).toFixed(4)),
      h: Number(Math.min(0.96, bhMm / dims.hMm).toFixed(4)),
    };
  }

  const qCount = Math.max(1, blk.soruSayisi || 10);
  const optCount = Math.min(5, Math.max(4, blk.secenekSayisi || sablon.secenekSayisi || 5));
  const numColMm = 6.5;
  const padRMm = 1.5;
  const bwMm = numColMm + optCount * stepX + padRMm;
  const bhMm = headerMm + padYMm + qCount * stepY;
  return {
    w: Number(Math.min(0.96, bwMm / dims.wMm).toFixed(4)),
    h: Number(Math.min(0.96, bhMm / dims.hMm).toFixed(4)),
  };
}

export function syncAutoBlockSizes(
  bloklar: OptikBlok[],
  sablon: Pick<OptikSablon, 'kagitBoyutu' | 'sayfaYonu' | 'secenekSayisi' | 'balonCapMm' | 'yatayBoslukMm' | 'duseyBoslukMm'>
): OptikBlok[] {
  return bloklar.map((blk) => {
    if (blk.tip !== 'alan' && blk.tip !== 'soru') return blk;
    const { w, h } = computeAutoBlockDimensions(blk, sablon);
    const x = Number(Math.max(0.01, Math.min(0.99 - w, blk.x)).toFixed(4));
    const y = Number(Math.max(0.01, Math.min(0.99 - h, blk.y)).toFixed(4));
    return { ...blk, x, y, w, h };
  });
}

export function createPresetSablon(preset: OptikPreset): OptikSablon {
  const code = `OPT-${preset.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const rawBloklar = createPresetBloklar(preset);
  const bolumler = rawBloklar
    .filter((b) => b.tip === 'soru')
    .map((b) => ({ ad: b.label, soruSayisi: b.soruSayisi || 20 }));

  const base: OptikSablon = {
    sablonKodu: code,
    ad:
      preset === 'tyt'
        ? 'TYT Tam Optik (120 Soru)'
        : preset === 'ayt'
        ? 'AYT Tam Optik (160 Soru)'
        : preset === 'quiz'
        ? 'Kısa Quiz (20 Soru)'
        : 'Özel Boş Optik Form',
    preset,
    kagitBoyutu: 'A4',
    sayfaYonu: 'dikey',
    secenekSayisi: 5,
    baloncukBoyutu: preset === 'tyt' || preset === 'ayt' ? 'kucuk' : 'orta',
    balonCapMm: preset === 'tyt' || preset === 'ayt' ? 3.2 : 3.8,
    yatayBoslukMm: preset === 'tyt' || preset === 'ayt' ? 0.7 : 1.0,
    duseyBoslukMm: preset === 'tyt' || preset === 'ayt' ? 0.6 : 0.8,
    okulAdi: '',
    bilgilendirmeNotu: '',
    kisiyeOzelMi: false,
    alanlar: createDefaultAlanlar(),
    bolumler: bolumler.length > 0 ? bolumler : [{ ad: 'Genel Test', soruSayisi: 20 }],
    bloklar: rawBloklar,
  };

  return {
    ...base,
    bloklar: syncAutoBlockSizes(rawBloklar, base),
  };
}

export function computeOptikLayout(sablon: OptikSablon): OptikComputedLayout {
  const alanColumns: OptikAlanColumnLayout[] = [];
  const soruRows: OptikSoruRowLayout[] = [];
  const dims = getPaperDimensions(sablon.kagitBoyutu, sablon.sayfaYonu);
  const { capMm, yatayMm, duseyMm } = getEffectiveBubbleParams(sablon);
  const stepXMm = capMm + yatayMm;
  const stepYMm = capMm + duseyMm;
  const headerMm = 5.0;
  const writeBoxMm = 5.5;
  const padXMm = 1.5;
  const numColMm = 6.5;
  const nrNorm = (capMm / 2) / dims.wMm;

  if (sablon.bloklar && sablon.bloklar.length > 0) {
    let soruBolumIdx = 0;
    for (const blok of sablon.bloklar) {
      if (blok.tip === 'alan') {
        if (sablon.kisiyeOzelMi && blok.fieldKey !== 'kitapcik') continue;
        const charset =
          blok.tur === 'rakam' ? DIGITS : blok.tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET;
        const cols = Math.max(1, blok.uzunluk || 1);
        const alanWriteMm = blok.fieldKey !== 'kitapcik' && blok.tur !== 'kitapcik' ? writeBoxMm : 0;

        for (let c = 0; c < cols; c++) {
          const nx = blok.x + (padXMm + (c + 0.5) * stepXMm) / dims.wMm;
          alanColumns.push({
            fieldKey: blok.fieldKey || 'ad',
            label: blok.label,
            colIndex: c,
            bubbles: charset.map((ch, r) => ({
              nx,
              ny: blok.y + (headerMm + alanWriteMm + (r + 0.5) * stepYMm) / dims.hMm,
              nr: nrNorm,
              value: ch,
            })),
          });
        }
      } else if (blok.tip === 'soru') {
        const qCount = Math.max(1, blok.soruSayisi || 10);
        const optCount = Math.min(5, Math.max(4, blok.secenekSayisi || sablon.secenekSayisi));
        const startNo = Math.max(1, blok.baslangicNo || 1);

        for (let q = 0; q < qCount; q++) {
          const ny = blok.y + (headerMm + (q + 0.5) * stepYMm) / dims.hMm;
          soruRows.push({
            bolumIndex: soruBolumIdx,
            bolumAdi: blok.label || `Bölüm ${soruBolumIdx + 1}`,
            soruNo: startNo + q,
            bubbles: OPTIONS.slice(0, optCount).map((opt, o) => ({
              nx: blok.x + (numColMm + (o + 0.5) * stepXMm) / dims.wMm,
              ny,
              nr: nrNorm,
              value: opt,
            })),
          });
        }
        soruBolumIdx++;
      }
    }
    return { alanColumns, soruRows, hasMultiRowHeader: true, qAreaTop: 0.45 };
  }

  return { alanColumns, soruRows, hasMultiRowHeader: true, qAreaTop: 0.45 };
}

export function buildCompactQrPayload(sablon: OptikSablon, student?: OptikOgrenci): string {
  const bloklar = sablon.bloklar || [];
  const totalQ =
    bloklar.length > 0
      ? bloklar.filter((b) => b.tip === 'soru').reduce((s, b) => s + (b.soruSayisi || 0), 0)
      : sablon.bolumler.reduce((s, b) => s + b.soruSayisi, 0);
  const base = `MGOPT|${sablon.sablonKodu}|${sablon.kagitBoyutu}|Q${totalQ}|O${sablon.secenekSayisi}`;
  if (student) {
    return `${base}|STU:${student.numara || ''}|${student.ad || ''}|${student.soyad || ''}|${student.sinif || ''}|${student.sube || ''}`;
  }
  return base;
}

export function getPaperDimensions(kagitBoyutu: KagitBoyutu, sayfaYonu?: SayfaYonu) {
  const effectiveDir: SayfaYonu = sayfaYonu || (kagitBoyutu === 'A4_YARIM' ? 'yatay' : 'dikey');
  const isLandscape = effectiveDir === 'yatay';
  const base =
    kagitBoyutu === 'A4'
      ? { short: 210, long: 297, css: 'A4' }
      : { short: 148, long: 210, css: 'A5' };
  return {
    wMm: isLandscape ? base.long : base.short,
    hMm: isLandscape ? base.short : base.long,
    cssSize: `${base.css} ${isLandscape ? 'landscape' : 'portrait'}`,
    sayfaYonu: effectiveDir,
  };
}

function buildInlineQrSvg(data: string): string {
  const qr = QRCode.create(data, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const margin = 4;
  const total = size + margin * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1" fill="#000"/>`);
      }
    }
  }
  return `<svg viewBox="0 0 ${total} ${total}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" style="width:100%;height:auto;display:block;background:#fff;">${rects.join('')}</svg>`;
}

function renderSingleSheetHtml(sablon: OptikSablon, student?: OptikOgrenci): string {
  const dims = getPaperDimensions(sablon.kagitBoyutu, sablon.sayfaYonu);

  const vw = 1000;
  const vh = Math.round((1000 * dims.hMm) / dims.wMm);
  const fMargin = 36;
  const spanX = vw - 2 * fMargin;
  const spanY = vh - 2 * fMargin;

  const toX = (nx: number) => fMargin + nx * spanX;
  const toY = (ny: number) => fMargin + ny * spanY;
  const toR = (nr: number) => Math.max(4.5, nr * spanX);

  const svgParts: string[] = [];

  // 4 köşe hizalama kareleri (Sol-üst biraz daha büyük -> 180° ters algılama için)
  svgParts.push(`<rect x="${fMargin - 18}" y="${fMargin - 18}" width="36" height="36" fill="#000" />`);
  svgParts.push(`<rect x="${vw - fMargin - 14}" y="${fMargin - 14}" width="28" height="28" fill="#000" />`);
  svgParts.push(`<rect x="${fMargin - 14}" y="${vh - fMargin - 14}" width="28" height="28" fill="#000" />`);
  svgParts.push(`<rect x="${vw - fMargin - 14}" y="${vh - fMargin - 14}" width="28" height="28" fill="#000" />`);

  const bloklar = sablon.bloklar && sablon.bloklar.length > 0 ? sablon.bloklar : createPresetBloklar(sablon.preset);
  const { capMm, yatayMm, duseyMm } = getEffectiveBubbleParams(sablon);
  const pxPerMmX = spanX / dims.wMm;
  const pxPerMmY = spanY / dims.hMm;
  const stepXPx = (capMm + yatayMm) * pxPerMmX;
  const stepYPx = (capMm + duseyMm) * pxPerMmY;
  const rPx = (capMm / 2) * pxPerMmX;
  const headerBandPx = 5.0 * pxPerMmY;
  const writeBoxPx = 5.5 * pxPerMmY;
  const padXPx = 1.5 * pxPerMmX;
  const numColPx = 6.5 * pxPerMmX;
  let qrHtml = '';

  for (const b of bloklar) {
    const bx = toX(b.x);
    const by = toY(b.y);
    const bw = b.w * spanX;
    const bh = b.h * spanY;

    if (b.tip === 'qr') {
      const qrPayload = buildCompactQrPayload(sablon, student);
      const qrSvg = buildInlineQrSvg(qrPayload);
      const leftPct = ((bx / vw) * 100).toFixed(2);
      const topPct = ((by / vh) * 100).toFixed(2);
      const widthPct = ((bw / vw) * 100).toFixed(2);
      qrHtml = `<div class="qr-box" style="left:${leftPct}%;top:${topPct}%;width:${widthPct}%;">${qrSvg}<span>${escapeXml(
        student?.numara ? `${sablon.sablonKodu} • No: ${student.numara}` : sablon.sablonKodu
      )}</span></div>`;
      continue;
    }

    if (b.tip === 'metin') {
      const title =
        b.metin && b.metin.trim()
          ? b.metin.trim()
          : sablon.okulAdi?.trim()
          ? `${sablon.okulAdi.trim()} — ${sablon.ad}`
          : sablon.ad;
      const sub = sablon.bilgilendirmeNotu?.trim() || `Kod: ${sablon.sablonKodu} • Baloncukları siyah/kurşun kalemle doldurunuz.`;
      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />`);
      svgParts.push(`<text x="${(bx + 10).toFixed(1)}" y="${(by + 20).toFixed(1)}" font-size="14" font-weight="bold" fill="#1e3a8a">${escapeXml(title)}</text>`);
      svgParts.push(`<text x="${(bx + 10).toFixed(1)}" y="${(by + 38).toFixed(1)}" font-size="10" fill="#475569">${escapeXml(sub)}</text>`);
      continue;
    }

    if (b.tip === 'ogrenci') {
      const stuName = student ? `${student.ad} ${student.soyad}`.trim() : 'ÖĞRENCİ AD SOYAD';
      const stuNo = student?.numara || '------';
      const stuClass = student ? `${student.sinif || ''} ${student.sube || ''}`.trim() : '--';
      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="#eff6ff" stroke="#1e3a8a" stroke-width="1.2" />`);
      svgParts.push(`<text x="${(bx + 10).toFixed(1)}" y="${(by + 20).toFixed(1)}" font-size="12" font-weight="bold" fill="#0f172a">ÖĞRENCİ: ${escapeXml(stuName)}</text>`);
      svgParts.push(`<text x="${(bx + 10).toFixed(1)}" y="${(by + 38).toFixed(1)}" font-size="11" fill="#1e293b">NO: ${escapeXml(stuNo)}  •  SINIF/ŞUBE: ${escapeXml(stuClass)}</text>`);
      continue;
    }

    if (b.tip === 'alan') {
      if (sablon.kisiyeOzelMi && b.fieldKey !== 'kitapcik') continue;
      const charset = b.tur === 'rakam' ? DIGITS : b.tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET;
      const cols = Math.max(1, b.uzunluk || 1);
      const alanWritePx = b.fieldKey !== 'kitapcik' && b.tur !== 'kitapcik' ? writeBoxPx : 0;
      const innerTop = by + headerBandPx + alanWritePx;
      const autoBw = padXPx * 2 + cols * stepXPx;
      const autoBh = headerBandPx + alanWritePx + 1.5 * pxPerMmY + charset.length * stepYPx;

      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${autoBw.toFixed(1)}" height="${autoBh.toFixed(1)}" rx="4" fill="#fff" stroke="#64748b" stroke-width="1" />`);
      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${autoBw.toFixed(1)}" height="${headerBandPx.toFixed(1)}" rx="3" fill="#e2e8f0" stroke="#64748b" stroke-width="0.8" />`);
      svgParts.push(`<text x="${(bx + autoBw / 2).toFixed(1)}" y="${(by + headerBandPx * 0.72).toFixed(1)}" font-size="${Math.min(11, headerBandPx * 0.65).toFixed(1)}" font-weight="bold" text-anchor="middle" fill="#1e293b">${escapeXml(b.label)}</text>`);

      if (alanWritePx > 0) {
        for (let c = 0; c < cols; c++) {
          const cellX = bx + padXPx + c * stepXPx;
          svgParts.push(`<rect x="${cellX.toFixed(1)}" y="${(by + headerBandPx).toFixed(1)}" width="${stepXPx.toFixed(1)}" height="${alanWritePx.toFixed(1)}" fill="#fff" stroke="#64748b" stroke-width="0.8" />`);
        }
      }

      for (let c = 0; c < cols; c++) {
        const cx = bx + padXPx + (c + 0.5) * stepXPx;
        for (let r = 0; r < charset.length; r++) {
          const cy = innerTop + (r + 0.5) * stepYPx;
          svgParts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#fff" stroke="#1e293b" stroke-width="1" />`);
          svgParts.push(`<text x="${cx.toFixed(1)}" y="${(cy + rPx * 0.35).toFixed(1)}" font-size="${Math.max(6.2, rPx * 1.1).toFixed(1)}" text-anchor="middle" fill="#334155">${escapeXml(charset[r])}</text>`);
        }
      }
      continue;
    }

    if (b.tip === 'soru') {
      const qCount = Math.max(1, b.soruSayisi || 10);
      const optCount = Math.min(5, Math.max(4, b.secenekSayisi || sablon.secenekSayisi));
      const startNo = Math.max(1, b.baslangicNo || 1);
      const innerTop = by + headerBandPx;
      const autoBw = numColPx + optCount * stepXPx + padXPx;
      const autoBh = headerBandPx + 1.5 * pxPerMmY + qCount * stepYPx;

      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${autoBw.toFixed(1)}" height="${autoBh.toFixed(1)}" rx="4" fill="#fff" stroke="#334155" stroke-width="1" />`);
      svgParts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${autoBw.toFixed(1)}" height="${headerBandPx.toFixed(1)}" rx="3" fill="#dbeafe" stroke="#334155" stroke-width="0.8" />`);
      svgParts.push(`<text x="${(bx + autoBw / 2).toFixed(1)}" y="${(by + headerBandPx * 0.72).toFixed(1)}" font-size="${Math.min(11, headerBandPx * 0.65).toFixed(1)}" font-weight="bold" text-anchor="middle" fill="#1e3a8a">${escapeXml(b.label)}</text>`);

      for (let q = 0; q < qCount; q++) {
        const cy = innerTop + (q + 0.5) * stepYPx;
        const qNo = startNo + q;
        svgParts.push(`<text x="${(bx + numColPx - 3).toFixed(1)}" y="${(cy + rPx * 0.35).toFixed(1)}" font-size="${Math.min(10.5, Math.max(7, stepYPx * 0.65)).toFixed(1)}" font-weight="bold" text-anchor="end" fill="#0f172a">${qNo}</text>`);
        for (let o = 0; o < optCount; o++) {
          const cx = bx + numColPx + (o + 0.5) * stepXPx;
          svgParts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#fff" stroke="#0f172a" stroke-width="1.1" />`);
          svgParts.push(`<text x="${cx.toFixed(1)}" y="${(cy + rPx * 0.35).toFixed(1)}" font-size="${Math.max(6.2, rPx * 1.1).toFixed(1)}" text-anchor="middle" fill="#334155">${OPTIONS[o]}</text>`);
        }
      }
    }
  }

  return `<div class="sheet">
    <svg viewBox="0 0 ${vw} ${vh}" xmlns="http://www.w3.org/2000/svg">
      ${svgParts.join('\n')}
    </svg>
    ${qrHtml}
  </div>`;
}

export function buildPrintableOptikHtml(sablon: OptikSablon, students?: OptikOgrenci[]): string {
  const dims = getPaperDimensions(sablon.kagitBoyutu, sablon.sayfaYonu);
  const sheetList =
    sablon.kisiyeOzelMi && students && students.length > 0
      ? students.map((stu) => renderSingleSheetHtml(sablon, stu))
      : [renderSingleSheetHtml(sablon)];

  const isHalfA4 = sablon.kagitBoyutu === 'A4_YARIM';
  let pageCssSize = dims.cssSize;
  let pagesHtml = sheetList.join('\n');

  if (isHalfA4) {
    // Yarım A4: Her A4 sayfasına 2 form (yatay yarım A4 ise üst-alt dikey A4; dikey yarım A4 ise yan yana yatay A4)
    const isLandscapeHalf = dims.sayfaYonu === 'yatay';
    pageCssSize = isLandscapeHalf ? 'A4 portrait' : 'A4 landscape';
    const paired: string[] = [];
    for (let i = 0; i < sheetList.length; i += 2) {
      const pair = sheetList.slice(i, i + 2).join('\n');
      paired.push(`<div class="a4-pair-page ${isLandscapeHalf ? 'pair-col' : 'pair-row'}">${pair}</div>`);
    }
    pagesHtml = paired.join('\n');
  }

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>${escapeXml(sablon.ad)}</title>
<style>
  @page { size: ${pageCssSize}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; font-family: Arial, sans-serif; }
  .a4-pair-page { display: flex; margin: 0 auto; overflow: hidden; page-break-after: always; }
  .a4-pair-page:last-child { page-break-after: auto; }
  .a4-pair-page.pair-col { width: 210mm; height: 297mm; flex-direction: column; }
  .a4-pair-page.pair-row { width: 297mm; height: 210mm; flex-direction: row; }
  .sheet { position: relative; width: ${dims.wMm}mm; height: ${dims.hMm}mm; margin: 0 auto; overflow: hidden; ${isHalfA4 ? 'flex: 0 0 auto; box-sizing: border-box;' : 'page-break-after: always;'} }
  ${isHalfA4 ? '.a4-pair-page.pair-col .sheet:first-child { border-bottom: 0.4mm dashed #cbd5e1; } .a4-pair-page.pair-row .sheet:first-child { border-right: 0.4mm dashed #cbd5e1; }' : '.sheet:last-child { page-break-after: auto; }'}
  svg { width: 100%; height: 100%; display: block; }
  .qr-box {
    position: absolute;
    text-align: center;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 3px;
    background: #fff;
    box-sizing: border-box;
  }
  .qr-box img { width: 100%; height: auto; display: block; }
  .qr-box span { font-size: 6.5pt; color: #475569; word-break: break-all; display: block; margin-top: 1px; }
</style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
