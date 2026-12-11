import React, { useCallback, useEffect, useState } from 'react';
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
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import {
  deleteOptikTemplate,
  getOptikTemplates,
  saveOptikTemplate,
  scanOptikImages,
} from '../services/optikService';
import { KullaniciProfili } from '../types/models';
import {
  BaloncukBoyutu,
  KagitBoyutu,
  OptikPreset,
  OptikSablon,
  OptikScanResponse,
  OptikScanResult,
  buildCompactQrPayload,
  buildPrintableOptikHtml,
  createPresetSablon,
} from '../types/optik';

interface Props {
  user: KullaniciProfili;
}

type OptikSubMode = 'design' | 'generate' | 'scan';

export function OptikScreen({ user }: Props) {
  const [subMode, setSubMode] = useState<OptikSubMode>('design');
  const [templates, setTemplates] = useState<OptikSablon[]>([]);
  const [sablon, setSablon] = useState<OptikSablon>(() => createPresetSablon('quiz'));
  const [savingTpl, setSavingTpl] = useState(false);

  const [queuedImages, setQueuedImages] = useState<{ fileName: string; base64Data: string }[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanResponse, setScanResponse] = useState<OptikScanResponse | null>(null);
  const [txtFormat, setTxtFormat] = useState<'fixed' | 'delimited'>('delimited');
  const [separator, setSeparator] = useState<';' | '|'>(';');
  const [previewResult, setPreviewResult] = useState<OptikScanResult | null>(null);

  const loadTemplates = useCallback(async () => {
    const list = await getOptikTemplates(user);
    setTemplates(list);
  }, [user]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const totalQuestions = sablon.bolumler.reduce((s, b) => s + (b.soruSayisi || 0), 0);

  const handleSaveTemplate = async () => {
    if (!sablon.ad.trim()) {
      Alert.alert('Eksik Bilgi', 'Lütfen şablon adını girin.');
      return;
    }
    if (totalQuestions <= 0) {
      Alert.alert('Eksik Bilgi', 'En az 1 soru bölümü eklemelisiniz.');
      return;
    }
    setSavingTpl(true);
    try {
      const saved = await saveOptikTemplate(sablon, user);
      setSablon(saved);
      await loadTemplates();
      Alert.alert('Kaydedildi', `"${saved.ad}" (${saved.sablonKodu}) şablonu veritabanına kaydedildi.`);
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Şablon kaydedilemedi.');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (tpl: OptikSablon) => {
    await deleteOptikTemplate(tpl);
    await loadTemplates();
  };

  const handlePrintOrPdf = async () => {
    const html = buildPrintableOptikHtml(sablon);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const win = window.open('', '_blank');
      if (!win) {
        Alert.alert('Uyarı', 'Lütfen tarayıcıda açılır pencere (pop-up) izni verin.');
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => {
        win.focus();
        win.print();
      }, 600);
      return;
    }

    try {
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf' });
      } else {
        Alert.alert('PDF Oluşturuldu', uri);
      }
    } catch (e: any) {
      Alert.alert('PDF Hatası', e?.message || 'Form PDF olarak oluşturulamadı.');
    }
  };

  const handleDownloadHtml = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const html = buildPrintableOptikHtml(sablon);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sablon.sablonKodu || 'optik_form'}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePickScanImages = async (useCamera: boolean) => {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('İzin Gerekli', 'Kamera izni verilmedi.');
          return;
        }
      }
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.9, base64: true })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: true,
            quality: 0.9,
            base64: true,
          });
      if (res.canceled || !res.assets?.length) return;

      const added: { fileName: string; base64Data: string }[] = [];
      for (let i = 0; i < res.assets.length; i++) {
        const a = res.assets[i];
        const b64 = a.base64 ? `data:image/jpeg;base64,${a.base64}` : a.uri;
        if (b64) {
          added.push({
            fileName: a.fileName || `form_${queuedImages.length + i + 1}.jpg`,
            base64Data: b64,
          });
        }
      }
      setQueuedImages((prev) => [...prev, ...added]);
    } catch (e: any) {
      Alert.alert('Görsel Hatası', e?.message || 'Form görselleri seçilemedi.');
    }
  };

  const handleRunScan = async () => {
    if (queuedImages.length === 0) {
      Alert.alert('Form Yok', 'Önce en az bir taranmış optik form görseli seçin.');
      return;
    }
    setScanning(true);
    try {
      const resp = await scanOptikImages(sablon, queuedImages, separator);
      setScanResponse(resp);
    } catch (e: any) {
      Alert.alert('Okuma Hatası', e?.message || 'Optik formlar okunamadı.');
    } finally {
      setScanning(false);
    }
  };

  const activeTxtContent = scanResponse
    ? txtFormat === 'fixed'
      ? scanResponse.fixedTxt
      : scanResponse.delimitedTxt.replace(/;/g, separator)
    : '';

  const handleExportTxt = async () => {
    if (!activeTxtContent) {
      Alert.alert('Veri Yok', 'Önce optik formları okutun.');
      return;
    }
    const fileName = `${sablon.sablonKodu || 'optik_sonuclar'}_${txtFormat}.txt`;

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([activeTxtContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    try {
      const path = `${FileSystem.documentDirectory}${fileName}`;
      await FileSystem.writeAsStringAsync(path, activeTxtContent, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, { mimeType: 'text/plain' });
      } else {
        Alert.alert('Kaydedildi', path);
      }
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'TXT dosyası oluşturulamadı.');
    }
  };

  return (
    <View style={styles.root}>
      {/* Üst 3'lü Buton Grubu */}
      <View style={styles.segmentWrap}>
        {(
          [
            { key: 'design', label: 'Form Tasarla', icon: 'create-outline' },
            { key: 'generate', label: 'Form Oluştur', icon: 'print-outline' },
            { key: 'scan', label: 'Form Okut', icon: 'scan-outline' },
          ] as { key: OptikSubMode; label: string; icon: any }[]
        ).map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.segmentBtn, subMode === tab.key && styles.segmentBtnActive]}
            onPress={() => setSubMode(tab.key)}
          >
            <Ionicons
              name={tab.icon}
              size={16}
              color={subMode === tab.key ? '#fff' : '#334155'}
            />
            <Text style={[styles.segmentText, subMode === tab.key && styles.segmentTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        {subMode === 'design' && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Hazır Şablonlar (Tek Tıkla Yükle)</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { key: 'quiz', label: 'Quiz (20 Soru)' },
                    { key: 'tyt', label: 'TYT (120 Soru)' },
                    { key: 'ayt', label: 'AYT (160 Soru)' },
                    { key: 'custom', label: 'Özel Form' },
                  ] as { key: OptikPreset; label: string }[]
                ).map((p) => (
                  <TouchableOpacity
                    key={p.key}
                    style={[styles.chip, sablon.preset === p.key && styles.chipActive]}
                    onPress={() => setSablon(createPresetSablon(p.key))}
                  >
                    <Text style={[styles.chipText, sablon.preset === p.key && styles.chipTextActive]}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Şablon Adı</Text>
              <TextInput
                style={styles.input}
                value={sablon.ad}
                onChangeText={(v) => setSablon((s) => ({ ...s, ad: v }))}
                placeholder="Örn: 9. Sınıf Matematik Quiz"
              />

              <Text style={styles.label}>Kağıt Boyutu</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { key: 'A4', label: 'A4 Tam' },
                    { key: 'A5', label: 'A5' },
                    { key: 'A4_YARIM', label: 'Yarım A4' },
                  ] as { key: KagitBoyutu; label: string }[]
                ).map((k) => (
                  <TouchableOpacity
                    key={k.key}
                    style={[styles.chip, sablon.kagitBoyutu === k.key && styles.chipActive]}
                    onPress={() => setSablon((s) => ({ ...s, kagitBoyutu: k.key }))}
                  >
                    <Text
                      style={[styles.chipText, sablon.kagitBoyutu === k.key && styles.chipTextActive]}
                    >
                      {k.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Şık Sayısı</Text>
                  <View style={styles.chipRow}>
                    {([4, 5] as const).map((n) => (
                      <TouchableOpacity
                        key={n}
                        style={[styles.chip, sablon.secenekSayisi === n && styles.chipActive]}
                        onPress={() => setSablon((s) => ({ ...s, secenekSayisi: n }))}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            sablon.secenekSayisi === n && styles.chipTextActive,
                          ]}
                        >
                          {n} Şık
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Baloncuk Boyutu</Text>
                  <View style={styles.chipRow}>
                    {(
                      [
                        { key: 'kucuk', label: 'Küçük' },
                        { key: 'orta', label: 'Orta' },
                        { key: 'buyuk', label: 'Büyük' },
                      ] as { key: BaloncukBoyutu; label: string }[]
                    ).map((b) => (
                      <TouchableOpacity
                        key={b.key}
                        style={[styles.chip, sablon.baloncukBoyutu === b.key && styles.chipActive]}
                        onPress={() => setSablon((s) => ({ ...s, baloncukBoyutu: b.key }))}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            sablon.baloncukBoyutu === b.key && styles.chipTextActive,
                          ]}
                        >
                          {b.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Form Alanları (Ad, Soyad, No...)</Text>
              {sablon.alanlar.map((alan, idx) => (
                <View key={alan.key} style={styles.fieldRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Switch
                      value={alan.enabled}
                      onValueChange={(val) =>
                        setSablon((s) => ({
                          ...s,
                          alanlar: s.alanlar.map((a, i) => (i === idx ? { ...a, enabled: val } : a)),
                        }))
                      }
                    />
                    <Text style={styles.fieldLabel}>{alan.label}</Text>
                  </View>
                  {alan.enabled && alan.key !== 'kitapcik' && (
                    <View style={styles.counterBox}>
                      <TouchableOpacity
                        style={styles.counterBtn}
                        onPress={() =>
                          setSablon((s) => ({
                            ...s,
                            alanlar: s.alanlar.map((a, i) =>
                              i === idx ? { ...a, uzunluk: Math.max(1, a.uzunluk - 1) } : a
                            ),
                          }))
                        }
                      >
                        <Text style={styles.counterBtnText}>-</Text>
                      </TouchableOpacity>
                      <Text style={styles.counterVal}>{alan.uzunluk} hane</Text>
                      <TouchableOpacity
                        style={styles.counterBtn}
                        onPress={() =>
                          setSablon((s) => ({
                            ...s,
                            alanlar: s.alanlar.map((a, i) =>
                              i === idx ? { ...a, uzunluk: Math.min(20, a.uzunluk + 1) } : a
                            ),
                          }))
                        }
                      >
                        <Text style={styles.counterBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Bölümler (Toplam {totalQuestions} Soru)</Text>
                <TouchableOpacity
                  style={styles.smallAddBtn}
                  onPress={() =>
                    setSablon((s) => ({
                      ...s,
                      bolumler: [...s.bolumler, { ad: `Bölüm ${s.bolumler.length + 1}`, soruSayisi: 20 }],
                    }))
                  }
                >
                  <Ionicons name="add" size={16} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Bölüm Ekle</Text>
                </TouchableOpacity>
              </View>

              {sablon.bolumler.map((b, idx) => (
                <View key={idx} style={styles.bolumRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    value={b.ad}
                    onChangeText={(v) =>
                      setSablon((s) => ({
                        ...s,
                        bolumler: s.bolumler.map((item, i) => (i === idx ? { ...item, ad: v } : item)),
                      }))
                    }
                    placeholder="Ders / Bölüm Adı"
                  />
                  <TextInput
                    style={[styles.input, { width: 72, marginBottom: 0, textAlign: 'center' }]}
                    keyboardType="numeric"
                    value={String(b.soruSayisi)}
                    onChangeText={(v) => {
                      const num = Math.max(1, Math.min(100, parseInt(v || '1', 10) || 1));
                      setSablon((s) => ({
                        ...s,
                        bolumler: s.bolumler.map((item, i) =>
                          i === idx ? { ...item, soruSayisi: num } : item
                        ),
                      }));
                    }}
                  />
                  {sablon.bolumler.length > 1 && (
                    <TouchableOpacity
                      onPress={() =>
                        setSablon((s) => ({
                          ...s,
                          bolumler: s.bolumler.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Ionicons name="trash-outline" size={20} color="#dc2626" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSaveTemplate}
                disabled={savingTpl}
              >
                {savingTpl ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={18} color="#fff" />
                    <Text style={styles.primaryBtnText}>Şablonu Kaydet (DB + Yerel)</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {templates.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Kayıtlı Şablonlar ({templates.length})</Text>
                {templates.map((tpl) => (
                  <View key={tpl.sablonKodu} style={styles.savedTplRow}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => setSablon(tpl)}>
                      <Text style={styles.savedTplTitle}>{tpl.ad}</Text>
                      <Text style={styles.savedTplSub}>
                        {tpl.sablonKodu} • {tpl.kagitBoyutu} •{' '}
                        {tpl.bolumler.reduce((s, b) => s + b.soruSayisi, 0)} soru ({tpl.secenekSayisi} şık)
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteTemplate(tpl)}>
                      <Ionicons name="trash-outline" size={18} color="#dc2626" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {subMode === 'generate' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Optik Form Oluştur ve Yazdır</Text>
            <Text style={styles.infoText}>
              Seçili Şablon: <Text style={{ fontWeight: '800' }}>{sablon.ad}</Text> ({sablon.sablonKodu})
            </Text>
            <Text style={styles.infoText}>
              Kağıt: {sablon.kagitBoyutu} • Toplam {totalQuestions} soru • {sablon.secenekSayisi} şık
            </Text>
            <View style={styles.qrPreviewBox}>
              <Ionicons name="qr-code-outline" size={28} color="#1e3a8a" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: '#1e3a8a', fontSize: 12 }}>
                  Forma Gömülecek QR & 4 Köşe Hizalama İşareti
                </Text>
                <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                  {buildCompactQrPayload(sablon)}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={handlePrintOrPdf}>
                <Ionicons name="print-outline" size={18} color="#fff" />
                <Text style={styles.primaryBtnText}>Yazdır / PDF Oluştur</Text>
              </TouchableOpacity>
              {Platform.OS === 'web' && (
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={handleDownloadHtml}
                >
                  <Ionicons name="download-outline" size={18} color="#1e3a8a" />
                  <Text style={styles.secondaryBtnText}>HTML İndir</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {subMode === 'scan' && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Optik Form Okut (Tekli / Toplu)</Text>
              <Text style={styles.infoText}>
                Aktif Şablon: <Text style={{ fontWeight: '800' }}>{sablon.ad}</Text> ({totalQuestions} soru)
              </Text>

              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => handlePickScanImages(false)}
                >
                  <Ionicons name="images-outline" size={18} color="#1e3a8a" />
                  <Text style={styles.secondaryBtnText}>Form Seç (Tekli / Toplu)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => handlePickScanImages(true)}
                >
                  <Ionicons name="camera-outline" size={18} color="#1e3a8a" />
                  <Text style={styles.secondaryBtnText}>Kameradan Çek</Text>
                </TouchableOpacity>
              </View>

              {queuedImages.length > 0 && (
                <View style={styles.queueBox}>
                  <Text style={{ fontWeight: '700', color: '#0f172a' }}>
                    Okunmaya Hazır: {queuedImages.length} form
                  </Text>
                  <TouchableOpacity onPress={() => setQueuedImages([])}>
                    <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>Temizle</Text>
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#16a34a' }]}
                onPress={handleRunScan}
                disabled={scanning}
              >
                {scanning ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="scan" size={18} color="#fff" />
                    <Text style={styles.primaryBtnText}>Formları Okut</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {scanResponse && (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    Okuma Sonuçları ({scanResponse.results.length} Form)
                  </Text>
                  {scanResponse.results.map((r, i) => (
                    <View key={i} style={styles.resultRow}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.resultTitle}>
                          {r.numara || 'No Yok'} — {r.ad} {r.soyad} {r.kitapcik ? `(Kitapçık: ${r.kitapcik})` : ''}
                        </Text>
                        <Text style={styles.resultMeta}>
                          {r.dosyaAdi} • Eğim: {r.tahminiEgimDerece}°
                          {r.tersCevrildi ? ' • Ters çevrildi' : ''}
                        </Text>
                        <Text style={styles.resultAns} numberOfLines={2}>
                          Cevaplar: {r.tumCevaplar}
                        </Text>
                        {r.uyarilar.length > 0 && (
                          <Text style={{ fontSize: 11, color: '#b45309' }}>
                            Uyarı: {r.uyarilar.join(' ')}
                          </Text>
                        )}
                      </View>
                      {r.onizlemeDataUrl && (
                        <TouchableOpacity
                          style={styles.previewBtn}
                          onPress={() => setPreviewResult(r)}
                        >
                          <Ionicons name="eye-outline" size={18} color="#2563eb" />
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563eb' }}>
                            Gör
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>TXT Çıktı Formatı ve İndirme</Text>
                  <View style={styles.chipRow}>
                    <TouchableOpacity
                      style={[styles.chip, txtFormat === 'delimited' && styles.chipActive]}
                      onPress={() => setTxtFormat('delimited')}
                    >
                      <Text
                        style={[styles.chipText, txtFormat === 'delimited' && styles.chipTextActive]}
                      >
                        Ayraçlı ({separator})
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.chip, txtFormat === 'fixed' && styles.chipActive]}
                      onPress={() => setTxtFormat('fixed')}
                    >
                      <Text style={[styles.chipText, txtFormat === 'fixed' && styles.chipTextActive]}>
                        Sabit Genişlikli (Klasik)
                      </Text>
                    </TouchableOpacity>
                    {txtFormat === 'delimited' && (
                      <TouchableOpacity
                        style={styles.chip}
                        onPress={() => setSeparator((s) => (s === ';' ? '|' : ';'))}
                      >
                        <Text style={styles.chipText}>Ayraç: {separator}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <TextInput
                    style={styles.txtPreview}
                    multiline
                    editable={false}
                    value={activeTxtContent}
                  />

                  <TouchableOpacity style={styles.primaryBtn} onPress={handleExportTxt}>
                    <Ionicons name="document-text-outline" size={18} color="#fff" />
                    <Text style={styles.primaryBtnText}>TXT İndir / Paylaş</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      <Modal
        visible={!!previewResult}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewResult(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{previewResult?.dosyaAdi}</Text>
              <TouchableOpacity onPress={() => setPreviewResult(null)}>
                <Ionicons name="close" size={24} color="#334155" />
              </TouchableOpacity>
            </View>
            {previewResult?.onizlemeDataUrl && (
              <Image
                source={{ uri: previewResult.onizlemeDataUrl }}
                style={{ width: '100%', height: 420, borderRadius: 10, backgroundColor: '#f8fafc' }}
                resizeMode="contain"
              />
            )}
            <Text style={{ fontSize: 11, color: '#475569', marginTop: 8 }}>
              Mavi artılar: 4 köşe hizalama • Yeşil halkalar: Okunan baloncuklar • Turuncu: Çift işaretleme
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#e2e8f0',
    margin: 12,
    marginBottom: 4,
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 9,
  },
  segmentBtnActive: { backgroundColor: '#1e3a8a' },
  segmentText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  segmentTextActive: { color: '#fff' },
  content: { padding: 12, gap: 12, paddingBottom: 32, maxWidth: 820, width: '100%', alignSelf: 'center' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  label: { fontSize: 12, fontWeight: '700', color: '#475569' },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  chipActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipTextActive: { color: '#fff' },
  twoColRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  counterBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  counterBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterBtnText: { fontSize: 16, fontWeight: '800', color: '#1e293b' },
  counterVal: { fontSize: 12, fontWeight: '700', color: '#334155', minWidth: 50, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  smallAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563eb',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bolumRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  secondaryBtnText: { color: '#1e3a8a', fontWeight: '700', fontSize: 13 },
  savedTplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  savedTplTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  savedTplSub: { fontSize: 11, color: '#64748b' },
  infoText: { fontSize: 13, color: '#334155' },
  qrPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#eff6ff',
    borderRadius: 12,
    padding: 12,
  },
  queueBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  resultTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  resultMeta: { fontSize: 11, color: '#64748b' },
  resultAns: { fontSize: 12, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, color: '#1e3a8a' },
  previewBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#eff6ff',
  },
  txtPreview: {
    backgroundColor: '#0f172a',
    color: '#e2e8f0',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12,
    borderRadius: 10,
    padding: 12,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
});
