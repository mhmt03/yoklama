import { Platform } from 'react-native';
import * as XLSX from 'xlsx';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { showAlert } from '../../utils/webAlertPolyfill';
import { DEFAULT_API_URL } from '../../services/apiClient';

/**
 * Türkçe optik okuyucu dosyalarını (TXT, DAT, FMT vb.) hem UTF-8 hem de Windows-1254 (Türkçe ANSI)
 * veya ISO-8859-9 formatında bozulmadan, Türkçe karakterleri (ş, ğ, ı, ç, ö, ü) eksiksiz okur.
 */
export async function readTextWithEncodingAutoDetect(input: any): Promise<string> {
  try {
    let buffer: ArrayBuffer;
    if (input instanceof ArrayBuffer) {
      buffer = input;
    } else if (input && typeof input.arrayBuffer === 'function') {
      buffer = await input.arrayBuffer();
    } else if (typeof input === 'string') {
      return input;
    } else {
      return '';
    }

    // 1. Önce UTF-8 fatal denemesi (Eğer Windows-1254 Türkçe baytları varsa exception fırlatır)
    try {
      if (typeof TextDecoder !== 'undefined') {
        const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
        const text = utf8Decoder.decode(buffer);
        if (!text.includes('\uFFFD')) {
          return text;
        }
      }
    } catch {
      // UTF-8 geçersiz bayt dizisi, Windows-1254 denenecek
    }

    // 2. Windows-1254 (Türkçe ANSI) çözümlemesi
    if (typeof TextDecoder !== 'undefined') {
      try {
        const trDecoder = new TextDecoder('windows-1254');
        return trDecoder.decode(buffer);
      } catch {
        try {
          const isoDecoder = new TextDecoder('iso-8859-9');
          return isoDecoder.decode(buffer);
        } catch {
          const defDecoder = new TextDecoder();
          return defDecoder.decode(buffer);
        }
      }
    }

    return '';
  } catch (err) {
    console.warn('readTextWithEncodingAutoDetect hatası:', err);
    return '';
  }
}

const escapeHtml = (val: any): string => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export const normalizeLessonKeyFront = (raw?: string): string => {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'I')
    .replace(/i/g, 'I')
    .replace(/Ğ/g, 'G')
    .replace(/ğ/g, 'G')
    .replace(/Ü/g, 'U')
    .replace(/ü/g, 'U')
    .replace(/Ş/g, 'S')
    .replace(/ş/g, 'S')
    .replace(/Ö/g, 'O')
    .replace(/ö/g, 'O')
    .replace(/Ç/g, 'C')
    .replace(/ç/g, 'C')
    .toUpperCase();
};

const saveWorkbookCrossPlatform = async (wb: XLSX.WorkBook, fileName: string) => {
  if (Platform.OS === 'web') {
    XLSX.writeFile(wb, fileName);
    return;
  }
  const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  const docDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
  const uri = `${docDir}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, wbout, {
    encoding: (FileSystem as any).EncodingType?.Base64 || 'base64',
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri);
  } else {
    showAlert('İndirildi', `Dosya kaydedildi: ${uri}`);
  }
};

const openPrintHtmlWindow = (htmlContent: string, title: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const win = window.open('', '_blank');
    if (!win) {
      showAlert('Uyarı', 'Tarayıcınız açılır pencereyi (pop-up) engelledi. Lütfen izin verip tekrar deneyin.');
      return;
    }
    win.document.open();
    win.document.write(htmlContent);
    win.document.close();
    win.document.title = title;
    setTimeout(() => {
      win.focus();
      win.print();
    }, 350);
  } else {
    showAlert('Bilgi', 'PDF yazdırma özelliği web tarayıcısı üzerinden doğrudan PDF olarak kaydedilebilir.');
  }
};

// ============================================================================
// 1. CEVAP ANAHTARI EXCEL ŞABLONU İNDİRME & YÜKLEME
// ============================================================================

export const downloadAnswerKeyExcelTemplate = async (editingExam: any) => {
  try {
    const dersler = Array.isArray(editingExam?.dersler) && editingExam.dersler.length > 0
      ? editingExam.dersler
      : [
        { dersAdi: 'Türk Dili ve Edebiyatı', soruSayisi: 20, katsayi: 1.5, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
        { dersAdi: 'Matematik', soruSayisi: 20, katsayi: 2.0, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
      ];

    // Sayfa 1: Soru Bazlı Dikey Şablon (Hem Cevap Anahtarı Hem Konu/Kazanım Girilebilir!)
    const questionRows: any[] = [];
    dersler.forEach((d: any) => {
      const qCount = parseInt(String(d.soruSayisi || 20), 10) || 20;
      const keyA = String(d.cevapAnahtariA || '');
      const keyB = String(d.cevapAnahtariB || '');
      const keyC = String(d.cevapAnahtariC || '');
      const keyD = String(d.cevapAnahtariD || '');

      for (let q = 1; q <= qCount; q++) {
        questionRows.push({
          'Ders Adı': d.dersAdi || 'Ders',
          'Soru No': q,
          'A Kitapçığı': keyA[q - 1] || '',
          'B Kitapçığı': keyB[q - 1] || '',
          'C Kitapçığı': keyC[q - 1] || '',
          'D Kitapçığı': keyD[q - 1] || '',
          'B Soru Karşılığı (Opsiyonel)': q,
          'Konu Adı (Opsiyonel)': '',
          'Kazanım Kodu (Opsiyonel)': '',
          'Kazanım Açıklaması (Opsiyonel)': '',
        });
      }
    });

    // Sayfa 2: Ders Bazlı Yatay Bitişik Anahtar Şablonu
    const summaryRows = dersler.map((d: any, idx: number) => ({
      'Sıra No': idx + 1,
      'Ders Adı': d.dersAdi || `Ders ${idx + 1}`,
      'Soru Sayısı': d.soruSayisi || 20,
      'Katsayı': d.katsayi ?? 1.0,
      'A Kitapçığı Anahtarı': d.cevapAnahtariA || '',
      'B Kitapçığı Anahtarı': d.cevapAnahtariB || '',
      'C Kitapçığı Anahtarı': d.cevapAnahtariC || '',
      'D Kitapçığı Anahtarı': d.cevapAnahtariD || '',
    }));

    const wb = XLSX.utils.book_new();

    const wsQuestions = XLSX.utils.json_to_sheet(questionRows);
    wsQuestions['!cols'] = [
      { wch: 24 },
      { wch: 10 },
      { wch: 13 },
      { wch: 13 },
      { wch: 13 },
      { wch: 13 },
      { wch: 22 },
      { wch: 26 },
      { wch: 18 },
      { wch: 36 },
    ];
    XLSX.utils.book_append_sheet(wb, wsQuestions, 'Soru_Bazli_Anahtar');

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 10 },
      { wch: 25 },
      { wch: 14 },
      { wch: 10 },
      { wch: 32 },
      { wch: 32 },
      { wch: 32 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ders_Bazli_Bitisik_Anahtar');

    const safeExamName = String(editingExam?.sinavAdi || 'Optik_Sinav')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 40);

    await saveWorkbookCrossPlatform(wb, `${safeExamName}_Cevap_Anahtari_Sablonu.xlsx`);
  } catch (err: any) {
    showAlert('Şablon İndirme Hatası', err?.message || 'Excel şablonu oluşturulamadı.');
  }
};

export const printOptikAnswerKeyPdf = (exam: any) => {
  try {
    const dersler = [...(exam?.dersler || [])].sort(
      (a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0)
    );
    if (dersler.length === 0) {
      showAlert('Uyarı', 'Bu sınavda tanımlı ders veya cevap anahtarı bulunamadı.');
      return;
    }

    const rawBooklets = String(exam?.kitapcikTurleri || 'A,B')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => ['A', 'B', 'C', 'D'].includes(s));

    const hasBooklet = (b: 'A' | 'B' | 'C' | 'D') =>
      rawBooklets.includes(b) ||
      dersler.some((d: any) => String(d[`cevapAnahtari${b}`] || '').trim().length > 0);

    const activeBooklets = (['A', 'B', 'C', 'D'] as const).filter(hasBooklet);
    if (activeBooklets.length === 0) activeBooklets.push('A');

    const totalQuestions = dersler.reduce((sum: number, d: any) => sum + (Number(d.soruSayisi) || 0), 0);
    const examDateStr = exam?.uygulamaTarihi
      ? new Date(exam.uygulamaTarihi).toLocaleDateString('tr-TR')
      : '-';

    const buildSliceTable = (d: any, startQ: number, endQ: number) => {
      const thBooklets = activeBooklets
        .map((b) => `<th class="b-col b-${b}">${b}</th>`)
        .join('');
      let rowsHtml = '';
      for (let q = startQ; q <= endQ; q++) {
        const idx = q - 1;
        const cells = activeBooklets
          .map((b) => {
            const keyStr = String(d[`cevapAnahtari${b}`] || '');
            const ch = (keyStr[idx] || '-').toUpperCase();
            const isSpecial = ch === 'X' || ch === 'H';
            return `<td class="ans-cell ${isSpecial ? 'special' : ''}">${escapeHtml(ch)}</td>`;
          })
          .join('');
        rowsHtml += `<tr><td class="q-no">${q}</td>${cells}</tr>`;
      }
      return `
        <table class="q-table">
          <thead>
            <tr>
              <th class="q-col">#</th>
              ${thBooklets}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
    };

    const lessonCardsHtml = dersler
      .map((d: any, idx: number) => {
        const qCount = Math.max(1, Number(d.soruSayisi) || 20);
        const isWide = qCount > 20;
        const mid = isWide ? Math.ceil(qCount / 2) : qCount;
        const col1 = buildSliceTable(d, 1, mid);
        const col2 = isWide ? buildSliceTable(d, mid + 1, qCount) : '';

        return `
          <div class="lesson-card ${isWide ? 'wide-card' : ''}">
            <div class="lesson-header">
              <span class="lesson-title">${idx + 1}. ${escapeHtml(d.dersAdi || 'Ders')}</span>
              <span class="lesson-meta">${qCount} Soru</span>
            </div>
            <div class="lesson-tables-wrap">
              <div class="sub-table">${col1}</div>
              ${col2 ? `<div class="sub-table">${col2}</div>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const groupInFives = (str: string, len: number) => {
      const padded = String(str || '').padEnd(len, '-').slice(0, len);
      const chunks: string[] = [];
      for (let i = 0; i < padded.length; i += 5) {
        chunks.push(padded.slice(i, i + 5));
      }
      return chunks.join(' ');
    };

    const summaryRowsHtml = dersler
      .map((d: any, idx: number) => {
        const qCount = Math.max(1, Number(d.soruSayisi) || 20);
        const bCells = activeBooklets
          .map((b) => {
            const k = String(d[`cevapAnahtari${b}`] || '');
            return `<td class="mono-key">${escapeHtml(groupInFives(k, qCount))}</td>`;
          })
          .join('');
        return `
          <tr>
            <td style="font-weight:700;">${idx + 1}. ${escapeHtml(d.dersAdi)} (${qCount})</td>
            ${bCells}
          </tr>
        `;
      })
      .join('');

    const summaryHeadCols = activeBooklets
      .map((b) => `<th>${b} Kitapçığı Cevap Anahtarı (5'li Gruplar)</th>`)
      .join('');

    const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(exam?.sinavAdi || 'Sınav')} - Cevap Anahtarı</title>
  <style>
    @page { size: A4 portrait; margin: 6mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0F172A;
      background: #FFFFFF;
      font-size: 9.5px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #1E3A8A;
      padding-bottom: 5px;
      margin-bottom: 7px;
    }
    .header-title {
      font-size: 14px;
      font-weight: 900;
      color: #1E3A8A;
    }
    .header-sub {
      font-size: 9.5px;
      color: #475569;
      margin-top: 2px;
      font-weight: 600;
    }
    .badge-box {
      background: #EFF6FF;
      border: 1px solid #93C5FD;
      border-radius: 6px;
      padding: 4px 8px;
      text-align: right;
    }
    .badge-box .b-main {
      font-size: 10.5px;
      font-weight: 800;
      color: #1D4ED8;
    }
    .badge-box .b-sub {
      font-size: 8.5px;
      color: #475569;
    }
    .lessons-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: flex-start;
    }
    .lesson-card {
      border: 1px solid #CBD5E1;
      border-radius: 5px;
      overflow: hidden;
      flex: 1 1 115px;
      min-width: 110px;
      page-break-inside: avoid;
    }
    .lesson-card.wide-card {
      flex: 2 1 225px;
      min-width: 215px;
    }
    .lesson-header {
      background: #1E293B;
      color: #FFFFFF;
      padding: 3px 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .lesson-title {
      font-size: 9.5px;
      font-weight: 800;
    }
    .lesson-meta {
      font-size: 8px;
      background: rgba(255,255,255,0.2);
      padding: 1px 4px;
      border-radius: 3px;
      font-weight: 700;
    }
    .lesson-tables-wrap {
      display: flex;
      gap: 3px;
      padding: 2px;
      background: #F8FAFC;
    }
    .sub-table {
      flex: 1;
    }
    .q-table {
      width: 100%;
      border-collapse: collapse;
      background: #FFFFFF;
    }
    .q-table th, .q-table td {
      border: 1px solid #E2E8F0;
      text-align: center;
      padding: 1.2px 2px;
      font-size: 8.8px;
      line-height: 1.15;
    }
    .q-table th {
      background: #F1F5F9;
      font-weight: 800;
      color: #334155;
      font-size: 8.5px;
    }
    .q-table th.b-A { background: #DBEAFE; color: #1E40AF; }
    .q-table th.b-B { background: #FEF3C7; color: #92400E; }
    .q-table th.b-C { background: #DCFCE7; color: #166534; }
    .q-table th.b-D { background: #F3E8FF; color: #6B21A8; }
    .q-table tr:nth-child(even) td {
      background: #F8FAFC;
    }
    .q-table tr:nth-child(5n) td {
      border-bottom: 1.5px solid #94A3B8;
    }
    .q-no {
      font-weight: 800;
      color: #475569;
      width: 20px;
      background: #F1F5F9 !important;
    }
    .ans-cell {
      font-family: Consolas, "Courier New", monospace;
      font-weight: 800;
      color: #0F172A;
    }
    .ans-cell.special {
      background: #FEE2E2 !important;
      color: #DC2626;
    }
    .summary-section {
      margin-top: 7px;
      border: 1px solid #CBD5E1;
      border-radius: 5px;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .summary-title {
      background: #F1F5F9;
      padding: 3px 6px;
      font-size: 9px;
      font-weight: 800;
      color: #334155;
      border-bottom: 1px solid #CBD5E1;
    }
    .summary-table {
      width: 100%;
      border-collapse: collapse;
    }
    .summary-table th, .summary-table td {
      border: 1px solid #E2E8F0;
      padding: 2.5px 5px;
      font-size: 8.5px;
      text-align: left;
    }
    .summary-table th {
      background: #F8FAFC;
      font-weight: 800;
      color: #475569;
    }
    .mono-key {
      font-family: Consolas, "Courier New", monospace;
      font-weight: 700;
      letter-spacing: 0.4px;
      color: #1E293B;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="header-title">🔑 ${escapeHtml(exam?.sinavAdi || 'Optik Sınav')} — CEVAP ANAHTARI</div>
      <div class="header-sub">
        📅 Sınav Tarihi: ${escapeHtml(examDateStr)} · 🎯 Tür: ${escapeHtml(exam?.sinavTuru || 'SERBEST')} ·
        ${exam?.yanlisDogruyuGotururSayisi > 0 ? `${exam.yanlisDogruyuGotururSayisi} Yanlış 1 Doğruyu Götürür` : 'Yanlış Doğruyu Götürmez'}
      </div>
    </div>
    <div class="badge-box">
      <div class="b-main">Toplam ${dersler.length} Ders · ${totalQuestions} Soru</div>
      <div class="b-sub">Kitapçıklar: ${activeBooklets.join(', ')}</div>
    </div>
  </div>

  <div class="lessons-grid">
    ${lessonCardsHtml}
  </div>

  <div class="summary-section">
    <div class="summary-title">📋 Ders Bazlı Bitişik Cevap Anahtarı Özeti (5'li Gruplar)</div>
    <table class="summary-table">
      <thead>
        <tr>
          <th style="width:150px;">Ders Adı (Soru)</th>
          ${summaryHeadCols}
        </tr>
      </thead>
      <tbody>
        ${summaryRowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;

    openPrintHtmlWindow(html, `${exam?.sinavAdi || 'Sınav'} - Cevap Anahtarı`);
  } catch (err: any) {
    showAlert('PDF Hatası', err?.message || 'Cevap anahtarı PDF oluşturulamadı.');
  }
};

export interface ParsedAnswerKeyExcelResult {
  dersler: Array<{
    dersAdi: string;
    soruSayisi: number;
    katsayi: number;
    siraNo: number;
    cevapAnahtariA: string;
    cevapAnahtariB: string;
    cevapAnahtariC?: string;
    cevapAnahtariD?: string;
  }>;
  kazanimlar: Array<{
    dersAdi: string;
    soruNo: number;
    bSoruNo?: number;
    konuAdi: string;
    kazanimKodu?: string;
    kazanimAciklamasi?: string;
  }>;
}

export const parseAnswerKeyExcelArrayBuffer = (
  buffer: ArrayBuffer,
  existingDersler: any[] = []
): ParsedAnswerKeyExcelResult => {
  const wb = XLSX.read(buffer, { type: 'array' });
  const kazanimlar: ParsedAnswerKeyExcelResult['kazanimlar'] = [];

  // Önce 1. sayfayı (Soru_Bazli_Anahtar) veya ilk sayfayı kontrol et
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!rows || rows.length === 0) continue;

    const firstRowKeys = Object.keys(rows[0] || {});
    const findCol = (patterns: RegExp[]) =>
      firstRowKeys.find((k) => patterns.some((p) => p.test(k.trim())));

    const colDers = findCol([/ders/i, /brans/i, /branş/i, /test/i]);
    const colSoruNo = findCol([/^soru\s*no/i, /^soru$/i, /no$/i]);
    const colA = findCol([/^a(\s|$|\b)/i, /a\s*kitap/i, /a\s*anahtar/i, /cevap\s*a/i]);
    const colB = findCol([/^b(\s|$|\b)/i, /b\s*kitap/i, /b\s*anahtar/i, /cevap\s*b/i]);
    const colC = findCol([/^c(\s|$|\b)/i, /c\s*kitap/i, /c\s*anahtar/i, /cevap\s*c/i]);
    const colD = findCol([/^d(\s|$|\b)/i, /d\s*kitap/i, /d\s*anahtar/i, /cevap\s*d/i]);
    const colBSoruNo = findCol([/b\s*soru/i, /b\s*karsilik/i, /b\s*karşılık/i]);
    const colKonu = findCol([/konu/i, /ünite/i, /unite/i]);
    const colKazKod = findCol([/kazan[ıi]m\s*kod/i, /^kod/i]);
    const colKazAciklama = findCol([/kazan[ıi]m\s*a[çc][ıi]klama/i, /^kazan[ıi]m$/i, /a[çc][ıi]klama/i]);

    // Durum A: Soru bazlı dikey tablo (Soru No sütunu var ve A sütunundaki cevaplar tek karakter)
    if (colDers && colSoruNo && colA) {
      const grouped = new Map<string, any[]>();
      rows.forEach((r) => {
        const dName = String(r[colDers] || '').trim();
        const qNo = parseInt(String(r[colSoruNo] || '0'), 10);
        if (!dName || !qNo || qNo <= 0) return;
        if (!grouped.has(dName)) grouped.set(dName, []);
        grouped.get(dName)!.push({
          qNo,
          a: String(r[colA] || '').trim().toUpperCase()[0] || ' ',
          b: colB ? String(r[colB] || '').trim().toUpperCase()[0] || '' : '',
          c: colC ? String(r[colC] || '').trim().toUpperCase()[0] || '' : '',
          d: colD ? String(r[colD] || '').trim().toUpperCase()[0] || '' : '',
          bQNo: colBSoruNo ? parseInt(String(r[colBSoruNo] || qNo), 10) || qNo : qNo,
          konu: colKonu ? String(r[colKonu] || '').trim() : '',
          kazKod: colKazKod ? String(r[colKazKod] || '').trim() : '',
          kazAciklama: colKazAciklama ? String(r[colKazAciklama] || '').trim() : '',
        });
      });

      if (grouped.size > 0) {
        const parsedDersler: ParsedAnswerKeyExcelResult['dersler'] = [];
        let sira = 1;
        grouped.forEach((qList, dName) => {
          qList.sort((x, y) => x.qNo - y.qNo);
          const maxQ = Math.max(...qList.map((x) => x.qNo), qList.length);
          const arrA = new Array(maxQ).fill('A');
          const arrB = new Array(maxQ).fill('');
          const arrC = new Array(maxQ).fill('');
          const arrD = new Array(maxQ).fill('');

          qList.forEach((item) => {
            const idx = item.qNo - 1;
            if (idx >= 0 && idx < maxQ) {
              arrA[idx] = item.a && item.a !== ' ' ? item.a : 'A';
              if (item.b) arrB[idx] = item.b;
              if (item.c) arrC[idx] = item.c;
              if (item.d) arrD[idx] = item.d;
            }
            if (item.konu) {
              kazanimlar.push({
                dersAdi: dName,
                soruNo: item.qNo,
                bSoruNo: item.bQNo,
                konuAdi: item.konu,
                kazanimKodu: item.kazKod || undefined,
                kazanimAciklamasi: item.kazAciklama || undefined,
              });
            }
          });

          const existingMatch = existingDersler.find(
            (ed) => normalizeLessonKeyFront(ed.dersAdi) === normalizeLessonKeyFront(dName)
          );

          parsedDersler.push({
            dersAdi: dName,
            soruSayisi: maxQ,
            katsayi: existingMatch?.katsayi ?? 1.5,
            siraNo: sira++,
            cevapAnahtariA: arrA.join(''),
            cevapAnahtariB: arrB.some(Boolean) ? arrB.map((c, i) => c || arrA[i]).join('') : '',
            cevapAnahtariC: arrC.some(Boolean) ? arrC.map((c, i) => c || arrA[i]).join('') : undefined,
            cevapAnahtariD: arrD.some(Boolean) ? arrD.map((c, i) => c || arrA[i]).join('') : undefined,
          });
        });

        if (parsedDersler.length > 0) {
          return { dersler: parsedDersler, kazanimlar };
        }
      }
    }

    // Durum B: Ders bazlı yatay bitişik cevap anahtarı tablosu
    const colSoruSayisi = findCol([/soru\s*say/i, /adet/i]);
    const colKatsayi = findCol([/katsay/i, /puan/i]);
    if (colDers && colA) {
      const parsedDersler: ParsedAnswerKeyExcelResult['dersler'] = [];
      rows.forEach((r, idx) => {
        const dName = String(r[colDers] || '').trim();
        const keyA = String(r[colA] || '').trim().toUpperCase().replace(/\s+/g, '');
        if (!dName || !keyA) return;
        const keyB = colB ? String(r[colB] || '').trim().toUpperCase().replace(/\s+/g, '') : '';
        const keyC = colC ? String(r[colC] || '').trim().toUpperCase().replace(/\s+/g, '') : '';
        const keyD = colD ? String(r[colD] || '').trim().toUpperCase().replace(/\s+/g, '') : '';
        const qCount = colSoruSayisi ? parseInt(String(r[colSoruSayisi] || keyA.length), 10) || keyA.length : keyA.length;
        const katsayi = colKatsayi ? parseFloat(String(r[colKatsayi] || '1.5')) || 1.5 : 1.5;

        parsedDersler.push({
          dersAdi: dName,
          soruSayisi: qCount,
          katsayi,
          siraNo: idx + 1,
          cevapAnahtariA: keyA,
          cevapAnahtariB: keyB,
          cevapAnahtariC: keyC || undefined,
          cevapAnahtariD: keyD || undefined,
        });
      });

      if (parsedDersler.length > 0) {
        return { dersler: parsedDersler, kazanimlar };
      }
    }
  }

  throw new Error('Excel dosyasında geçerli bir "Ders Adı" ve "A Kitapçığı" sütunu bulunamadı. Lütfen önce "Excel Şablonu İndir" butonuyla örnek şablonu indirip doldurun.');
};

// ============================================================================
// 2. TOPLU SONUÇ LİSTESİNİ EXCEL (.XLSX) VE PDF OLARAK ALMA
// ============================================================================

export const findLessonResultForStudent = (studentResult: any, lessonName: string) => {
  const normTarget = normalizeLessonKeyFront(lessonName);
  return (studentResult?.dersSonuclari || []).find(
    (ds: any) => normalizeLessonKeyFront(ds.dersAdi) === normTarget
  );
};

export const exportOptikResultsToExcel = async (
  examTitle: string,
  results: any[],
  lessonNames: string[]
) => {
  try {
    if (!results || results.length === 0) {
      showAlert('Uyarı', 'Dışa aktarılacak öğrenci sonucu bulunmuyor.');
      return;
    }

    const excelRows = results.map((r, idx) => {
      const row: Record<string, any> = {
        'Liste Sırası': idx + 1,
        'Okul Derecesi': r.okulSirasi ?? '-',
        'Sınıf Derecesi': r.sinifSirasi ?? '-',
        'Öğrenci No': r.ogrenciNo || '',
        'Ad Soyad': r.adSoyad || '',
        'Sınıf / Şube': r.sinif || '',
        'Kitapçık': r.kitapcikTuru || 'A',
      };

      lessonNames.forEach((lName) => {
        const ds = findLessonResultForStudent(r, lName);
        row[`${lName} (D)`] = ds?.dogruSayisi ?? 0;
        row[`${lName} (Y)`] = ds?.yanlisSayisi ?? 0;
        row[`${lName} (Net)`] = ds?.net ?? 0;
      });

      // Ders Grubu Toplam Netleri (Fen Bilimleri, Sosyal Bilimler vb.)
      if (Array.isArray(r.grupSonuclari) && r.grupSonuclari.length > 0) {
        r.grupSonuclari.forEach((grp: any) => {
          if (grp.grupAdi) {
            row[`${grp.grupAdi} (Toplam Net)`] = grp.net ?? 0;
          }
        });
      }

      row['Toplam Doğru'] = r.toplamDogru ?? 0;
      row['Toplam Yanlış'] = r.toplamYanlis ?? 0;
      row['Toplam Boş'] = r.toplamBos ?? 0;
      row['Toplam Net'] = r.toplamNet ?? 0;
      row['Sınav Puanı'] = r.puan ?? 0;

      return row;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelRows);
    const cols: any[] = [
      { wch: 11 },
      { wch: 13 },
      { wch: 13 },
      { wch: 13 },
      { wch: 24 },
      { wch: 12 },
      { wch: 9 },
    ];
    lessonNames.forEach(() => {
      cols.push({ wch: 10 }, { wch: 10 }, { wch: 12 });
    });
    cols.push({ wch: 13 }, { wch: 13 }, { wch: 12 }, { wch: 13 }, { wch: 13 });
    ws['!cols'] = cols;

    XLSX.utils.book_append_sheet(wb, ws, 'Sinav_Sonuc_Listesi');

    const safeTitle = String(examTitle || 'Optik_Sinav')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 45);
    await saveWorkbookCrossPlatform(wb, `${safeTitle}_Sonuc_Listesi.xlsx`);
  } catch (err: any) {
    showAlert('Excel Aktarım Hatası', err?.message || 'Excel dosyası oluşturulamadı.');
  }
};

export const printOptikResultsTablePdf = (
  examTitle: string,
  examDate: string,
  filterLabel: string,
  sortLabel: string,
  results: any[],
  lessonNames: string[]
) => {
  if (!results || results.length === 0) {
    showAlert('Uyarı', 'Yazdırılacak öğrenci sonucu bulunmuyor.');
    return;
  }

  const avgNet =
    results.length > 0
      ? (results.reduce((acc, r) => acc + (Number(r.toplamNet) || 0), 0) / results.length).toFixed(2)
      : '0.00';
  const avgScore =
    results.length > 0
      ? (results.reduce((acc, r) => acc + (Number(r.puan) || 0), 0) / results.length).toFixed(2)
      : '0.00';

  const lessonGroupHeaders = lessonNames
    .map(
      (l) =>
        `<th colspan="3" style="background:#EFF6FF;color:#1E3A8A;border:1px solid #CBD5E1;padding:4px 3px;font-size:10px;text-align:center;">${escapeHtml(
          l
        )}</th>`
    )
    .join('');

  const lessonSubHeaders = lessonNames
    .map(
      () =>
        `<th style="background:#F8FAFC;color:#16A34A;border:1px solid #CBD5E1;padding:3px 2px;font-size:9px;">D</th>` +
        `<th style="background:#F8FAFC;color:#DC2626;border:1px solid #CBD5E1;padding:3px 2px;font-size:9px;">Y</th>` +
        `<th style="background:#EFF6FF;color:#1D4ED8;border:1px solid #CBD5E1;padding:3px 2px;font-size:9px;font-weight:800;">Net</th>`
    )
    .join('');

  const rowsHtml = results
    .map((r, idx) => {
      const lessonCells = lessonNames
        .map((lName) => {
          const ds = findLessonResultForStudent(r, lName);
          const d = ds?.dogruSayisi ?? 0;
          const y = ds?.yanlisSayisi ?? 0;
          const n = ds?.net ?? 0;
          return (
            `<td style="border:1px solid #E2E8F0;padding:3px 2px;text-align:center;color:#15803D;">${d}</td>` +
            `<td style="border:1px solid #E2E8F0;padding:3px 2px;text-align:center;color:#B91C1C;">${y}</td>` +
            `<td style="border:1px solid #E2E8F0;padding:3px 2px;text-align:center;font-weight:700;color:#1D4ED8;background:#F8FAFC;">${n}</td>`
          );
        })
        .join('');

      return `<tr style="background:${idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:700;">${r.okulSirasi ?? idx + 1}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;">${r.sinifSirasi ?? '-'}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:600;">${escapeHtml(r.ogrenciNo)}</td>
        <td style="border:1px solid #E2E8F0;padding:4px 6px;font-weight:700;color:#0F172A;">${escapeHtml(r.adSoyad)}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:600;">${escapeHtml(r.sinif)}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;">${escapeHtml(r.kitapcikTuru)}</td>
        ${lessonCells}
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:700;color:#15803D;">${r.toplamDogru}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:700;color:#DC2626;">${r.toplamYanlis}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;color:#64748B;">${r.toplamBos}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#1D4ED8;background:#EFF6FF;">${r.toplamNet}</td>
        <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#6D28D9;background:#F5F3FF;">${r.puan}</td>
      </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(examTitle)} - Sonuç Listesi</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; margin: 0; padding: 0; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1E3A8A; padding-bottom: 8px; margin-bottom: 10px; }
  .title { font-size: 16px; font-weight: 800; color: #1E3A8A; }
  .sub { font-size: 11px; color: #475569; margin-top: 2px; }
  .summary-pills { display: flex; gap: 10px; font-size: 11px; font-weight: 700; }
  .pill { background: #F1F5F9; border: 1px solid #CBD5E1; padding: 4px 8px; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th { font-weight: 700; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="no-print" style="background:#1E3A8A;color:#FFF;padding:8px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-radius:6px;">
    <span>🖨️ <b>${escapeHtml(examTitle)}</b> — PDF olarak kaydetmek veya yazdırmak için <b>"Yazdır / PDF Kaydet"</b> butonunu kullanın.</span>
    <button onclick="window.print()" style="background:#FFF;color:#1E3A8A;border:none;padding:6px 14px;border-radius:6px;font-weight:800;cursor:pointer;">🖨️ Yazdır / PDF Kaydet</button>
  </div>
  <div class="header">
    <div>
      <div class="title">🎯 ${escapeHtml(examTitle)} — Detaylı Sonuç Listesi</div>
      <div class="sub">Tarih: ${escapeHtml(examDate)} · Filtre: ${escapeHtml(filterLabel)} · Sıralama: ${escapeHtml(sortLabel)}</div>
    </div>
    <div class="summary-pills">
      <div class="pill">👥 Öğrenci: ${results.length}</div>
      <div class="pill" style="color:#1D4ED8;">📈 Ort. Net: ${avgNet}</div>
      <div class="pill" style="color:#6D28D9;">🏆 Ort. Puan: ${avgScore}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;">Okul<br/>Sıra</th>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;">Sınıf<br/>Sıra</th>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;">Öğr. No</th>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;text-align:left;">Ad Soyad</th>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;">Sınıf</th>
        <th rowspan="2" style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px;">Kit.</th>
        ${lessonGroupHeaders}
        <th colspan="4" style="background:#DCFCE7;color:#166534;border:1px solid #CBD5E1;padding:4px;text-align:center;">TOPLAM</th>
        <th rowspan="2" style="background:#F5F3FF;color:#5B21B6;border:1px solid #CBD5E1;padding:4px;">PUAN</th>
      </tr>
      <tr>
        ${lessonSubHeaders}
        <th style="background:#F0FDF4;color:#15803D;border:1px solid #CBD5E1;padding:3px;">D</th>
        <th style="background:#FEF2F2;color:#DC2626;border:1px solid #CBD5E1;padding:3px;">Y</th>
        <th style="background:#F8FAFC;color:#64748B;border:1px solid #CBD5E1;padding:3px;">B</th>
        <th style="background:#EFF6FF;color:#1D4ED8;border:1px solid #CBD5E1;padding:3px;font-weight:800;">Net</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;

  openPrintHtmlWindow(html, `${examTitle} - Sonuç Listesi`);
};

// ============================================================================
// 3. BİREYSEL VE TOPLU ÖĞRENCİ KARNESİ PDF OLUŞTURUCU
// ============================================================================

export const printOptikStudentReportsPdf = (examInfo: any, reportsList: any[]) => {
  if (!reportsList || reportsList.length === 0) {
    showAlert('Uyarı', 'Yazdırılacak öğrenci karnesi bulunamadı.');
    return;
  }

  const examName = examInfo?.sinavAdi || 'Optik Deneme Sınavı';
  const examDate = examInfo?.uygulamaTarihi
    ? new Date(examInfo.uygulamaTarihi).toLocaleDateString('tr-TR')
    : '';
  const examTuru = examInfo?.sinavTuru && examInfo.sinavTuru !== 'SERBEST' ? examInfo.sinavTuru : 'Deneme Sınavı';
  const serverOrigin = DEFAULT_API_URL.replace(/\/api\/?$/, '');
  const rawLogoPath = examInfo?.schoolLogoPath || reportsList[0]?.exam?.schoolLogoPath || '';
  const schoolLogoUrl = rawLogoPath
    ? (rawLogoPath.startsWith('http') ? rawLogoPath : `${serverOrigin}${rawLogoPath}`)
    : '';
  const schoolNameText = examInfo?.schoolName || reportsList[0]?.exam?.schoolName || '';

  const pagesHtml = reportsList
    .map((rep, idx) => {
      const stu = rep.student || {};
      const lessons = [...(rep.lessons || [])].sort((a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0));
      const kazanimlar = rep.kazanimAnalizi || [];
      const currentExamType = String(examInfo?.sinavTuru || 'SERBEST').trim().toUpperCase();
      const recentExamsList = (Array.isArray(rep.recentExams) ? rep.recentExams : []).filter(
        (re: any) => String(re?.sinavTuru || currentExamType).trim().toUpperCase() === currentExamType
      );

      // 1. Ders Analiz Satırları ve Toplamı
      const lessonsRowsHtml = lessons
        .map(
          (l: any) => `
          <tr>
            <td style="border:1px solid #CBD5E1;padding:5px 7px;font-weight:700;color:#0F172A;">
              ${escapeHtml(l.dersAdi)}
              ${l.dersGrubu ? `<span style="font-size:9px;color:#6366F1;font-weight:600;"> (${escapeHtml(l.dersGrubu)})</span>` : ''}
            </td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${l.soruSayisi}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#15803D;font-weight:700;">${l.dogruSayisi}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#DC2626;font-weight:700;">${l.yanlisSayisi}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#64748B;">${l.bosSayisi}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:800;color:#1D4ED8;background:#EFF6FF;">${l.net}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${l.sinifOrtalamaNet}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${l.okulOrtalamaNet}</td>
            <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:700;">%${l.basariYuzdesi}</td>
          </tr>`
        )
        .join('');

      const totalSoru = lessons.reduce((acc: number, l: any) => acc + (l.soruSayisi || 0), 0);
      const totalD = stu.toplamDogru ?? lessons.reduce((acc: number, l: any) => acc + (l.dogruSayisi || 0), 0);
      const totalY = stu.toplamYanlis ?? lessons.reduce((acc: number, l: any) => acc + (l.yanlisSayisi || 0), 0);
      const totalB = stu.toplamBos ?? lessons.reduce((acc: number, l: any) => acc + (l.bosSayisi || 0), 0);
      const totalNet = stu.toplamNet ?? lessons.reduce((acc: number, l: any) => acc + (l.net || 0), 0);
      const totalAvgSinif = stu.sinifOrtalamaNet ?? '-';
      const totalAvgOkul = stu.okulOrtalamaNet ?? '-';
      const totalBasariPct = totalSoru > 0 ? Math.round((totalD * 100) / totalSoru) : 0;

      const totalRowHtml = `
        <tr style="background:#F1F5F9;font-weight:800;border-top:2px solid #94A3B8;">
          <td style="border:1px solid #CBD5E1;padding:5px 7px;color:#0F172A;">GENEL TOPLAM</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${totalSoru}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#15803D;">${totalD}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#DC2626;">${totalY}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#64748B;">${totalB}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#1D4ED8;background:#DBEAFE;font-size:11px;">${totalNet}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${totalAvgSinif}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${totalAvgOkul}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#1E3A8A;">%${totalBasariPct}</td>
        </tr>
      `;

      // 2. Ders Grubu Toplamları (örn. Fen Bilimleri = Fizik + Kimya + Biyoloji)
      const grupOzetleriList = Array.isArray(rep.grupOzetleri) && rep.grupOzetleri.length > 0
        ? rep.grupOzetleri
        : (Array.isArray(rep.student?.grupOzetleri) ? rep.student.grupOzetleri : []);

      const grupOzetleriHtml = grupOzetleriList.length > 0
        ? `<div style="margin:6px 0 10px 0;padding:6px 10px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:6px;font-size:10px;">
            <b style="color:#1E293B;">🏷️ Ders Grubu Toplamları: </b>` +
        grupOzetleriList.map((grp: any) =>
          `<span style="display:inline-block;margin-right:10px;background:#FFF;border:1px solid #E2E8F0;padding:2px 8px;border-radius:4px;">
              <b>${escapeHtml(grp.grupAdi)}:</b> ${grp.dogruSayisi}D · ${grp.yanlisSayisi}Y · <b style="color:#1D4ED8;">${grp.net} Net</b> (%${grp.basariYuzdesi})
            </span>`
        ).join('') +
        `</div>`
        : '';

      // 3. Geçmiş Sınavlar Karşılaştırmalı Gelişim Tablosu (karne örnek.pdf Page 1 gibi)
      let recentExamsHtml = '';
      if (recentExamsList.length > 0) {
        const lessonSet = new Set<string>();
        recentExamsList.forEach((re: any) => {
          (re.dersler || []).forEach((d: any) => { if (d.dersAdi) lessonSet.add(d.dersAdi); });
        });
        const recentLessonNames = Array.from(lessonSet);

        const headerCells = recentLessonNames.map((name: string) =>
          `<th style="border:1px solid #CBD5E1;padding:4px;font-size:8.5px;">${escapeHtml(name)}</th>`
        ).join('');

        const showFieldScores = currentExamType === 'TYT' || currentExamType === 'AYT';
        const rows = recentExamsList.map((re: any) => {
          const dMap: { [key: string]: any } = {};
          (re.dersler || []).forEach((d: any) => {
            if (d.dersAdi) {
              dMap[d.dersAdi] = d.net;
              dMap[normalizeLessonKeyFront(d.dersAdi)] = d.net;
            }
          });
          const dCells = recentLessonNames.map((name: string) => {
            const val = dMap[name] !== undefined ? dMap[name] : dMap[normalizeLessonKeyFront(name)];
            return `<td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:600;">${val !== undefined ? val : '-'}</td>`;
          }).join('');

          const tStr = re.uygulamaTarihi ? new Date(re.uygulamaTarihi).toLocaleDateString('tr-TR') : '-';
          const fieldCells = showFieldScores
            ? `<td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#059669;">${re.sayPuan ?? '-'}</td>
               <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#0284C7;">${re.eaPuan ?? '-'}</td>
               <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#D97706;">${re.sozPuan ?? '-'}</td>`
            : '';

          return `<tr>
            <td style="border:1px solid #E2E8F0;padding:4px 6px;">${tStr}</td>
            <td style="border:1px solid #E2E8F0;padding:4px 6px;font-weight:700;">${escapeHtml(re.sinavAdi)}</td>
            ${dCells}
            <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#1D4ED8;background:#EFF6FF;">${re.toplamNet}</td>
            <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:#7C3AED;">${re.puan}</td>
            ${fieldCells}
            <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:700;color:#B45309;">${re.okulSirasi ? `#${re.okulSirasi}` : '-'}</td>
          </tr>`;
        }).join('');

        recentExamsHtml = `
          <div style="margin:10px 0 8px 0;">
            <div style="font-size:11px;font-weight:800;color:#1E3A8A;margin-bottom:4px;">📈 SON SINAVLARIN SONUÇLARI (${escapeHtml(currentExamType)} GELİŞİM TAKİBİ)</div>
            <table style="width:100%;border-collapse:collapse;font-size:9px;">
              <thead>
                <tr style="background:#F1F5F9;">
                  <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Tarih</th>
                  <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Sınav Adı</th>
                  ${headerCells}
                  <th style="border:1px solid #CBD5E1;padding:4px;color:#1D4ED8;">Toplam Net</th>
                  <th style="border:1px solid #CBD5E1;padding:4px;color:#7C3AED;">Puan</th>
                  ${showFieldScores ? '<th style="border:1px solid #CBD5E1;padding:4px;color:#059669;">SAY</th><th style="border:1px solid #CBD5E1;padding:4px;color:#0284C7;">EA</th><th style="border:1px solid #CBD5E1;padding:4px;color:#D97706;">SÖZ</th>' : ''}
                  <th style="border:1px solid #CBD5E1;padding:4px;color:#B45309;">Kurum Sırası</th>
                </tr>
              </thead>
              <tbody>
                ${rows}
              </tbody>
            </table>
          </div>
        `;
      }

      // 4. Optik Soru Cevap Şeridi (A4 Tek Sayfaya Sığacak Kompakt Tasarım)
      const opticalStripsHtml = lessons
        .map((l: any) => {
          const cells = (l.sorular || [])
            .map((q: any) => {
              const bg =
                q.durum === 'DOGRU' ? '#DCFCE7' : q.durum === 'YANLIS' ? '#FEE2E2' : '#F1F5F9';
              const fg =
                q.durum === 'DOGRU' ? '#15803D' : q.durum === 'YANLIS' ? '#DC2626' : '#64748B';
              return `<div style="display:inline-block;width:16.5px;text-align:center;border:1px solid #CBD5E1;border-radius:2px;margin:0.5px;background:${bg};font-size:7.5px;line-height:1.1;padding:1px 0;">
                <div style="color:#64748B;font-size:6.5px;">${q.soruNo}</div>
                <div style="color:${fg};font-weight:800;">${escapeHtml(q.ogrenciCevabi)}</div>
                <div style="color:#94A3B8;font-size:6.5px;">${escapeHtml(q.dogruCevap)}</div>
              </div>`;
            })
            .join('');

          return `<div style="margin-bottom:4px;border:1px solid #E2E8F0;border-radius:5px;padding:3px 6px;background:#FAFAFA;">
            <div style="font-size:9px;font-weight:800;color:#1E293B;margin-bottom:2px;display:flex;justify-content:space-between;">
              <span>${escapeHtml(l.dersAdi)}</span>
              <span style="color:#475569;font-weight:700;">${l.dogruSayisi}D · ${l.yanlisSayisi}Y · ${l.bosSayisi}B = <b style="color:#1D4ED8;">${l.net} Net</b> (%${l.basariYuzdesi})</span>
            </div>
            <div style="line-height:1;">${cells}</div>
          </div>`;
        })
        .join('');

      // 4b. GÖRSEL GRAFİKLER (1. Doğru/Yanlış/Boş SVG Halka & Genel Net Kıyas Grafiği + 2. Ders Bazlı Öğrenci/Sınıf/Okul Net Karşılaştırma Grafiği)
      const safeTotalQ = Math.max(1, totalSoru);
      const pctD = Math.round((totalD * 100) / safeTotalQ);
      const pctY = Math.round((totalY * 100) / safeTotalQ);
      const pctB = Math.max(0, 100 - pctD - pctY);
      const dashD = (totalD * 100) / safeTotalQ;
      const dashY = (totalY * 100) / safeTotalQ;
      const offsetY = 100 - dashD;

      const maxNetScale = Math.max(
        10,
        totalSoru,
        Number(totalNet) || 0,
        Number(totalAvgSinif) || 0,
        Number(totalAvgOkul) || 0
      );
      const stuNetBarH = Math.min(100, Math.max(6, Math.round(((Number(totalNet) || 0) / maxNetScale) * 100)));
      const clsNetBarH = Math.min(100, Math.max(6, Math.round(((Number(totalAvgSinif) || 0) / maxNetScale) * 100)));
      const schNetBarH = Math.min(100, Math.max(6, Math.round(((Number(totalAvgOkul) || 0) / maxNetScale) * 100)));

      const lessonBarsHtml = lessons
        .map((l: any) => {
          const qMax = Math.max(1, Number(l.soruSayisi) || 20);
          const sPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.net) || 0) / qMax) * 100)));
          const cPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.sinifOrtalamaNet) || 0) / qMax) * 100)));
          const oPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.okulOrtalamaNet) || 0) / qMax) * 100)));
          return `
            <div style="margin-bottom:4px;">
              <div style="display:flex;justify-content:space-between;font-size:8.5px;font-weight:700;color:#1E293B;margin-bottom:1.5px;">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:135px;">${escapeHtml(l.dersAdi)}</span>
                <span style="color:#475569;font-size:8px;">Öğr: <b style="color:#2563EB;">${l.net}</b> · Snf: <b style="color:#10B981;">${l.sinifOrtalamaNet}</b> · Okl: <b style="color:#F59E0B;">${l.okulOrtalamaNet}</b></span>
              </div>
              <div style="display:flex;flex-direction:column;gap:1.5px;background:#F1F5F9;padding:2px 3px;border-radius:3px;">
                <div style="height:4px;width:${sPct}%;background:#2563EB;border-radius:2px;"></div>
                <div style="height:3.5px;width:${cPct}%;background:#10B981;border-radius:2px;"></div>
                <div style="height:3.5px;width:${oPct}%;background:#F59E0B;border-radius:2px;"></div>
              </div>
            </div>
          `;
        })
        .join('');

      const visualChartsRowHtml = `
        <div style="display:flex;gap:8px;margin-bottom:7px;align-items:stretch;">
          <!-- Grafik 1: Doğru/Yanlış/Boş SVG Halka + Genel Net Sütun Kıyaslama -->
          <div style="flex:1;border:1px solid #CBD5E1;border-radius:8px;padding:7px 9px;background:#FFFFFF;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="font-size:9.5px;font-weight:800;color:#1E3A8A;margin-bottom:4px;border-bottom:1px solid #F1F5F9;padding-bottom:3px;">
              🎯 SORU DAĞILIMI & GENEL NET KIYAS GRAFİĞİ
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex:1;">
              <!-- SVG Donut -->
              <div style="display:flex;align-items:center;gap:8px;">
                <div style="position:relative;width:68px;height:68px;">
                  <svg viewBox="0 0 36 36" style="width:68px;height:68px;transform:rotate(-90deg);">
                    <circle cx="18" cy="18" r="15.9155" fill="transparent" stroke="#E2E8F0" stroke-width="4.2"></circle>
                    <circle cx="18" cy="18" r="15.9155" fill="transparent" stroke="#16A34A" stroke-width="4.2" stroke-dasharray="${dashD} ${100 - dashD}" stroke-dashoffset="0"></circle>
                    <circle cx="18" cy="18" r="15.9155" fill="transparent" stroke="#DC2626" stroke-width="4.2" stroke-dasharray="${dashY} ${100 - dashY}" stroke-dashoffset="${offsetY}"></circle>
                  </svg>
                  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
                    <span style="font-size:10px;font-weight:900;color:#0F172A;">%${totalBasariPct}</span>
                    <span style="font-size:6.5px;font-weight:700;color:#64748B;">BAŞARI</span>
                  </div>
                </div>
                <div style="font-size:8.5px;line-height:1.45;">
                  <div><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#16A34A;margin-right:4px;"></span>Doğru: <b>${totalD}</b> (%${pctD})</div>
                  <div><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#DC2626;margin-right:4px;"></span>Yanlış: <b>${totalY}</b> (%${pctY})</div>
                  <div><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#CBD5E1;margin-right:4px;"></span>Boş: <b>${totalB}</b> (%${pctB})</div>
                </div>
              </div>

              <!-- Dikey Sütun Kıyaslama (Öğrenci vs Sınıf vs Okul) -->
              <div style="display:flex;align-items:flex-end;gap:10px;height:74px;padding:4px 8px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;width:34px;">
                  <div style="font-size:8px;font-weight:900;color:#2563EB;margin-bottom:2px;">${totalNet}</div>
                  <div style="width:20px;height:${Math.round(stuNetBarH * 0.45)}px;background:#2563EB;border-radius:3px 3px 0 0;"></div>
                  <div style="font-size:7.5px;font-weight:800;color:#334155;margin-top:2px;">Öğrenci</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;width:34px;">
                  <div style="font-size:8px;font-weight:900;color:#10B981;margin-bottom:2px;">${totalAvgSinif}</div>
                  <div style="width:20px;height:${Math.round(clsNetBarH * 0.45)}px;background:#10B981;border-radius:3px 3px 0 0;"></div>
                  <div style="font-size:7.5px;font-weight:800;color:#334155;margin-top:2px;">Sınıf</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;width:34px;">
                  <div style="font-size:8px;font-weight:900;color:#F59E0B;margin-bottom:2px;">${totalAvgOkul}</div>
                  <div style="width:20px;height:${Math.round(schNetBarH * 0.45)}px;background:#F59E0B;border-radius:3px 3px 0 0;"></div>
                  <div style="font-size:7.5px;font-weight:800;color:#334155;margin-top:2px;">Okul</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Grafik 2: Ders Bazlı Karşılaştırmalı Bar Grafiği -->
          <div style="flex:1.25;border:1px solid #CBD5E1;border-radius:8px;padding:7px 9px;background:#FFFFFF;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;border-bottom:1px solid #F1F5F9;padding-bottom:3px;">
              <span style="font-size:9.5px;font-weight:800;color:#1E3A8A;">📊 DERS BAZLI NET KARŞILAŞTIRMA GRAFİĞİ</span>
              <span style="font-size:7.5px;font-weight:700;color:#475569;">
                <span style="color:#2563EB;">■</span> Öğrenci &nbsp;
                <span style="color:#10B981;">■</span> Sınıf &nbsp;
                <span style="color:#F59E0B;">■</span> Okul
              </span>
            </div>
            <div style="display:grid;grid-template-columns:${lessons.length > 4 ? '1fr 1fr' : '1fr'};column-gap:10px;">
              ${lessonBarsHtml}
            </div>
          </div>
        </div>
      `;

      // 5. Konu ve Kazanım Analizi (karne örnek.pdf Sayfa 2)
      let questionKonuRows: any[] = [];
      lessons.forEach((l: any) => {
        (l.sorular || []).forEach((q: any) => {
          if (q.konuAdi || q.kazanimAciklamasi) {
            questionKonuRows.push({
              soruNo: q.soruNo,
              dersAdi: l.dersAdi,
              konuAdi: q.konuAdi || q.kazanimAciklamasi || '',
              dc: q.dogruCevap || '-',
              oc: q.ogrenciCevabi || '-',
              durum: q.durum || 'BOS',
            });
          }
        });
      });

      const kazanimSummaryRowsHtml =
        kazanimlar.length > 0
          ? `<div style="margin-top:10px;">
              <div style="font-size:11px;font-weight:800;color:#1E3A8A;margin-bottom:4px;">🎯 KONU / KAZANIM BAZLI BAŞARI ÖZETİ</div>
              <table style="width:100%;border-collapse:collapse;font-size:9px;">
                <thead>
                  <tr style="background:#F1F5F9;">
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:left;">Ders</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:left;">Konu / Kazanım</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">Soru</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">D</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">Y</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">B</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">Başarı</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:center;">Değerlendirme</th>
                  </tr>
                </thead>
                <tbody>
                  ${kazanimlar
            .map((k: any) => {
              const durumColor =
                k.basariYuzdesi >= 75 ? '#15803D' : k.basariYuzdesi >= 50 ? '#B45309' : '#DC2626';
              return `<tr>
                        <td style="border:1px solid #E2E8F0;padding:3px 5px;font-weight:600;">${escapeHtml(k.dersAdi)}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px 5px;"><b>${escapeHtml(k.konuAdi)}</b>${k.kazanimAciklamasi ? ` — ${escapeHtml(k.kazanimAciklamasi)}` : ''
                }</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;">${k.toplamSoru}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;color:#15803D;font-weight:700;">${k.dogruSayisi}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;color:#DC2626;font-weight:700;">${k.yanlisSayisi}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;">${k.bosSayisi}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;font-weight:700;color:${durumColor};">%${k.basariYuzdesi}</td>
                        <td style="border:1px solid #E2E8F0;padding:3px;text-align:center;font-weight:700;color:${durumColor};">${escapeHtml(k.durum)}</td>
                      </tr>`;
            })
            .join('')}
                </tbody>
              </table>
            </div>`
          : '';

      let page2Html = '';
      if (questionKonuRows.length > 0 || kazanimlar.length > 0) {
        const qRowsHtml = questionKonuRows.map((qr: any) => {
          const isCorrect = qr.durum === 'DOGRU';
          const isWrong = qr.durum === 'YANLIS';
          const icon = isCorrect ? '✔' : isWrong ? '✘' : '-';
          const iconBg = isCorrect ? '#DCFCE7' : isWrong ? '#FEE2E2' : '#F1F5F9';
          const iconFg = isCorrect ? '#15803D' : isWrong ? '#DC2626' : '#64748B';

          return `<tr>
            <td style="border:1px solid #CBD5E1;padding:3px 5px;text-align:center;font-weight:700;">${qr.soruNo}</td>
            <td style="border:1px solid #CBD5E1;padding:3px 5px;font-weight:600;">${escapeHtml(qr.dersAdi)}</td>
            <td style="border:1px solid #CBD5E1;padding:3px 5px;">${escapeHtml(qr.konuAdi)}</td>
            <td style="border:1px solid #CBD5E1;padding:3px;text-align:center;font-weight:800;color:#0F172A;">${escapeHtml(qr.dc)}</td>
            <td style="border:1px solid #CBD5E1;padding:3px;text-align:center;font-weight:800;color:${iconFg};">${escapeHtml(qr.oc)}</td>
            <td style="border:1px solid #CBD5E1;padding:3px;text-align:center;background:${iconBg};font-weight:900;color:${iconFg};">${icon}</td>
          </tr>`;
        }).join('');

        page2Html = `
          <div style="page-break-before:always;padding-top:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1E3A8A;padding-bottom:6px;margin-bottom:8px;">
              <div>
                <div style="font-size:14px;font-weight:800;color:#1E3A8A;">🎯 ${escapeHtml(examName)} — KONU VE KAZANIM ANALİZİ</div>
                <div style="font-size:10px;color:#475569;margin-top:2px;">
                  Öğrenci: <b>${escapeHtml(stu.adSoyad)}</b> · No: <b>${escapeHtml(stu.ogrenciNo)}</b> · Sınıf: <b>${escapeHtml(stu.sinif)}</b> · Kitapçık: <b>${escapeHtml(stu.kitapcikTuru)}</b>
                </div>
              </div>
              <div style="background:#F1F5F9;border:1px solid #CBD5E1;padding:4px 10px;border-radius:4px;font-size:10px;font-weight:800;color:#334155;">SAYFA 2 / 2</div>
            </div>

            ${questionKonuRows.length > 0 ? `
              <div style="font-size:11px;font-weight:800;color:#1E3A8A;margin-bottom:4px;">📋 SORU BAZLI KONU VE CEVAP ANALİZİ</div>
              <table style="width:100%;border-collapse:collapse;font-size:9px;margin-bottom:12px;">
                <thead>
                  <tr style="background:#F1F5F9;">
                    <th style="border:1px solid #CBD5E1;padding:4px;width:35px;">No</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;width:110px;text-align:left;">Ders</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;text-align:left;">Konu / Kazanım</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;width:35px;">DC</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;width:35px;">ÖC</th>
                    <th style="border:1px solid #CBD5E1;padding:4px;width:45px;">Durum</th>
                  </tr>
                </thead>
                <tbody>
                  ${qRowsHtml}
                </tbody>
              </table>
            ` : ''}

            ${kazanimSummaryRowsHtml}
          </div>
        `;
      }

      const isLast = idx === reportsList.length - 1;
      return `<div class="report-sheet" style="${isLast ? '' : 'page-break-after: always;'}padding:2px 0;">
        
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1E3A8A;padding-bottom:5px;margin-bottom:6px;gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;flex:1;">
            ${schoolLogoUrl ? `<img src="${escapeHtml(schoolLogoUrl)}" alt="Okul Logosu" style="width:46px;height:46px;object-fit:contain;border-radius:8px;border:1px solid #CBD5E1;background:#FFF;padding:2px;flex-shrink:0;" />` : ''}
            <div>
              ${schoolNameText ? `<div style="font-size:10px;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.3px;">${escapeHtml(schoolNameText)}</div>` : ''}
              <div style="font-size:14px;font-weight:900;color:#1E3A8A;">🎓 ${escapeHtml(examName)} — Öğrenci Sınav & Analiz Karnesi</div>
              <div style="font-size:10px;color:#475569;margin-top:2px;">
                Öğrenci: <b style="color:#0F172A;">${escapeHtml(stu.adSoyad)}</b> · Öğr. No: <b>${escapeHtml(stu.ogrenciNo)}</b> · Sınıf: <b>${escapeHtml(stu.sinif)}</b> · Kitapçık: <b>${escapeHtml(stu.kitapcikTuru)}</b> · Tarih: ${escapeHtml(examDate)} · Tür: <b>${escapeHtml(examTuru)}</b>
              </div>
            </div>
          </div>
          <div style="background:linear-gradient(135deg,#6D28D9,#4F46E5);color:#FFF;padding:5px 14px;border-radius:8px;text-align:center;min-width:85px;">
            <div style="font-size:8px;font-weight:800;letter-spacing:0.4px;opacity:0.9;">SINAV PUANI</div>
            <div style="font-size:17px;font-weight:900;line-height:1.15;">${stu.puan}</div>
          </div>
        </div>

        <!-- Puan ve Dereceler Özeti -->
        <div style="display:flex;gap:6px;margin-bottom:7px;">
          <div style="flex:1;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:7px;padding:5px;text-align:center;">
            <div style="font-size:14px;font-weight:900;color:#1D4ED8;">${stu.toplamNet} Net</div>
            <div style="font-size:9px;font-weight:700;color:#1E40AF;">${stu.toplamDogru}D · ${stu.toplamYanlis}Y · ${stu.toplamBos}B (%${totalBasariPct})</div>
          </div>
          <div style="flex:1;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:7px;padding:5px;text-align:center;">
            <div style="font-size:13px;font-weight:800;color:#0F172A;">${stu.sinifOrtalamaNet} / ${stu.okulOrtalamaNet}</div>
            <div style="font-size:9px;font-weight:600;color:#475569;">Sınıf Ort. / Okul Ort. Net</div>
          </div>
          <div style="flex:1;background:#FEF3C7;border:1px solid #FDE68A;border-radius:7px;padding:5px;text-align:center;">
            <div style="font-size:13px;font-weight:900;color:#B45309;">${stu.okulSirasi ? `#${stu.okulSirasi} / ${stu.toplamKatilimci}` : '-'}</div>
            <div style="font-size:9px;font-weight:700;color:#92400E;">🏆 Okul Derecesi</div>
          </div>
          <div style="flex:1;background:#DCFCE7;border:1px solid #86EFAC;border-radius:7px;padding:5px;text-align:center;">
            <div style="font-size:13px;font-weight:900;color:#15803D;">${stu.sinifSirasi ? `#${stu.sinifSirasi} / ${stu.sinifKatilimci}` : '-'}</div>
            <div style="font-size:9px;font-weight:700;color:#166534;">🥇 Sınıf (${escapeHtml(stu.sinif)}) Derecesi</div>
          </div>
        </div>

        <!-- Görsel Grafikler Satırı -->
        ${visualChartsRowHtml}

        <!-- Ders Bazlı Performans Tablosu -->
        <div style="font-size:10px;font-weight:800;color:#1E3A8A;margin-bottom:3px;">📚 DERS BAZLI PERFORMANS TABLOSU</div>
        <table style="width:100%;border-collapse:collapse;font-size:9.5px;margin-bottom:6px;">
          <thead>
            <tr style="background:#F1F5F9;">
              <th style="border:1px solid #CBD5E1;padding:3.5px 6px;text-align:left;">Ders Adı</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;">Soru</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;color:#15803D;">Doğru</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;color:#DC2626;">Yanlış</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;">Boş</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;color:#1D4ED8;">Öğrenci Net</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;">Sınıf Ort.</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;">Okul Ort.</th>
              <th style="border:1px solid #CBD5E1;padding:3.5px;">Başarı %</th>
            </tr>
          </thead>
          <tbody>
            ${lessonsRowsHtml}
            ${totalRowHtml}
          </tbody>
        </table>

        ${grupOzetleriHtml}

        <!-- Son Sınavların Karşılaştırmalı Sonuçları -->
        ${recentExamsHtml}

        <!-- Soru ve Cevap Anahtarı -->
        <div style="font-size:10px;font-weight:800;color:#1E3A8A;margin-bottom:3px;margin-top:4px;">🔍 SORU VE CEVAP ANAHTARI ŞERİDİ (Üst: Soru No · Orta: Öğrenci Cevabı · Alt: Doğru Cevap)</div>
        ${opticalStripsHtml}

        <!-- Konu ve Kazanım Analizi (varsa) -->
        ${page2Html}
      </div>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(examName)} - Öğrenci Karneleri (${reportsList.length})</title>
<style>
  @page { size: A4 portrait; margin: 6mm 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; margin: 0; padding: 0; background: #FFF; }
  .report-sheet { width: 100%; max-width: 194mm; margin: 0 auto; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="no-print" style="background:#1E3A8A;color:#FFF;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-radius:6px;">
    <span>📑 <b>${escapeHtml(examName)}</b> — Toplam <b>${reportsList.length} Öğrenci Karnesi</b> (A4 Baskı Formatında) hazırlandı.</span>
    <button onclick="window.print()" style="background:#FFF;color:#1E3A8A;border:none;padding:6px 14px;border-radius:6px;font-weight:800;cursor:pointer;">🖨️ A4 Yazdır / PDF Kaydet</button>
  </div>
  ${pagesHtml}
</body>
</html>`;

  openPrintHtmlWindow(html, `${examName} - Karneler (${reportsList.length})`);
};

export const printOptikChartsPdf = (exam: any, examStats: any) => {
  if (!examStats) {
    showAlert('Uyarı', 'Yazdırılacak başarı grafiği verisi henüz yüklenmedi.');
    return;
  }

  const examName = exam?.sinavAdi || examStats?.exam?.sinavAdi || 'Optik Sınav';
  const examType = String(exam?.sinavTuru || examStats?.exam?.sinavTuru || 'SERBEST').toUpperCase();
  const dateStr = exam?.uygulamaTarihi
    ? new Date(exam.uygulamaTarihi).toLocaleDateString('tr-TR')
    : new Date().toLocaleDateString('tr-TR');

  const summary = examStats.schoolSummary || {};
  const lessonAverages: any[] = Array.isArray(examStats.lessonAverages) ? examStats.lessonAverages : [];
  const classComparisons: any[] = Array.isArray(examStats.classComparisons) ? examStats.classComparisons : [];
  const recentSameTypeExams: any[] = Array.isArray(examStats.recentSameTypeExams) ? examStats.recentSameTypeExams : [];

  const recentExamsSectionHtml = (() => {
    if (recentSameTypeExams.length === 0) return '';
    const maxNet = Math.max(1, ...recentSameTypeExams.map((x) => Number(x.averageNet || 0)));
    const rowH = 24;
    const svgH = recentSameTypeExams.length * rowH + 14;
    const svgRows = recentSameTypeExams
      .map((se, idx) => {
        const y = 8 + idx * rowH;
        const net = Number(se.averageNet || 0);
        const w = Math.max(8, Math.round((net / maxNet) * 300));
        const fill = se.isCurrentExam ? '#4F46E5' : '#3B82F6';
        const label = String(se.sinavAdi || '').slice(0, 22);
        return `
          <text x="8" y="${y + 13}" font-size="9.5" font-weight="${se.isCurrentExam ? '800' : '700'}" fill="${se.isCurrentExam ? '#3730A3' : '#0F172A'}">${se.isCurrentExam ? '★ ' : ''}${escapeHtml(label)}</text>
          <rect x="175" y="${y + 3}" width="${w}" height="13" rx="4" fill="${fill}" />
          <text x="${182 + w}" y="${y + 13}" font-size="9.5" font-weight="800" fill="#1E293B">${net} Net · ${se.averageScore ?? 0} Puan</text>
        `;
      })
      .join('');

    const tblRows = recentSameTypeExams
      .map((se, idx) => {
        const dStr = se.uygulamaTarihi ? new Date(se.uygulamaTarihi).toLocaleDateString('tr-TR') : '-';
        return `
          <tr style="background:${se.isCurrentExam ? '#EEF2FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
            <td style="border:1px solid #CBD5E1;padding:4px 6px;">${dStr}</td>
            <td style="border:1px solid #CBD5E1;padding:4px 6px;font-weight:${se.isCurrentExam ? '800' : '700'};color:${se.isCurrentExam ? '#3730A3' : '#0F172A'};">${se.isCurrentExam ? '★ ' : ''}${escapeHtml(se.sinavAdi)}</td>
            <td style="border:1px solid #CBD5E1;padding:4px;text-align:center;">${se.participantCount ?? 0}</td>
            <td style="border:1px solid #CBD5E1;padding:4px;text-align:center;font-weight:800;color:#1D4ED8;background:#EFF6FF;">${se.averageNet ?? 0}</td>
            <td style="border:1px solid #CBD5E1;padding:4px;text-align:center;font-weight:800;color:#7C3AED;">${se.averageScore ?? 0}</td>
            <td style="border:1px solid #CBD5E1;padding:4px;text-align:center;font-weight:700;color:#059669;">${se.maxScore ?? 0}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <div style="margin-top:14px;page-break-inside:avoid;">
        <div style="font-size:12px;font-weight:800;color:#1E3A8A;margin-bottom:6px;">📈 SON ${escapeHtml(examType)} SINAVLARI KARŞILAŞTIRMALI KIYASLAMASI</div>
        <svg viewBox="0 0 640 ${svgH}" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:4px;">
          ${svgRows}
        </svg>
        <table style="width:100%;border-collapse:collapse;font-size:10px;margin-top:8px;">
          <thead>
            <tr style="background:#F1F5F9;">
              <th style="border:1px solid #CBD5E1;padding:5px 6px;text-align:left;">Tarih</th>
              <th style="border:1px solid #CBD5E1;padding:5px 6px;text-align:left;">Sınav Adı</th>
              <th style="border:1px solid #CBD5E1;padding:5px;">Katılım</th>
              <th style="border:1px solid #CBD5E1;padding:5px;color:#1D4ED8;">Ort. Net</th>
              <th style="border:1px solid #CBD5E1;padding:5px;color:#7C3AED;">Ort. Puan</th>
              <th style="border:1px solid #CBD5E1;padding:5px;color:#059669;">En Yüksek Puan</th>
            </tr>
          </thead>
          <tbody>${tblRows}</tbody>
        </table>
      </div>
    `;
  })();

  // SVG Ders Bazlı Başarı Bar Grafiği
  const lessonBarChartSvg = (() => {
    if (lessonAverages.length === 0) return '';
    const barW = 46;
    const gap = 18;
    const chartW = Math.max(520, lessonAverages.length * (barW + gap) + 50);
    const chartH = 190;
    const baseLineY = 148;
    const maxH = 115;

    const bars = lessonAverages
      .map((l, idx) => {
        const pct = Math.max(0, Math.min(100, Number(l.basariYuzdesi || 0)));
        const h = Math.round((pct / 100) * maxH);
        const x = 36 + idx * (barW + gap);
        const y = baseLineY - h;
        const fill = pct >= 75 ? '#10B981' : pct >= 50 ? '#3B82F6' : '#F59E0B';
        const shortLabel = String(l.dersAdi || '').slice(0, 9);
        return `
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="5" fill="${fill}" />
          <text x="${x + barW / 2}" y="${y - 5}" text-anchor="middle" font-size="10" font-weight="800" fill="#0F172A">%${pct}</text>
          <text x="${x + barW / 2}" y="${baseLineY + 13}" text-anchor="middle" font-size="9" font-weight="700" fill="#334155">${escapeHtml(shortLabel)}</text>
          <text x="${x + barW / 2}" y="${baseLineY + 25}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1D4ED8">${l.ortalamaNet ?? 0} Net</text>
        `;
      })
      .join('');

    return `
      <svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%;max-height:190px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:4px;">
        <line x1="28" y1="${baseLineY}" x2="${chartW - 16}" y2="${baseLineY}" stroke="#CBD5E1" stroke-width="1.5" />
        <line x1="28" y1="${baseLineY - maxH}" x2="${chartW - 16}" y2="${baseLineY - maxH}" stroke="#E2E8F0" stroke-dasharray="3,3" />
        <line x1="28" y1="${baseLineY - maxH / 2}" x2="${chartW - 16}" y2="${baseLineY - maxH / 2}" stroke="#E2E8F0" stroke-dasharray="3,3" />
        ${bars}
      </svg>
    `;
  })();

  // SVG Şube Karşılaştırmalı Yatay Bar Grafiği
  const classBarChartSvg = (() => {
    if (classComparisons.length === 0) return '';
    const maxNet = Math.max(1, ...classComparisons.map((c) => Number(c.ortalamaNet || 0)));
    const rowH = 26;
    const svgH = classComparisons.length * rowH + 18;
    const palette = ['#2563EB', '#059669', '#7C3AED', '#D97706', '#0284C7', '#DC2626'];

    const rowsSvg = classComparisons
      .map((c, idx) => {
        const y = 10 + idx * rowH;
        const net = Number(c.ortalamaNet || 0);
        const barLen = Math.max(8, Math.round((net / maxNet) * 340));
        const fill = palette[idx % palette.length];
        return `
          <text x="8" y="${y + 14}" font-size="10.5" font-weight="800" fill="#0F172A">${idx + 1}. ${escapeHtml(c.sinif)}</text>
          <rect x="115" y="${y + 3}" width="${barLen}" height="15" rx="4" fill="${fill}" />
          <text x="${122 + barLen}" y="${y + 14}" font-size="10" font-weight="800" fill="#1E293B">${net} Net · ${c.ortalamaPuan ?? 0} Puan (${c.katilimciSayisi ?? 0} öğr.)</text>
        `;
      })
      .join('');

    return `
      <svg viewBox="0 0 640 ${svgH}" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:4px;">
        ${rowsSvg}
      </svg>
    `;
  })();

  const lessonRowsHtml = lessonAverages
    .map((l) => {
      const pct = Number(l.basariYuzdesi || 0);
      const barColor = pct >= 75 ? '#10B981' : pct >= 50 ? '#3B82F6' : '#EF4444';
      return `
        <tr>
          <td style="border:1px solid #CBD5E1;padding:5px 8px;font-weight:700;">${escapeHtml(l.dersAdi)}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${l.soruSayisi ?? 0}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#15803D;font-weight:700;">${l.ortalamaDogru ?? 0}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#DC2626;font-weight:700;">${l.ortalamaYanlis ?? 0}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#64748B;">${l.ortalamaBos ?? 0}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;color:#1D4ED8;font-weight:800;background:#EFF6FF;">${l.ortalamaNet ?? 0}</td>
          <td style="border:1px solid #CBD5E1;padding:5px;min-width:110px;">
            <div style="display:flex;align-items:center;gap:6px;">
              <div style="flex:1;height:8px;background:#E2E8F0;border-radius:4px;overflow:hidden;">
                <div style="width:${Math.min(100, pct)}%;height:100%;background:${barColor};"></div>
              </div>
              <span style="font-size:9.5px;font-weight:800;color:${barColor};">%${pct}</span>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const classRowsHtml = classComparisons
    .map(
      (c, idx) => `
      <tr style="background:${idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
        <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:800;">#${idx + 1}</td>
        <td style="border:1px solid #CBD5E1;padding:5px 8px;font-weight:800;color:#1E3A8A;">${escapeHtml(c.sinif)}</td>
        <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;">${c.katilimciSayisi ?? 0}</td>
        <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:800;color:#1D4ED8;background:#EFF6FF;">${c.ortalamaNet ?? 0}</td>
        <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:800;color:#7C3AED;">${c.ortalamaPuan ?? 0}</td>
        <td style="border:1px solid #CBD5E1;padding:5px;text-align:center;font-weight:700;color:#059669;">${c.enYuksekNet ?? 0}</td>
        <td style="border:1px solid #CBD5E1;padding:5px 8px;font-size:9.5px;">${escapeHtml(c.birinciOgrenci || '-')}</td>
      </tr>
    `
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(examName)} - Okul ve Şube Başarı Grafikleri</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; margin: 0; padding: 0; background: #FFF; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="no-print" style="background:#1E3A8A;color:#FFF;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-radius:6px;">
    <span>📊 <b>${escapeHtml(examName)}</b> — Okul ve Şube Başarı Grafikleri PDF Önizlemesi</span>
    <button onclick="window.print()" style="background:#FFF;color:#1E3A8A;border:none;padding:6px 14px;border-radius:6px;font-weight:800;cursor:pointer;">🖨️ Yazdır / PDF Kaydet</button>
  </div>

  <div style="background:linear-gradient(135deg,#1E3A8A,#2563EB);color:#FFF;padding:12px 16px;border-radius:10px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
    <div>
      <div style="font-size:15px;font-weight:900;">📊 OKUL VE ŞUBE BAŞARI GRAFİKLERİ RAPORU</div>
      <div style="font-size:11px;opacity:0.92;margin-top:2px;"><b>${escapeHtml(examName)}</b> · Tür: ${escapeHtml(examType)} · Tarih: ${escapeHtml(dateStr)}</div>
    </div>
    <div style="background:rgba(255,255,255,0.18);padding:6px 10px;border-radius:8px;font-size:11px;font-weight:800;">
      👥 ${summary.participantCount ?? 0} Katılımcı (%${summary.participationRate ?? 0})
    </div>
  </div>

  <div style="display:flex;gap:8px;margin-bottom:14px;">
    <div style="flex:1;background:#F0F9FF;border:1px solid #BAE6FD;border-radius:8px;padding:8px;text-align:center;">
      <div style="font-size:16px;font-weight:900;color:#0284C7;">${summary.participantCount ?? 0}</div>
      <div style="font-size:9.5px;font-weight:700;color:#0369A1;">Sınava Katılım (%${summary.participationRate ?? 0})</div>
    </div>
    <div style="flex:1;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:8px;text-align:center;">
      <div style="font-size:16px;font-weight:900;color:#2563EB;">${summary.averageNet ?? 0}</div>
      <div style="font-size:9.5px;font-weight:700;color:#1D4ED8;">Okul Ortalama Net</div>
    </div>
    <div style="flex:1;background:#F5F3FF;border:1px solid #DDD6FE;border-radius:8px;padding:8px;text-align:center;">
      <div style="font-size:16px;font-weight:900;color:#7C3AED;">${summary.averageScore ?? 0}</div>
      <div style="font-size:9.5px;font-weight:700;color:#6D28D9;">Ortalama Puan (Min: ${summary.minScore ?? '-'})</div>
    </div>
    <div style="flex:1;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:8px;text-align:center;">
      <div style="font-size:16px;font-weight:900;color:#059669;">${summary.maxScore ?? 0}</div>
      <div style="font-size:9.5px;font-weight:700;color:#047857;">En Yüksek Puan</div>
    </div>
  </div>

  <div style="margin-bottom:14px;">
    <div style="font-size:12px;font-weight:800;color:#1E3A8A;margin-bottom:6px;">📚 DERS BAZLI BAŞARI YÜZDESİ VE ORTALAMA NET GRAFİĞİ</div>
    ${lessonBarChartSvg}
    <table style="width:100%;border-collapse:collapse;font-size:10px;margin-top:8px;">
      <thead>
        <tr style="background:#F1F5F9;">
          <th style="border:1px solid #CBD5E1;padding:5px 8px;text-align:left;">Ders Adı</th>
          <th style="border:1px solid #CBD5E1;padding:5px;">Soru</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#15803D;">Ort. D</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#DC2626;">Ort. Y</th>
          <th style="border:1px solid #CBD5E1;padding:5px;">Ort. B</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#1D4ED8;">Ort. Net</th>
          <th style="border:1px solid #CBD5E1;padding:5px;">Başarı %</th>
        </tr>
      </thead>
      <tbody>${lessonRowsHtml}</tbody>
    </table>
  </div>

  <div style="page-break-inside:avoid;">
    <div style="font-size:12px;font-weight:800;color:#1E3A8A;margin-bottom:6px;">🏫 SINIF / ŞUBE KARŞILAŞTIRMALI BAŞARI SIRALAMASI</div>
    ${classBarChartSvg}
    <table style="width:100%;border-collapse:collapse;font-size:10px;margin-top:8px;">
      <thead>
        <tr style="background:#F1F5F9;">
          <th style="border:1px solid #CBD5E1;padding:5px;">Sıra</th>
          <th style="border:1px solid #CBD5E1;padding:5px 8px;text-align:left;">Sınıf / Şube</th>
          <th style="border:1px solid #CBD5E1;padding:5px;">Katılım</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#1D4ED8;">Ort. Net</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#7C3AED;">Ort. Puan</th>
          <th style="border:1px solid #CBD5E1;padding:5px;color:#059669;">En Yüksek Net</th>
          <th style="border:1px solid #CBD5E1;padding:5px 8px;text-align:left;">Şube Birincisi</th>
        </tr>
      </thead>
      <tbody>${classRowsHtml}</tbody>
    </table>
  </div>

  ${recentExamsSectionHtml}
</body>
</html>`;

  openPrintHtmlWindow(html, `${examName} - Başarı Grafikleri`);
};

export const printOptikQuestionsPdf = (exam: any, examStats: any, classFilter: string = 'ALL') => {
  if (!examStats) {
    showAlert('Uyarı', 'Yazdırılacak soru ve çeldirici analizi verisi henüz yüklenmedi.');
    return;
  }

  const examName = exam?.sinavAdi || examStats?.exam?.sinavAdi || 'Optik Sınav';
  const examType = String(exam?.sinavTuru || examStats?.exam?.sinavTuru || 'SERBEST').toUpperCase();
  const scopeLabel = classFilter === 'ALL' ? 'Tüm Şubeler' : `${classFilter} Şubesi`;
  const participantCount = examStats?.schoolSummary?.participantCount ?? 0;

  const topicSummaries: any[] = Array.isArray(examStats.topicSummaries) ? examStats.topicSummaries : [];
  const lessonItemAnalyses: any[] = Array.isArray(examStats.lessonItemAnalyses) ? examStats.lessonItemAnalyses : [];

  const topicHtml =
    topicSummaries.length > 0
      ? `
      <div style="margin-bottom:14px;">
        <div style="font-size:12px;font-weight:800;color:#1E3A8A;margin-bottom:6px;">🎯 KONU & KAZANIM BAŞARI ÖZETİ (${escapeHtml(scopeLabel)})</div>
        <table style="width:100%;border-collapse:collapse;font-size:9.5px;">
          <thead>
            <tr style="background:#F1F5F9;">
              <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Ders</th>
              <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Konu / Kazanım</th>
              <th style="border:1px solid #CBD5E1;padding:4px;">D / Y / B</th>
              <th style="border:1px solid #CBD5E1;padding:4px;">Başarı %</th>
              <th style="border:1px solid #CBD5E1;padding:4px;">Durum</th>
            </tr>
          </thead>
          <tbody>
            ${topicSummaries
              .map((t) => {
                const pct = Number(t.basariYuzdesi || 0);
                const c = pct >= 75 ? '#10B981' : pct >= 50 ? '#3B82F6' : '#EF4444';
                return `
                  <tr>
                    <td style="border:1px solid #E2E8F0;padding:4px 6px;font-weight:700;">${escapeHtml(t.dersAdi)}</td>
                    <td style="border:1px solid #E2E8F0;padding:4px 6px;">${escapeHtml(t.konuAdi)}${t.kazanimAciklamasi ? `<div style="font-size:8.5px;color:#64748B;">${escapeHtml(t.kazanimAciklamasi)}</div>` : ''}</td>
                    <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;">${t.toplamDogru}/${t.toplamYanlis}/${t.toplamBos}</td>
                    <td style="border:1px solid #E2E8F0;padding:4px;min-width:95px;">
                      <div style="display:flex;align-items:center;gap:4px;">
                        <div style="flex:1;height:7px;background:#E2E8F0;border-radius:4px;overflow:hidden;">
                          <div style="width:${Math.min(100, pct)}%;height:100%;background:${c};"></div>
                        </div>
                        <span style="font-weight:800;color:${c};">%${pct}</span>
                      </div>
                    </td>
                    <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:${c};">${escapeHtml(t.durum)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `
      : '';

  const lessonsHtml = lessonItemAnalyses
    .map((la) => {
      const sorular: any[] = Array.isArray(la.sorular) ? la.sorular : [];
      const rows = sorular
        .map((q) => {
          const dist = q.secenekDagilimi || {};
          const opts = ['A', 'B', 'C', 'D', 'E'];
          const total = Math.max(
            1,
            Number(q.dogruSayisi || 0) + Number(q.yanlisSayisi || 0) + Number(q.bosSayisi || 0)
          );
          const correctKey = String(q.dogruCevapA || '').toUpperCase();

          let topDistKey = '';
          let topDistVal = 0;
          opts.forEach((o) => {
            const v = Number(dist[o] || 0);
            if (o !== correctKey && v > topDistVal) {
              topDistVal = v;
              topDistKey = o;
            }
          });

          const pct = Number(q.dogruYuzdesi || 0);
          const diffColor = pct >= 75 ? '#15803D' : pct >= 45 ? '#1D4ED8' : '#DC2626';
          const diffBg = pct >= 75 ? '#DCFCE7' : pct >= 45 ? '#DBEAFE' : '#FEE2E2';

          const distBadges = [...opts, 'Bos']
            .map((o) => {
              const cnt = Number(dist[o] || 0);
              const oPct = Math.round((cnt * 100) / total);
              const isCorr = o === correctKey;
              const isTopDist = o === topDistKey && cnt > 0;
              const bg = isCorr ? '#DCFCE7' : isTopDist ? '#FEE2E2' : '#F8FAFC';
              const fg = isCorr ? '#15803D' : isTopDist ? '#DC2626' : '#475569';
              const border = isCorr ? '#86EFAC' : isTopDist ? '#FCA5A5' : '#E2E8F0';
              return `<span style="display:inline-block;padding:1px 4px;margin:1px;border-radius:4px;border:1px solid ${border};background:${bg};color:${fg};font-size:8.5px;font-weight:${isCorr || isTopDist ? '800' : '600'};">${o === 'Bos' ? 'Boş' : o}:${cnt}(%${oPct})</span>`;
            })
            .join('');

          return `
            <tr>
              <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;">${q.soruNo}</td>
              <td style="border:1px solid #E2E8F0;padding:4px 6px;font-size:9px;">${escapeHtml(q.konuAdi || `Soru #${q.soruNo}`)}</td>
              <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:900;color:#15803D;background:#F0FDF4;">${escapeHtml(correctKey || '-')}</td>
              <td style="border:1px solid #E2E8F0;padding:4px;min-width:80px;">
                <div style="display:flex;align-items:center;gap:4px;">
                  <div style="flex:1;height:7px;background:#E2E8F0;border-radius:4px;overflow:hidden;">
                    <div style="width:${Math.min(100, pct)}%;height:100%;background:${diffColor};"></div>
                  </div>
                  <span style="font-size:9px;font-weight:800;color:${diffColor};">%${pct}</span>
                </div>
              </td>
              <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;">
                <span style="background:${diffBg};color:${diffColor};padding:2px 6px;border-radius:10px;font-size:8.5px;font-weight:800;">${escapeHtml(q.zorlukDuzeyi || '-')}</span>
              </td>
              <td style="border:1px solid #E2E8F0;padding:4px;text-align:center;font-weight:800;color:${topDistVal > 0 ? '#DC2626' : '#64748B'};">
                ${topDistVal > 0 ? `⚠️ ${topDistKey} (%${Math.round((topDistVal * 1000) / total) / 10})` : '-'}
              </td>
              <td style="border:1px solid #E2E8F0;padding:3px 4px;">${distBadges}</td>
            </tr>
          `;
        })
        .join('');

      return `
        <div style="margin-bottom:14px;page-break-inside:avoid;">
          <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px 6px 0 0;padding:6px 10px;font-size:11px;font-weight:800;color:#1E3A8A;">
            📘 ${escapeHtml(la.dersAdi)} (${la.soruSayisi ?? sorular.length} Soru)
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:9px;">
            <thead>
              <tr style="background:#F8FAFC;">
                <th style="border:1px solid #CBD5E1;padding:4px;width:34px;">No</th>
                <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Konu / Kazanım</th>
                <th style="border:1px solid #CBD5E1;padding:4px;width:44px;">Cevap</th>
                <th style="border:1px solid #CBD5E1;padding:4px;width:88px;">Doğru %</th>
                <th style="border:1px solid #CBD5E1;padding:4px;width:88px;">Zorluk</th>
                <th style="border:1px solid #CBD5E1;padding:4px;width:78px;">Çeldirici</th>
                <th style="border:1px solid #CBD5E1;padding:4px 6px;text-align:left;">Şık İşaretlenme Dağılımı</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(examName)} - Soru ve Çeldirici Analizi</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0F172A; margin: 0; padding: 0; background: #FFF; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="no-print" style="background:#1E3A8A;color:#FFF;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-radius:6px;">
    <span>🔬 <b>${escapeHtml(examName)}</b> (${escapeHtml(scopeLabel)}) — Soru, Çeldirici & Kazanım Analizi PDF Önizlemesi</span>
    <button onclick="window.print()" style="background:#FFF;color:#1E3A8A;border:none;padding:6px 14px;border-radius:6px;font-weight:800;cursor:pointer;">🖨️ Yazdır / PDF Kaydet</button>
  </div>

  <div style="background:linear-gradient(135deg,#312E81,#4F46E5);color:#FFF;padding:10px 14px;border-radius:8px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
    <div>
      <div style="font-size:14px;font-weight:900;">🔬 SORU ZORLUK İNDEKSİ, ÇELDİRİCİ & KAZANIM ANALİZİ</div>
      <div style="font-size:10.5px;opacity:0.92;margin-top:2px;"><b>${escapeHtml(examName)}</b> · Tür: ${escapeHtml(examType)} · Kapsam: ${escapeHtml(scopeLabel)}</div>
    </div>
    <div style="background:rgba(255,255,255,0.18);padding:5px 10px;border-radius:8px;font-size:10.5px;font-weight:800;">
      👥 ${participantCount} Öğrenci · <span style="color:#86EFAC;">Yeşil: Doğru</span> · <span style="color:#FCA5A5;">Kırmızı: En Güçlü Çeldirici</span>
    </div>
  </div>

  ${topicHtml}
  ${lessonsHtml}
</body>
</html>`;

  openPrintHtmlWindow(html, `${examName} - Soru ve Çeldirici Analizi (${scopeLabel})`);
};


