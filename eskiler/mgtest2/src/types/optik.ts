export type KagitBoyutu = 'A4' | 'A5' | 'A4_YARIM';
export type BaloncukBoyutu = 'kucuk' | 'orta' | 'buyuk';
export type OptikPreset = 'quiz' | 'tyt' | 'ayt' | 'custom';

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

export interface OptikSablon {
  id?: number;
  sablonKodu: string;
  ad: string;
  preset: OptikPreset;
  kagitBoyutu: KagitBoyutu;
  secenekSayisi: 4 | 5;
  baloncukBoyutu: BaloncukBoyutu;
  alanlar: OptikAlan[];
  bolumler: OptikBolum[];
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

const TURKISH_ALPHABET = [
  'A','B','C','Ç','D','E','F','G','Ğ','H','I','İ','J','K','L','M','N','O','Ö','P','R','S','Ş','T','U','Ü','V','Y','Z',
];
const DIGITS = ['0','1','2','3','4','5','6','7','8','9'];
const BOOKLETS = ['A','B','C','D'];
const OPTIONS = ['A','B','C','D','E'];

export function createDefaultAlanlar(): OptikAlan[] {
  return [
    { key: 'ad', label: 'Ad', enabled: true, uzunluk: 10, tur: 'harf' },
    { key: 'soyad', label: 'Soyad', enabled: true, uzunluk: 10, tur: 'harf' },
    { key: 'numara', label: 'Öğrenci No', enabled: true, uzunluk: 6, tur: 'rakam' },
    { key: 'sinif', label: 'Sınıf', enabled: false, uzunluk: 2, tur: 'rakam' },
    { key: 'kitapcik', label: 'Kitapçık', enabled: true, uzunluk: 1, tur: 'kitapcik' },
  ];
}

export function createPresetSablon(preset: OptikPreset): OptikSablon {
  const code = `OPT-${preset.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  if (preset === 'tyt') {
    return {
      sablonKodu: code,
      ad: 'TYT Tam Optik (120 Soru)',
      preset: 'tyt',
      kagitBoyutu: 'A4',
      secenekSayisi: 5,
      baloncukBoyutu: 'kucuk',
      alanlar: createDefaultAlanlar(),
      bolumler: [
        { ad: 'Türkçe', soruSayisi: 40 },
        { ad: 'Sosyal', soruSayisi: 20 },
        { ad: 'Matematik', soruSayisi: 40 },
        { ad: 'Fen', soruSayisi: 20 },
      ],
    };
  }
  if (preset === 'ayt') {
    return {
      sablonKodu: code,
      ad: 'AYT Tam Optik (160 Soru)',
      preset: 'ayt',
      kagitBoyutu: 'A4',
      secenekSayisi: 5,
      baloncukBoyutu: 'kucuk',
      alanlar: createDefaultAlanlar(),
      bolumler: [
        { ad: 'Edebiyat-Sos1', soruSayisi: 40 },
        { ad: 'Sosyal-2', soruSayisi: 40 },
        { ad: 'Matematik', soruSayisi: 40 },
        { ad: 'Fen Bilimleri', soruSayisi: 40 },
      ],
    };
  }
  return {
    sablonKodu: code,
    ad: preset === 'quiz' ? 'Kısa Quiz (20 Soru)' : 'Özel Optik Form',
    preset,
    kagitBoyutu: 'A4',
    secenekSayisi: 5,
    baloncukBoyutu: 'orta',
    alanlar: createDefaultAlanlar(),
    bolumler: [{ ad: 'Genel Test', soruSayisi: 20 }],
  };
}

export function computeOptikLayout(sablon: OptikSablon): OptikComputedLayout {
  const bubbleRadius =
    sablon.baloncukBoyutu === 'kucuk'
      ? 0.0068
      : sablon.baloncukBoyutu === 'buyuk'
      ? 0.0095
      : 0.008;

  const alanColumns: OptikAlanColumnLayout[] = [];
  const enabledFields = sablon.alanlar.filter((a) => a.enabled && a.uzunluk > 0);
  const totalHeaderCols =
    enabledFields.reduce((s, a) => s + a.uzunluk, 0) + Math.max(0, enabledFields.length - 1);
  const headerLeft = 0.04;
  const headerRight = 0.80;
  const headerWidth = headerRight - headerLeft;
  const colStep =
    totalHeaderCols > 0 ? Math.min(0.024, headerWidth / Math.max(1, totalHeaderCols)) : 0.02;

  const headerTop = 0.115;
  const headerBottom = 0.435;
  const rowStepHeader = (headerBottom - headerTop) / 29;

  let cursorCol = 0;
  for (const field of enabledFields) {
    const charset =
      field.tur === 'rakam' ? DIGITS : field.tur === 'kitapcik' ? BOOKLETS : TURKISH_ALPHABET;
    for (let c = 0; c < field.uzunluk; c++) {
      const nx = headerLeft + (cursorCol + 0.5) * colStep;
      const bubbles: OptikBubblePoint[] = charset.map((ch, r) => ({
        nx,
        ny: headerTop + (r + 0.5) * rowStepHeader,
        nr: Math.min(bubbleRadius, colStep * 0.4),
        value: ch,
      }));
      alanColumns.push({
        fieldKey: field.key,
        label: field.label,
        colIndex: c,
        bubbles,
      });
      cursorCol++;
    }
    cursorCol++;
  }

  const soruRows: OptikSoruRowLayout[] = [];
  const bolumler = sablon.bolumler.filter((b) => b.soruSayisi > 0);
  const totalQuestions = bolumler.reduce((s, b) => s + b.soruSayisi, 0);
  const numCols = totalQuestions <= 20 ? 2 : totalQuestions <= 60 ? 3 : 4;
  const questionsPerCol = Math.max(10, Math.ceil(totalQuestions / numCols));

  const qAreaTop = 0.495;
  const qAreaBottom = 0.955;
  const qAreaLeft = 0.045;
  const qAreaRight = 0.965;
  const qColWidth = (qAreaRight - qAreaLeft) / numCols;
  const qRowStep = (qAreaBottom - qAreaTop) / questionsPerCol;
  const optCount = Math.min(5, Math.max(4, sablon.secenekSayisi));
  const optStep = Math.min(0.025, (qColWidth * 0.68) / optCount);

  let globalQ = 0;
  bolumler.forEach((bolum, bIdx) => {
    for (let q = 1; q <= bolum.soruSayisi; q++) {
      const colIdx = Math.floor(globalQ / questionsPerCol);
      const rowInCol = globalQ % questionsPerCol;
      const colStartX = qAreaLeft + colIdx * qColWidth + qColWidth * 0.24;
      const ny = qAreaTop + (rowInCol + 0.5) * qRowStep;

      const bubbles: OptikBubblePoint[] = [];
      for (let o = 0; o < optCount; o++) {
        bubbles.push({
          nx: colStartX + (o + 0.5) * optStep,
          ny,
          nr: Math.min(bubbleRadius, Math.min(optStep * 0.38, qRowStep * 0.38)),
          value: OPTIONS[o],
        });
      }
      soruRows.push({
        bolumIndex: bIdx,
        bolumAdi: bolum.ad,
        soruNo: q,
        bubbles,
      });
      globalQ++;
    }
  });

  return { alanColumns, soruRows };
}

export function buildCompactQrPayload(sablon: OptikSablon): string {
  const totalQ = sablon.bolumler.reduce((s, b) => s + b.soruSayisi, 0);
  const fieldsCode = sablon.alanlar
    .filter((a) => a.enabled)
    .map((a) => `${a.key[0].toUpperCase()}${a.uzunluk}`)
    .join(',');
  return `MGOPT|${sablon.sablonKodu}|${sablon.kagitBoyutu}|Q${totalQ}|O${sablon.secenekSayisi}|${fieldsCode}`;
}

export function buildPrintableOptikHtml(sablon: OptikSablon): string {
  const dims =
    sablon.kagitBoyutu === 'A5'
      ? { wMm: 148, hMm: 210, cssSize: 'A5 portrait' }
      : sablon.kagitBoyutu === 'A4_YARIM'
      ? { wMm: 210, hMm: 148, cssSize: 'A5 landscape' }
      : { wMm: 210, hMm: 297, cssSize: 'A4 portrait' };

  const vw = 1000;
  const vh = Math.round((1000 * dims.hMm) / dims.wMm);
  const fMargin = 40;
  const spanX = vw - 2 * fMargin;
  const spanY = vh - 2 * fMargin;

  const toX = (nx: number) => (fMargin + nx * spanX).toFixed(1);
  const toY = (ny: number) => (fMargin + ny * spanY).toFixed(1);
  const toR = (nr: number) => Math.max(4, nr * spanX).toFixed(1);

  const layout = computeOptikLayout(sablon);
  const qrPayload = buildCompactQrPayload(sablon);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
    qrPayload
  )}`;

  const svgParts: string[] = [];

  svgParts.push(`<rect x="${fMargin - 16}" y="${fMargin - 16}" width="32" height="32" fill="#000" />`);
  svgParts.push(`<rect x="${vw - fMargin - 12}" y="${fMargin - 12}" width="24" height="24" fill="#000" />`);
  svgParts.push(`<rect x="${fMargin - 12}" y="${vh - fMargin - 12}" width="24" height="24" fill="#000" />`);
  svgParts.push(`<rect x="${vw - fMargin - 12}" y="${vh - fMargin - 12}" width="24" height="24" fill="#000" />`);

  svgParts.push(
    `<text x="${toX(0.04)}" y="${toY(0.045)}" font-size="22" font-weight="bold" fill="#0f172a">${escapeXml(
      sablon.ad
    )}</text>`
  );
  svgParts.push(
    `<text x="${toX(0.04)}" y="${toY(0.072)}" font-size="11" fill="#475569">Kod: ${escapeXml(
      sablon.sablonKodu
    )} • Baloncukları siyah/kurşun kalemle taşırmadan doldurunuz.</text>`
  );

  const fieldGroups = new Map<string, typeof layout.alanColumns>();
  for (const col of layout.alanColumns) {
    if (!fieldGroups.has(col.fieldKey)) fieldGroups.set(col.fieldKey, []);
    fieldGroups.get(col.fieldKey)!.push(col);
  }

  fieldGroups.forEach((cols) => {
    const firstX = Number(toX(cols[0].bubbles[0].nx));
    const labelY = Number(toY(0.095));
    svgParts.push(
      `<text x="${firstX - 6}" y="${labelY}" font-size="11" font-weight="bold" fill="#1e293b">${escapeXml(
        cols[0].label
      )}</text>`
    );
    for (const col of cols) {
      const cx = Number(toX(col.bubbles[0].nx));
      svgParts.push(
        `<rect x="${cx - 8}" y="${labelY + 4}" width="16" height="16" fill="none" stroke="#64748b" stroke-width="1" />`
      );
      for (const b of col.bubbles) {
        const bx = toX(b.nx);
        const by = toY(b.ny);
        const br = toR(b.nr);
        svgParts.push(
          `<circle cx="${bx}" cy="${by}" r="${br}" fill="#fff" stroke="#1e293b" stroke-width="1.1" />`
        );
        svgParts.push(
          `<text x="${bx}" y="${(Number(by) + 3).toFixed(1)}" font-size="8.5" text-anchor="middle" fill="#334155">${escapeXml(
            b.value
          )}</text>`
        );
      }
    }
  });

  svgParts.push(
    `<line x1="${toX(0.03)}" y1="${toY(0.46)}" x2="${toX(0.97)}" y2="${toY(
      0.46
    )}" stroke="#94a3b8" stroke-width="1.5" />`
  );

  let lastBolum = -1;
  for (const row of layout.soruRows) {
    const firstB = row.bubbles[0];
    const rx = Number(toX(firstB.nx));
    const ry = Number(toY(firstB.ny));

    if (row.bolumIndex !== lastBolum) {
      lastBolum = row.bolumIndex;
      svgParts.push(
        `<text x="${rx - 28}" y="${ry - 13}" font-size="10.5" font-weight="bold" fill="#1e3a8a">${escapeXml(
          row.bolumAdi
        )}</text>`
      );
    }

    svgParts.push(
      `<text x="${rx - 14}" y="${ry + 3.5}" font-size="10" font-weight="bold" text-anchor="end" fill="#0f172a">${row.soruNo}.</text>`
    );

    for (const b of row.bubbles) {
      const bx = toX(b.nx);
      const by = toY(b.ny);
      const br = toR(b.nr);
      svgParts.push(
        `<circle cx="${bx}" cy="${by}" r="${br}" fill="#fff" stroke="#0f172a" stroke-width="1.2" />`
      );
      svgParts.push(
        `<text x="${bx}" y="${(Number(by) + 3).toFixed(1)}" font-size="9" text-anchor="middle" fill="#334155">${b.value}</text>`
      );
    }
  }

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>${escapeXml(sablon.ad)}</title>
<style>
  @page { size: ${dims.cssSize}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; font-family: Arial, sans-serif; }
  .sheet { position: relative; width: ${dims.wMm}mm; height: ${dims.hMm}mm; margin: 0 auto; overflow: hidden; }
  svg { width: 100%; height: 100%; display: block; }
  .qr-box {
    position: absolute;
    right: 6%;
    top: 8.5%;
    width: 14%;
    text-align: center;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 4px;
    background: #fff;
  }
  .qr-box img { width: 100%; height: auto; display: block; }
  .qr-box span { font-size: 7pt; color: #475569; word-break: break-all; display: block; margin-top: 2px; }
</style>
</head>
<body>
  <div class="sheet">
    <svg viewBox="0 0 ${vw} ${vh}" xmlns="http://www.w3.org/2000/svg">
      ${svgParts.join('\n')}
    </svg>
    <div class="qr-box">
      <img src="${qrUrl}" alt="QR" />
      <span>${escapeXml(sablon.sablonKodu)}</span>
    </div>
  </div>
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
