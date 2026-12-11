import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import {
  apiAddDers,
  apiAddKazanim,
  apiAddKonu,
  apiDeleteDers,
  apiDeleteKazanim,
  apiDeleteKonu,
  apiUpdateDers,
  apiUpdateKazanim,
  apiUpdateKonu,
  fetchUserCurriculum,
} from '../services/apiService';
import { Ders, Kazanim, Konu, KullaniciProfili } from '../types/models';
import { confirmAction } from '../utils/confirm';

interface Props {
  user: KullaniciProfili;
}

export function CurriculumScreen({ user }: Props) {
  const { width } = useWindowDimensions();
  const isWide = Platform.OS === 'web' && width >= 900;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dersler, setDersler] = useState<Ders[]>([]);
  const [konular, setKonular] = useState<Konu[]>([]);
  const [kazanimlar, setKazanimlar] = useState<Kazanim[]>([]);

  const [selectedDersId, setSelectedDersId] = useState<number | null>(null);
  const [selectedKonuId, setSelectedKonuId] = useState<number | null>(null);

  const [newDersName, setNewDersName] = useState('');
  const [newKonuName, setNewKonuName] = useState('');
  const [newKazanimName, setNewKazanimName] = useState('');

  const [editingDers, setEditingDers] = useState<{ id: number; name: string } | null>(null);
  const [editingKonu, setEditingKonu] = useState<{ id: number; name: string } | null>(null);
  const [editingKazanim, setEditingKazanim] = useState<{ id: number; name: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchUserCurriculum(user.id);
      setDersler(data.dersler);
      setKonular(data.konular);
      setKazanimlar(data.kazanimlar);
      setSelectedDersId((prev) =>
        prev && data.dersler.some((d) => d.id === prev) ? prev : data.dersler[0]?.id ?? null
      );
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Ders/Konu/Kazanım listesi alınamadı.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredKonular = useMemo(
    () => (selectedDersId ? konular.filter((k) => k.dersId === selectedDersId) : []),
    [konular, selectedDersId]
  );

  useEffect(() => {
    if (!selectedDersId) {
      setSelectedKonuId(null);
      return;
    }
    setSelectedKonuId((prev) =>
      prev && filteredKonular.some((k) => k.id === prev) ? prev : filteredKonular[0]?.id ?? null
    );
  }, [selectedDersId, filteredKonular]);

  const filteredKazanimlar = useMemo(
    () => (selectedKonuId ? kazanimlar.filter((kz) => kz.konuId === selectedKonuId) : []),
    [kazanimlar, selectedKonuId]
  );

  const refreshCache = async () => {
    try {
      const data = await fetchUserCurriculum(user.id);
      setDersler(data.dersler);
      setKonular(data.konular);
      setKazanimlar(data.kazanimlar);
    } catch {
      // ignore
    }
  };

  // --- Ders CRUD ---
  const handleAddDers = async () => {
    const name = newDersName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const created = await apiAddDers(user.id, name);
      setNewDersName('');
      await refreshCache();
      setSelectedDersId(created.id);
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Ders eklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDers = async () => {
    if (!editingDers || !editingDers.name.trim()) return;
    setBusy(true);
    try {
      await apiUpdateDers(editingDers.id, user.id, editingDers.name.trim());
      setEditingDers(null);
      await refreshCache();
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Ders güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDers = (d: Ders) => {
    confirmAction(
      'Dersi Sil',
      `"${d.dersAdi}" dersi ve ona bağlı tüm konu ve kazanımlar silinsin mi?`,
      async () => {
        setBusy(true);
        try {
          await apiDeleteDers(d.id, user.id);
          await refreshCache();
        } catch (err: any) {
          Alert.alert('Hata', err?.message || 'Ders silinemedi.');
        } finally {
          setBusy(false);
        }
      }
    );
  };

  // --- Konu CRUD ---
  const handleAddKonu = async () => {
    if (!selectedDersId) return;
    const name = newKonuName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const created = await apiAddKonu(user.id, selectedDersId, name);
      setNewKonuName('');
      await refreshCache();
      setSelectedKonuId(created.id);
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Konu eklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveKonu = async () => {
    if (!editingKonu || !editingKonu.name.trim()) return;
    setBusy(true);
    try {
      await apiUpdateKonu(editingKonu.id, user.id, editingKonu.name.trim());
      setEditingKonu(null);
      await refreshCache();
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Konu güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteKonu = (k: Konu) => {
    confirmAction(
      'Konuyu Sil',
      `"${k.konuAdi}" konusu ve ona bağlı tüm kazanımlar silinsin mi?`,
      async () => {
        setBusy(true);
        try {
          await apiDeleteKonu(k.id, user.id);
          await refreshCache();
        } catch (err: any) {
          Alert.alert('Hata', err?.message || 'Konu silinemedi.');
        } finally {
          setBusy(false);
        }
      }
    );
  };

  // --- Kazanım CRUD ---
  const handleAddKazanim = async () => {
    if (!selectedDersId || !selectedKonuId) return;
    const name = newKazanimName.trim();
    if (!name) return;
    setBusy(true);
    try {
      await apiAddKazanim(user.id, selectedDersId, selectedKonuId, name);
      setNewKazanimName('');
      await refreshCache();
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Kazanım eklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveKazanim = async () => {
    if (!editingKazanim || !editingKazanim.name.trim()) return;
    setBusy(true);
    try {
      await apiUpdateKazanim(editingKazanim.id, user.id, editingKazanim.name.trim());
      setEditingKazanim(null);
      await refreshCache();
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Kazanım güncellenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteKazanim = (kz: Kazanim) => {
    confirmAction('Kazanımı Sil', `"${kz.kazanimAdi}" kazanımı silinsin mi?`, async () => {
      setBusy(true);
      try {
        await apiDeleteKazanim(kz.id, user.id);
        await refreshCache();
      } catch (err: any) {
        Alert.alert('Hata', err?.message || 'Kazanım silinemedi.');
      } finally {
        setBusy(false);
      }
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.loadingText}>Ders / Konu / Kazanımlar yükleniyor...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.topInfo}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Ders, Konu ve Kazanım Yönetimi</Text>
          <Text style={styles.subtitle}>
            {user.ad} {user.soyad} ({user.kullaniciAdi}) hesabına özel müfredat listesi. Soru eklerken bu liste kullanılır.
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={load} disabled={busy}>
          <Ionicons name="refresh" size={16} color="#1e40af" />
          <Text style={styles.refreshText}>Yenile</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.columnsContainer, isWide && styles.columnsWide]}
      >
        {/* 1. Sütun: Dersler */}
        <View style={[styles.panel, isWide && styles.panelWide]}>
          <View style={styles.panelHeader}>
            <Ionicons name="book-outline" size={18} color="#2563eb" />
            <Text style={styles.panelTitle}>1. Dersler ({dersler.length})</Text>
          </View>
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              placeholder="Yeni ders adı..."
              value={newDersName}
              onChangeText={setNewDersName}
              onSubmitEditing={handleAddDers}
            />
            <TouchableOpacity style={styles.addBtn} onPress={handleAddDers} disabled={busy}>
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addBtnText}>Ekle</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.listScroll} nestedScrollEnabled>
            {dersler.length === 0 ? (
              <Text style={styles.emptyText}>Henüz ders eklenmemiş.</Text>
            ) : (
              dersler.map((d) => {
                const isSelected = d.id === selectedDersId;
                const isEditing = editingDers?.id === d.id;
                return (
                  <View key={d.id} style={[styles.itemRow, isSelected && styles.itemRowActive]}>
                    {isEditing ? (
                      <View style={styles.editRow}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={editingDers.name}
                          onChangeText={(t) => setEditingDers({ id: d.id, name: t })}
                          autoFocus
                        />
                        <TouchableOpacity style={styles.iconBtnSave} onPress={handleSaveDers}>
                          <Ionicons name="checkmark" size={16} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.iconBtnCancel} onPress={() => setEditingDers(null)}>
                          <Ionicons name="close" size={16} color="#475569" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={{ flex: 1 }}
                          onPress={() => setSelectedDersId(d.id)}
                        >
                          <Text style={[styles.itemText, isSelected && styles.itemTextActive]}>
                            {d.dersAdi}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconBtn}
                          onPress={() => setEditingDers({ id: d.id, name: d.dersAdi })}
                        >
                          <Ionicons name="create-outline" size={16} color="#2563eb" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.iconBtn} onPress={() => handleDeleteDers(d)}>
                          <Ionicons name="trash-outline" size={16} color="#dc2626" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>

        {/* 2. Sütun: Konular */}
        <View style={[styles.panel, isWide && styles.panelWide]}>
          <View style={styles.panelHeader}>
            <Ionicons name="layers-outline" size={18} color="#0891b2" />
            <Text style={styles.panelTitle}>2. Konular ({filteredKonular.length})</Text>
          </View>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.input, !selectedDersId && styles.inputDisabled]}
              placeholder={selectedDersId ? 'Yeni konu adı...' : 'Önce ders seçin'}
              value={newKonuName}
              onChangeText={setNewKonuName}
              editable={!!selectedDersId}
              onSubmitEditing={handleAddKonu}
            />
            <TouchableOpacity
              style={[styles.addBtn, !selectedDersId && styles.btnDisabled]}
              onPress={handleAddKonu}
              disabled={busy || !selectedDersId}
            >
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addBtnText}>Ekle</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.listScroll} nestedScrollEnabled>
            {!selectedDersId ? (
              <Text style={styles.emptyText}>Konuları görmek için bir ders seçin.</Text>
            ) : filteredKonular.length === 0 ? (
              <Text style={styles.emptyText}>Bu derse ait konu yok.</Text>
            ) : (
              filteredKonular.map((k) => {
                const isSelected = k.id === selectedKonuId;
                const isEditing = editingKonu?.id === k.id;
                return (
                  <View key={k.id} style={[styles.itemRow, isSelected && styles.itemRowActive]}>
                    {isEditing ? (
                      <View style={styles.editRow}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={editingKonu.name}
                          onChangeText={(t) => setEditingKonu({ id: k.id, name: t })}
                          autoFocus
                        />
                        <TouchableOpacity style={styles.iconBtnSave} onPress={handleSaveKonu}>
                          <Ionicons name="checkmark" size={16} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.iconBtnCancel} onPress={() => setEditingKonu(null)}>
                          <Ionicons name="close" size={16} color="#475569" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={{ flex: 1 }}
                          onPress={() => setSelectedKonuId(k.id)}
                        >
                          <Text style={[styles.itemText, isSelected && styles.itemTextActive]}>
                            {k.konuAdi}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconBtn}
                          onPress={() => setEditingKonu({ id: k.id, name: k.konuAdi })}
                        >
                          <Ionicons name="create-outline" size={16} color="#2563eb" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.iconBtn} onPress={() => handleDeleteKonu(k)}>
                          <Ionicons name="trash-outline" size={16} color="#dc2626" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>

        {/* 3. Sütun: Kazanımlar */}
        <View style={[styles.panel, isWide && styles.panelWide]}>
          <View style={styles.panelHeader}>
            <Ionicons name="ribbon-outline" size={18} color="#7c3aed" />
            <Text style={styles.panelTitle}>3. Kazanımlar ({filteredKazanimlar.length})</Text>
          </View>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.input, !selectedKonuId && styles.inputDisabled]}
              placeholder={selectedKonuId ? 'Yeni kazanım adı...' : 'Önce konu seçin'}
              value={newKazanimName}
              onChangeText={setNewKazanimName}
              editable={!!selectedKonuId}
              onSubmitEditing={handleAddKazanim}
            />
            <TouchableOpacity
              style={[styles.addBtn, !selectedKonuId && styles.btnDisabled]}
              onPress={handleAddKazanim}
              disabled={busy || !selectedKonuId}
            >
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addBtnText}>Ekle</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.listScroll} nestedScrollEnabled>
            {!selectedKonuId ? (
              <Text style={styles.emptyText}>Kazanımları görmek için bir konu seçin.</Text>
            ) : filteredKazanimlar.length === 0 ? (
              <Text style={styles.emptyText}>Bu konuya ait kazanım yok.</Text>
            ) : (
              filteredKazanimlar.map((kz) => {
                const isEditing = editingKazanim?.id === kz.id;
                return (
                  <View key={kz.id} style={styles.itemRow}>
                    {isEditing ? (
                      <View style={styles.editRow}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={editingKazanim.name}
                          onChangeText={(t) => setEditingKazanim({ id: kz.id, name: t })}
                          autoFocus
                        />
                        <TouchableOpacity style={styles.iconBtnSave} onPress={handleSaveKazanim}>
                          <Ionicons name="checkmark" size={16} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconBtnCancel}
                          onPress={() => setEditingKazanim(null)}
                        >
                          <Ionicons name="close" size={16} color="#475569" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <Text style={[styles.itemText, { flex: 1 }]}>{kz.kazanimAdi}</Text>
                        <TouchableOpacity
                          style={styles.iconBtn}
                          onPress={() => setEditingKazanim({ id: kz.id, name: kz.kazanimAdi })}
                        >
                          <Ionicons name="create-outline" size={16} color="#2563eb" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconBtn}
                          onPress={() => handleDeleteKazanim(kz)}
                        >
                          <Ionicons name="trash-outline" size={16} color="#dc2626" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { color: '#64748b', fontSize: 13 },
  topInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  subtitle: { fontSize: 12, color: '#64748b', marginTop: 2 },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#eff6ff',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshText: { color: '#1e40af', fontWeight: '600', fontSize: 12 },
  columnsContainer: { padding: 12, gap: 12 },
  columnsWide: { flexDirection: 'row', alignItems: 'stretch', flex: 1 },
  panel: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
    minHeight: 260,
  },
  panelWide: { flex: 1, maxHeight: '100%' },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  panelTitle: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    backgroundColor: '#fff',
  },
  inputDisabled: { backgroundColor: '#f1f5f9', color: '#94a3b8' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
  },
  btnDisabled: { backgroundColor: '#94a3b8' },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  listScroll: { maxHeight: 420 },
  emptyText: { color: '#94a3b8', fontSize: 12, textAlign: 'center', paddingVertical: 20 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    marginBottom: 6,
    backgroundColor: '#f8fafc',
  },
  itemRowActive: { backgroundColor: '#eff6ff', borderColor: '#3b82f6' },
  itemText: { fontSize: 13, color: '#1e293b', fontWeight: '500' },
  itemTextActive: { color: '#1d4ed8', fontWeight: '700' },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  iconBtn: { padding: 5 },
  iconBtnSave: { backgroundColor: '#16a34a', padding: 6, borderRadius: 6 },
  iconBtnCancel: { backgroundColor: '#e2e8f0', padding: 6, borderRadius: 6 },
});

