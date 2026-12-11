import { GoogleGenerativeAI } from '@google/generative-ai';
import { Student } from '../types';
import { PdfExtractedStudentPhoto } from './pdfPhotoExtractor';
import { parseJsonLenient } from '../services/aiScheduleParser';
import {
  getGeminiApiKey,
  getGeminiModel,
  DEFAULT_GEMINI_API_KEY,
  DEFAULT_GEMINI_MODEL,
} from './geminiScheduleService';

export interface NormalizedRegion {
  x1: number; // 0..1
  y1: number; // 0..1
  x2: number; // 0..1
  y2: number; // 0..1
}

export interface WebPdfSession {
  pdfDoc: any;
  numPages: number;
  fileName: string;
}

let cachedPdfJs: any = null;

async function getPdfJs() {
  if (cachedPdfJs) return cachedPdfJs;
  // @ts-ignore - pdfjs-dist legacy ESM build for browser
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  cachedPdfJs = pdfjs;
  return pdfjs;
}

export async function loadWebPdfFromUri(uri: string, fileName: string): Promise<WebPdfSession> {
  const pdfjs = await getPdfJs();
  const res = await fetch(uri);
  const arrayBuffer = await res.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;
  return {
    pdfDoc,
    numPages: pdfDoc.numPages || 1,
    fileName,
  };
}

export async function renderWebPdfPageToDataUrl(
  pdfDoc: any,
  pageNumber: number,
  scale: number = 1.5
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d')!;
  await page.render({ canvasContext: ctx, viewport }).promise;
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}

function multiplyMatrices(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function normTR(s: string): string {
  return String(s || '')
    .replace(/Ý/g, 'İ')
    .replace(/Ð/g, 'Ğ')
    .replace(/Þ/g, 'Ş')
    .replace(/ý/g, 'ı')
    .replace(/ð/g, 'ğ')
    .replace(/þ/g, 'ş')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-zçğıöşü0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const IGNORE_TEXT_WORDS = new Set([
  'T.C.', 'TC', 'MİLLİ', 'EĞİTİM', 'BAKANLIĞI', 'ÖĞRENCİ', 'FOTOĞRAF', 'LİSTESİ',
  'SINIF', 'ŞUBE', 'SAYFA', 'SIRA', 'NO', 'NUMARASI', 'OKUL', 'DERS', 'TARİH',
  'DÖNEM', 'YIL', 'ADI', 'SOYADI', 'CİNSİYET', 'ÖĞRETİM', 'MÜDÜRLÜĞÜ', 'LİSESİ',
  'ORTAOKULU', 'İLKOKULU', 'ANADOLU',
]);

function cropCanvasBox(
  sourceCanvas: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const sx = Math.max(0, Math.floor(x));
  const sy = Math.max(0, Math.floor(y));
  const sw = Math.min(sourceCanvas.width - sx, Math.ceil(w));
  const sh = Math.min(sourceCanvas.height - sy, Math.ceil(h));
  if (sw < 16 || sh < 16) return '';

  const out = document.createElement('canvas');
  // Vesikalık için makul çözünürlük (max 360px)
  const maxDim = 360;
  const ratio = Math.min(1, maxDim / Math.max(sw, sh));
  out.width = Math.max(32, Math.round(sw * ratio));
  out.height = Math.max(32, Math.round(sh * ratio));
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.88);
}

export interface HybridExtractOptions {
  pdfDoc: any;
  students: Student[];
  region?: NormalizedRegion | null; // null => tüm sayfa
  useAiFallback: boolean;
  schoolApiKey?: string;
  schoolModel?: string;
  onProgress?: (msg: string) => void;
}

export async function extractPhotosHybridWebPdf(
  opts: HybridExtractOptions
): Promise<{
  success: boolean;
  extractedPhotos: PdfExtractedStudentPhoto[];
  aiMatchedCount: number;
  error?: string;
}> {
  const { pdfDoc, students, region, useAiFallback, schoolApiKey, schoolModel, onProgress } = opts;
  const pdfjs = await getPdfJs();
  const OPS = pdfjs.OPS;

  const getStdNum = (s: any) => String(s?.studentNumber || s?.student_number || s?.number || '').trim();
  const getStdName = (s: any) =>
    String(s?.fullName || s?.full_name || `${s?.first_name || ''} ${s?.last_name || ''}`.trim()).trim();

  const numMap = new Map<string, Student>();
  for (const s of students) {
    const raw = getStdNum(s);
    if (raw) {
      numMap.set(raw, s);
      const noZ = raw.replace(/^0+/, '');
      if (noZ) numMap.set(noZ, s);
    }
  }

  const findStudent = (numStr: string, nameStr: string): Student | null => {
    if (numStr) {
      const clean = numStr.trim();
      const hit = numMap.get(clean) || numMap.get(clean.replace(/^0+/, ''));
      if (hit) return hit;
    }
    const targetNorm = normTR(nameStr);
    if (targetNorm.length >= 4) {
      const exact = students.find((s) => normTR(getStdName(s)) === targetNorm);
      if (exact) return exact;
      const tokens = targetNorm.split(' ').filter((t) => t.length >= 2);
      if (tokens.length >= 2) {
        let best: Student | null = null;
        let bestHits = 0;
        for (const s of students) {
          const sn = normTR(getStdName(s));
          const hits = tokens.filter((t) => sn.includes(t)).length;
          if (hits >= 2 && hits > bestHits) {
            bestHits = hits;
            best = s;
          }
        }
        if (best) return best;
      }
    }
    return null;
  };

  const numPages = pdfDoc.numPages || 1;
  const allExtracted: PdfExtractedStudentPhoto[] = [];
  const pageCanvases = new Map<number, HTMLCanvasElement>();
  const pageRoiBoxes = new Map<number, { rx1: number; ry1: number; rx2: number; ry2: number }>();

  const hasValidRegion =
    region &&
    Math.abs(region.x2 - region.x1) > 0.03 &&
    Math.abs(region.y2 - region.y1) > 0.03;

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    onProgress?.(`Sayfa ${pageNum}/${numPages} taranıyor (PDF koordinat & görsel analizi)...`);
    const page = await pdfDoc.getPage(pageNum);
    const scale = 2.0;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    await page.render({ canvasContext: ctx, viewport }).promise;
    pageCanvases.set(pageNum, canvas);

    const rx1 = hasValidRegion ? Math.min(region!.x1, region!.x2) * canvas.width : 0;
    const ry1 = hasValidRegion ? Math.min(region!.y1, region!.y2) * canvas.height : 0;
    const rx2 = hasValidRegion ? Math.max(region!.x1, region!.x2) * canvas.width : canvas.width;
    const ry2 = hasValidRegion ? Math.max(region!.y1, region!.y2) * canvas.height : canvas.height;
    pageRoiBoxes.set(pageNum, { rx1, ry1, rx2, ry2 });

    // 1. Metin öğelerini viewport koordinatlarıyla topla
    const textContent = await page.getTextContent();
    interface TextItemBox {
      str: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }
    const rawTexts: TextItemBox[] = [];
    for (const item of textContent.items as any[]) {
      const str = String(item.str || '').trim();
      if (!str) continue;
      const tx = pdfjs.Util.transform(viewport.transform, item.transform);
      const x = tx[4];
      const y = tx[5];
      const h = Math.max(10, Math.hypot(tx[2], tx[3]) || 12);
      const w = (item.width || 0) * scale;
      if (x + w < rx1 || x > rx2 || y < ry1 || y - h > ry2) continue;
      rawTexts.push({ str, x, y, w, h });
    }

    // Aynı satırdaki yakın metinleri birleştir
    rawTexts.sort((a, b) => a.y - b.y || a.x - b.x);
    const textLines: Array<{ text: string; x1: number; y: number; x2: number }> = [];
    for (const t of rawTexts) {
      const last = textLines[textLines.length - 1];
      if (last && Math.abs(last.y - t.y) < 10 && t.x - last.x2 < 45) {
        last.text += ' ' + t.str;
        last.x2 = Math.max(last.x2, t.x + t.w);
      } else {
        textLines.push({ text: t.str, x1: t.x, y: t.y, x2: t.x + t.w });
      }
    }

    // 2. OperatorList ile sayfadaki tüm çizilen resim kutularını bul
    const opList = await page.getOperatorList();
    let ctm = [...viewport.transform];
    const stack: number[][] = [];
    const imageBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];
      if (fn === OPS.save) {
        stack.push([...ctm]);
      } else if (fn === OPS.restore) {
        if (stack.length > 0) ctm = stack.pop()!;
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = multiplyMatrices(ctm, args);
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject
      ) {
        // PDF'de birim kare [0,0]..[1,1] CTM ile sayfaya çizilir
        const p0 = applyMatrix(ctm, 0, 0);
        const p1 = applyMatrix(ctm, 1, 0);
        const p2 = applyMatrix(ctm, 0, 1);
        const p3 = applyMatrix(ctm, 1, 1);
        const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
        const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
        const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
        const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
        const w = maxX - minX;
        const h = maxY - minY;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;

        // Çok küçük ikonları veya tüm sayfayı kaplayan tarama arka planını ele
        if (w < 32 || h < 32) continue;
        if (w > canvas.width * 0.85 && h > canvas.height * 0.85) continue;
        // Seçili bölge (ROI) dışındaysa ele
        if (cx < rx1 || cx > rx2 || cy < ry1 || cy > ry2) continue;
        // Aşırı yatay banner/çizgi oranlarını ele
        const ratio = h / w;
        if (ratio < 0.55 || ratio > 2.8) continue;

        // Çakışan tekrar kutuları birleştir/ele
        const dup = imageBoxes.some(
          (b) => Math.abs(b.x - minX) < 10 && Math.abs(b.y - minY) < 10 && Math.abs(b.w - w) < 15
        );
        if (!dup) {
          imageBoxes.push({ x: minX, y: minY, w, h });
        }
      }
    }

    // Üstten alta, soldan sağa sırala
    imageBoxes.sort((a, b) => (Math.abs(a.y - b.y) < 25 ? a.x - b.x : a.y - b.y));

    // Her metin satırını yalnızca EN YAKIN fotoğrafa ata (komşu öğrencinin adını/nosunu çalmayı önler)
    const boxTextMap = new Map<number, typeof textLines>();
    for (let i = 0; i < imageBoxes.length; i++) boxTextMap.set(i, []);

    for (const tl of textLines) {
      const lcx = (tl.x1 + tl.x2) / 2;
      let bestIdx = -1;
      let bestDist = Infinity;

      for (let bIdx = 0; bIdx < imageBoxes.length; bIdx++) {
        const box = imageBoxes[bIdx];
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const dx = Math.abs(lcx - cx);
        const dy = tl.y - cy;

        const sameRow = Math.abs(dy) < Math.max(40, box.h * 0.55) && dx < 420;
        const belowCard = dy >= -10 && dy < box.h * 0.85 + 85 && dx < box.w * 0.85 + 55;
        if (!sameRow && !belowCard) continue;

        const dist = Math.hypot(dx, dy * 1.35);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = bIdx;
        }
      }

      if (bestIdx >= 0) {
        boxTextMap.get(bestIdx)!.push(tl);
      }
    }

    for (let bIdx = 0; bIdx < imageBoxes.length; bIdx++) {
      const box = imageBoxes[bIdx];
      const dataUrl = cropCanvasBox(canvas, box.x, box.y, box.w, box.h);
      if (!dataUrl) continue;

      const nearby = boxTextMap.get(bIdx) || [];
      const combinedText = nearby.map((n) => n.text).join(' ');
      const nums = combinedText.match(/\b\d{1,6}\b/g) || [];
      let detectedNum = '';
      for (const n of nums) {
        if (numMap.has(n) || numMap.has(n.replace(/^0+/, ''))) {
          detectedNum = n;
          break;
        }
      }
      if (!detectedNum && nums.length > 0) {
        detectedNum = nums[0] || '';
      }

      const nameWords = combinedText
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !IGNORE_TEXT_WORDS.has(w.toLocaleUpperCase('tr-TR')));
      const detectedName = nameWords.slice(0, 4).join(' ');

      const matched = findStudent(detectedNum, detectedName);

      allExtracted.push({
        id: `pdfjs_p${pageNum}_${bIdx}_${Date.now()}`,
        index: allExtracted.length,
        tempUri: dataUrl,
        fileSize: Math.round((dataUrl.length * 3) / 4),
        matchedStudent: matched,
        detectedNumber: matched ? getStdNum(matched) : detectedNum || undefined,
        detectedName: matched ? getStdName(matched) : detectedName || undefined,
        pageNumber: pageNum,
      });
    }
  }

  // 2.5 1-to-1 Öğrenci Koruması: Aynı öğrenciye birden fazla fotoğraf eşleşmesin
  const usedStudentIds = new Set<string>();
  for (const item of allExtracted) {
    if (!item.matchedStudent) continue;
    const sid = String(item.matchedStudent.id);
    if (usedStudentIds.has(sid)) {
      item.matchedStudent = null;
      item.detectedNumber = undefined;
      item.detectedName = undefined;
    } else {
      usedStudentIds.add(sid);
    }
  }

  // 3. HİBRİT AI DESTEĞİ: Eşleşmeyenler varsa veya taranmış PDF ise Gemini Vision ile tamamla
  let aiMatchedCount = 0;
  const unmatchedItems = allExtracted.filter((p) => !p.matchedStudent);

  if (useAiFallback && (allExtracted.length === 0 || unmatchedItems.length > 0)) {
    try {
      const resolvedApiKey = (schoolApiKey || (await getGeminiApiKey()) || DEFAULT_GEMINI_API_KEY).trim();
      const resolvedModel = (schoolModel || (await getGeminiModel()) || DEFAULT_GEMINI_MODEL).trim();
      const genAI = new GoogleGenerativeAI(resolvedApiKey);
      const model = genAI.getGenerativeModel({ model: resolvedModel });

      const matchedIds = new Set(
        allExtracted.filter((p) => p.matchedStudent).map((p) => String(p.matchedStudent!.id))
      );
      const availableStudents = students
        .filter((s) => !matchedIds.has(String(s.id)))
        .map((s) => ({ no: getStdNum(s), name: getStdName(s) }))
        .filter((s) => s.no.length > 0);

      if (allExtracted.length === 0) {
        // Taranmış PDF senaryosu: sayfa/bölge görüntüsünü AI'ya verip box_2d ile kırp
        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          const canvas = pageCanvases.get(pageNum);
          const roi = pageRoiBoxes.get(pageNum);
          if (!canvas || !roi) continue;

          onProgress?.(`AI Vision sayfa ${pageNum}/${numPages} taranmış PDF analizi yapıyor...`);
          const roiDataUrl = cropCanvasBox(
            canvas,
            roi.rx1,
            roi.ry1,
            roi.rx2 - roi.rx1,
            roi.ry2 - roi.ry1
          );
          if (!roiDataUrl) continue;
          const b64 = roiDataUrl.split(',')[1];

          const prompt = `Bu okul öğrenci listesi görselindeki her öğrencinin vesikalık fotoğrafının koordinatını ve numara/adını çıkar.
Sadece şu JSON dizisini döndür:
[{"studentNumber":"123","studentName":"AD SOYAD","box_2d":[ymin,xmin,ymax,xmax]}]
box_2d 0..1000 normalize koordinat olmalı.
Kayıtlı öğrenci listesi ipucu: ${JSON.stringify(availableStudents.slice(0, 120))}`;

          const aiRes = await model.generateContent([
            prompt,
            { inlineData: { data: b64, mimeType: 'image/jpeg' } },
          ]);
          const parsed = parseJsonLenient(aiRes.response.text())?.data;
          const arr = Array.isArray(parsed) ? parsed : parsed?.students || parsed?.items || [];
          const roiW = roi.rx2 - roi.rx1;
          const roiH = roi.ry2 - roi.ry1;

          for (let k = 0; k < arr.length; k++) {
            const it = arr[k];
            if (!Array.isArray(it?.box_2d) || it.box_2d.length !== 4) continue;
            const [ymin, xmin, ymax, xmax] = it.box_2d.map(Number);
            const cx = roi.rx1 + (xmin / 1000) * roiW;
            const cy = roi.ry1 + (ymin / 1000) * roiH;
            const cw = ((xmax - xmin) / 1000) * roiW;
            const ch = ((ymax - ymin) / 1000) * roiH;
            const cropped = cropCanvasBox(canvas, cx, cy, cw, ch);
            if (!cropped) continue;

            const rawMatched = findStudent(String(it.studentNumber || ''), String(it.studentName || ''));
            const matched = rawMatched && !usedStudentIds.has(String(rawMatched.id)) ? rawMatched : null;
            if (matched) {
              usedStudentIds.add(String(matched.id));
              aiMatchedCount++;
            }
            allExtracted.push({
              id: `pdf_ai_p${pageNum}_${k}_${Date.now()}`,
              index: allExtracted.length,
              tempUri: cropped,
              fileSize: Math.round((cropped.length * 3) / 4),
              matchedStudent: matched,
              detectedNumber: matched ? getStdNum(matched) : String(it.studentNumber || ''),
              detectedName: matched ? getStdName(matched) : String(it.studentName || ''),
              pageNumber: pageNum,
            });
          }
        }
      } else {
        // Kısmen eşleşmeyenler için sayfa bazlı AI doğrulama
        const pagesWithUnmatched = Array.from(new Set(unmatchedItems.map((u) => u.pageNumber || 1)));
        for (const pageNum of pagesWithUnmatched) {
          const canvas = pageCanvases.get(pageNum);
          const roi = pageRoiBoxes.get(pageNum);
          if (!canvas || !roi) continue;

          const pageUnmatched = allExtracted.filter(
            (p) => (p.pageNumber || 1) === pageNum && !p.matchedStudent
          );
          if (pageUnmatched.length === 0) continue;

          onProgress?.(
            `AI Vision sayfa ${pageNum} için ${pageUnmatched.length} eşleşmeyen fotoğrafı çözümlüyor...`
          );

          const roiDataUrl = cropCanvasBox(
            canvas,
            roi.rx1,
            roi.ry1,
            roi.rx2 - roi.rx1,
            roi.ry2 - roi.ry1
          );
          if (!roiDataUrl) continue;
          const b64 = roiDataUrl.split(',')[1];

          // Sayfa görüntüsü + eşleşmeyen fotoğraf küçük önizlemelerini birlikte gönder
          const parts: any[] = [
            `Aşağıda önce bir okul öğrenci listesi sayfası, ardından bu sayfada numarası/adı tam okunamayan ${pageUnmatched.length} adet vesikalık fotoğraf verilmiştir.
Kayıtlı öğrenci listesi (ipucu): ${JSON.stringify(availableStudents.slice(0, 150))}
Her eşleşmeyen fotoğraf için (0'dan başlayarak sırasıyla) sayfadaki yerini bul ve yanındaki öğrenci numarası ile adını JSON dizisi olarak döndür:
[{"idx":0,"studentNumber":"123","studentName":"AD SOYAD"}]`,
            { inlineData: { data: b64, mimeType: 'image/jpeg' } },
          ];

          for (const u of pageUnmatched.slice(0, 20)) {
            if (u.tempUri?.startsWith('data:image')) {
              parts.push({
                inlineData: { data: u.tempUri.split(',')[1], mimeType: 'image/jpeg' },
              });
            }
          }

          const aiRes = await model.generateContent(parts);
          const parsed = parseJsonLenient(aiRes.response.text())?.data;
          const arr = Array.isArray(parsed) ? parsed : parsed?.items || parsed?.students || [];

          for (const entry of arr) {
            const idx = Number(entry?.idx);
            if (isNaN(idx) || idx < 0 || idx >= pageUnmatched.length) continue;
            const target = pageUnmatched[idx];
            const rawMatched = findStudent(
              String(entry.studentNumber || ''),
              String(entry.studentName || '')
            );
            const matched = rawMatched && !usedStudentIds.has(String(rawMatched.id)) ? rawMatched : null;
            if (matched) {
              usedStudentIds.add(String(matched.id));
              target.matchedStudent = matched;
              target.detectedNumber = getStdNum(matched);
              target.detectedName = getStdName(matched);
              aiMatchedCount++;
            }
          }
        }
      }
    } catch {
      // AI kotası/bağlantısı hata verirse Phase 1 sonuçlarını yine de göster
    }
  }

  return {
    success: allExtracted.length > 0,
    extractedPhotos: allExtracted,
    aiMatchedCount,
    error:
      allExtracted.length === 0
        ? 'Seçilen PDF veya bölgede öğrenci fotoğrafı tespit edilemedi.'
        : undefined,
  };
}

