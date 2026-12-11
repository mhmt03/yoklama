import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { confirmAction } from '../utils/confirm';
import {
  createDraftBank,
  deleteLocalBank,
  exportBankAsMg,
  importMgBankFile,
  inspectMgFileMetadata,
  listLocalBanks,
  openMgFileFromWebFile,
} from '../services/localDbService';
import { BankaOzeti } from '../types/models';

interface Props {
  onOpenBank: (bankId: string) => void;
}

interface FolderMgItem {
  file: File;
  name: string;
  sizeBytes: number;
  bankaAdi: string;
  soruSayisi: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BanksScreen({ onOpenBank }: Props) {
  const [banks, setBanks] = useState<BankaOzeti[]>([]);
  const [folderFiles, setFolderFiles] = useState<FolderMgItem[]>([]);
  const [scanningFolder, setScanningFolder] = useState(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const mgInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    const list = await listLocalBanks();
    setBanks(list);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // "Yeni Banka" -> İsim sormadan doğrudan taslak banka içerik sayfasını açar;
  // soru eklenmeden Bankalarım listesine ve sunucuya kaydedilmez.
  const handleQuickNewBank = async () => {
    const label = `Yeni Banka ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    const created = await createDraftBank(label, '');
    onOpenBank(created.id);
  };

  const handleImport = async () => {
    if (Platform.OS === 'web') {
      mgInputRef.current?.click();
      return;
    }
    try {
      const imported = await importMgBankFile();
      if (imported) {
        await refresh();
        onOpenBank(imported.id);
      }
    } catch (err: any) {
      Alert.alert('İçe Aktarma Hatası', err?.message || 'Dosya okunamadı.');
    }
  };

  const handleMgFileSelected = async (e: any) => {
    const file: File | undefined = e.target?.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.mg')) {
      Alert.alert('Geçersiz Dosya', 'Lütfen yalnızca .mg uzantılı bir banka dosyası seçin.');
      return;
    }
    try {
      setScanningFolder(true);
      const opened = await openMgFileFromWebFile(file);
      await refresh();
      onOpenBank(opened.id);
    } catch (err: any) {
      if (typeof window !== 'undefined') {
        const pwd = window.prompt(
          `${err?.message || 'Dosya açılamadı.'}\n\nDosya şifreliyse şifresini girin (boş bırakırsanız iptal edilir):`
        );
        if (pwd && pwd.trim()) {
          try {
            const opened = await openMgFileFromWebFile(file, pwd.trim());
            await refresh();
            onOpenBank(opened.id);
            return;
          } catch (err2: any) {
            Alert.alert('Açma Hatası', err2?.message || 'Şifre hatalı veya dosya okunamadı.');
            return;
          }
        }
      }
      Alert.alert('Açma Hatası', err?.message || 'Banka dosyası açılamadı.');
    } finally {
      setScanningFolder(false);
    }
  };

  const handleFolderSelected = async (e: any) => {
    const files: File[] = Array.from(e.target?.files || []).filter((f: any) =>
      f.name?.toLowerCase().endsWith('.mg')
    ) as File[];
    if (e.target) e.target.value = '';
    if (files.length === 0) {
      Alert.alert('Dosya Bulunamadı', 'Seçilen klasörde .mg uzantılı dosya bulunamadı.');
      return;
    }

    setScanningFolder(true);
    try {
      const items: FolderMgItem[] = [];
      for (const file of files) {
        const meta = await inspectMgFileMetadata(file);
        items.push({
          file,
          name: file.name,
          sizeBytes: file.size,
          bankaAdi: meta.bankaAdi || file.name.replace(/\.mg$/i, ''),
          soruSayisi: meta.soruSayisi,
        });
      }
      setFolderFiles(items);
    } finally {
      setScanningFolder(false);
    }
  };

  const handleOpenFolderFile = async (item: FolderMgItem) => {
    try {
      setScanningFolder(true);
      const opened = await openMgFileFromWebFile(item.file);
      await refresh();
      onOpenBank(opened.id);
    } catch (err: any) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const pwd = window.prompt(
          `${err?.message || 'Dosya şifreli görünüyor.'}\n\nAçmak için dosya şifresini girin (boş bırakırsanız iptal edilir):`
        );
        if (pwd && pwd.trim()) {
          try {
            const opened = await openMgFileFromWebFile(item.file, pwd.trim());
            await refresh();
            onOpenBank(opened.id);
            return;
          } catch (err2: any) {
            Alert.alert('Açma Hatası', err2?.message || 'Şifre hatalı veya dosya okunamadı.');
            return;
          }
        }
      }
      Alert.alert('Açma Hatası', err?.message || 'Banka açılamadı.');
    } finally {
      setScanningFolder(false);
    }
  };

  const handleDelete = (item: BankaOzeti) => {
    confirmAction('Bankayı Sil', `"${item.bankaAdi}" silinsin mi?`, async () => {
      await deleteLocalBank(item.id);
      await refresh();
    });
  };

  return (
    <View style={styles.root}>
      {Platform.OS === 'web' && (
        <>
          <input
            ref={mgInputRef}
            type="file"
            accept=".mg"
            style={{ display: 'none' }}
            onChange={handleMgFileSelected}
          />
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
            style={{ display: 'none' }}
            onChange={handleFolderSelected}
          />
        </>
      )}

      <View style={styles.topActions}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleQuickNewBank}>
          <Ionicons name="add-circle-outline" size={18} color="#fff" />
          <Text style={styles.primaryBtnText}>Yeni Banka</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} onPress={handleImport}>
          <Ionicons name="document-outline" size={18} color="#1e3a8a" />
          <Text style={styles.secondaryBtnText}>Banka Aç</Text>
        </TouchableOpacity>
        {Platform.OS === 'web' && (
          <TouchableOpacity
            style={[styles.secondaryBtn, { backgroundColor: '#fef3c7', borderColor: '#fde68a' }]}
            onPress={() => folderInputRef.current?.click()}
          >
            <Ionicons name="folder-open-outline" size={18} color="#92400e" />
            <Text style={[styles.secondaryBtnText, { color: '#92400e' }]}>Klasör Göster</Text>
          </TouchableOpacity>
        )}
      </View>

      {scanningFolder && (
        <View style={styles.scanBar}>
          <ActivityIndicator size="small" color="#2563eb" />
          <Text style={{ fontSize: 13, color: '#1e3a8a', fontWeight: '600' }}>
            Klasördeki .mg dosyaları taranıyor...
          </Text>
        </View>
      )}

      <FlatList
        data={banks}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ListHeaderComponent={
          folderFiles.length > 0 ? (
            <View style={styles.folderSection}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.folderTitle}>Klasördeki .mg Dosyaları ({folderFiles.length})</Text>
                <TouchableOpacity onPress={() => setFolderFiles([])}>
                  <Text style={{ fontSize: 12, color: '#64748b', fontWeight: '600' }}>Kapat</Text>
                </TouchableOpacity>
              </View>
              {folderFiles.map((f, idx) => (
                <TouchableOpacity
                  key={`${f.name}_${idx}`}
                  style={styles.folderCard}
                  onPress={() => handleOpenFolderFile(f)}
                >
                  <Ionicons name="server-outline" size={22} color="#2563eb" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bankTitle}>{f.name}</Text>
                    <Text style={styles.bankFile}>
                      {f.bankaAdi} • Boyut: {formatBytes(f.sizeBytes)} •{' '}
                      {f.soruSayisi >= 0 ? `${f.soruSayisi} Soru` : 'Şifreli / Bilinmiyor'}
                    </Text>
                  </View>
                  <View style={styles.folderOpenBtn}>
                    <Text style={styles.folderOpenText}>Aç</Text>
                    <Ionicons name="chevron-forward" size={16} color="#fff" />
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="library-outline" size={48} color="#94a3b8" />
            <Text style={styles.emptyTitle}>Henüz çalışma bankası yok</Text>
            <Text style={styles.emptySub}>
              "Yeni Banka" ile doğrudan soru eklemeye başlayabilir veya ".mg Aç" / "Klasör Göster" ile bilgisayarınızdaki bankaları açabilirsiniz.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => onOpenBank(item.id)}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.bankTitle}>{item.bankaAdi}</Text>
                <Text style={styles.bankFile}>{item.dosyaAdi}</Text>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countText}>{item.soruSayisi} Soru</Text>
              </View>
            </View>
            <View style={styles.cardFooter}>
              <Text style={styles.dateText}>
                Son düzenleme: {new Date(item.sonDuzenleme).toLocaleDateString('tr-TR')}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={(e: any) => {
                    e?.stopPropagation?.();
                    exportBankAsMg(item.id).catch((err) => Alert.alert('Hata', err.message));
                  }}
                >
                  <Ionicons name="download-outline" size={18} color="#2563eb" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.iconBtn, { backgroundColor: '#fef2f2' }]}
                  onPress={(e: any) => {
                    e?.stopPropagation?.();
                    handleDelete(item);
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color="#dc2626" />
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  topActions: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  primaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#16a34a',
    paddingVertical: 11,
    borderRadius: 10,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    paddingVertical: 11,
    borderRadius: 10,
  },
  secondaryBtnText: { color: '#1e3a8a', fontWeight: '700', fontSize: 13 },
  scanBar: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', padding: 10, backgroundColor: '#eff6ff' },
  folderSection: { backgroundColor: '#fff', borderRadius: 14, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: '#bfdbfe' },
  folderTitle: { fontSize: 14, fontWeight: '800', color: '#1e3a8a' },
  folderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  emptyBox: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#334155', marginTop: 12 },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 6 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 15,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#2563eb',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bankTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  bankFile: { fontSize: 12, color: '#64748b', marginTop: 2 },
  countBadge: { backgroundColor: '#dbeafe', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  countText: { color: '#1d4ed8', fontWeight: '700', fontSize: 12 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  dateText: { fontSize: 12, color: '#64748b' },
  iconBtn: { padding: 6, borderRadius: 8, backgroundColor: '#f8fafc' },
  folderOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563eb',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  folderOpenText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
