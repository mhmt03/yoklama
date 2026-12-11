import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import * as DocumentPicker from 'expo-document-picker';
import {
  adminAnalyzeSchema,
  adminClearLogs,
  adminConvertBank,
  adminDeleteUser,
  adminDownloadConvertedBank,
  adminExtendUser,
  adminGetAllBanks,
  adminGetLogs,
  adminGetUsers,
  adminOpenMgFile,
  adminSaveUser,
  adminUpdateFilePassword,
  AdminUserItem,
} from '../services/apiService';
import { saveLocalBank } from '../services/localDbService';
import { confirmAction } from '../utils/confirm';
import { BankaDetay, DogruSik, KullaniciProfili, ZORLUK_LISTESI, ZorlukSeviye } from '../types/models';

interface Props {
  admin: KullaniciProfili;
  onOpenImportedBank: (bankId: string) => void;
}

type AdminSubTab = 'users' | 'logs' | 'banks' | 'convert';

export function AdminScreen({ admin, onOpenImportedBank }: Props) {
  const [subTab, setSubTab] = useState<AdminSubTab>('users');
  const [loading, setLoading] = useState(false);

  // Kullanıcılar
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userModalVisible, setUserModalVisible] = useState(false);
  const [editUserId, setEditUserId] = useState<number | undefined>(undefined);
  const [uKullaniciAdi, setUKullaniciAdi] = useState('');
  const [uAd, setUAd] = useState('');
  const [uSoyad, setUSoyad] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uTur, setUTur] = useState('user');
  const [uAktif, setUAktif] = useState(true);
  const [uBitis, setUBitis] = useState('');
  const [uSifre, setUSifre] = useState('');
  const [uSoruYetki, setUSoruYetki] = useState(true);
  const [uTasarimYetki, setUTasarimYetki] = useState(true);
  const [uOkumaYetki, setUOkumaYetki] = useState(true);

  // Loglar
  const [logType, setLogType] = useState<'site' | 'files'>('site');
  const [logContent, setLogContent] = useState('');
  const [dosyaIdInput, setDosyaIdInput] = useState('');
  const [dosyaSifreInput, setDosyaSifreInput] = useState('');

  // Başka Soru Bankası Açma
  const [allBanks, setAllBanks] = useState<any[]>([]);
  const [openPassword, setOpenPassword] = useState('');

  // Dönüştürücü
  const [pickedFile, setPickedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [schemaInfo, setSchemaInfo] = useState<any>(null);
  const [convBankName, setConvBankName] = useState('Dönüştürülen Banka');
  const [convTable, setConvTable] = useState('');
  const [convSoruCol, setConvSoruCol] = useState('');
  const [convSoruResmiCol, setConvSoruResmiCol] = useState('');
  const [convCevapCol, setConvCevapCol] = useState('');
  const [convZorlukCol, setConvZorlukCol] = useState('');
  const [convSikACol, setConvSikACol] = useState('');
  const [convSikBCol, setConvSikBCol] = useState('');
  const [convSikCCol, setConvSikCCol] = useState('');
  const [convSikDCol, setConvSikDCol] = useState('');
  const [convSikECol, setConvSikECol] = useState('');
  const [convKonuCol, setConvKonuCol] = useState('');
  const [convKonuTable, setConvKonuTable] = useState('');
  const [convKonuIdCol, setConvKonuIdCol] = useState('');
  const [convKonuAdiCol, setConvKonuAdiCol] = useState('');
  const [convKaynakCol, setConvKaynakCol] = useState('');
  const [convDersAdi, setConvDersAdi] = useState('Genel');
  const [convKaynak, setConvKaynak] = useState('');
  const [convSoruMetniAyriMi, setConvSoruMetniAyriMi] = useState<'auto' | 'true' | 'false'>('auto');
  const [convSiklarAyriMi, setConvSiklarAyriMi] = useState<'auto' | 'true' | 'false'>('auto');
  const [convVarsayilanCevap, setConvVarsayilanCevap] = useState<DogruSik>('A');
  const [convVarsayilanZorluk, setConvVarsayilanZorluk] = useState<ZorlukSeviye>('orta');
  const [colPickerModal, setColPickerModal] = useState<{
    title: string;
    cols: string[];
    samples?: Record<string, string>;
    allowEmpty: boolean;
    current: string;
    onSelect: (v: string) => void;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminGetUsers(admin);
      setUsers(list);
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Kullanıcılar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [admin]);

  const loadLogs = useCallback(async (type: 'site' | 'files') => {
    setLoading(true);
    try {
      const text = await adminGetLogs(admin, type);
      setLogContent(text || 'Log kaydı bulunamadı.');
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Loglar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [admin]);

  const loadBanks = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminGetAllBanks(admin);
      setAllBanks(list);
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Bankalar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [admin]);

  useEffect(() => {
    if (subTab === 'users') loadUsers();
    else if (subTab === 'logs') loadLogs(logType);
    else if (subTab === 'banks') loadBanks();
  }, [subTab, logType, loadUsers, loadLogs, loadBanks]);

  const openUserModal = (u?: AdminUserItem) => {
    if (u) {
      setEditUserId(u.id);
      setUKullaniciAdi(u.kullaniciAdi);
      setUAd(u.ad);
      setUSoyad(u.soyad);
      setUEmail(u.email);
      setUTur(u.kullaniciTuru);
      setUAktif(u.aktifMi);
      setUBitis(u.sonKullanmaTarihi);
      setUSifre('');
      setUSoruYetki(u.soruBankasiYetkisi ?? true);
      setUTasarimYetki(u.optikTasarimYetkisi ?? true);
      setUOkumaYetki(u.optikOkumaYetkisi ?? true);
    } else {
      setEditUserId(undefined);
      setUKullaniciAdi('');
      setUAd('');
      setUSoyad('');
      setUEmail('');
      setUTur('user');
      setUAktif(true);
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      setUBitis(nextMonth.toISOString().slice(0, 10));
      setUSifre('');
      setUSoruYetki(true);
      setUTasarimYetki(true);
      setUOkumaYetki(true);
    }
    setUserModalVisible(true);
  };

  const handleSaveUser = async () => {
    try {
      await adminSaveUser(admin, {
        id: editUserId,
        kullaniciAdi: uKullaniciAdi,
        ad: uAd,
        soyad: uSoyad,
        email: uEmail,
        kullaniciTuru: uTur,
        aktifMi: uAktif,
        sonKullanmaTarihi: uBitis,
        yeniSifre: uSifre || undefined,
        soruBankasiYetkisi: uSoruYetki,
        optikTasarimYetkisi: uTasarimYetki,
        optikOkumaYetkisi: uOkumaYetki,
      });
      setUserModalVisible(false);
      await loadUsers();
      Alert.alert('Başarılı', 'Kullanıcı kaydedildi.');
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Kaydedilemedi.');
    }
  };

  const handleExtend = async (id: number, ay: number, gun?: number) => {
    try {
      await adminExtendUser(admin, id, ay, gun);
      await loadUsers();
      Alert.alert('Başarılı', gun ? `Üyelik +${gun} gün uzatıldı.` : `Üyelik +${ay} ay uzatıldı.`);
    } catch (e: any) {
      Alert.alert('Hata', e?.message);
    }
  };

  const handleDeleteUser = (u: AdminUserItem) => {
    confirmAction('Kullanıcıyı Sil', `"${u.kullaniciAdi}" silinsin mi?`, async () => {
      try {
        await adminDeleteUser(admin, u.id);
        await loadUsers();
      } catch (e: any) {
        Alert.alert('Hata', e?.message);
      }
    });
  };

  const appendFileToFormData = async (fd: FormData, asset: DocumentPicker.DocumentPickerAsset) => {
    if (Platform.OS === 'web' && asset.file) {
      fd.append('dosya', asset.file, asset.name);
    } else {
      fd.append('dosya', {
        uri: asset.uri,
        name: asset.name || 'banka.mg',
        type: 'application/octet-stream',
      } as any);
    }
  };

  const handleOpenOtherMgBank = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      setLoading(true);
      const fd = new FormData();
      await appendFileToFormData(fd, res.assets[0]);
      if (openPassword.trim()) fd.append('sifre', openPassword.trim());

      const data = await adminOpenMgFile(admin, fd);
      const id = `bank_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const now = new Date().toISOString();
      const detail: BankaDetay = {
        id,
        bankaAdi: data.bankaAdi || 'Açılan Banka',
        aciklama: 'Admin tarafından sunucu üzerinden açıldı',
        dosyaAdi: res.assets[0].name || `${id}.mg`,
        soruSayisi: (data.sorular || []).length,
        olusturmaTarihi: now,
        sonDuzenleme: now,
        dersler: data.dersler?.length ? data.dersler : [{ id: 1, dersAdi: 'Genel' }],
        konular: data.konular?.length ? data.konular : [{ id: 1, dersId: 1, konuAdi: 'Genel Konu' }],
        kazanimlar: data.kazanimlar?.length ? data.kazanimlar : [{ id: 1, konuId: 1, kazanimAdi: 'Genel Kazanım' }],
        sorular: data.sorular || [],
      };
      await saveLocalBank(detail);
      Alert.alert('Başarılı', `"${detail.bankaAdi}" (${detail.soruSayisi} soru) açıldı.`, [
        { text: 'Bankayı Görüntüle', onPress: () => onOpenImportedBank(id) },
      ]);
    } catch (e: any) {
      Alert.alert('Açma Hatası', e?.message || 'Dosya açılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const applyTableSelection = (tablolar: any[], tableName: string) => {
    setConvTable(tableName);
    const tbl = tablolar.find((t: any) => t.tabloAdi === tableName);
    const cols: string[] = tbl?.kolonlar || [];
    const pick = (re: RegExp) => cols.find((c) => re.test(c)) || '';

    const metinCol = pick(/^(soru|soru_?metni|sorumetni|question|icerik|metin)/i);
    const resimCol = pick(/(soru_?resmi|resim|gorsel|image|img)/i);
    setConvSoruCol(metinCol || (!resimCol ? cols[0] || '' : ''));
    setConvSoruResmiCol(resimCol);
    setConvCevapCol(pick(/(dogru_?cevap|dogru|cevap|answer|key)/i));
    setConvZorlukCol(pick(/(zorluk|difficulty|level|seviye)/i));
    setConvSikACol(pick(/(secenek_?1|secenek_?a|sik_?a|a_?sikki|^a$)/i));
    setConvSikBCol(pick(/(secenek_?2|secenek_?b|sik_?b|b_?sikki|^b$)/i));
    setConvSikCCol(pick(/(secenek_?3|secenek_?c|sik_?c|c_?sikki|^c$)/i));
    setConvSikDCol(pick(/(secenek_?4|secenek_?d|sik_?d|d_?sikki|^d$)/i));
    setConvSikECol(pick(/(secenek_?5|secenek_?e|sik_?e|e_?sikki|^e$)/i));
    setConvKonuCol(pick(/(konu|topic|unite|unit)/i));
    setConvKaynakCol(pick(/(kaynak|source|yayin)/i));
  };

  const handlePickConvertFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['*/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    setPickedFile(asset);
    setConvBankName((asset.name || 'Banka').replace(/\.(hzb|db|sqlite|mg)$/i, ''));
    setLoading(true);
    try {
      const fd = new FormData();
      await appendFileToFormData(fd, asset);
      const schema = await adminAnalyzeSchema(admin, fd);
      setSchemaInfo(schema);
      const tablolar: any[] = schema?.tablolar || [];
      // Soru tablosunu otomatik tahmin et (SORULAR varsa onu, yoksa en çok satırlı tabloyu seç)
      const bestTable =
        tablolar.find((t) => /soru/i.test(t.tabloAdi)) ||
        [...tablolar].sort((a, b) => (b.satirSayisi || 0) - (a.satirSayisi || 0))[0];
      if (bestTable) {
        applyTableSelection(tablolar, bestTable.tabloAdi);
      }
      const konuTbl = tablolar.find((t) => /konu/i.test(t.tabloAdi) && t.tabloAdi !== bestTable?.tabloAdi);
      if (konuTbl) {
        setConvKonuTable(konuTbl.tabloAdi);
        const kCols: string[] = konuTbl.kolonlar || [];
        setConvKonuIdCol(kCols.find((c) => /(id|no|kod)/i.test(c)) || kCols[0] || '');
        setConvKonuAdiCol(kCols.find((c) => /(ad|adi|baslik|isim|konu)/i.test(c)) || kCols[1] || '');
      } else {
        setConvKonuTable('');
        setConvKonuIdCol('');
        setConvKonuAdiCol('');
      }
    } catch (e: any) {
      Alert.alert('Şema Analiz Hatası', e?.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunConvert = async () => {
    if (!pickedFile || !convTable || (!convSoruCol && !convSoruResmiCol)) {
      Alert.alert('Eksik Bilgi', 'Lütfen dosya, soru tablosu ve en az bir soru metni veya soru resmi kolonunu seçin.');
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      await appendFileToFormData(fd, pickedFile);
      fd.append('BankaAdi', convBankName.trim() || 'Donusturulen_Banka');
      fd.append('SoruTabloAdi', convTable);
      if (convSoruCol) fd.append('SoruMetniVeyaResmiKolon', convSoruCol);
      if (convSoruResmiCol) fd.append('SoruResmiKolon', convSoruResmiCol);
      if (convCevapCol) fd.append('DogruCevapKolon', convCevapCol);
      if (convZorlukCol) fd.append('ZorlukKolon', convZorlukCol);
      if (convSikACol) fd.append('SikAKolon', convSikACol);
      if (convSikBCol) fd.append('SikBKolon', convSikBCol);
      if (convSikCCol) fd.append('SikCKolon', convSikCCol);
      if (convSikDCol) fd.append('SikDKolon', convSikDCol);
      if (convSikECol) fd.append('SikEKolon', convSikECol);
      if (convKonuCol) fd.append('SoruKonuKolon', convKonuCol);
      if (convKonuTable) fd.append('KonuTabloAdi', convKonuTable);
      if (convKonuIdCol) fd.append('KonuTabloIdKolon', convKonuIdCol);
      if (convKonuAdiCol) fd.append('KonuTabloAdiKolon', convKonuAdiCol);
      if (convDersAdi.trim()) fd.append('VarsayilanDersAdi', convDersAdi.trim());
      if (convKaynakCol) fd.append('KaynakKolon', convKaynakCol);
      if (convKaynak.trim()) fd.append('SabitKaynak', convKaynak.trim());
      if (convSoruMetniAyriMi !== 'auto') fd.append('VarsayilanSoruMetniAyriMi', convSoruMetniAyriMi);
      if (convSiklarAyriMi !== 'auto') fd.append('VarsayilanSiklarAyriMi', convSiklarAyriMi);
      if (!convCevapCol) fd.append('VarsayilanDogruCevap', convVarsayilanCevap);
      if (!convZorlukCol) fd.append('VarsayilanZorluk', convVarsayilanZorluk);

      const res = await adminConvertBank(admin, fd);
      if (!res.basarili) {
        Alert.alert('Dönüştürme Hatası', res.mesaj || 'Dönüştürülemedi.');
        return;
      }
      if (res.dosyaId) {
        await adminDownloadConvertedBank(admin, res.dosyaId, convBankName.trim() || 'banka');
      }
      Alert.alert('Dönüştürme Tamamlandı', res.mesaj || 'Banka .mg formatına dönüştürüldü ve indirildi.');
    } catch (e: any) {
      Alert.alert('Hata', e?.message);
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return [u.kullaniciAdi, u.ad, u.soyad, u.email, u.kullaniciTuru].join(' ').toLowerCase().includes(q);
  });

  return (
    <View style={styles.root}>
      {/* Alt Admin Sekmeleri */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.subTabBar} contentContainerStyle={{ paddingHorizontal: 10, gap: 8 }}>
        {[
          { key: 'users', label: 'Kullanıcılar', icon: 'people-outline' },
          { key: 'logs', label: 'Loglar', icon: 'document-text-outline' },
          { key: 'banks', label: 'Banka Aç', icon: 'folder-open-outline' },
          { key: 'convert', label: 'Dönüştürücü', icon: 'swap-horizontal-outline' },
        ].map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.subTab, subTab === t.key && styles.subTabActive]}
            onPress={() => setSubTab(t.key as AdminSubTab)}
          >
            <Ionicons name={t.icon as any} size={16} color={subTab === t.key ? '#fff' : '#334155'} />
            <Text style={[styles.subTabText, subTab === t.key && styles.subTabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading && <ActivityIndicator size="small" color="#2563eb" style={{ marginVertical: 8 }} />}

      {/* 1. KULLANICILAR */}
      {subTab === 'users' && (
        <View style={{ flex: 1 }}>
          <View style={styles.toolbar}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="Kullanıcı ara..."
              value={userSearch}
              onChangeText={setUserSearch}
            />
            <TouchableOpacity style={styles.addBtn} onPress={() => openUserModal()}>
              <Ionicons name="person-add-outline" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Yeni</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={filteredUsers}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      {[item.ad, item.soyad].filter((v) => v && v !== '-').join(' ') || item.kullaniciAdi}
                    </Text>
                    <Text style={styles.cardSub}>
                      Kullanıcı Adı: <Text style={{ fontWeight: '700' }}>{item.kullaniciAdi}</Text>{item.email ? ` • ${item.email}` : ''}
                    </Text>
                    <Text style={styles.cardSub}>
                      Tür: <Text style={{ fontWeight: '700' }}>{item.kullaniciTuru}</Text> • Bitiş: {item.sonKullanmaTarihi} • {item.aktifMi ? 'Aktif' : 'Pasif'}
                    </Text>
                    {!!item.veriTabanSifresi && (
                      <Text style={[styles.cardSub, { color: '#1e3a8a', fontWeight: '600' }]}>
                        DB Şifresi (.mg): {item.veriTabanSifresi}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.chipBtn} onPress={() => handleExtend(item.id, 0, 15)}>
                    <Text style={styles.chipBtnText}>+15 Gün</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.chipBtn} onPress={() => handleExtend(item.id, 1)}>
                    <Text style={styles.chipBtnText}>+1 Ay</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.chipBtn} onPress={() => handleExtend(item.id, 12)}>
                    <Text style={styles.chipBtnText}>+1 Yıl</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.chipBtn} onPress={() => openUserModal(item)}>
                    <Text style={styles.chipBtnText}>Düzenle</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chipBtn, { borderColor: '#fecaca', backgroundColor: '#fef2f2' }]}
                    onPress={() => handleDeleteUser(item)}
                  >
                    <Text style={[styles.chipBtnText, { color: '#dc2626' }]}>Sil</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        </View>
      )}

      {/* 2. LOGLAR */}
      {subTab === 'logs' && (
        <ScrollView style={{ flex: 1, padding: 12 }}>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={[styles.pill, logType === 'site' && styles.pillActive]}
              onPress={() => setLogType('site')}
            >
              <Text style={[styles.pillText, logType === 'site' && { color: '#fff' }]}>Site Hareket Logları</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, logType === 'files' && styles.pillActive]}
              onPress={() => setLogType('files')}
            >
              <Text style={[styles.pillText, logType === 'files' && { color: '#fff' }]}>Dosya Şifre Logları</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, { borderColor: '#fecaca', backgroundColor: '#fef2f2' }]}
              onPress={async () => {
                await adminClearLogs(admin, logType);
                await loadLogs(logType);
              }}
            >
              <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>Temizle</Text>
            </TouchableOpacity>
          </View>

          {logType === 'files' && (
            <View style={[styles.card, { marginTop: 10 }]}>
              <Text style={styles.sectionLabel}>Dosya Şifresi Güncelle</Text>
              <TextInput
                style={styles.input}
                placeholder="Dosya ID"
                value={dosyaIdInput}
                onChangeText={setDosyaIdInput}
              />
              <TextInput
                style={styles.input}
                placeholder="Yeni Şifre"
                value={dosyaSifreInput}
                onChangeText={setDosyaSifreInput}
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={async () => {
                  try {
                    await adminUpdateFilePassword(admin, dosyaIdInput.trim(), dosyaSifreInput.trim());
                    Alert.alert('Başarılı', 'Dosya şifresi güncellendi.');
                    await loadLogs('files');
                  } catch (e: any) {
                    Alert.alert('Hata', e?.message);
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>Şifreyi Güncelle</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={[styles.card, { marginTop: 10 }]}>
            <Text style={styles.logText}>{logContent}</Text>
          </View>
        </ScrollView>
      )}

      {/* 3. BAŞKA SORU BANKASI AÇ */}
      {subTab === 'banks' && (
        <ScrollView style={{ flex: 1, padding: 12 }}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Başka Bir .mg / .db Soru Bankası Aç</Text>
            <TextInput
              style={styles.input}
              placeholder="Dosya şifreli ise şifreyi girin (opsiyonel)"
              value={openPassword}
              onChangeText={setOpenPassword}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleOpenOtherMgBank}>
              <Text style={styles.primaryBtnText}>.mg / .db Dosyası Seç ve Aç</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 10, marginBottom: 6 }]}>
            Sunucuda Kayıtlı Kullanıcı Bankaları ({allBanks.length})
          </Text>
          {allBanks.map((b) => (
            <View key={b.id} style={styles.card}>
              <Text style={styles.cardTitle}>{b.bankaAdi}</Text>
              <Text style={styles.cardSub}>
                Kullanıcı: {b.kullaniciAdSoyad ? `${b.kullaniciAdSoyad} (${b.kullaniciAdi})` : b.kullaniciAdi} • DosyaId: {b.dosyaId} • {b.sonDuzenleme}
              </Text>
            </View>
          ))}
        </ScrollView>
      )}

      {/* 4. BANKA DÖNÜŞTÜRÜCÜ */}
      {subTab === 'convert' && (() => {
        const tablolar: any[] = schemaInfo?.tablolar || [];
        const activeTbl = tablolar.find((t: any) => t.tabloAdi === convTable);
        const activeCols: string[] = activeTbl?.kolonlar || [];
        const sampleMap: Record<string, string> = activeTbl?.ornekDegerler || {};
        const konuTbl = tablolar.find((t: any) => t.tabloAdi === convKonuTable);
        const konuCols: string[] = konuTbl?.kolonlar || [];

        const renderColPicker = (
          label: string,
          value: string,
          onSelect: (v: string) => void,
          cols: string[],
          allowEmpty = true,
          samples: Record<string, string> = sampleMap
        ) => (
          <View style={{ marginBottom: 10 }}>
            <Text style={styles.smallLabel}>{label}</Text>
            {Platform.OS === 'web' ? (
              <select
                value={value}
                onChange={(e: any) => onSelect(e.target.value)}
                style={{
                  width: '100%',
                  height: 38,
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  padding: '0 10px',
                  fontSize: 13,
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  cursor: 'pointer',
                }}
              >
                {allowEmpty && <option value="">(Yok / Seçilmedi)</option>}
                {cols.map((col) => (
                  <option key={col} value={col}>
                    {samples[col] ? `${col} (${samples[col]})` : col}
                  </option>
                ))}
              </select>
            ) : (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderWidth: 1,
                  borderColor: '#cbd5e1',
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  backgroundColor: '#fff',
                }}
                onPress={() =>
                  setColPickerModal({
                    title: label,
                    cols,
                    samples,
                    allowEmpty,
                    current: value,
                    onSelect,
                  })
                }
              >
                <Text style={{ fontSize: 13, color: value ? '#0f172a' : '#64748b', flex: 1 }} numberOfLines={1}>
                  {value ? (samples[value] ? `${value} (${samples[value]})` : value) : '(Yok / Seçilmedi)'}
                </Text>
                <Ionicons name="chevron-down" size={16} color="#64748b" />
              </TouchableOpacity>
            )}
          </View>
        );

        return (
        <ScrollView style={{ flex: 1, padding: 12 }}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Eski Banka / Veritabanı Dönüştürücü (.hzb, .db, .sqlite → .mg)</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={handlePickConvertFile}>
              <Text style={styles.primaryBtnText}>
                {pickedFile ? `Seçili: ${pickedFile.name}` : '1. Veritabanı Dosyası Seç ve Analiz Et'}
              </Text>
            </TouchableOpacity>

            {schemaInfo?.tablolar && (
              <View style={{ marginTop: 12 }}>
                <Text style={styles.smallLabel}>Yeni Banka Adı</Text>
                <TextInput style={styles.input} value={convBankName} onChangeText={setConvBankName} />

                <Text style={styles.smallLabel}>Soru Tablosu Seçin</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  {tablolar.map((t: any) => (
                    <TouchableOpacity
                      key={t.tabloAdi}
                      style={[styles.pill, convTable === t.tabloAdi && styles.pillActive]}
                      onPress={() => applyTableSelection(tablolar, t.tabloAdi)}
                    >
                      <Text style={[styles.pillText, convTable === t.tabloAdi && { color: '#fff' }]}>
                        {t.tabloAdi} ({t.satirSayisi})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {activeCols.length > 0 && (
                  <View style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#1e3a8a', marginBottom: 6 }}>
                      "{convTable}" Tablo Başlıkları ({activeCols.length} kolon) ve İlk Satır Örneği
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {activeCols.map((c) => (
                        <View key={c} style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#0f172a' }}>{c}</Text>
                          {sampleMap[c] ? (
                            <Text style={{ fontSize: 10, color: '#64748b' }} numberOfLines={1}>
                              {sampleMap[c]}
                            </Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <Text style={[styles.sectionLabel, { fontSize: 13, marginBottom: 8 }]}>
                  .mg Alan Eşleştirme (Dokunarak Seçin)
                </Text>

                {renderColPicker('Soru Metni Kolonu (SoruMetni)', convSoruCol, setConvSoruCol, activeCols, true)}
                {renderColPicker('Soru Resmi Kolonu (SoruResmi - Ayrıysa)', convSoruResmiCol, setConvSoruResmiCol, activeCols, true)}
                {renderColPicker('Doğru Cevap Kolonu', convCevapCol, setConvCevapCol, activeCols)}
                {renderColPicker('Zorluk Seviyesi Kolonu', convZorlukCol, setConvZorlukCol, activeCols)}
                {renderColPicker('A Şıkkı Kolonu', convSikACol, setConvSikACol, activeCols)}
                {renderColPicker('B Şıkkı Kolonu', convSikBCol, setConvSikBCol, activeCols)}
                {renderColPicker('C Şıkkı Kolonu', convSikCCol, setConvSikCCol, activeCols)}
                {renderColPicker('D Şıkkı Kolonu', convSikDCol, setConvSikDCol, activeCols)}
                {renderColPicker('E Şıkkı Kolonu', convSikECol, setConvSikECol, activeCols)}
                {renderColPicker('Konu Kolonu (Soru Tablosundaki)', convKonuCol, setConvKonuCol, activeCols)}
                {renderColPicker('Kaynak Kolonu', convKaynakCol, setConvKaynakCol, activeCols)}

                {tablolar.length > 1 && (
                  <View style={{ marginTop: 4, marginBottom: 8, padding: 8, backgroundColor: '#f1f5f9', borderRadius: 8 }}>
                    <Text style={styles.smallLabel}>Konu Adları Ayrı Tablodaysa Seçin (Opsiyonel)</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                      <TouchableOpacity
                        style={[styles.pill, convKonuTable === '' && styles.pillActive]}
                        onPress={() => setConvKonuTable('')}
                      >
                        <Text style={[styles.pillText, convKonuTable === '' && { color: '#fff' }]}>(Yok)</Text>
                      </TouchableOpacity>
                      {tablolar.map((t: any) => (
                        <TouchableOpacity
                          key={t.tabloAdi}
                          style={[styles.pill, convKonuTable === t.tabloAdi && styles.pillActive]}
                          onPress={() => {
                            setConvKonuTable(t.tabloAdi);
                            const kc: string[] = t.kolonlar || [];
                            setConvKonuIdCol(kc.find((c) => /(id|no|kod)/i.test(c)) || kc[0] || '');
                            setConvKonuAdiCol(kc.find((c) => /(ad|adi|baslik|isim|konu)/i.test(c)) || kc[1] || '');
                          }}
                        >
                          <Text style={[styles.pillText, convKonuTable === t.tabloAdi && { color: '#fff' }]}>
                            {t.tabloAdi}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                    {konuCols.length > 0 && (
                      <>
                        {renderColPicker('Konu Tablosu ID Kolonu', convKonuIdCol, setConvKonuIdCol, konuCols, true, konuTbl?.ornekDegerler || {})}
                        {renderColPicker('Konu Tablosu Ad Kolonu', convKonuAdiCol, setConvKonuAdiCol, konuCols, true, konuTbl?.ornekDegerler || {})}
                      </>
                    )}
                  </View>
                )}

                <Text style={styles.smallLabel}>Varsayılan Ders Adı</Text>
                <TextInput style={styles.input} value={convDersAdi} onChangeText={setConvDersAdi} placeholder="Genel" />

                <Text style={styles.smallLabel}>Sabit Kaynak (Kaynak kolonu boşsa kullanılır)</Text>
                <TextInput style={styles.input} value={convKaynak} onChangeText={setConvKaynak} />

                <View style={{ marginTop: 6, marginBottom: 12, padding: 10, backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' }}>
                  <Text style={[styles.sectionLabel, { fontSize: 13, marginBottom: 8 }]}>
                    Varsayılan Değerler (Karşılığı Olmayan / Ek Ayarlar)
                  </Text>

                  <Text style={styles.smallLabel}>Soru Metni Ayrı mı? (Kartta ve çıktıda metin gösterilsin mi)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {(
                      [
                        { v: 'auto', label: 'Otomatik' },
                        { v: 'true', label: 'Evet (Ayrı)' },
                        { v: 'false', label: 'Hayır (Görselde)' },
                      ] as const
                    ).map((opt) => (
                      <TouchableOpacity
                        key={opt.v}
                        style={[styles.pill, convSoruMetniAyriMi === opt.v && styles.pillActive]}
                        onPress={() => setConvSoruMetniAyriMi(opt.v)}
                      >
                        <Text style={[styles.pillText, convSoruMetniAyriMi === opt.v && { color: '#fff' }]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.smallLabel}>Şıklar Ayrı mı?</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: (!convCevapCol || !convZorlukCol) ? 10 : 0 }}>
                    {(
                      [
                        { v: 'auto', label: 'Otomatik' },
                        { v: 'true', label: 'Evet (Ayrı)' },
                        { v: 'false', label: 'Hayır (Görselde)' },
                      ] as const
                    ).map((opt) => (
                      <TouchableOpacity
                        key={opt.v}
                        style={[styles.pill, convSiklarAyriMi === opt.v && styles.pillActive]}
                        onPress={() => setConvSiklarAyriMi(opt.v)}
                      >
                        <Text style={[styles.pillText, convSiklarAyriMi === opt.v && { color: '#fff' }]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {!convCevapCol && (
                    <>
                      <Text style={styles.smallLabel}>Varsayılan Doğru Şık (Cevap kolonu seçilmediği için)</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: !convZorlukCol ? 10 : 0 }}>
                        {(['A', 'B', 'C', 'D', 'E'] as DogruSik[]).map((sik) => (
                          <TouchableOpacity
                            key={sik}
                            style={[styles.pill, convVarsayilanCevap === sik && styles.pillActive]}
                            onPress={() => setConvVarsayilanCevap(sik)}
                          >
                            <Text style={[styles.pillText, convVarsayilanCevap === sik && { color: '#fff' }]}>
                              {sik}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </>
                  )}

                  {!convZorlukCol && (
                    <>
                      <Text style={styles.smallLabel}>Varsayılan Zorluk (Zorluk kolonu seçilmediği için)</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {ZORLUK_LISTESI.map((z) => (
                          <TouchableOpacity
                            key={z.value}
                            style={[styles.pill, convVarsayilanZorluk === z.value && styles.pillActive]}
                            onPress={() => setConvVarsayilanZorluk(z.value)}
                          >
                            <Text style={[styles.pillText, convVarsayilanZorluk === z.value && { color: '#fff' }]}>
                              {z.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </>
                  )}
                </View>

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#16a34a' }]}
                  onPress={handleRunConvert}
                >
                  <Text style={styles.primaryBtnText}>2. .mg Formatına Dönüştür ve İndir</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>
        );
      })()}

      {/* KOLON SEÇİM MODAL (MOBİL) */}
      <Modal visible={!!colPickerModal} transparent animationType="fade" onRequestClose={() => setColPickerModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '75%' }]}>
            <Text style={styles.modalTitle}>{colPickerModal?.title}</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {colPickerModal?.allowEmpty && (
                <TouchableOpacity
                  style={[styles.pill, { marginBottom: 6, paddingVertical: 10 }, colPickerModal.current === '' && styles.pillActive]}
                  onPress={() => {
                    colPickerModal.onSelect('');
                    setColPickerModal(null);
                  }}
                >
                  <Text style={[styles.pillText, colPickerModal.current === '' && { color: '#fff' }]}>
                    (Yok / Seçilmedi)
                  </Text>
                </TouchableOpacity>
              )}
              {colPickerModal?.cols.map((col) => {
                const sample = colPickerModal.samples?.[col];
                const active = colPickerModal.current === col;
                return (
                  <TouchableOpacity
                    key={col}
                    style={[styles.pill, { marginBottom: 6, paddingVertical: 10 }, active && styles.pillActive]}
                    onPress={() => {
                      colPickerModal.onSelect(col);
                      setColPickerModal(null);
                    }}
                  >
                    <Text style={[styles.pillText, active && { color: '#fff' }]}>
                      {sample ? `${col} (${sample})` : col}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              style={{ backgroundColor: '#e2e8f0', borderRadius: 8, paddingVertical: 10, alignItems: 'center', marginTop: 10 }}
              onPress={() => setColPickerModal(null)}
            >
              <Text style={{ color: '#1e293b', fontWeight: '700', fontSize: 13 }}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* KULLANICI DÜZENLE / EKLE MODAL */}
      <Modal visible={userModalVisible} transparent animationType="fade" onRequestClose={() => setUserModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalCard}>
            <Text style={styles.modalTitle}>{editUserId ? 'Kullanıcı Düzenle' : 'Yeni Kullanıcı'}</Text>
            <TextInput style={styles.input} placeholder="Kullanıcı Adı" value={uKullaniciAdi} onChangeText={setUKullaniciAdi} autoCapitalize="none" />
            <TextInput style={styles.input} placeholder="Ad" value={uAd} onChangeText={setUAd} />
            <TextInput style={styles.input} placeholder="Soyad" value={uSoyad} onChangeText={setUSoyad} />
            <TextInput style={styles.input} placeholder="E-posta" value={uEmail} onChangeText={setUEmail} autoCapitalize="none" />
            <TextInput style={styles.input} placeholder="Üyelik Bitiş (YYYY-AA-GG)" value={uBitis} onChangeText={setUBitis} />
            <TextInput style={styles.input} placeholder={editUserId ? 'Yeni Şifre (opsiyonel)' : 'Şifre'} value={uSifre} onChangeText={setUSifre} secureTextEntry />

            <Text style={styles.smallLabel}>Kullanıcı Türü</Text>
            <View style={[styles.rowGap, { marginBottom: 10 }]}>
              {['user', 'admin', 'kisitliUser'].map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.pill, uTur === t && styles.pillActive]}
                  onPress={() => setUTur(t)}
                >
                  <Text style={[styles.pillText, uTur === t && { color: '#fff' }]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={styles.smallLabel}>Aktif mi?</Text>
              <Switch value={uAktif} onValueChange={setUAktif} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={styles.smallLabel}>Soru Bankası Yetkisi</Text>
              <Switch value={uSoruYetki} onValueChange={setUSoruYetki} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={styles.smallLabel}>Optik Tasarım Yetkisi</Text>
              <Switch value={uTasarimYetki} onValueChange={setUTasarimYetki} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={styles.smallLabel}>Optik Okuma Yetkisi</Text>
              <Switch value={uOkumaYetki} onValueChange={setUOkumaYetki} />
            </View>

            <View style={styles.rowGap}>
              <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }]} onPress={() => setUserModalVisible(false)}>
                <Text style={styles.chipBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]} onPress={handleSaveUser}>
                <Text style={styles.primaryBtnText}>Kaydet</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  subTabBar: { maxHeight: 52, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingVertical: 8 },
  subTab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#f1f5f9' },
  subTabActive: { backgroundColor: '#1e3a8a' },
  subTabText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  subTabTextActive: { color: '#fff' },
  toolbar: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', alignItems: 'center' },
  addBtn: { flexDirection: 'row', gap: 4, backgroundColor: '#16a34a', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  cardSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chipBtnText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#fff', marginRight: 6 },
  pillActive: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  pillText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 8 },
  smallLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4, marginTop: 6 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, backgroundColor: '#f8fafc', marginBottom: 8 },
  primaryBtn: { backgroundColor: '#2563eb', paddingVertical: 11, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  logText: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 11, color: '#1e293b', lineHeight: 16 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 18, maxWidth: 440, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a', marginBottom: 12 },
});

