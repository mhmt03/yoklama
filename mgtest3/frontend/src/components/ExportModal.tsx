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
import { exportWordFromServer, getSavedUser, saveSavedTest } from '../services/apiService';
import { exportPdfDocument } from '../services/pdfExportService';
import { getAppSettings } from '../services/settingsService';
import { ExportAyarlari, Soru } from '../types/models';

interface Props {
  visible: boolean;
  sorular: Soru[];
  defaultBaslik?: string;
  onClose: () => void;
}

export function ExportModal({ visible, sorular, defaultBaslik = 'SINAV', onClose }: Props) {
  const [exporting, setExporting] = useState(false);
  const [format, setFormat] = useState<'pdf' | 'word'>('pdf');
  const [sutunSayisi, setSutunSayisi] = useState<1 | 2 | 3>(2);
  const [baslik, setBaslik] = useState(defaultBaslik);
  const [altBilgi, setAltBilgi] = useState('');
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [soruBoslukSatir, setSoruBoslukSatir] = useState('0');
  const [grupSayisi, setGrupSayisi] = useState<1 | 2 | 3 | 4>(1);
  const [anahtarli, setAnahtarli] = useState(true);
  const [anahtarKonum, setAnahtarKonum] = useState<'yeniSayfa' | 'sonSayfaAlti'>('yeniSayfa');
  const [detayliCevapAnahtari, setDetayliCevapAnahtari] = useState(false);
  const [gosterOgrenciBilgi, setGosterOgrenciBilgi] = useState(true);

  useEffect(() => {
    if (!visible) return;
    getAppSettings().then((s) => {
      if (s.defaultUstBilgi.trim()) setBaslik(s.defaultUstBilgi.trim());
      else setBaslik(defaultBaslik);
      setAltBilgi(s.defaultAltBilgi || '');
      setLogoBase64(s.defaultLogoBase64 || null);
    });
  }, [visible, defaultBaslik]);

  const pickLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
      base64: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    if (asset.base64) {
      setLogoBase64(`data:image/png;base64,${asset.base64}`);
    } else if (asset.uri) {
      setLogoBase64(asset.uri);
    }
  };

  const handleExport = async () => {
    if (sorular.length === 0) {
      Alert.alert('Soru Yok', 'Test oluşturmak için en az bir soru seçin.');
      return;
    }

    const satirVal = Math.max(0, Math.min(15, parseInt(soruBoslukSatir, 10) || 0));
    const ayarlar: ExportAyarlari = {
      format,
      sutunSayisi,
      baslik: baslik.trim() || 'SINAV',
      altBilgi: altBilgi.trim(),
      anahtarli,
      anahtarKonum,
      detayliCevapAnahtari,
      gosterOgrenciBilgi,
      gosterSayfaNo: true,
      gosterUstAltBilgi: true,
      grupSayisi,
      soruBoslukSatir: satirVal,
      hizalama: 'left',
      resimBoyutu: 'optimize',
      logoBase64,
    };

    setExporting(true);
    try {
      let groupKeys: Record<string, string> = {};
      if (format === 'pdf') {
        groupKeys = await exportPdfDocument(sorular, ayarlar);
      } else {
        const letters = ['A', 'B', 'C', 'D'];
        for (let g = 0; g < grupSayisi; g++) {
          const shuffled = grupSayisi > 1 ? [...sorular].sort(() => Math.random() - 0.5) : sorular;
          groupKeys[letters[g]] = shuffled.map((s) => (s.dogruSik || ' ').toUpperCase()).join('');
          await exportWordFromServer(shuffled, ayarlar, grupSayisi > 1 ? letters[g] : undefined);
        }
      }

      // Test temel bilgileri ve A/B/C/D cevap anahtarını sunucu veritabanına kaydet
      try {
        const currentUser = await getSavedUser();
        const dersSet = Array.from(new Set(sorular.map((s) => s.dersAdi).filter(Boolean)));
        await saveSavedTest({
          kullaniciId: currentUser?.id || 0,
          testAdi: ayarlar.baslik,
          dersAdi: dersSet.join(', ') || undefined,
          soruSayisi: sorular.length,
          grupSayisi,
          cevapAnahtariA: groupKeys.A || sorular.map((s) => (s.dogruSik || ' ').toUpperCase()).join(''),
          cevapAnahtariB: groupKeys.B,
          cevapAnahtariC: groupKeys.C,
          cevapAnahtariD: groupKeys.D,
        });
      } catch {}

      onClose();
    } catch (err: any) {
      Alert.alert('Dışa Aktarma Hatası', err?.message || 'Belge oluşturulamadı.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Test Oluştur ({sorular.length} Soru)</Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        <ScrollView style={{ flex: 1, padding: 16 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <Text style={styles.label}>Çıktı Formatı</Text>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={[styles.pill, format === 'pdf' && styles.pillActive]}
              onPress={() => setFormat('pdf')}
            >
              <Text style={[styles.pillText, format === 'pdf' && styles.pillTextActive]}>PDF Sınav Kağıdı</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, format === 'word' && styles.pillActive]}
              onPress={() => setFormat('word')}
            >
              <Text style={[styles.pillText, format === 'word' && styles.pillTextActive]}>Word (.docx)</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Sütun Sayısı</Text>
          <View style={styles.rowGap}>
            {([1, 2, 3] as const).map((col) => (
              <TouchableOpacity
                key={col}
                style={[styles.pill, sutunSayisi === col && styles.pillActive]}
                onPress={() => setSutunSayisi(col)}
              >
                <Text style={[styles.pillText, sutunSayisi === col && styles.pillTextActive]}>{col} Sütun</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Sorular Arası Boşluk (Satır: 0–15)</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={soruBoslukSatir}
            onChangeText={setSoruBoslukSatir}
            placeholder="0"
          />

          <Text style={styles.label}>Kitapçık Grubu</Text>
          <View style={styles.rowGap}>
            {([1, 2, 3, 4] as const).map((g) => (
              <TouchableOpacity
                key={g}
                style={[styles.pill, grupSayisi === g && styles.pillActive]}
                onPress={() => setGrupSayisi(g)}
              >
                <Text style={[styles.pillText, grupSayisi === g && styles.pillTextActive]}>{g} Grup</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Üst Başlık</Text>
          <TextInput style={styles.input} value={baslik} onChangeText={setBaslik} placeholder="SINAV" />

          <Text style={styles.label}>Alt Bilgi (Opsiyonel)</Text>
          <TextInput
            style={styles.input}
            value={altBilgi}
            onChangeText={setAltBilgi}
            placeholder="Örn: Başarılar dileriz. Süre: 40 dk"
          />

          <Text style={styles.label}>Alt Bilgi Logosu (Opsiyonel - Word & PDF)</Text>
          <View style={[styles.rowGap, { alignItems: 'center' }]}>
            <TouchableOpacity style={styles.logoBtn} onPress={pickLogo}>
              <Ionicons name="image-outline" size={18} color="#2563eb" />
              <Text style={styles.logoBtnText}>{logoBase64 ? 'Logoyu Değiştir' : 'Logo Seç'}</Text>
            </TouchableOpacity>
            {logoBase64 && (
              <>
                <Image source={{ uri: logoBase64 }} style={{ width: 64, height: 32, resizeMode: 'contain' }} />
                <TouchableOpacity onPress={() => setLogoBase64(null)}>
                  <Ionicons name="trash-outline" size={18} color="#dc2626" />
                </TouchableOpacity>
              </>
            )}
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.label}>Öğrenci Bilgi Kutusu</Text>
            <Switch value={gosterOgrenciBilgi} onValueChange={setGosterOgrenciBilgi} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.label}>Cevap Anahtarı Ekle</Text>
            <Switch value={anahtarli} onValueChange={setAnahtarli} />
          </View>

          {anahtarli && (
            <>
              <Text style={styles.label}>Cevap Anahtarı Konumu</Text>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={[styles.pill, anahtarKonum === 'yeniSayfa' && styles.pillActive]}
                  onPress={() => setAnahtarKonum('yeniSayfa')}
                >
                  <Text style={[styles.pillText, anahtarKonum === 'yeniSayfa' && styles.pillTextActive]}>
                    Ayrı Sayfada
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pill, anahtarKonum === 'sonSayfaAlti' && styles.pillActive]}
                  onPress={() => setAnahtarKonum('sonSayfaAlti')}
                >
                  <Text style={[styles.pillText, anahtarKonum === 'sonSayfaAlti' && styles.pillTextActive]}>
                    Son Sayfanın Altında
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.label}>Detaylı Anahtar (Ders/Konu/Kazanım)</Text>
                <Switch value={detayliCevapAnahtari} onValueChange={setDetayliCevapAnahtari} />
              </View>
            </>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.confirmBtn} onPress={handleExport} disabled={exporting}>
            {exporting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="download-outline" size={20} color="#fff" />
                <Text style={styles.confirmText}>{format === 'pdf' ? 'PDF Oluştur' : 'Word Oluştur'}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: '#1e3a8a',
    paddingTop: Platform.OS === 'ios' ? 50 : 16,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 6, marginTop: 10 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
  },
  pillActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  pillText: { fontWeight: '600', color: '#334155', fontSize: 13 },
  pillTextActive: { color: '#fff' },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  logoBtn: {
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
  logoBtnText: { color: '#2563eb', fontWeight: '700', fontSize: 13 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  footer: { padding: 14, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  confirmBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#16a34a',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});

