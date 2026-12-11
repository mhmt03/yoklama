import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportModal } from '../components/ExportModal';
import { confirmAction } from '../utils/confirm';
import { deleteSavedTest, getSavedTests, getSavedUser, SavedTestItem, saveSavedTest } from '../services/apiService';
import { exportQuestionsAsMg, getCartQuestions, saveCartQuestions } from '../services/localDbService';
import { SepetSoru } from '../types/models';

interface Props {
  onCartCountChange: (count: number) => void;
}

export function CartScreen({ onCartCountChange }: Props) {
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [items, setItems] = useState<SepetSoru[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [bankExportVisible, setBankExportVisible] = useState(false);
  const [sepetBankaAdi, setSepetBankaAdi] = useState('Sepet_Bankasi');
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [savedTestsVisible, setSavedTestsVisible] = useState(false);
  const [savedTests, setSavedTests] = useState<SavedTestItem[]>([]);
  const [editingTest, setEditingTest] = useState<{
    id?: number;
    testAdi: string;
    dersAdi: string;
    soruSayisi: string;
    grupSayisi: number;
    cevapAnahtariA: string;
    cevapAnahtariB: string;
    cevapAnahtariC: string;
    cevapAnahtariD: string;
  } | null>(null);

  const loadSavedTests = useCallback(async () => {
    try {
      const u = await getSavedUser();
      const list = await getSavedTests(u?.id || 0);
      setSavedTests(list);
    } catch {}
  }, []);

  const load = useCallback(async () => {
    const list = await getCartQuestions();
    setItems(list);
    onCartCountChange(list.length);
  }, [onCartCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const moveItem = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    await saveCartQuestions(next);
  };

  const removeItem = async (sepetId: string) => {
    const next = items.filter((x) => x.sepetId !== sepetId);
    setItems(next);
    onCartCountChange(next.length);
    await saveCartQuestions(next);
  };

  const clearCart = () => {
    confirmAction('Sepeti Temizle', 'Sepetteki tüm sorular kaldırılsın mı?', async () => {
      setItems([]);
      onCartCountChange(0);
      await saveCartQuestions([]);
    });
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Test Sepeti ({items.length})</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {items.length > 0 && (
            <TouchableOpacity style={styles.clearBtn} onPress={clearCart}>
              <Ionicons name="trash-outline" size={18} color="#dc2626" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.exportBtn, { backgroundColor: '#7c3aed' }]}
            onPress={() => {
              loadSavedTests();
              setSavedTestsVisible(true);
            }}
          >
            <Ionicons name="list-outline" size={18} color="#fff" />
            <Text style={styles.exportBtnText}>Kayıtlı Testler</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.exportBtn, { backgroundColor: '#16a34a' }, items.length === 0 && { opacity: 0.5 }]}
            disabled={items.length === 0}
            onPress={() => setBankExportVisible(true)}
          >
            <Ionicons name="download-outline" size={18} color="#fff" />
            <Text style={styles.exportBtnText}>Banka Üret (.mg)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.exportBtn, items.length === 0 && { opacity: 0.5 }]}
            disabled={items.length === 0}
            onPress={() => setModalVisible(true)}
          >
            <Ionicons name="document-text-outline" size={18} color="#fff" />
            <Text style={styles.exportBtnText}>Test Oluştur</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.sepetId}
        contentContainerStyle={{ padding: 14, paddingBottom: 32 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="cart-outline" size={48} color="#94a3b8" />
            <Text style={styles.emptyTitle}>Sepetiniz boş</Text>
            <Text style={styles.emptySub}>
              Soru bankalarından soru seçip "Seçilenleri Sepete Gönder" butonunu kullanın.
            </Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.qIndex}>
                #{index + 1} {item.bankaAdi ? `• ${item.bankaAdi}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => {
                    setPreviewZoom(1);
                    setPreviewIndex(index);
                  }}
                  style={styles.orderBtn}
                >
                  <Ionicons name="eye-outline" size={18} color="#2563eb" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => moveItem(index, -1)} style={styles.orderBtn}>
                  <Ionicons name="chevron-up" size={18} color="#334155" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => moveItem(index, 1)} style={styles.orderBtn}>
                  <Ionicons name="chevron-down" size={18} color="#334155" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => removeItem(item.sepetId)} style={styles.orderBtn}>
                  <Ionicons name="close" size={18} color="#dc2626" />
                </TouchableOpacity>
              </View>
            </View>
            {!!item.soruResmi && (
              <Image source={{ uri: item.soruResmi }} style={styles.thumb} resizeMode="contain" />
            )}
            {!!item.soruMetni && (
              <Text style={styles.qText} numberOfLines={3}>
                {item.soruMetni}
              </Text>
            )}
          </View>
        )}
      />

      <ExportModal
        visible={modalVisible}
        sorular={items}
        defaultBaslik="SINAV"
        onClose={() => {
          setModalVisible(false);
          loadSavedTests();
        }}
      />

      {/* Kayıtlı Testler ve Cevap Anahtarları Modalı */}
      <Modal visible={savedTestsVisible} transparent animationType="slide" onRequestClose={() => setSavedTestsVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 620, maxHeight: '88%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={styles.modalTitle}>Kayıtlı Testler ve Cevap Anahtarları ({savedTests.length})</Text>
              <TouchableOpacity onPress={() => setSavedTestsVisible(false)}>
                <Ionicons name="close" size={22} color="#334155" />
              </TouchableOpacity>
            </View>

            {editingTest ? (
              <ScrollView style={{ maxHeight: 440 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Test Adı</Text>
                <TextInput
                  style={styles.textInput}
                  value={editingTest.testAdi}
                  onChangeText={(v) => setEditingTest({ ...editingTest, testAdi: v })}
                  placeholder="Örn: 11. Sınıf Fizik Quiz"
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Ders Adı</Text>
                    <TextInput
                      style={styles.textInput}
                      value={editingTest.dersAdi}
                      onChangeText={(v) => setEditingTest({ ...editingTest, dersAdi: v })}
                      placeholder="Fizik"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Soru Sayısı</Text>
                    <TextInput
                      style={styles.textInput}
                      value={editingTest.soruSayisi}
                      keyboardType="number-pad"
                      onChangeText={(v) => setEditingTest({ ...editingTest, soruSayisi: v })}
                    />
                  </View>
                </View>

                <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Kitapçık Sayısı</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  {[1, 2, 3, 4].map((g) => (
                    <TouchableOpacity
                      key={g}
                      style={[
                        styles.exportBtn,
                        { backgroundColor: editingTest.grupSayisi === g ? '#2563eb' : '#e2e8f0', paddingHorizontal: 12, paddingVertical: 6 },
                      ]}
                      onPress={() => setEditingTest({ ...editingTest, grupSayisi: g })}
                    >
                      <Text style={{ color: editingTest.grupSayisi === g ? '#fff' : '#334155', fontWeight: '700', fontSize: 12 }}>
                        {g === 1 ? 'Tek (A)' : g === 2 ? 'A-B' : g === 3 ? 'A-B-C' : 'A-B-C-D'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>A Kitapçığı Cevap Anahtarı (Örn: ABCDE...)</Text>
                <TextInput
                  style={styles.textInput}
                  value={editingTest.cevapAnahtariA}
                  autoCapitalize="characters"
                  onChangeText={(v) => setEditingTest({ ...editingTest, cevapAnahtariA: v.toUpperCase() })}
                />
                {editingTest.grupSayisi >= 2 && (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>B Kitapçığı Cevap Anahtarı</Text>
                    <TextInput
                      style={styles.textInput}
                      value={editingTest.cevapAnahtariB}
                      autoCapitalize="characters"
                      onChangeText={(v) => setEditingTest({ ...editingTest, cevapAnahtariB: v.toUpperCase() })}
                    />
                  </>
                )}
                {editingTest.grupSayisi >= 3 && (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>C Kitapçığı Cevap Anahtarı</Text>
                    <TextInput
                      style={styles.textInput}
                      value={editingTest.cevapAnahtariC}
                      autoCapitalize="characters"
                      onChangeText={(v) => setEditingTest({ ...editingTest, cevapAnahtariC: v.toUpperCase() })}
                    />
                  </>
                )}
                {editingTest.grupSayisi >= 4 && (
                  <>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>D Kitapçığı Cevap Anahtarı</Text>
                    <TextInput
                      style={styles.textInput}
                      value={editingTest.cevapAnahtariD}
                      autoCapitalize="characters"
                      onChangeText={(v) => setEditingTest({ ...editingTest, cevapAnahtariD: v.toUpperCase() })}
                    />
                  </>
                )}

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity
                    style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#64748b' }]}
                    onPress={() => setEditingTest(null)}
                  >
                    <Text style={styles.exportBtnText}>Vazgeç</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#16a34a' }]}
                    onPress={async () => {
                      if (!editingTest.testAdi.trim() || !editingTest.cevapAnahtariA.trim()) {
                        Alert.alert('Eksik Bilgi', 'Test adı ve A kitapçığı cevap anahtarı zorunludur.');
                        return;
                      }
                      try {
                        const u = await getSavedUser();
                        await saveSavedTest({
                          id: editingTest.id,
                          kullaniciId: u?.id || 0,
                          testAdi: editingTest.testAdi.trim(),
                          dersAdi: editingTest.dersAdi.trim() || undefined,
                          soruSayisi: Math.max(1, parseInt(editingTest.soruSayisi, 10) || editingTest.cevapAnahtariA.trim().length),
                          grupSayisi: editingTest.grupSayisi,
                          cevapAnahtariA: editingTest.cevapAnahtariA.trim(),
                          cevapAnahtariB: editingTest.cevapAnahtariB.trim() || undefined,
                          cevapAnahtariC: editingTest.cevapAnahtariC.trim() || undefined,
                          cevapAnahtariD: editingTest.cevapAnahtariD.trim() || undefined,
                        });
                        setEditingTest(null);
                        await loadSavedTests();
                      } catch (e: any) {
                        Alert.alert('Hata', e?.message || 'Test kaydedilemedi.');
                      }
                    }}
                  >
                    <Text style={styles.exportBtnText}>Kaydet</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : (
              <>
                <TouchableOpacity
                  style={[styles.exportBtn, { alignSelf: 'flex-start', backgroundColor: '#2563eb', marginBottom: 10 }]}
                  onPress={() =>
                    setEditingTest({
                      testAdi: '',
                      dersAdi: '',
                      soruSayisi: '20',
                      grupSayisi: 1,
                      cevapAnahtariA: '',
                      cevapAnahtariB: '',
                      cevapAnahtariC: '',
                      cevapAnahtariD: '',
                    })
                  }
                >
                  <Ionicons name="add" size={16} color="#fff" />
                  <Text style={styles.exportBtnText}>Yeni Test / Anahtar Ekle</Text>
                </TouchableOpacity>
                <ScrollView style={{ maxHeight: 380 }}>
                  {savedTests.length === 0 ? (
                    <Text style={{ color: '#64748b', fontSize: 13, textAlign: 'center', paddingVertical: 20 }}>
                      Henüz kayıtlı test bulunmuyor. Test oluşturduğunuzda otomatik buraya kaydedilir.
                    </Text>
                  ) : (
                    savedTests.map((t) => (
                      <View key={t.id} style={{ borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 10, marginBottom: 8, backgroundColor: '#f8fafc' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontWeight: '700', fontSize: 14, color: '#0f172a', flex: 1 }}>{t.testAdi}</Text>
                          <View style={{ flexDirection: 'row', gap: 6 }}>
                            <TouchableOpacity
                              onPress={() =>
                                setEditingTest({
                                  id: t.id,
                                  testAdi: t.testAdi,
                                  dersAdi: t.dersAdi || '',
                                  soruSayisi: String(t.soruSayisi),
                                  grupSayisi: t.grupSayisi || 1,
                                  cevapAnahtariA: t.cevapAnahtariA || '',
                                  cevapAnahtariB: t.cevapAnahtariB || '',
                                  cevapAnahtariC: t.cevapAnahtariC || '',
                                  cevapAnahtariD: t.cevapAnahtariD || '',
                                })
                              }
                            >
                              <Ionicons name="create-outline" size={18} color="#2563eb" />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() =>
                                confirmAction('Testi Sil', `"${t.testAdi}" silinsin mi?`, async () => {
                                  const u = await getSavedUser();
                                  await deleteSavedTest(t.id, u?.id || 0);
                                  await loadSavedTests();
                                })
                              }
                            >
                              <Ionicons name="trash-outline" size={18} color="#dc2626" />
                            </TouchableOpacity>
                          </View>
                        </View>
                        <Text style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                          {t.dersAdi ? `${t.dersAdi} • ` : ''}{t.soruSayisi} Soru • {t.grupSayisi} Kitapçık
                        </Text>
                        <Text style={{ fontSize: 11, color: '#334155', marginTop: 3, fontFamily: 'monospace' }}>
                          A: {t.cevapAnahtariA}
                          {t.cevapAnahtariB ? `  |  B: ${t.cevapAnahtariB}` : ''}
                        </Text>
                      </View>
                    ))
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={bankExportVisible} transparent animationType="fade" onRequestClose={() => setBankExportVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Sepetteki Sorulardan .mg Banka Üret</Text>
            <Text style={{ fontSize: 13, color: '#475569', marginBottom: 10 }}>
              Sepetteki {items.length} soru .mg dosyası olarak cihazınıza/bilgisayarınıza indirilecek.
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Banka Adı</Text>
            <TextInput
              style={styles.textInput}
              value={sepetBankaAdi}
              onChangeText={setSepetBankaAdi}
              placeholder="Sepet_Bankasi"
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#64748b' }]}
                onPress={() => setBankExportVisible(false)}
              >
                <Text style={styles.exportBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#16a34a' }]}
                onPress={async () => {
                  try {
                    await exportQuestionsAsMg(sepetBankaAdi, items);
                    setBankExportVisible(false);
                  } catch (e: any) {
                    Alert.alert('Hata', e?.message || 'Banka üretilemedi.');
                  }
                }}
              >
                <Text style={styles.exportBtnText}>.mg İndir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Sepet Soru Önizleme Modalı (Düzenleme Yok, Zoom Var) */}
      <Modal
        visible={previewIndex !== null}
        animationType="fade"
        onRequestClose={() => setPreviewIndex(null)}
      >
        {previewIndex !== null && items[previewIndex] && (() => {
          const item = items[previewIndex];
          const baseH = Math.max(360, Math.round(winHeight * 0.72));
          const imgW = Math.round(Math.max(280, winWidth - 32) * previewZoom);
          const imgH = Math.round(baseH * previewZoom);
          const metin = (item.soruMetni || '').replace(/^\s*\/?>\s*|\s*\/?>\s*$/g, '').trim();
          return (
            <View style={{ flex: 1, backgroundColor: '#0f172a' }}>
              <View style={[styles.topBar, { backgroundColor: '#1e3a8a', borderBottomWidth: 0, gap: 8 }]}>
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15, flex: 1 }} numberOfLines={1}>
                  Soru #{previewIndex + 1} / {items.length} • Cevap: {item.dogruSik}
                </Text>
                {!!item.soruResmi && (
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
                {!!item.soruResmi && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={true}
                    style={{ marginBottom: 12 }}
                    contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
                  >
                    <Image
                      source={{ uri: item.soruResmi }}
                      style={{ width: imgW, height: imgH, backgroundColor: '#fff', borderRadius: 10 }}
                      resizeMode="contain"
                    />
                  </ScrollView>
                )}
                {!!metin && (
                  <Text style={{ color: '#f8fafc', fontSize: 16, lineHeight: 24, marginBottom: 12 }}>
                    {metin}
                  </Text>
                )}
                {item.sikkarAyriMi &&
                  (['A', 'B', 'C', 'D', 'E'] as const).map((h) => {
                    const val = item.siklar?.[h];
                    if (!val) return null;
                    const isCorrect = item.dogruSik === h;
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
                  style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#334155' }]}
                  disabled={previewIndex <= 0}
                  onPress={() => setPreviewIndex((p) => (p !== null && p > 0 ? p - 1 : p))}
                >
                  <Text style={styles.exportBtnText}>Önceki</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.exportBtn, { flex: 1, justifyContent: 'center', backgroundColor: '#2563eb' }]}
                  disabled={previewIndex >= items.length - 1}
                  onPress={() => setPreviewIndex((p) => (p !== null && p < items.length - 1 ? p + 1 : p))}
                >
                  <Text style={styles.exportBtnText}>Sonraki</Text>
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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  clearBtn: { padding: 8, backgroundColor: '#fef2f2', borderRadius: 8, borderWidth: 1, borderColor: '#fecaca' },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  exportBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptyBox: { alignItems: 'center', paddingVertical: 64, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#334155', marginTop: 12 },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 6 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  qIndex: { fontWeight: '700', color: '#1e3a8a', fontSize: 13 },
  orderBtn: { padding: 4, backgroundColor: '#f8fafc', borderRadius: 6, borderWidth: 1, borderColor: '#e2e8f0' },
  thumb: { width: '100%', height: 110, backgroundColor: '#f8fafc', borderRadius: 8, marginBottom: 6 },
  qText: { fontSize: 13, color: '#334155' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  textInput: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 14 },
});
