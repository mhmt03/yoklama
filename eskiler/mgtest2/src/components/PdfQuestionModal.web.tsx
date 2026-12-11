import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Ders, DogruSik, Kazanim, Konu, Soru, ZORLUK_LISTESI, ZorlukSeviye } from '../types/models';
import { ensureCropperJsLoaded } from './ImageCropperModal.web';

interface Props {
  visible: boolean;
  dersler: Ders[];
  konular: Konu[];
  kazanimlar: Kazanim[];
  onClose: () => void;
  onCropSingle: (
    imageDataUrl: string,
    meta: { dersId: number; konuId: number; kazanimId: number; kaynak: string; zorlukSeviye: ZorlukSeviye }
  ) => void;
  onAddBatchQuestion: (soru: Omit<Soru, 'id' | 'sira' | 'tarihOlusturma'>) => Promise<void>;
}

declare global {
  interface Window {
    pdfjsLib?: any;
  }
}

async function ensurePdfJsLoaded(): Promise<any> {
  if (window.pdfjsLib) return window.pdfjsLib;
  await new Promise<void>((resolve, reject) => {
    const existing = document.getElementById('mgtest-pdfjs-cdn');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return;
    }
    const script = document.createElement('script');
    script.id = 'mgtest-pdfjs-cdn';
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('PDF.js yüklenemedi.'));
    document.head.appendChild(script);
  });
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return window.pdfjsLib;
}

export function PdfQuestionModal({
  visible,
  dersler,
  konular,
  kazanimlar,
  onClose,
  onCropSingle,
  onAddBatchQuestion,
}: Props) {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [pageSizePx, setPageSizePx] = useState<{ w: number; h: number }>({ w: 800, h: 1130 });
  const pageSizeRef = useRef<{ w: number; h: number }>(pageSizePx);
  pageSizeRef.current = pageSizePx;
  const [displayWidthPx, setDisplayWidthPx] = useState<number>(800);
  const [fitMode, setFitMode] = useState<'none' | 'width' | 'height'>('width');
  const fitModeRef = useRef<'none' | 'width' | 'height'>('width');
  fitModeRef.current = fitMode;
  const [pageImageUrl, setPageImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seriMod, setSeriMod] = useState(true);
  const [addedCount, setAddedCount] = useState(0);

  const [dersId, setDersId] = useState<number>(dersler[0]?.id || 1);
  const [konuId, setKonuId] = useState<number>(konular[0]?.id || 1);
  const [kazanimId, setKazanimId] = useState<number>(kazanimlar[0]?.id || 1);
  const [kaynak, setKaynak] = useState('');
  const [dogruSik, setDogruSik] = useState<DogruSik>('A');
  const [zorlukSeviye, setZorlukSeviye] = useState<ZorlukSeviye>('orta');

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cropperRef = useRef<any>(null);
  const lastSizeRef = useRef<{ width: number; height: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const syncCropperSize = useCallback(() => {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 40);
    });
  }, []);

  const fitToWidth = useCallback(
    (natW?: number) => {
      const cw = viewerRef.current?.clientWidth || 860;
      const target = Math.max(320, cw - 32);
      setDisplayWidthPx(target);
      syncCropperSize();
      if (natW && natW > 0) {
        // no-op, target already based on container width
      }
    },
    [syncCropperSize]
  );

  const fitToHeight = useCallback(
    (dims?: { w: number; h: number }) => {
      const ch = viewerRef.current?.clientHeight || 720;
      const d = dims || pageSizeRef.current;
      const ratio = d.w / Math.max(1, d.h);
      const targetW = Math.max(260, Math.round((ch - 32) * ratio));
      setDisplayWidthPx(targetW);
      syncCropperSize();
    },
    [syncCropperSize]
  );

  const renderPage = useCallback(
    async (doc: any, num: number) => {
      if (!doc) return;
      setLoading(true);
      try {
        const page = await doc.getPage(num);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dims = { w: viewport.width, h: viewport.height };
        setPageSizePx(dims);
        setPageImageUrl(canvas.toDataURL('image/png'));
        if (fitModeRef.current === 'width') {
          fitToWidth();
        } else if (fitModeRef.current === 'height') {
          fitToHeight(dims);
        }
      } finally {
        setLoading(false);
      }
    },
    [fitToWidth, fitToHeight]
  );

  useEffect(() => {
    if (visible && pdfDoc) {
      renderPage(pdfDoc, pageNum);
    }
  }, [visible, pdfDoc, pageNum, renderPage]);

  useEffect(() => {
    if (!visible || !pageImageUrl || !imgRef.current) return;
    let cancelled = false;

    (async () => {
      const CropperCtor = await ensureCropperJsLoaded();
      if (cancelled || !imgRef.current) return;
      if (cropperRef.current) {
        cropperRef.current.destroy();
        cropperRef.current = null;
      }
      cropperRef.current = new CropperCtor(imgRef.current, {
        viewMode: 1,
        dragMode: 'crop',
        autoCrop: false,
        responsive: true,
        background: false,
        zoomOnWheel: false,
      });
    })();

    return () => {
      cancelled = true;
      if (cropperRef.current) {
        cropperRef.current.destroy();
        cropperRef.current = null;
      }
    };
  }, [visible, pageImageUrl]);

  // displayWidthPx değiştiğinde Cropper'ı anında yeniden boyutlandır
  useEffect(() => {
    if (cropperRef.current) {
      syncCropperSize();
    }
  }, [displayWidthPx, syncCropperSize]);

  const handleFileChange = async (e: any) => {
    const file: File | undefined = e.target?.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const pdfjs = await ensurePdfJsLoaded();
      const buf = await file.arrayBuffer();
      const doc = await pdfjs.getDocument({ data: buf }).promise;
      setPdfDoc(doc);
      setPdfFileName(file.name.replace(/\.pdf$/i, ''));
      setTotalPages(doc.numPages);
      setPageNum(1);
      setAddedCount(0);
    } catch (err: any) {
      Alert.alert('PDF Hatası', err?.message || 'PDF dosyası açılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const getCroppedDataUrl = useCallback((): string | null => {
    const cropper = cropperRef.current;
    if (!cropper) return null;
    const data = cropper.getData();
    if (!data || data.width < 10 || data.height < 10) return null;
    lastSizeRef.current = { width: data.width, height: data.height };
    const canvas = cropper.getCroppedCanvas({ fillColor: '#ffffff' });
    return canvas ? canvas.toDataURL('image/jpeg', 0.92) : null;
  }, []);

  const handleSeriAdd = useCallback(async () => {
    const dataUrl = getCroppedDataUrl();
    if (!dataUrl) {
      Alert.alert('Seçim Yok', 'Lütfen PDF üzerinde soru alanını sürükleyerek seçin.');
      return;
    }
    const dersAdi = dersler.find((d) => d.id === dersId)?.dersAdi || 'Genel';
    const konuAdi = konular.find((k) => k.id === konuId)?.konuAdi || 'Genel Konu';
    const kazanimAdi = kazanimlar.find((kz) => kz.id === kazanimId)?.kazanimAdi || 'Genel Kazanım';

    await onAddBatchQuestion({
      soruMetni: '',
      soruResmi: dataUrl,
      soruMetniAyriMi: false,
      sikkarAyriMi: false,
      dogruSik,
      siklar: { A: '', B: '', C: '', D: '', E: '' },
      zorlukSeviye,
      dersId,
      dersAdi,
      konuId,
      konuAdi,
      kazanimId,
      kazanimAdi,
      kaynak: kaynak.trim(),
      etiket: '',
      aciklama: '',
      cozumLinki: '',
      tarihDuzenleme: new Date().toISOString(),
    });
    setAddedCount((c) => c + 1);
    cropperRef.current?.clear();
  }, [
    getCroppedDataUrl,
    dersler,
    konular,
    kazanimlar,
    dersId,
    konuId,
    kazanimId,
    dogruSik,
    zorlukSeviye,
    kaynak,
    onAddBatchQuestion,
  ]);

  const handleSingleCrop = useCallback(() => {
    const dataUrl = getCroppedDataUrl();
    if (!dataUrl) {
      Alert.alert('Seçim Yok', 'Lütfen PDF üzerinde soru alanını sürükleyerek seçin.');
      return;
    }
    onCropSingle(dataUrl, { dersId, konuId, kazanimId, kaynak: kaynak.trim(), zorlukSeviye });
    onClose();
  }, [getCroppedDataUrl, onCropSingle, dersId, konuId, kazanimId, kaynak, zorlukSeviye, onClose]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = (e.key || '').toLowerCase();
        if (k === 'q' || e.code === 'KeyQ') {
          e.preventDefault();
          if (seriMod) handleSeriAdd();
          else handleSingleCrop();
          return;
        }
        if (k === 's' || e.code === 'KeyS') {
          e.preventDefault();
          cropperRef.current?.clear();
          return;
        }
        if (k === 'r' || e.code === 'KeyR') {
          e.preventDefault();
          const cropper = cropperRef.current;
          if (cropper && lastSizeRef.current) {
            const cur = cropper.getData();
            cropper.crop();
            const imgData = cropper.getImageData();
            const w = lastSizeRef.current.width;
            const h = lastSizeRef.current.height;
            const x = cur && cur.width > 5 ? cur.x : Math.max(0, (imgData.naturalWidth - w) / 2);
            const y = cur && cur.height > 5 ? cur.y : Math.max(0, (imgData.naturalHeight - h) / 2);
            cropper.setData({ x, y, width: w, height: h });
          }
          return;
        }
        const letterMap: Record<string, DogruSik> = { a: 'A', b: 'B', c: 'C', d: 'D', e: 'E' };
        if (letterMap[k]) {
          e.preventDefault();
          setDogruSik(letterMap[k]);
          return;
        }
        const diffMap: Record<string, ZorlukSeviye> = {
          '1': 'cokKolay',
          '2': 'kolay',
          '3': 'orta',
          '4': 'zor',
          '5': 'cokZor',
        };
        if (diffMap[k]) {
          e.preventDefault();
          setZorlukSeviye(diffMap[k]);
          return;
        }
      }
      if (e.key === 'PageUp' && pageNum > 1) {
        e.preventDefault();
        setPageNum((p) => Math.max(1, p - 1));
      } else if (e.key === 'PageDown' && pageNum < totalPages) {
        e.preventDefault();
        setPageNum((p) => Math.min(totalPages, p + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, seriMod, handleSeriAdd, handleSingleCrop, pageNum, totalPages]);

  const filteredKonular = konular.filter((k) => k.dersId === dersId);
  const filteredKazanimlar = kazanimlar.filter((kz) => kz.konuId === konuId);
  const zoomPercent = Math.round((displayWidthPx / Math.max(1, pageSizePx.w / 2)) * 100);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* İnce Üst Başlık */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            PDF'ten Soru Kırpma {addedCount > 0 ? `• ${addedCount} Soru Eklendi` : ''}
          </Text>
          <TouchableOpacity onPress={onClose} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="close" size={22} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Kapat</Text>
          </TouchableOpacity>
        </View>

        {/* Kenar Kontrol Paneli + Geniş PDF Alanı */}
        <View style={styles.workspaceRow}>
          {/* SOL KENAR PANELİ */}
          <ScrollView style={styles.leftSidebar} contentContainerStyle={{ padding: 12, paddingBottom: 24 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <TouchableOpacity style={styles.pickBtn} onPress={() => fileInputRef.current?.click()}>
              <Ionicons name="document-attach-outline" size={18} color="#fff" />
              <Text style={styles.pickBtnText} numberOfLines={1}>
                {pdfFileName || 'PDF Dosyası Seç'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeBtn, seriMod && styles.modeBtnActive]}
              onPress={() => setSeriMod((v) => !v)}
            >
              <Text style={styles.modeBtnText}>
                {seriMod ? 'Mod: Seri (Toplu) Ekleme' : 'Mod: Tekli Forma Aktar'}
              </Text>
            </TouchableOpacity>

            {pdfDoc && (
              <>
                <Text style={styles.panelLabel}>Sayfa Gezintisi (PgUp / PgDn)</Text>
                <View style={styles.navRow}>
                  <TouchableOpacity
                    style={styles.navBtn}
                    disabled={pageNum <= 1}
                    onPress={() => setPageNum((p) => Math.max(1, p - 1))}
                  >
                    <Ionicons name="chevron-back" size={18} color="#1e3a8a" />
                  </TouchableOpacity>
                  <Text style={styles.pageInfo}>
                    {pageNum} / {totalPages}
                  </Text>
                  <TouchableOpacity
                    style={styles.navBtn}
                    disabled={pageNum >= totalPages}
                    onPress={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                  >
                    <Ionicons name="chevron-forward" size={18} color="#1e3a8a" />
                  </TouchableOpacity>
                </View>

                <Text style={styles.panelLabel}>Yakınlaştırma ({zoomPercent}%)</Text>
                <View style={styles.navRow}>
                  <TouchableOpacity
                    style={styles.navBtn}
                    onPress={() => {
                      setFitMode('none');
                      setDisplayWidthPx((w) => Math.max(280, Math.round(w * 0.8)));
                    }}
                  >
                    <Ionicons name="remove" size={18} color="#1e3a8a" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.navBtn, { flex: 1, alignItems: 'center' }]}
                    onPress={() => {
                      setFitMode('none');
                      setDisplayWidthPx(Math.round(pageSizePx.w / 2));
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#1e3a8a' }}>100%</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.navBtn}
                    onPress={() => {
                      setFitMode('none');
                      setDisplayWidthPx((w) => Math.min(2800, Math.round(w * 1.25)));
                    }}
                  >
                    <Ionicons name="add" size={18} color="#1e3a8a" />
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                  <TouchableOpacity
                    style={[styles.fitBtn, fitMode === 'width' && styles.fitBtnActive, { flex: 1 }]}
                    onPress={() => {
                      if (fitMode === 'width') {
                        setFitMode('none');
                      } else {
                        setFitMode('width');
                        fitToWidth();
                      }
                    }}
                  >
                    <Ionicons
                      name={fitMode === 'width' ? 'checkbox' : 'square-outline'}
                      size={15}
                      color={fitMode === 'width' ? '#fff' : '#1e3a8a'}
                    />
                    <Text style={[styles.fitBtnText, fitMode === 'width' && styles.fitBtnTextActive]}>
                      Genişliğe Sığdır
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.fitBtn, fitMode === 'height' && styles.fitBtnActive, { flex: 1 }]}
                    onPress={() => {
                      if (fitMode === 'height') {
                        setFitMode('none');
                      } else {
                        setFitMode('height');
                        fitToHeight();
                      }
                    }}
                  >
                    <Ionicons
                      name={fitMode === 'height' ? 'checkbox' : 'square-outline'}
                      size={15}
                      color={fitMode === 'height' ? '#fff' : '#1e3a8a'}
                    />
                    <Text style={[styles.fitBtnText, fitMode === 'height' && styles.fitBtnTextActive]}>
                      Yüksekliğe Sığdır
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <Text style={[styles.panelLabel, { marginTop: 12 }]}>Ders</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
              {dersler.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  style={[styles.miniChip, dersId === d.id && styles.miniChipActive]}
                  onPress={() => setDersId(d.id)}
                >
                  <Text style={[styles.miniChipText, dersId === d.id && { color: '#fff' }]}>{d.dersAdi}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.panelLabel}>Konu</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
              {(filteredKonular.length ? filteredKonular : konular).map((k) => (
                <TouchableOpacity
                  key={`k_${k.id}`}
                  style={[styles.miniChip, konuId === k.id && styles.miniChipActive]}
                  onPress={() => setKonuId(k.id)}
                >
                  <Text style={[styles.miniChipText, konuId === k.id && { color: '#fff' }]}>{k.konuAdi}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.panelLabel}>Kazanım</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
              {(filteredKazanimlar.length ? filteredKazanimlar : kazanimlar).map((kz) => (
                <TouchableOpacity
                  key={`kz_${kz.id}`}
                  style={[styles.miniChip, kazanimId === kz.id && styles.miniChipActive]}
                  onPress={() => setKazanimId(kz.id)}
                >
                  <Text style={[styles.miniChipText, kazanimId === kz.id && { color: '#fff' }]}>{kz.kazanimAdi}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.panelLabel}>Kaynak</Text>
              {!!pdfFileName && (
                <TouchableOpacity onPress={() => setKaynak(pdfFileName)}>
                  <Text style={{ color: '#2563eb', fontSize: 11, fontWeight: '700' }}>PDF Adını Kullan</Text>
                </TouchableOpacity>
              )}
            </View>
            <TextInput style={styles.input} value={kaynak} onChangeText={setKaynak} placeholder="Örn: 2024 LGS" />

            {seriMod && (
              <>
                <Text style={styles.panelLabel}>Doğru Cevap (Alt + A-E)</Text>
                <View style={styles.pillRow}>
                  {(['A', 'B', 'C', 'D', 'E'] as DogruSik[]).map((h) => (
                    <TouchableOpacity
                      key={h}
                      style={[styles.miniPill, dogruSik === h && styles.miniPillGreen]}
                      onPress={() => setDogruSik(h)}
                    >
                      <Text style={[styles.miniPillText, dogruSik === h && { color: '#fff' }]}>{h}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.panelLabel, { marginTop: 6 }]}>Zorluk (Alt + 1-5)</Text>
                <View style={styles.pillRow}>
                  {ZORLUK_LISTESI.map((z) => (
                    <TouchableOpacity
                      key={z.value}
                      style={[
                        styles.miniPill,
                        zorlukSeviye === z.value && { backgroundColor: z.color, borderColor: z.color },
                      ]}
                      onPress={() => setZorlukSeviye(z.value)}
                    >
                      <Text style={[styles.miniPillText, zorlukSeviye === z.value && { color: '#fff' }]}>
                        {z.short}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: seriMod ? '#f59e0b' : '#2563eb', marginTop: 12 }]}
              onPress={seriMod ? handleSeriAdd : handleSingleCrop}
            >
              <Text style={styles.actionBtnText}>
                {seriMod ? 'Seri Soru Ekle (Alt+Q)' : 'Kırp ve Forma Aktar (Alt+Q)'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: '#64748b', marginTop: 6 }]}
              onPress={() => cropperRef.current?.clear()}
            >
              <Text style={styles.actionBtnText}>Seçimi Sıfırla (Alt+S)</Text>
            </TouchableOpacity>

            <Text style={styles.shortcutHint}>
              Kısayollar:{'\n'}
              • Alt+Q: Soru Ekle{'\n'}
              • Alt+R: Son Seçimi Tekrarla{'\n'}
              • Alt+S: Kırpma Sıfırla{'\n'}
              • Alt+A-E: Şık | Alt+1-5: Zorluk{'\n'}
              • PgUp / PgDn: Sayfa Geçişi
            </Text>
          </ScrollView>

          {/* ORTA / GENİŞ PDF ALANI */}
          <div
            ref={viewerRef}
            style={{
              flex: 1,
              height: '100%',
              overflow: 'auto',
              backgroundColor: '#cbd5e1',
              padding: 16,
              boxSizing: 'border-box',
            }}
          >
            {loading && <ActivityIndicator size="large" color="#2563eb" style={{ marginVertical: 20 }} />}
            {!pdfDoc && (
              <View style={styles.emptyPdf}>
                <Ionicons name="document-text-outline" size={56} color="#64748b" />
                <Text style={styles.emptyPdfText}>
                  Sol panelden bir PDF dosyası seçin, ardından Cropper ile soruları çerçeveleyip ekleyin.
                </Text>
              </View>
            )}
            {pageImageUrl && (
              <div
                style={{
                  width: `${displayWidthPx}px`,
                  margin: '0 auto',
                  background: '#fff',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
                }}
              >
                <img
                  ref={imgRef}
                  src={pageImageUrl}
                  alt="PDF Sayfası"
                  style={{ width: '100%', display: 'block' }}
                />
              </div>
            )}
          </div>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: '#1e3a8a',
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  workspaceRow: { flex: 1, flexDirection: 'row', minHeight: 0 },
  leftSidebar: {
    width: 280,
    maxWidth: 280,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: '#fff',
    borderRightWidth: 1,
    borderRightColor: '#cbd5e1',
  },
  pickBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pickBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  modeBtn: {
    backgroundColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  modeBtnActive: { backgroundColor: '#f59e0b' },
  modeBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 },
  navBtn: { padding: 7, backgroundColor: '#eff6ff', borderRadius: 8 },
  pageInfo: { fontWeight: '700', color: '#0f172a', fontSize: 13 },
  fitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    backgroundColor: '#eff6ff',
  },
  fitBtnActive: {
    backgroundColor: '#2563eb',
    borderColor: '#1d4ed8',
  },
  fitBtnText: { fontSize: 11, fontWeight: '700', color: '#1e3a8a' },
  fitBtnTextActive: { color: '#fff' },
  emptyPdf: { padding: 60, alignItems: 'center' },
  emptyPdfText: { color: '#334155', marginTop: 12, fontSize: 14, textAlign: 'center', maxWidth: 360 },
  panelLabel: { fontSize: 11, fontWeight: '700', color: '#334155', marginBottom: 4, marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, marginBottom: 6 },
  pillRow: { flexDirection: 'row', gap: 5 },
  miniPill: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 7, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  miniPillGreen: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  miniPillText: { fontWeight: '700', fontSize: 12, color: '#334155' },
  miniChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', marginRight: 6 },
  miniChipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  miniChipText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  shortcutHint: { fontSize: 11, color: '#64748b', marginTop: 10, lineHeight: 16 },
  actionBtn: { paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
