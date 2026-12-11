import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { unzipSync, strFromU8 } from 'fflate';
import { Student } from '../types';
import { PdfExtractedStudentPhoto, PdfPhotoExtractResult } from './pdfPhotoExtractor';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.byteLength)) as any);
  }
  return btoa(bin);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function readExcelBytes(assetOrUri: DocumentPicker.DocumentPickerAsset | string): Promise<Uint8Array> {
  const uri = typeof assetOrUri === 'string' ? assetOrUri : assetOrUri.uri;

  if (uri.startsWith('data:')) {
    const clean = uri.includes(',') ? uri.split(',')[1] : uri;
    return base64ToUint8Array(clean);
  }

  if (Platform.OS !== 'web') {
    try {
      const b64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
      if (b64 && b64.length > 0) return base64ToUint8Array(b64);
    } catch {
      try {
        const tempPath = `${FileSystem.cacheDirectory}xlsx_temp_${Date.now()}.xlsx`;
        await FileSystem.copyAsync({ from: uri, to: tempPath });
        const b64 = await FileSystem.readAsStringAsync(tempPath, { encoding: 'base64' });
        await FileSystem.deleteAsync(tempPath, { idempotent: true });
        if (b64 && b64.length > 0) return base64ToUint8Array(b64);
      } catch {}
    }
  }

  const res = await fetch(uri);
  if (typeof res.arrayBuffer === 'function') {
    const ab = await res.arrayBuffer();
    return new Uint8Array(ab);
  }
  const blob = await res.blob();
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      try {
        const dataUrl = reader.result as string;
        const b64 = dataUrl.split(',')[1];
        resolve(base64ToUint8Array(b64));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
  for (const si of siMatches) {
    const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
    const text = tMatches
      .map((t) =>
        t
          .replace(/<t\b[^>]*>/, '')
          .replace(/<\/t>/, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
      )
      .join('');
    out.push(text.trim());
  }
  return out;
}

function parseSheetRowTexts(sheetXml: string, sharedStrings: string[]): Map<number, string> {
  const rowTexts = new Map<number, string>();
  const rowMatches = sheetXml.match(/<row\b[^>]*r="(\d+)"[^>]*>[\s\S]*?<\/row>/g) || [];
  for (const rowXml of rowMatches) {
    const rMatch = rowXml.match(/<row\b[^>]*r="(\d+)"/);
    if (!rMatch) continue;
    const rowIdx = Number(rMatch[1]) - 1; // 0-based
    const parts: string[] = [];
    const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
    for (const cXml of cellMatches) {
      const typeMatch = cXml.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : '';
      const vMatch = cXml.match(/<v>([\s\S]*?)<\/v>/);
      const isMatch = cXml.match(/<is>[\s\S]*?<t\b[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);
      if (isMatch && isMatch[1]) {
        parts.push(isMatch[1].trim());
      } else if (vMatch && vMatch[1] !== undefined) {
        const rawVal = vMatch[1].trim();
        if (cellType === 's') {
          const idx = Number(rawVal);
          if (!isNaN(idx) && sharedStrings[idx]) {
            parts.push(sharedStrings[idx]);
          }
        } else {
          parts.push(rawVal);
        }
      }
    }
    if (parts.length > 0) {
      rowTexts.set(rowIdx, parts.join(' '));
    }
  }
  return rowTexts;
}

export async function extractPhotosFromExcel(
  students: Student[],
  assetOrUri?: DocumentPicker.DocumentPickerAsset | string
): Promise<PdfPhotoExtractResult> {
  try {
    let target: DocumentPicker.DocumentPickerAsset | string | undefined = assetOrUri;
    if (!target) {
      const pick = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          '.xlsx',
          '.xlsm',
        ],
        copyToCacheDirectory: true,
      });
      if (pick.canceled || !pick.assets?.length) {
        return { success: false, totalImages: 0, extractedPhotos: [], error: 'Dosya seçilmedi.' };
      }
      target = pick.assets[0];
    }

    const bytes = await readExcelBytes(target);
    const files = unzipSync(bytes);

    const mediaKeys = Object.keys(files)
      .filter((k) => /^xl\/media\/.+\.(png|jpe?g|webp|gif|bmp)$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (mediaKeys.length === 0) {
      return {
        success: false,
        totalImages: 0,
        extractedPhotos: [],
        error: 'Seçilen Excel dosyasında gömülü fotoğraf (xl/media) bulunamadı. Eski .xls formatıysa .xlsx olarak kaydedip tekrar deneyin.',
      };
    }

    // Best-effort: drawing anchor -> row text eşleştirmesi
    const mediaRowTextMap = new Map<string, string>();
    try {
      const sharedStrings = files['xl/sharedStrings.xml']
        ? parseSharedStrings(strFromU8(files['xl/sharedStrings.xml']))
        : [];

      const sheetKeys = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
      const sheetRowMaps: Array<Map<number, string>> = sheetKeys.map((sk) =>
        parseSheetRowTexts(strFromU8(files[sk]), sharedStrings)
      );

      const drawingKeys = Object.keys(files).filter((k) => /^xl\/drawings\/drawing\d+\.xml$/i.test(k));
      for (const dk of drawingKeys) {
        const dFileName = dk.split('/').pop()!;
        const relsKey = `xl/drawings/_rels/${dFileName}.rels`;
        const ridToMedia = new Map<string, string>();
        if (files[relsKey]) {
          const relsXml = strFromU8(files[relsKey]);
          const relMatches = relsXml.match(/<Relationship\b[^>]*>/g) || [];
          for (const rel of relMatches) {
            const idM = rel.match(/\bId="([^"]+)"/);
            const tgtM = rel.match(/\bTarget="([^"]+)"/);
            if (idM && tgtM) {
              const normTarget = tgtM[1].replace(/^\.\.\//, 'xl/').replace(/^\/+/, '');
              ridToMedia.set(idM[1], normTarget);
            }
          }
        }

        const dXml = strFromU8(files[dk]);
        const anchors = dXml.match(/<xdr:(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g) || [];
        for (const anc of anchors) {
          const rowM = anc.match(/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/);
          const embedM = anc.match(/r:embed="([^"]+)"/);
          if (rowM && embedM) {
            const rowIdx = Number(rowM[1]);
            const mediaPath = ridToMedia.get(embedM[1]);
            if (mediaPath) {
              for (const rm of sheetRowMaps) {
                const txt = rm.get(rowIdx);
                if (txt) {
                  mediaRowTextMap.set(mediaPath, txt);
                  break;
                }
              }
            }
          }
        }
      }
    } catch {
      // Satır metni çözümlenemediğinde tüm gömülü görselleri yine de döndür
    }

    const getStdNum = (s: any) => String(s.student_number || s.studentNumber || '').trim();
    const getStdFullName = (s: any) => String(s.full_name || s.fullName || '').trim();
    const normalizedNumMap = new Map<string, Student>();
    for (const s of students) {
      const n = getStdNum(s);
      if (n) {
        normalizedNumMap.set(n, s);
        const clean = n.replace(/^0+/, '');
        if (clean) normalizedNumMap.set(clean, s);
      }
    }

    const isWeb = Platform.OS === 'web';
    const cacheDir = !isWeb ? FileSystem.cacheDirectory || '' : '';
    const extractedPhotos: PdfExtractedStudentPhoto[] = [];

    for (let idx = 0; idx < mediaKeys.length; idx++) {
      const mKey = mediaKeys[idx];
      const imgBytes = files[mKey];
      if (!imgBytes || imgBytes.length < 256) continue;

      const b64 = uint8ArrayToBase64(imgBytes);
      const lower = mKey.toLowerCase();
      const isPng = lower.endsWith('.png');
      const mime = isPng ? 'image/png' : 'image/jpeg';

      let tempPath = '';
      if (isWeb) {
        tempPath = `data:${mime};base64,${b64}`;
      } else {
        const ext = isPng ? 'png' : 'jpg';
        tempPath = `${cacheDir}xlsx_${Date.now()}_${idx}.${ext}`;
        await FileSystem.writeAsStringAsync(tempPath, b64, { encoding: 'base64' });
      }

      const rowText = mediaRowTextMap.get(mKey) || '';
      const numbers = rowText.match(/\b\d{1,6}\b/g) || [];
      let detectedNum = '';
      let matched: Student | null = null;
      for (const num of numbers) {
        const clean = num.replace(/^0+/, '');
        const found = normalizedNumMap.get(num) || (clean ? normalizedNumMap.get(clean) : undefined);
        if (found) {
          detectedNum = num;
          matched = found;
          break;
        }
      }

      extractedPhotos.push({
        id: `xlsx_${idx}_${Date.now()}`,
        index: idx,
        tempUri: tempPath,
        fileSize: imgBytes.length,
        matchedStudent: matched,
        detectedNumber: detectedNum || (matched ? getStdNum(matched) : undefined),
        detectedName: rowText || (matched ? getStdFullName(matched) : undefined),
        pageNumber: 1,
      });
    }

    if (extractedPhotos.length === 0) {
      return {
        success: false,
        totalImages: 0,
        extractedPhotos: [],
        error: 'Excel dosyasında geçerli bir fotoğraf bulunamadı.',
      };
    }

    return {
      success: true,
      totalImages: extractedPhotos.length,
      extractedPhotos,
    };
  } catch (err: any) {
    return {
      success: false,
      totalImages: 0,
      extractedPhotos: [],
      error: 'Excel dosyasından fotoğraf ayıklanırken hata oluştu: ' + (err?.message || String(err)),
    };
  }
}

