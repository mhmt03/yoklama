import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { ImageCropperModal } from './ImageCropperModal';
import {
  Ders,
  DogruSik,
  Kazanim,
  Konu,
  Soru,
  ZORLUK_LISTESI,
  ZorlukSeviye,
} from '../types/models';
import { getAppSettings } from '../services/settingsService';

interface Props {
  visible: boolean;
  initialSoru: Soru | null;
  prefilledImage?: string | null;
  prefilledMeta?: { dersId: number; konuId: number; kazanimId: number; kaynak: string; zorlukSeviye: ZorlukSeviye } | null;
  dersler: Ders[];
  konular: Konu[];
  kazanimlar: Kazanim[];
  onClose: () => void;
  onSave: (soru: Omit<Soru, 'id' | 'sira' | 'tarihOlusturma'>, editId?: number) => Promise<void> | void;
  onAddDers: (adi: string) => Promise<Ders>;
  onAddKonu: (dersId: number, adi: string) => Promise<Konu>;
  onAddKazanim: (konuId: number, adi: string) => Promise<Kazanim>;
  totalBankQuestions?: number;
  editPositionText?: string;
  canPrev?: boolean;
  canNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
}

const HARFLER: DogruSik[] = ['A', 'B', 'C', 'D', 'E'];
const LARGE_IMAGE_BYTES = 500 * 1024; // 500 KB üzeri büyük görsel uyarısı

function estimateImageBytes(uri: string | null): number {
  if (!uri) return 0;
  const idx = uri.indexOf(';base64,');
  if (idx >= 0) {
    const b64 = uri.slice(idx + 8);
    return Math.round((b64.length * 3) / 4);
  }
  return 0;
}

function formatByteSize(bytes: number): string {
  if (bytes <= 0) return 'Bilinmiyor';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function resizeImageDataOrUri(uri: string, maxWidth: number, quality: number): Promise<string> {
  if (Platform.OS !== 'web') {
    const manip = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: maxWidth } }],
      { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    if (manip.base64) {
      return `data:image/jpeg;base64,${manip.base64}`;
    }
    return manip.uri || uri;
  }

  if (typeof document === 'undefined') return uri;
  return new Promise<string>((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(uri);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(uri);
    img.src = uri;
  });
}

export function QuestionEditorModal({
  visible,
  initialSoru,
  prefilledImage,
  prefilledMeta,
  dersler,
  konular,
  kazanimlar,
  onClose,
  onSave,
  onAddDers,
  onAddKonu,
  onAddKazanim,
  totalBankQuestions,
  editPositionText,
  canPrev,
  canNext,
  onPrev,
  onNext,
}: Props) {
  const [soruMetni, setSoruMetni] = useState('');
  const [soruResmi, setSoruResmi] = useState<string | null>(null);
  const [soruMetniAyriMi, setSoruMetniAyriMi] = useState(true);
  const [sikkarAyriMi, setSikkarAyriMi] = useState(true);
  const [dogruSik, setDogruSik] = useState<DogruSik>('A');
  const [siklar, setSiklar] = useState({ A: '', B: '', C: '', D: '', E: '' });
  const [zorlukSeviye, setZorlukSeviye] = useState<ZorlukSeviye>('orta');
  const [dersId, setDersId] = useState<number>(1);
  const [konuId, setKonuId] = useState<number>(1);
  const [kazanimId, setKazanimId] = useState<number>(1);
  const [kaynak, setKaynak] = useState('');
  const [etiket, setEtiket] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [cozumLinki, setCozumLinki] = useState('');
  const [yeniEkleTip, setYeniEkleTip] = useState<'ders' | 'konu' | 'kazanim' | null>(null);
  const [yeniEkleAd, setYeniEkleAd] = useState('');
  const [cropperVisible, setCropperVisible] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resizingImage, setResizingImage] = useState(false);
  const [defaultResWidth, setDefaultResWidth] = useState<0 | 1200 | 900 | 600>(1200);

  const imageBytes = estimateImageBytes(soruResmi);
  const isLargeImage = imageBytes > LARGE_IMAGE_BYTES;

  const handleReduceResolution = async (targetUri: string | null, maxWidth: number, quality: number) => {
    if (!targetUri || resizingImage) return;
    setResizingImage(true);
    try {
      const resized = await resizeImageDataOrUri(targetUri, maxWidth, quality);
      setSoruResmi(resized);
    } catch (err: any) {
      Alert.alert('Çözünürlük Hatası', err?.message || 'Görsel küçültülemedi.');
    } finally {
      setResizingImage(false);
    }
  };

  const applyImageWithSizeCheck = (uri: string) => {
    setSoruResmi(uri);
    const bytes = estimateImageBytes(uri);
    if (bytes > LARGE_IMAGE_BYTES) {
      Alert.alert(
        'Büyük Görsel Uyarısı',
        `Seçilen görselin boyutu yüksek (${formatByteSize(bytes)}). İsterseniz önizleme altından çözünürlüğü düşürebilirsiniz.`,
        [
          { text: 'Olduğu Gibi Bırak', style: 'cancel' },
          {
            text: 'Orta (900px) Yap',
            onPress: () => handleReduceResolution(uri, 900, 0.72),
          },
          {
            text: 'Düşük (600px) Yap',
            onPress: () => handleReduceResolution(uri, 600, 0.6),
          },
        ]
      );
    }
  };

  useEffect(() => {
    if (!visible) return;
    if (initialSoru) {
      setSoruMetni(initialSoru.soruMetni || '');
      setSoruResmi(initialSoru.soruResmi || null);
      setSoruMetniAyriMi(initialSoru.soruMetniAyriMi);
      setSikkarAyriMi(initialSoru.sikkarAyriMi);
      setDogruSik(initialSoru.dogruSik || 'A');
      setSiklar({ ...initialSoru.siklar });
      setZorlukSeviye(initialSoru.zorlukSeviye || 'orta');
      setDersId(initialSoru.dersId || dersler[0]?.id || 1);
      setKonuId(initialSoru.konuId || konular[0]?.id || 1);
      setKazanimId(initialSoru.kazanimId || kazanimlar[0]?.id || 1);
      setKaynak(initialSoru.kaynak || '');
      setEtiket(initialSoru.etiket || '');
      setAciklama(initialSoru.aciklama || '');
      setCozumLinki(initialSoru.cozumLinki || '');
    } else {
      setSoruMetni('');
      setSoruResmi(prefilledImage || null);
      getAppSettings().then((s) => {
        setSoruMetniAyriMi(s.defaultSoruMetniAyriMi);
        setSikkarAyriMi(s.defaultSikkarAyriMi);
      });
      setDogruSik('A');
      setSiklar({ A: '', B: '', C: '', D: '', E: '' });
      setZorlukSeviye(prefilledMeta?.zorlukSeviye || 'orta');
      setDersId(prefilledMeta?.dersId || dersler[0]?.id || 1);
      setKonuId(prefilledMeta?.konuId || konular[0]?.id || 1);
      setKazanimId(prefilledMeta?.kazanimId || kazanimlar[0]?.id || 1);
      setKaynak(prefilledMeta?.kaynak || '');
      setEtiket('');
      setAciklama('');
      setCozumLinki('');
    }
    setYeniEkleTip(null);
    setYeniEkleAd('');
    setSavedNotice(null);
  }, [visible, initialSoru, prefilledImage, prefilledMeta]);

  // Web'de Ctrl+V (Yapıştır) ve Alt+A-E / Alt+1-5 kısayolları
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = async () => {
              if (typeof reader.result === 'string') {
                const compressed =
                  defaultResWidth > 0
                    ? await resizeImageDataOrUri(
                        reader.result,
                        defaultResWidth,
                        defaultResWidth <= 600 ? 0.65 : defaultResWidth <= 900 ? 0.74 : 0.82
                      )
                    : reader.result;
                applyImageWithSizeCheck(compressed);
              }
            };
            reader.readAsDataURL(file);
            e.preventDefault();
            break;
          }
        }
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = (e.key || '').toLowerCase();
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
      if (k === 's' || e.code === 'KeyS') {
        e.preventDefault();
        setSoruResmi(null);
        return;
      }
      if (k === 'q' || e.code === 'KeyQ') {
        e.preventDefault();
        handleSubmitRef.current?.();
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKey);
    };
  }, [visible]);

  const pasteFromClipboardBtn = async () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') setSoruResmi(reader.result);
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
        Alert.alert('Pano Boş', 'Panoda görsel bulunamadı. Ekran görüntüsü alıp Ctrl+V ile de yapıştırabilirsiniz.');
      } catch {
        Alert.alert('Bilgi', 'Lütfen ekran görüntüsünü kopyalayıp klavyeden Ctrl+V ile yapıştırın.');
      }
    } else {
      Alert.alert('Bilgi', 'Görseli kopyaladıktan sonra Ctrl+V ile yapıştırabilir veya Galeri/Kamera kullanabilirsiniz.');
    }
  };

  const filteredKonular = konular.filter((k) => k.dersId === dersId);
  const filteredKazanimlar = kazanimlar.filter((kz) => kz.konuId === konuId);

  const pickImage = async (useCamera: boolean) => {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('İzin Gerekli', 'Kamera izni verilmedi.');
          return;
        }
      }
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({
          allowsEditing: true,
          quality: 0.85,
          base64: true,
        })
        : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          quality: 0.85,
          base64: true,
        });

      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];

      if (Platform.OS !== 'web' && asset.uri) {
        if (defaultResWidth > 0) {
          const compressed = await resizeImageDataOrUri(
            asset.uri,
            Math.min(asset.width || defaultResWidth, defaultResWidth),
            defaultResWidth <= 600 ? 0.65 : defaultResWidth <= 900 ? 0.74 : 0.85
          );
          applyImageWithSizeCheck(compressed);
        } else {
          applyImageWithSizeCheck(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
        }
        return;
      }

      const rawDataUrl = asset.base64
        ? `data:image/jpeg;base64,${asset.base64}`
        : asset.uri;

      if (Platform.OS === 'web' && rawDataUrl && typeof document !== 'undefined') {
        if (defaultResWidth > 0) {
          const compressed = await resizeImageDataOrUri(
            rawDataUrl,
            defaultResWidth,
            defaultResWidth <= 600 ? 0.65 : defaultResWidth <= 900 ? 0.74 : 0.82
          );
          applyImageWithSizeCheck(compressed);
        } else {
          applyImageWithSizeCheck(rawDataUrl);
        }
        return;
      }

      if (rawDataUrl) {
        applyImageWithSizeCheck(rawDataUrl);
      }
    } catch (err: any) {
      Alert.alert('Görsel Hatası', err?.message || 'Görsel seçilemedi.');
    }
  };

  const handleQuickAdd = async () => {
    const val = yeniEkleAd.trim();
    if (!val || !yeniEkleTip) return;
    if (yeniEkleTip === 'ders') {
      const created = await onAddDers(val);
      setDersId(created.id);
    } else if (yeniEkleTip === 'konu') {
      const created = await onAddKonu(dersId, val);
      setKonuId(created.id);
    } else {
      const created = await onAddKazanim(konuId, val);
      setKazanimId(created.id);
    }
    setYeniEkleTip(null);
    setYeniEkleAd('');
  };

  const handleSubmitRef = React.useRef<(() => void) | null>(null);

  const saveCurrentQuestion = async (): Promise<boolean> => {
    if (saving) return false;
    if (!soruResmi && !soruMetni.trim()) {
      Alert.alert('Eksik Bilgi', 'Lütfen en az soru metni veya soru görseli ekleyin.');
      return false;
    }

    const dersAdi = dersler.find((d) => d.id === dersId)?.dersAdi || 'Genel';
    const konuAdi = konular.find((k) => k.id === konuId)?.konuAdi || 'Genel Konu';
    const kazanimAdi = kazanimlar.find((k) => k.id === kazanimId)?.kazanimAdi || 'Genel Kazanım';

    setSaving(true);
    try {
      await onSave(
        {
          soruMetni: soruMetni.trim(),
          soruResmi,
          soruMetniAyriMi,
          sikkarAyriMi,
          dogruSik,
          siklar,
          zorlukSeviye,
          dersId,
          dersAdi,
          konuId,
          konuAdi,
          kazanimId,
          kazanimAdi,
          kaynak: kaynak.trim(),
          etiket: etiket.trim(),
          aciklama: aciklama.trim(),
          cozumLinki: cozumLinki.trim(),
          tarihDuzenleme: new Date().toISOString(),
        },
        initialSoru?.id
      );
      return true;
    } catch (err: any) {
      Alert.alert('Kayıt Hatası', err?.message || 'Soru kaydedilemedi.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    const ok = await saveCurrentQuestion();
    if (!ok) return;

    if (initialSoru) {
      setSavedNotice('Soru güncellendi! Oklarla diğer sorulara geçebilirsiniz.');
      setTimeout(() => setSavedNotice(null), 3000);
    } else {
      // Yeni soru eklemede modalı açık tut, sonraki soru için görsel/metin alanlarını temizle
      setSoruMetni('');
      setSoruResmi(null);
      setSiklar({ A: '', B: '', C: '', D: '', E: '' });
      setAciklama('');
      setCozumLinki('');
      setSavedNotice('Soru bankaya eklendi! Sıradaki soruyu yapıştırıp/sürükleyip ekleyebilirsiniz.');
      setTimeout(() => setSavedNotice(null), 3500);
    }
  };
  handleSubmitRef.current = handleSubmit;

  const handleRequestClose = () => {
    if (saving) return;
    if (!initialSoru && (soruResmi || soruMetni.trim())) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const shouldSave = window.confirm(
          'Eklenmemiş bir soru var. Bankaya ekleyip kapatmak ister misiniz?\n\nTamam: Soruyu Ekle ve Kapat\nİptal: Kaydetmeden Kapat'
        );
        if (shouldSave) {
          saveCurrentQuestion().then((ok) => {
            if (ok) onClose();
          });
        } else {
          onClose();
        }
        return;
      }
      Alert.alert(
        'Eklenmemiş Soru Var',
        'Çektiğiniz/girdiğiniz soru henüz bankaya eklenmedi. Bankaya ekleyip kapatmak ister misiniz?',
        [
          { text: 'İptal', style: 'cancel' },
          { text: 'Kaydetmeden Kapat', style: 'destructive', onPress: onClose },
          {
            text: 'Ekle ve Kapat',
            onPress: async () => {
              const ok = await saveCurrentQuestion();
              if (ok) onClose();
            },
          },
        ]
      );
      return;
    }
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleRequestClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {initialSoru ? `Soru Düzenle (#${initialSoru.id})${editPositionText ? ` • ${editPositionText}` : ''}` : 'Yeni Soru Ekle'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {initialSoru && (
              <>
                <TouchableOpacity
                  onPress={onPrev}
                  disabled={!canPrev || saving}
                  style={[styles.closeBtn, { opacity: canPrev ? 1 : 0.35, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 8 }]}
                >
                  <Ionicons name="chevron-back" size={20} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={onNext}
                  disabled={!canNext || saving}
                  style={[styles.closeBtn, { opacity: canNext ? 1 : 0.35, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 8 }]}
                >
                  <Ionicons name="chevron-forward" size={20} color="#fff" />
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity onPress={handleRequestClose} disabled={saving} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        <View
          style={{
            backgroundColor: '#eff6ff',
            borderBottomWidth: 1,
            borderBottomColor: '#bfdbfe',
            paddingHorizontal: 14,
            paddingVertical: 8,
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="layers-outline" size={16} color="#1e3a8a" />
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#1e3a8a' }}>
              Bankadaki Toplam Soru: {totalBankQuestions ?? 0}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginRight: 2 }}>
              Varsayılan Çözünürlük:
            </Text>
            {([
              { label: 'Orijinal', val: 0 },
              { label: '1200px', val: 1200 },
              { label: '900px', val: 900 },
              { label: '600px', val: 600 },
            ] as const).map((opt) => {
              const active = defaultResWidth === opt.val;
              return (
                <TouchableOpacity
                  key={opt.label}
                  onPress={() => setDefaultResWidth(opt.val)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: active ? '#1d4ed8' : '#fff',
                    borderWidth: 1,
                    borderColor: active ? '#1d4ed8' : '#cbd5e1',
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#fff' : '#334155' }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 32 }}>
          {/* Görsel Bölümü */}
          <Text style={styles.label}>Soru Görseli (Kamera / Galeri / Sürükle-Bırak / Ctrl+V)</Text>
          {Platform.OS === 'web' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const file = e.dataTransfer?.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  const reader = new FileReader();
                  reader.onload = async () => {
                    if (typeof reader.result === 'string') {
                      const compressed = await resizeImageDataOrUri(reader.result, 1200, 0.82);
                      applyImageWithSizeCheck(compressed);
                    }
                  };
                  reader.readAsDataURL(file);
                }
              }}
              style={{
                border: '2px dashed #94a3b8',
                borderRadius: 10,
                padding: '12px 14px',
                textAlign: 'center',
                backgroundColor: '#f8fafc',
                color: '#475569',
                fontSize: 13,
                marginBottom: 10,
              }}
            >
              Görseli buraya <b>sürükleyip bırakın</b> veya herhangi bir yerde <b>Ctrl+V</b> ile yapıştırın.
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                Kısayollar: Alt+Q (Soruyu Ekle) • Alt+A-E (Doğru Şık) • Alt+1-5 (Zorluk) • Alt+S (Görseli Temizle)
              </div>
            </div>
          )}
          <View style={styles.rowGap}>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => pickImage(true)}>
              <Ionicons name="camera-outline" size={18} color="#2563eb" />
              <Text style={styles.mediaBtnText}>Kamera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => pickImage(false)}>
              <Ionicons name="image-outline" size={18} color="#2563eb" />
              <Text style={styles.mediaBtnText}>Galeri / Dosya</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mediaBtn} onPress={pasteFromClipboardBtn}>
              <Ionicons name="clipboard-outline" size={18} color="#7c3aed" />
              <Text style={[styles.mediaBtnText, { color: '#7c3aed' }]}>Yapıştır (Ctrl+V)</Text>
            </TouchableOpacity>
            {soruResmi && (
              <>
                {Platform.OS === 'web' && (
                  <TouchableOpacity
                    style={[styles.mediaBtn, { borderColor: '#d97706' }]}
                    onPress={() => setCropperVisible(true)}
                  >
                    <Ionicons name="crop-outline" size={18} color="#d97706" />
                    <Text style={[styles.mediaBtnText, { color: '#d97706' }]}>Görseli Kırp</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.mediaBtn, { borderColor: '#dc2626' }]}
                  onPress={() => setSoruResmi(null)}
                >
                  <Ionicons name="trash-outline" size={18} color="#dc2626" />
                  <Text style={[styles.mediaBtnText, { color: '#dc2626' }]}>Kaldır</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
          {soruResmi && (
            <>
              <Image source={{ uri: soruResmi }} style={styles.previewImg} resizeMode="contain" />
              <View style={[styles.imgMetaBox, isLargeImage && styles.imgMetaBoxWarn]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Ionicons
                    name={isLargeImage ? 'warning-outline' : 'information-circle-outline'}
                    size={16}
                    color={isLargeImage ? '#b45309' : '#475569'}
                  />
                  <Text style={[styles.imgMetaText, isLargeImage && { color: '#92400e', fontWeight: '700' }]}>
                    {imageBytes > 0
                      ? isLargeImage
                        ? `Görsel boyutu yüksek (${formatByteSize(imageBytes)}) — çözünürlüğü düşürebilirsiniz`
                        : `Görsel boyutu: ${formatByteSize(imageBytes)}`
                      : 'Görsel yüklendi'}
                  </Text>
                </View>
                <View style={styles.imgResizeRow}>
                  <TouchableOpacity
                    style={[styles.resizeBtn, resizingImage && { opacity: 0.6 }]}
                    disabled={resizingImage}
                    onPress={() => handleReduceResolution(soruResmi, 900, 0.72)}
                  >
                    <Text style={styles.resizeBtnText}>
                      {resizingImage ? 'İşleniyor...' : 'Orta (900px)'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.resizeBtn, resizingImage && { opacity: 0.6 }]}
                    disabled={resizingImage}
                    onPress={() => handleReduceResolution(soruResmi, 600, 0.6)}
                  >
                    <Text style={styles.resizeBtnText}>Düşük (600px)</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          {/* Metin */}
          <View style={styles.switchRow}>
            <Text style={styles.label}>Soru Metni Ayrı mı?</Text>
            <Switch value={soruMetniAyriMi} onValueChange={setSoruMetniAyriMi} />
          </View>
          {soruMetniAyriMi && (
            <TextInput
              style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              multiline
              placeholder="Soru metnini buraya yazın..."
              value={soruMetni}
              onChangeText={setSoruMetni}
            />
          )}

          {/* Doğru Cevap */}
          <Text style={styles.label}>Doğru Cevap Şıkkı</Text>
          <View style={styles.pillRow}>
            {HARFLER.map((h) => (
              <TouchableOpacity
                key={h}
                style={[styles.choicePill, dogruSik === h && styles.choicePillActive]}
                onPress={() => setDogruSik(h)}
              >
                <Text style={[styles.choicePillText, dogruSik === h && styles.choicePillTextActive]}>
                  {h}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Şıklar */}
          <View style={styles.switchRow}>
            <Text style={styles.label}>Şıklar Ayrı Metin mi?</Text>
            <Switch value={sikkarAyriMi} onValueChange={setSikkarAyriMi} />
          </View>
          {sikkarAyriMi &&
            HARFLER.map((h) => (
              <View key={h} style={styles.choiceInputRow}>
                <Text style={styles.choiceBadge}>{h})</Text>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder={`${h} şıkkı`}
                  value={siklar[h]}
                  onChangeText={(val) => setSiklar((prev) => ({ ...prev, [h]: val }))}
                />
              </View>
            ))}

          {/* Zorluk Seviyesi */}
          <Text style={[styles.label, { marginTop: 12 }]}>Zorluk Seviyesi (1–5)</Text>
          <View style={styles.pillRow}>
            {ZORLUK_LISTESI.map((z) => {
              const active = zorlukSeviye === z.value;
              return (
                <TouchableOpacity
                  key={z.value}
                  style={[
                    styles.diffPill,
                    active && { backgroundColor: z.color, borderColor: z.color },
                  ]}
                  onPress={() => setZorlukSeviye(z.value)}
                >
                  <Text style={[styles.diffPillText, active && { color: '#fff' }]}>
                    {z.short}. {z.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Ders / Konu / Kazanım */}
          <View style={styles.metaHeader}>
            <Text style={styles.label}>Ders</Text>
            <TouchableOpacity onPress={() => setYeniEkleTip('ders')}>
              <Text style={styles.addLink}>+ Yeni Ders</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            {dersler.map((d) => (
              <TouchableOpacity
                key={d.id}
                style={[styles.chip, dersId === d.id && styles.chipActive]}
                onPress={() => {
                  setDersId(d.id);
                  const firstKonu = konular.find((k) => k.dersId === d.id);
                  if (firstKonu) setKonuId(firstKonu.id);
                }}
              >
                <Text style={[styles.chipText, dersId === d.id && styles.chipTextActive]}>
                  {d.dersAdi}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.metaHeader}>
            <Text style={styles.label}>Konu</Text>
            <TouchableOpacity onPress={() => setYeniEkleTip('konu')}>
              <Text style={styles.addLink}>+ Yeni Konu</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            {(filteredKonular.length ? filteredKonular : konular).map((k) => (
              <TouchableOpacity
                key={k.id}
                style={[styles.chip, konuId === k.id && styles.chipActive]}
                onPress={() => {
                  setKonuId(k.id);
                  const firstKaz = kazanimlar.find((kz) => kz.konuId === k.id);
                  if (firstKaz) setKazanimId(firstKaz.id);
                }}
              >
                <Text style={[styles.chipText, konuId === k.id && styles.chipTextActive]}>
                  {k.konuAdi}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.metaHeader}>
            <Text style={styles.label}>Kazanım</Text>
            <TouchableOpacity onPress={() => setYeniEkleTip('kazanim')}>
              <Text style={styles.addLink}>+ Yeni Kazanım</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {(filteredKazanimlar.length ? filteredKazanimlar : kazanimlar).map((kz) => (
              <TouchableOpacity
                key={kz.id}
                style={[styles.chip, kazanimId === kz.id && styles.chipActive]}
                onPress={() => setKazanimId(kz.id)}
              >
                <Text style={[styles.chipText, kazanimId === kz.id && styles.chipTextActive]}>
                  {kz.kazanimAdi}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {yeniEkleTip && (
            <View style={styles.quickAddBox}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder={`Yeni ${yeniEkleTip} adı...`}
                value={yeniEkleAd}
                onChangeText={setYeniEkleAd}
              />
              <TouchableOpacity style={styles.quickAddBtn} onPress={handleQuickAdd}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Ekle</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Kaynak, Etiket, Açıklama, Çözüm Linki */}
          <Text style={styles.label}>Kaynak</Text>
          <TextInput
            style={styles.input}
            placeholder="Örn: 2024 LGS, MEB, Özgün..."
            value={kaynak}
            onChangeText={setKaynak}
          />

          <Text style={styles.label}>Etiketler (virgülle ayırın)</Text>
          <TextInput
            style={styles.input}
            placeholder="Örn: yeni nesil, vektörler"
            value={etiket}
            onChangeText={setEtiket}
          />

          <Text style={styles.label}>Açıklama / Not</Text>
          <TextInput
            style={styles.input}
            placeholder="Soru hakkında kısa not..."
            value={aciklama}
            onChangeText={setAciklama}
          />

          <Text style={styles.label}>Çözüm Linki</Text>
          <TextInput
            style={styles.input}
            placeholder="https://..."
            value={cozumLinki}
            onChangeText={setCozumLinki}
          />
        </ScrollView>

        {savedNotice && (
          <View style={styles.noticeBar}>
            <Ionicons name="checkmark-circle" size={18} color="#166534" />
            <Text style={styles.noticeText}>{savedNotice}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <TouchableOpacity style={[styles.cancelBtn, saving && { opacity: 0.6 }]} onPress={handleRequestClose} disabled={saving}>
            <Text style={styles.cancelText}>{initialSoru ? 'İptal' : 'Kapat'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={handleSubmit} disabled={saving}>
            {saving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
            )}
            <Text style={styles.saveText}>
              {saving ? 'Kaydediliyor...' : initialSoru ? 'Güncelle' : 'Soruyu Ekle (Alt+Q)'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ImageCropperModal
        visible={cropperVisible}
        imageUri={soruResmi}
        onClose={() => setCropperVisible(false)}
        onCropped={(cropped) => setSoruResmi(cropped)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: '#1e3a8a',
    paddingTop: Platform.OS === 'ios' ? 50 : 18,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  closeBtn: { padding: 4 },
  body: { flex: 1, padding: 16 },
  label: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 6, marginTop: 6 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  mediaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#2563eb',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  mediaBtnText: { color: '#2563eb', fontWeight: '600', fontSize: 13 },
  previewImg: {
    width: '100%',
    height: 180,
    backgroundColor: '#e2e8f0',
    borderRadius: 10,
    marginBottom: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 6,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  choicePill: {
    width: 44,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillActive: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  choicePillText: { fontWeight: '700', color: '#334155', fontSize: 15 },
  choicePillTextActive: { color: '#fff' },
  choiceInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  choiceBadge: { width: 24, fontWeight: '700', color: '#334155' },
  diffPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
  },
  diffPillText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  metaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  addLink: { color: '#2563eb', fontWeight: '700', fontSize: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { fontSize: 12, color: '#334155', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  quickAddBox: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 10 },
  quickAddBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
  },
  cancelText: { fontWeight: '700', color: '#475569' },
  saveBtn: {
    flex: 2,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontWeight: '700', color: '#fff', fontSize: 15 },
  noticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#dcfce7',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#bbf7d0',
  },
  noticeText: { color: '#166534', fontWeight: '700', fontSize: 13, flex: 1 },
  imgMetaBox: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  imgMetaBoxWarn: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
  },
  imgMetaText: { fontSize: 12, color: '#334155', flexShrink: 1 },
  imgResizeRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  resizeBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d97706',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  resizeBtnText: { fontSize: 12, fontWeight: '700', color: '#b45309' },
});

