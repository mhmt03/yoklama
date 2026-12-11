import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as XLSX from 'xlsx';
import { ExportModal } from '../components/ExportModal';
import { confirmAction } from '../utils/confirm';
import { PdfQuestionModal } from '../components/PdfQuestionModal';
import { QuestionEditorModal } from '../components/QuestionEditorModal';
import { fetchUserCurriculum, getSavedUser } from '../services/apiService';
import {
  createLocalBank,
  exportBankAsMg,
  exportQuestionsAsMg,
  getCartQuestions,
  loadLocalBank,
  saveCartQuestions,
  saveLocalBank,
} from '../services/localDbService';
import { BankaDetay, SepetSoru, Soru, ZORLUK_LISTESI } from '../types/models';

interface Props {
  bankId: string;
  onBack: () => void;
  onCartUpdated: (count: number) => void;
}

const cleanSoruMetni = (t?: string | null) =>
  (t || '').replace(/^\s*\/?>\s*|\s*\/?>\s*$/g, '').trim();

export function BankDetailScreen({ bankId, onBack, onCartUpdated }: Props) {
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [bank, setBank] = useState<BankaDetay | null>(null);
  const bankRef = useRef<BankaDetay | null>(null);
  bankRef.current = bank;
  const [arama, setArama] = useState('');
  const [filtreZorluk, setFiltreZorluk] = useState<string>('');
  const [filtreKaynak, setFiltreKaynak] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingSoru, setEditingSoru] = useState<Soru | null>(null);
  const [pdfModalVisible, setPdfModalVisible] = useState(false);
  const [prefilledImage, setPrefilledImage] = useState<string | null>(null);
  const [prefilledMeta, setPrefilledMeta] = useState<any>(null);
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [gridCols, setGridCols] = useState<1 | 2 | 3 | 4>(Platform.OS === 'web' ? 2 : 1);
  const [cardImgHeight, setCardImgHeight] = useState<number>(Platform.OS === 'web' ? 220 : 180);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [bankDownloadModal, setBankDownloadModal] = useState(false);
  const [downloadBankName, setDownloadBankName] = useState('');
  const [downloadScope, setDownloadScope] = useState<'all' | 'selected'>('all');
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    const data = await loadLocalBank(bankId);
    if (!data) {
      setBank(null);
      return;
    }
    try {
      const user = await getSavedUser();
      if (user?.id) {
        const cur = await fetchUserCurriculum(user.id);
        if (cur.dersler.length > 0) {
          const mergeById = <T extends { id: number }>(primary: T[], fallback: T[]): T[] => {
            const seen = new Set(primary.map((x) => x.id));
            return [...primary, ...fallback.filter((x) => !seen.has(x.id))];
          };
          const origDersler = data.dersler || [];
          const origKonular = data.konular || [];
          const origKazanimlar = data.kazanimlar || [];
          const usedDersIds = new Set(data.sorular.map((s) => s.dersId));
          const usedKonuIds = new Set(data.sorular.map((s) => s.konuId));
          const usedKazIds = new Set(data.sorular.map((s) => s.kazanimId));
          data.dersler = mergeById(cur.dersler, origDersler.filter((d) => usedDersIds.has(d.id)));
          data.konular = mergeById(cur.konular, origKonular.filter((k) => usedKonuIds.has(k.id)));
          data.kazanimlar = mergeById(cur.kazanimlar, origKazanimlar.filter((kz) => usedKazIds.has(kz.id)));
        }
      }
    } catch {
      // Çevrimdışıysa bankanın mevcut ders/konu/kazanım listesi korunur
    }
    setBank(data);
  }, [bankId]);

  useEffect(() => {
    load();
  }, [load]);

  const kaynaklar = useMemo(() => {
    if (!bank) return [];
    return Array.from(new Set(bank.sorular.map((s) => (s.kaynak || '').trim()).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'tr')
    );
  }, [bank]);

  const filteredSorular = useMemo(() => {
    if (!bank) return [];
    const q = arama.trim().toLowerCase();
    return bank.sorular.filter((s) => {
      if (filtreZorluk && s.zorlukSeviye !== filtreZorluk) return false;
      if (filtreKaynak && (s.kaynak || '').trim() !== filtreKaynak) return false;
      if (q) {
        const hay = [
          s.soruMetni,
          s.kaynak,
          s.etiket,
          s.aciklama,
          s.dersAdi,
          s.konuAdi,
          s.kazanimAdi,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bank, arama, filtreZorluk, filtreKaynak]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllVisible = () => {
    setSelectedIds(filteredSorular.map((s) => s.id));
  };

  const clearSelection = () => setSelectedIds([]);

  const handleSendToCart = async () => {
    if (!bank || selectedIds.length === 0) {
      Alert.alert('Seçim Yok', 'Sepete göndermek için en az bir soru seçin.');
      return;
    }
    const currentCart = await getCartQuestions();
    const toAdd = bank.sorular.filter((s) => selectedIds.includes(s.id));
    let added = 0;

    for (const s of toAdd) {
      const exists = currentCart.some(
        (c) => c.id === s.id && c.bankaAdi === bank.bankaAdi && c.soruMetni === s.soruMetni
      );
      if (!exists) {
        const item: SepetSoru = {
          ...s,
          sepetId: `sepet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          bankaAdi: bank.bankaAdi,
        };
        currentCart.push(item);
        added++;
      }
    }

    await saveCartQuestions(currentCart);
    onCartUpdated(currentCart.length);
    setSelectedIds([]);
    Alert.alert('Sepet Güncellendi', `${added} soru sepete eklendi. (Sepet toplamı: ${currentCart.length})`);
  };

  const handleDeleteSelected = () => {
    if (!bank || selectedIds.length === 0) return;
    confirmAction('Soruları Sil', `Seçili ${selectedIds.length} soru silinsin mi?`, async () => {
      const updated: BankaDetay = {
        ...bank,
        sorular: bank.sorular.filter((s) => !selectedIds.includes(s.id)),
      };
      await saveLocalBank(updated);
      setBank(updated);
      setSelectedIds([]);
    });
  };

  const handleSaveQuestion = async (
    payload: Omit<Soru, 'id' | 'sira' | 'tarihOlusturma'>,
    editId?: number
  ) => {
    const currentBank = bankRef.current;
    if (!currentBank) return;
    let nextSorular: Soru[];
    if (editId) {
      nextSorular = currentBank.sorular.map((s) => (s.id === editId ? { ...s, ...payload } : s));
    } else {
      const maxId = currentBank.sorular.reduce((m, s) => Math.max(m, s.id), 0);
      const newSoru: Soru = {
        ...payload,
        id: maxId + 1,
        sira: currentBank.sorular.length + 1,
        tarihOlusturma: new Date().toISOString(),
      };
      nextSorular = [...currentBank.sorular, newSoru];
    }
    const updated = { ...currentBank, sorular: nextSorular };
    bankRef.current = updated;
    setBank(updated);
    await saveLocalBank(updated);
  };

  const handleBatchImages = async () => {
    if (!bank) return;
    if (Platform.OS === 'web' && folderInputRef.current) {
      folderInputRef.current.click();
      return;
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.85,
        base64: true,
      });
      if (res.canceled || !res.assets?.length) return;
      let maxId = bank.sorular.reduce((m, s) => Math.max(m, s.id), 0);
      const added: Soru[] = res.assets.map((asset, i) => {
        maxId += 1;
        const imgUri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
        return {
          id: maxId,
          sira: bank.sorular.length + i + 1,
          soruMetni: '',
          soruResmi: imgUri,
          soruMetniAyriMi: false,
          sikkarAyriMi: false,
          dogruSik: 'A',
          siklar: { A: '', B: '', C: '', D: '', E: '' },
          zorlukSeviye: 'orta',
          dersId: bank.dersler[0]?.id || 1,
          dersAdi: bank.dersler[0]?.dersAdi || 'Genel',
          konuId: bank.konular[0]?.id || 1,
          konuAdi: bank.konular[0]?.konuAdi || 'Genel Konu',
          kazanimId: bank.kazanimlar[0]?.id || 1,
          kazanimAdi: bank.kazanimlar[0]?.kazanimAdi || 'Genel Kazanım',
          kaynak: '',
          etiket: '',
          aciklama: '',
          cozumLinki: '',
          tarihOlusturma: new Date().toISOString(),
        };
      });
      const updated = { ...bank, sorular: [...bank.sorular, ...added] };
      await saveLocalBank(updated);
      setBank(updated);
      Alert.alert('Toplu Ekleme', `${added.length} soru görseli bankaya eklendi.`);
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Görseller eklenemedi.');
    }
  };

  const moveQuestion = async (id: number, dir: -1 | 1) => {
    if (!bank) return;
    const idx = bank.sorular.findIndex((s) => s.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= bank.sorular.length) return;
    const next = [...bank.sorular];
    [next[idx], next[target]] = [next[target], next[idx]];
    const updated = { ...bank, sorular: next };
    await saveLocalBank(updated);
    setBank(updated);
  };

  const handleCreateNewBankFromSelected = async () => {
    if (!bank || selectedIds.length === 0) {
      Alert.alert('Seçim Yok', 'Yeni banka oluşturmak için en az bir soru seçin.');
      return;
    }
    const secilenler = bank.sorular.filter((s) => selectedIds.includes(s.id));
    const newName = `${bank.bankaAdi} (Seçilenler)`;
    const summary = await createLocalBank(newName, `${secilenler.length} sorudan oluşturuldu`);
    const created = await loadLocalBank(summary.id);
    if (created) {
      created.dersler = bank.dersler;
      created.konular = bank.konular;
      created.kazanimlar = bank.kazanimlar;
      created.sorular = secilenler.map((s, idx) => ({ ...s, id: idx + 1, sira: idx + 1 }));
      await saveLocalBank(created);
    }
    setSelectedIds([]);
    Alert.alert('Yeni Banka Oluşturuldu', `"${newName}" (${secilenler.length} soru) Bankalarım listesine eklendi.`);
  };

  const handleFolderFilesSelected = async (e: any) => {
    if (!bank) return;
    const files: File[] = Array.from(e.target?.files || []).filter((f: any) =>
      f.type?.startsWith('image/')
    ) as File[];
    if (files.length === 0) return;

    files.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
    let maxId = bank.sorular.reduce((m, s) => Math.max(m, s.id), 0);
    const added: Soru[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(f);
      });
      if (!dataUrl) continue;
      maxId += 1;
      added.push({
        id: maxId,
        sira: bank.sorular.length + added.length + 1,
        soruMetni: '',
        soruResmi: dataUrl,
        soruMetniAyriMi: false,
        sikkarAyriMi: false,
        dogruSik: 'A',
        siklar: { A: '', B: '', C: '', D: '', E: '' },
        zorlukSeviye: 'orta',
        dersId: bank.dersler[0]?.id || 1,
        dersAdi: bank.dersler[0]?.dersAdi || 'Genel',
        konuId: bank.konular[0]?.id || 1,
        konuAdi: bank.konular[0]?.konuAdi || 'Genel Konu',
        kazanimId: bank.kazanimlar[0]?.id || 1,
        kazanimAdi: bank.kazanimlar[0]?.kazanimAdi || 'Genel Kazanım',
        kaynak: '',
        etiket: '',
        aciklama: '',
        cozumLinki: '',
        tarihOlusturma: new Date().toISOString(),
      });
    }

    const updated = { ...bank, sorular: [...bank.sorular, ...added] };
    await saveLocalBank(updated);
    setBank(updated);
    if (e.target) e.target.value = '';
    Alert.alert('Klasörden Eklendi', `${added.length} soru görseli bankaya eklendi.`);
  };

  const handleDownloadExcelTemplate = () => {
    if (!bank) return;
    const rows = bank.sorular.map((s, idx) => ({
      SoruNo: idx + 1,
      DogruCevap: s.dogruSik || 'A',
      Zorluk: s.zorlukSeviye || 'orta',
      Kaynak: s.kaynak || '',
      Ders: s.dersAdi || '',
      Konu: s.konuAdi || '',
      Kazanim: s.kazanimAdi || '',
    }));
    if (rows.length === 0) {
      rows.push({
        SoruNo: 1,
        DogruCevap: 'A',
        Zorluk: 'orta',
        Kaynak: 'Örnek Kaynak',
        Ders: 'Matematik',
        Konu: 'Sayılar',
        Kazanim: '',
      });
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sorular');

    if (Platform.OS === 'web') {
      XLSX.writeFile(wb, `${bank.bankaAdi.replace(/[^a-zA-Z0-9_-]/g, '_')}_Sablon.xlsx`);
    } else {
      Alert.alert('Bilgi', 'Excel şablonu indirme Web tarayıcıda doğrudan indirilir.');
    }
  };

  const handleImportExcelTemplate = async () => {
    if (!bank) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      let wb: XLSX.WorkBook;
      if (Platform.OS === 'web' && asset.file) {
        const buf = await asset.file.arrayBuffer();
        wb = XLSX.read(buf, { type: 'array' });
      } else {
        const resp = await fetch(asset.uri);
        const buf = await resp.arrayBuffer();
        wb = XLSX.read(buf, { type: 'array' });
      }

      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<any>(sheet);
      let updatedCount = 0;

      const nextSorular = bank.sorular.map((s, idx) => {
        const row = rows.find((r) => Number(r.SoruNo) === idx + 1);
        if (!row) return s;
        updatedCount++;
        const ans = String(row.DogruCevap || s.dogruSik).trim().toUpperCase();
        const validAns = (['A', 'B', 'C', 'D', 'E'].includes(ans) ? ans : s.dogruSik) as any;
        const zRaw = String(row.Zorluk || s.zorlukSeviye).trim();
        const validZ = (['cokKolay', 'kolay', 'orta', 'zor', 'cokZor'].includes(zRaw) ? zRaw : s.zorlukSeviye) as any;
        return {
          ...s,
          dogruSik: validAns,
          zorlukSeviye: validZ,
          kaynak: row.Kaynak !== undefined ? String(row.Kaynak).trim() : s.kaynak,
          dersAdi: row.Ders ? String(row.Ders).trim() : s.dersAdi,
          konuAdi: row.Konu ? String(row.Konu).trim() : s.konuAdi,
          kazanimAdi: row.Kazanim !== undefined ? String(row.Kazanim).trim() : s.kazanimAdi,
        };
      });

      const updated = { ...bank, sorular: nextSorular };
      await saveLocalBank(updated);
      setBank(updated);
      Alert.alert('Excel Güncellemesi', `${updatedCount} sorunun anahtar / meta bilgileri güncellendi.`);
    } catch (err: any) {
      Alert.alert('Excel Hatası', err?.message || 'Excel dosyası okunamadı.');
    }
  };

  if (!bank) {
    return (
      <View style={styles.centerBox}>
        <Text>Soru bankası yükleniyor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Üst Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#1e3a8a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.bankTitle} numberOfLines={1}>
            {bank.bankaAdi}
          </Text>
          <Text style={styles.bankSub}>{bank.sorular.length} soru</Text>
        </View>
        <TouchableOpacity
          style={styles.shareIconBtn}
          onPress={() => setAllCollapsed((v) => !v)}
        >
          <Ionicons name={allCollapsed ? 'expand-outline' : 'contract-outline'} size={18} color="#475569" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shareIconBtn}
          onPress={() => {
            setDownloadBankName(bank.bankaAdi);
            setDownloadScope(selectedIds.length > 0 ? 'selected' : 'all');
            setBankDownloadModal(true);
          }}
        >
          <Ionicons name="download-outline" size={18} color="#1e3a8a" />
        </TouchableOpacity>
      </View>

      {/* Hızlı Ekleme Çubuğu */}
      {Platform.OS === 'web' && (
        <input
          ref={(el) => {
            folderInputRef.current = el;
            if (el) {
              el.setAttribute('webkitdirectory', '');
              el.setAttribute('directory', '');
            }
          }}
          type="file"
          multiple
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFolderFilesSelected}
        />
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickActionStrip} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: '#16a34a' }]}
          onPress={() => {
            setEditingSoru(null);
            setPrefilledImage(null);
            setPrefilledMeta(null);
            setEditorVisible(true);
          }}
        >
          <Ionicons name="add-circle-outline" size={16} color="#fff" />
          <Text style={styles.quickBtnText}>Soru Ekle (Yapıştır/Sürükle)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: '#dc2626' }]}
          onPress={() => setPdfModalVisible(true)}
        >
          <Ionicons name="document-text-outline" size={16} color="#fff" />
          <Text style={styles.quickBtnText}>PDF'ten Ekle (Tekli / Seri)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: '#7c3aed' }]}
          onPress={handleBatchImages}
        >
          <Ionicons name="folder-open-outline" size={16} color="#fff" />
          <Text style={styles.quickBtnText}>Klasörden Toplu Ekle</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: '#0284c7' }]}
          onPress={handleDownloadExcelTemplate}
        >
          <Ionicons name="document-outline" size={16} color="#fff" />
          <Text style={styles.quickBtnText}>Excel Şablonu</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickBtn, { backgroundColor: '#0f766e' }]}
          onPress={handleImportExcelTemplate}
        >
          <Ionicons name="cloud-upload-outline" size={16} color="#fff" />
          <Text style={styles.quickBtnText}>Excel'den Anahtar Yükle</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Arama ve Filtreler */}
      <View style={styles.filterSection}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#64748b" />
          <TextInput
            style={styles.searchInput}
            placeholder="Soru metni, kaynak veya etikette ara..."
            value={arama}
            onChangeText={setArama}
          />
          {!!arama && (
            <TouchableOpacity onPress={() => setArama('')}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          <TouchableOpacity
            style={[styles.filterChip, !filtreZorluk && styles.filterChipActive]}
            onPress={() => setFiltreZorluk('')}
          >
            <Text style={[styles.filterChipText, !filtreZorluk && styles.filterChipTextActive]}>
              Tüm Zorluklar
            </Text>
          </TouchableOpacity>
          {ZORLUK_LISTESI.map((z) => (
            <TouchableOpacity
              key={z.value}
              style={[styles.filterChip, filtreZorluk === z.value && styles.filterChipActive]}
              onPress={() => setFiltreZorluk(filtreZorluk === z.value ? '' : z.value)}
            >
              <Text style={[styles.filterChipText, filtreZorluk === z.value && styles.filterChipTextActive]}>
                {z.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {kaynaklar.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            <TouchableOpacity
              style={[styles.filterChip, !filtreKaynak && styles.sourceChipActive]}
              onPress={() => setFiltreKaynak('')}
            >
              <Text style={[styles.filterChipText, !filtreKaynak && { color: '#92400e', fontWeight: '700' }]}>
                Tüm Kaynaklar
              </Text>
            </TouchableOpacity>
            {kaynaklar.map((k) => (
              <TouchableOpacity
                key={k}
                style={[styles.filterChip, filtreKaynak === k && styles.sourceChipActive]}
                onPress={() => setFiltreKaynak(filtreKaynak === k ? '' : k)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    filtreKaynak === k && { color: '#92400e', fontWeight: '700' },
                  ]}
                >
                  Kaynak: {k}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {([1, 2, 3, 4] as const).map((col) => (
              <TouchableOpacity
                key={`col_${col}`}
                style={[styles.filterChip, gridCols === col && { backgroundColor: '#1e3a8a', borderColor: '#1e3a8a' }]}
                onPress={() => setGridCols(col)}
              >
                <Text style={[styles.filterChipText, gridCols === col && { color: '#fff' }]}>
                  {col} Sütun
                </Text>
              </TouchableOpacity>
            ))}
            <View style={{ width: 1, backgroundColor: '#cbd5e1', marginHorizontal: 6, marginVertical: 2 }} />
            {[
              { label: 'Küçük', h: 140 },
              { label: 'Orta', h: 240 },
              { label: 'Büyük', h: 380 },
              { label: 'Dev', h: 520 },
            ].map((sz) => (
              <TouchableOpacity
                key={`sz_${sz.h}`}
                style={[styles.filterChip, cardImgHeight === sz.h && { backgroundColor: '#0f766e', borderColor: '#0f766e' }]}
                onPress={() => setCardImgHeight(sz.h)}
              >
                <Text style={[styles.filterChipText, cardImgHeight === sz.h && { color: '#fff' }]}>
                  {sz.label}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.filterChip}
              onPress={() => setCardImgHeight((h) => Math.max(100, h - 50))}
            >
              <Text style={styles.filterChipText}>-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.filterChip}
              onPress={() => setCardImgHeight((h) => Math.min(800, h + 50))}
            >
              <Text style={styles.filterChipText}>+</Text>
            </TouchableOpacity>
          </ScrollView>
      </View>

      {/* Soru Listesi */}
      <FlatList
        key={`grid_${gridCols}`}
        numColumns={gridCols}
        columnWrapperStyle={gridCols > 1 ? { gap: 10 } : undefined}
        data={filteredSorular}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{ padding: 14, paddingBottom: 96 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Gösterilecek soru bulunamadı.</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const isSelected = selectedIds.includes(item.id);
          const zInfo = ZORLUK_LISTESI.find((z) => z.value === item.zorlukSeviye) || ZORLUK_LISTESI[2];
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              style={[
                styles.qCard,
                gridCols > 1 && { flex: 1 },
                isSelected && styles.qCardSelected,
              ]}
              onPress={() => toggleSelect(item.id)}
            >
              <View style={styles.qHeader}>
                <View style={styles.qHeaderLeft}>
                  <Ionicons
                    name={isSelected ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={isSelected ? '#2563eb' : '#64748b'}
                  />
                  <Text style={styles.qNum}>Soru #{index + 1}</Text>
                  <View style={styles.ansBadge}>
                    <Text style={styles.ansBadgeText}>Cevap: {item.dogruSik}</Text>
                  </View>
                  <View style={[styles.diffBadge, { backgroundColor: `${zInfo.color}20` }]}>
                    <Text style={[styles.diffBadgeText, { color: zInfo.color }]}>{zInfo.label}</Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => {
                      setPreviewZoom(1);
                      setPreviewIndex(index);
                    }}
                  >
                    <Ionicons name="eye-outline" size={20} color="#2563eb" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => moveQuestion(item.id, -1)}>
                    <Ionicons name="chevron-up" size={20} color="#64748b" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => moveQuestion(item.id, 1)}>
                    <Ionicons name="chevron-down" size={20} color="#64748b" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setEditingSoru(item);
                      setPrefilledImage(null);
                      setPrefilledMeta(null);
                      setEditorVisible(true);
                    }}
                  >
                    <Ionicons name="create-outline" size={20} color="#d97706" />
                  </TouchableOpacity>
                </View>
              </View>

              {allCollapsed ? (
                <Text style={styles.collapsedPreview} numberOfLines={1}>
                  {(cleanSoruMetni(item.soruMetni) || '[Görsel Soru]').slice(0, 50)}
                </Text>
              ) : (
                <>
                  {!!item.soruResmi && (
                    <Image
                      source={{ uri: item.soruResmi }}
                      style={[styles.qImg, { height: cardImgHeight }]}
                      resizeMode="contain"
                    />
                  )}

                  {item.soruMetniAyriMi && !!cleanSoruMetni(item.soruMetni) && (
                    <Text style={styles.qText}>{cleanSoruMetni(item.soruMetni)}</Text>
                  )}

                  {!!item.aciklama && (
                    <Text style={styles.noteText}>Not: {item.aciklama}</Text>
                  )}

                  <View style={styles.metaRow}>
                    {!!item.dersAdi && (
                      <View style={styles.metaChip}>
                        <Text style={styles.metaChipText}>{item.dersAdi}</Text>
                      </View>
                    )}
                    {!!item.kaynak && (
                      <TouchableOpacity
                        style={[styles.metaChip, { backgroundColor: '#fef3c7', borderColor: '#fde68a' }]}
                        onPress={() => setFiltreKaynak(item.kaynak)}
                      >
                        <Text style={[styles.metaChipText, { color: '#92400e' }]}>
                          Kaynak: {item.kaynak}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {!!item.etiket &&
                      item.etiket
                        .split(/[,;]/)
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((tag) => (
                          <TouchableOpacity
                            key={tag}
                            style={[styles.metaChip, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]}
                            onPress={() => setArama(tag)}
                          >
                            <Text style={[styles.metaChipText, { color: '#1d4ed8' }]}>#{tag}</Text>
                          </TouchableOpacity>
                        ))}
                    {!!item.cozumLinki && (
                      <TouchableOpacity
                        style={[styles.metaChip, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}
                        onPress={() => Linking.openURL(item.cozumLinki)}
                      >
                        <Text style={[styles.metaChipText, { color: '#dc2626' }]}>Çözüm</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}
            </TouchableOpacity>
          );
        }}
      />

      {/* Sabit Alt Sepet / Seçim Çubuğu (Kaydırmada kaybolmaz) */}
      <View style={styles.stickyBar}>
        <TouchableOpacity style={styles.smallActionBtn} onPress={selectAllVisible}>
          <Text style={styles.smallActionText}>Tümü</Text>
        </TouchableOpacity>
        {selectedIds.length > 0 && (
          <>
            <TouchableOpacity style={styles.smallActionBtn} onPress={clearSelection}>
              <Text style={styles.smallActionText}>Temizle</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.smallActionBtn} onPress={handleCreateNewBankFromSelected}>
              <Ionicons name="copy-outline" size={16} color="#2563eb" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.smallActionBtn, { borderColor: '#fecaca', backgroundColor: '#fef2f2' }]}
              onPress={handleDeleteSelected}
            >
              <Ionicons name="trash-outline" size={16} color="#dc2626" />
            </TouchableOpacity>
          </>
        )}
        <TouchableOpacity
          style={[styles.sendCartBtn, selectedIds.length === 0 && { opacity: 0.65 }]}
          onPress={handleSendToCart}
        >
          <Ionicons name="cart" size={16} color="#0f172a" />
          <Text style={styles.sendCartText}>Sepete ({selectedIds.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sendCartBtn, { backgroundColor: '#2563eb' }]}
          onPress={() => setExportModalVisible(true)}
        >
          <Ionicons name="document-text-outline" size={16} color="#fff" />
          <Text style={[styles.sendCartText, { color: '#fff' }]}>
            Test Oluştur ({selectedIds.length > 0 ? selectedIds.length : filteredSorular.length})
          </Text>
        </TouchableOpacity>
      </View>

      {(() => {
        const navList = filteredSorular.length > 0 ? filteredSorular : bank.sorular;
        const editIdx = editingSoru ? navList.findIndex((s) => s.id === editingSoru.id) : -1;
        return (
          <QuestionEditorModal
            visible={editorVisible}
            initialSoru={editingSoru}
            prefilledImage={prefilledImage}
            prefilledMeta={prefilledMeta}
            dersler={bank.dersler}
            konular={bank.konular}
            kazanimlar={bank.kazanimlar}
            totalBankQuestions={bank.sorular.length}
            editPositionText={editIdx >= 0 ? `${editIdx + 1}/${navList.length}` : undefined}
            canPrev={editIdx > 0}
            canNext={editIdx >= 0 && editIdx < navList.length - 1}
            onPrev={() => {
              if (editIdx > 0) setEditingSoru(navList[editIdx - 1]);
            }}
            onNext={() => {
              if (editIdx >= 0 && editIdx < navList.length - 1) setEditingSoru(navList[editIdx + 1]);
            }}
            onClose={() => setEditorVisible(false)}
        onSave={handleSaveQuestion}
        onAddDers={async (adi) => {
          const nextId = bank.dersler.reduce((m, d) => Math.max(m, d.id), 0) + 1;
          const yeni = { id: nextId, dersAdi: adi };
          const updated = { ...bank, dersler: [...bank.dersler, yeni] };
          await saveLocalBank(updated);
          setBank(updated);
          return yeni;
        }}
        onAddKonu={async (dId, adi) => {
          const nextId = bank.konular.reduce((m, k) => Math.max(m, k.id), 0) + 1;
          const yeni = { id: nextId, dersId: dId, konuAdi: adi };
          const updated = { ...bank, konular: [...bank.konular, yeni] };
          await saveLocalBank(updated);
          setBank(updated);
          return yeni;
        }}
        onAddKazanim={async (kId, adi) => {
          const nextId = bank.kazanimlar.reduce((m, kz) => Math.max(m, kz.id), 0) + 1;
          const yeni = { id: nextId, konuId: kId, kazanimAdi: adi };
          const updated = { ...bank, kazanimlar: [...bank.kazanimlar, yeni] };
          await saveLocalBank(updated);
          setBank(updated);
          return yeni;
        }}
      />
        );
      })()}
      <PdfQuestionModal
        visible={pdfModalVisible}
        dersler={bank.dersler}
        konular={bank.konular}
        kazanimlar={bank.kazanimlar}
        onClose={() => setPdfModalVisible(false)}
        onCropSingle={(imgUrl, meta) => {
          setEditingSoru(null);
          setPrefilledImage(imgUrl);
          setPrefilledMeta(meta);
          setEditorVisible(true);
        }}
        onAddBatchQuestion={async (soruPayload) => {
          await handleSaveQuestion(soruPayload);
        }}
      />

      <ExportModal
        visible={exportModalVisible}
        sorular={
          selectedIds.length > 0
            ? bank.sorular.filter((s) => selectedIds.includes(s.id))
            : filteredSorular
        }
        defaultBaslik={bank.bankaAdi}
        onClose={() => setExportModalVisible(false)}
      />

      {/* .mg Banka Oluştur ve PC/Cihaza İndir Modalı */}
      <Modal visible={bankDownloadModal} transparent animationType="fade" onRequestClose={() => setBankDownloadModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: '#0f172a', marginBottom: 10 }}>
              .mg Soru Bankası Oluştur ve İndir
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Banka Adı</Text>
            <TextInput
              style={{ borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, marginBottom: 12 }}
              value={downloadBankName}
              onChangeText={setDownloadBankName}
              placeholder="Örn: 9. Sınıf Fizik"
            />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>Hangi Sorular Dahil Edilsin?</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <TouchableOpacity
                style={[styles.filterChip, downloadScope === 'all' && styles.filterChipActive]}
                onPress={() => setDownloadScope('all')}
              >
                <Text style={[styles.filterChipText, downloadScope === 'all' && styles.filterChipTextActive]}>
                  Tüm Sorular ({bank.sorular.length})
                </Text>
              </TouchableOpacity>
              {selectedIds.length > 0 && (
                <TouchableOpacity
                  style={[styles.filterChip, downloadScope === 'selected' && styles.filterChipActive]}
                  onPress={() => setDownloadScope('selected')}
                >
                  <Text style={[styles.filterChipText, downloadScope === 'selected' && styles.filterChipTextActive]}>
                    Seçili Sorular ({selectedIds.length})
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.quickBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#64748b' }]}
                onPress={() => setBankDownloadModal(false)}
              >
                <Text style={styles.quickBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#16a34a' }]}
                onPress={async () => {
                  try {
                    const list =
                      downloadScope === 'selected' && selectedIds.length > 0
                        ? bank.sorular.filter((s) => selectedIds.includes(s.id))
                        : bank.sorular;
                    await exportQuestionsAsMg(
                      downloadBankName.trim() || bank.bankaAdi,
                      list,
                      bank.dersler,
                      bank.konular,
                      bank.kazanimlar
                    );
                    setBankDownloadModal(false);
                  } catch (e: any) {
                    Alert.alert('İndirme Hatası', e?.message || 'Banka indirilemedi.');
                  }
                }}
              >
                <Text style={styles.quickBtnText}>.mg İndir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Tam Ekran Soru Önizleme Modalı */}
      <Modal
        visible={previewIndex !== null}
        animationType="fade"
        onRequestClose={() => setPreviewIndex(null)}
      >
        {previewIndex !== null && filteredSorular[previewIndex] && (() => {
          const baseH = Math.max(360, Math.round(winHeight * 0.72));
          const imgW = Math.round(Math.max(280, winWidth - 32) * previewZoom);
          const imgH = Math.round(baseH * previewZoom);
          const metin = cleanSoruMetni(filteredSorular[previewIndex].soruMetni);
          return (
          <View style={{ flex: 1, backgroundColor: '#0f172a' }}>
            <View style={[styles.topBar, { backgroundColor: '#1e3a8a', borderBottomWidth: 0, gap: 8 }]}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15, flex: 1 }} numberOfLines={1}>
                Soru #{previewIndex + 1} / {filteredSorular.length} • Cevap: {filteredSorular[previewIndex].dogruSik}
              </Text>
              {!!filteredSorular[previewIndex].soruResmi && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <TouchableOpacity
                    style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}
                    onPress={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>-</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}
                    onPress={() => setPreviewZoom(1)}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>
                      {Math.round(previewZoom * 100)}%
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}
                    onPress={() => setPreviewZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>+</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity onPress={() => setPreviewIndex(null)}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
              {!!filteredSorular[previewIndex].soruResmi && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={true}
                  style={{ marginBottom: 12 }}
                  contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
                >
                  <Image
                    source={{ uri: filteredSorular[previewIndex].soruResmi! }}
                    style={{
                      width: imgW,
                      height: imgH,
                      backgroundColor: '#fff',
                      borderRadius: 10,
                    }}
                    resizeMode="contain"
                  />
                </ScrollView>
              )}
              {!!metin && (
                <Text style={{ color: '#f8fafc', fontSize: 16, lineHeight: 24, marginBottom: 12 }}>
                  {metin}
                </Text>
              )}
              {filteredSorular[previewIndex].sikkarAyriMi &&
                (['A', 'B', 'C', 'D', 'E'] as const).map((h) => {
                  const val = filteredSorular[previewIndex].siklar?.[h];
                  if (!val) return null;
                  const isCorrect = filteredSorular[previewIndex].dogruSik === h;
                  return (
                    <Text
                      key={h}
                      style={{
                        color: isCorrect ? '#4ade80' : '#e2e8f0',
                        fontWeight: isCorrect ? '700' : '400',
                        fontSize: 15,
                        marginBottom: 6,
                      }}
                    >
                      {h}) {val}
                    </Text>
                  );
                })}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, padding: 14, backgroundColor: '#1e293b' }}>
              <TouchableOpacity
                style={[styles.quickBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#334155' }]}
                disabled={previewIndex <= 0}
                onPress={() => setPreviewIndex((p) => (p !== null && p > 0 ? p - 1 : p))}
              >
                <Text style={styles.quickBtnText}>Önceki</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#2563eb' }]}
                disabled={previewIndex >= filteredSorular.length - 1}
                onPress={() =>
                  setPreviewIndex((p) => (p !== null && p < filteredSorular.length - 1 ? p + 1 : p))
                }
              >
                <Text style={styles.quickBtnText}>Sonraki</Text>
              </TouchableOpacity>
            </View>
          </View>
          );
        })()}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: { padding: 6 },
  bankTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  bankSub: { fontSize: 12, color: '#64748b' },
  shareIconBtn: { padding: 8, backgroundColor: '#eff6ff', borderRadius: 8 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#16a34a',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  quickActionStrip: { flexGrow: 0, flexShrink: 0, minHeight: 54, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingVertical: 8 },
  quickBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  quickBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  collapsedPreview: { fontSize: 13, color: '#64748b', fontStyle: 'italic' },
  noteText: { fontSize: 12, color: '#0369a1', backgroundColor: '#f0f9ff', padding: 6, borderRadius: 6, marginBottom: 6 },
  filterSection: { backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    marginRight: 6,
  },
  filterChipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  sourceChipActive: { backgroundColor: '#fef3c7', borderColor: '#f59e0b' },
  filterChipText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  filterChipTextActive: { color: '#fff' },
  emptyBox: { alignItems: 'center', paddingVertical: 48 },
  emptyText: { color: '#64748b', fontSize: 14 },
  qCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  qCardSelected: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  qHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  qHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 },
  qNum: { fontWeight: '700', color: '#1e3a8a', fontSize: 13 },
  ansBadge: { backgroundColor: '#dcfce7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  ansBadgeText: { color: '#166534', fontWeight: '700', fontSize: 11 },
  diffBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  diffBadgeText: { fontWeight: '700', fontSize: 11 },
  qImg: { width: '100%', height: 150, backgroundColor: '#f8fafc', borderRadius: 8, marginBottom: 8 },
  qText: { fontSize: 14, color: '#1e293b', lineHeight: 20, marginBottom: 8 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  metaChipText: { fontSize: 11, color: '#475569', fontWeight: '600' },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#cbd5e1',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 6,
  },
  smallActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  smallActionText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  sendCartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#facc15',
    paddingVertical: 10,
    borderRadius: 10,
  },
  sendCartText: { color: '#0f172a', fontWeight: '800', fontSize: 13 },
});

