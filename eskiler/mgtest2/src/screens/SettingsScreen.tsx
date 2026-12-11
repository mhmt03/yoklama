import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import {
  apiUpdateProfile,
  getApiBaseUrl,
  saveUser,
  setApiBaseUrl,
} from '../services/apiService';
import {
  DEFAULT_APP_SETTINGS,
  getAppSettings,
  saveAppSettings,
} from '../services/settingsService';
import { KullaniciProfili } from '../types/models';

interface Props {
  user: KullaniciProfili;
  onUserUpdated: (user: KullaniciProfili) => void;
  onLogout: () => void;
}

export function SettingsScreen({ user, onUserUpdated, onLogout }: Props) {
  const [serverUrl, setServerUrl] = useState('');
  const [ad, setAd] = useState(user.ad || '');
  const [soyad, setSoyad] = useState(user.soyad || '');
  const [email, setEmail] = useState(user.email || '');
  const [yeniSifre, setYeniSifre] = useState('');
  const [saving, setSaving] = useState(false);

  const [defSoruMetniAyriMi, setDefSoruMetniAyriMi] = useState(DEFAULT_APP_SETTINGS.defaultSoruMetniAyriMi);
  const [defSikkarAyriMi, setDefSikkarAyriMi] = useState(DEFAULT_APP_SETTINGS.defaultSikkarAyriMi);
  const [defUstBilgi, setDefUstBilgi] = useState('');
  const [defAltBilgi, setDefAltBilgi] = useState('');
  const [defLogoBase64, setDefLogoBase64] = useState<string | null>(null);

  useEffect(() => {
    getApiBaseUrl().then(setServerUrl);
    getAppSettings().then((s) => {
      setDefSoruMetniAyriMi(s.defaultSoruMetniAyriMi);
      setDefSikkarAyriMi(s.defaultSikkarAyriMi);
      setDefUstBilgi(s.defaultUstBilgi);
      setDefAltBilgi(s.defaultAltBilgi);
      setDefLogoBase64(s.defaultLogoBase64);
    });
  }, []);

  const handlePickDefaultLogo = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
      base64: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    if (asset.base64) {
      setDefLogoBase64(`data:image/png;base64,${asset.base64}`);
    } else if (asset.uri) {
      setDefLogoBase64(asset.uri);
    }
  };

  const handleSaveDefaults = async () => {
    await saveAppSettings({
      defaultSoruMetniAyriMi: defSoruMetniAyriMi,
      defaultSikkarAyriMi: defSikkarAyriMi,
      defaultUstBilgi: defUstBilgi,
      defaultAltBilgi: defAltBilgi,
      defaultLogoBase64: defLogoBase64,
    });
    Alert.alert('Kaydedildi', 'Soru ekleme ve sınav kağıdı varsayılan ayarları kaydedildi.');
  };

  const handleSaveServer = async () => {
    await setApiBaseUrl(serverUrl);
    Alert.alert('Kaydedildi', 'Sunucu adresi güncellendi.');
  };

  const handleSaveProfile = async () => {
    if (user.isOffline) {
      const updated = { ...user, ad: ad.trim(), soyad: soyad.trim(), email: email.trim() };
      await saveUser(updated);
      onUserUpdated(updated);
      Alert.alert('Kaydedildi', 'Yerel profil bilgileri güncellendi.');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiUpdateProfile({
        id: user.id,
        kullaniciAdi: user.kullaniciAdi,
        ad: ad.trim(),
        soyad: soyad.trim(),
        email: email.trim(),
        yeniSifre: yeniSifre.trim() || undefined,
      });
      setYeniSifre('');
      onUserUpdated(updated);
      Alert.alert('Başarılı', 'Profil bilgileriniz uzak veritabanında güncellendi.');
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Profil güncellenemedi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Hesap Bilgileri (Uzak DB)</Text>
        <Text style={styles.metaLine}>
          Kullanıcı: <Text style={styles.bold}>{user.kullaniciAdi}</Text> ({user.isOffline ? 'Yerel Mod' : user.kullaniciTuru})
        </Text>
        {!!user.sonKullanmaTarihi && (
          <Text style={styles.metaLine}>Üyelik Bitiş: {user.sonKullanmaTarihi}</Text>
        )}

        <Text style={styles.label}>Ad</Text>
        <TextInput style={styles.input} value={ad} onChangeText={setAd} />

        <Text style={styles.label}>Soyad</Text>
        <TextInput style={styles.input} value={soyad} onChangeText={setSoyad} />

        <Text style={styles.label}>E-posta</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        {!user.isOffline && (
          <>
            <Text style={styles.label}>Yeni Şifre (Opsiyonel)</Text>
            <TextInput
              style={styles.input}
              value={yeniSifre}
              onChangeText={setYeniSifre}
              secureTextEntry
              placeholder="Değiştirmek istemiyorsanız boş bırakın"
            />
          </>
        )}

        <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Profili Kaydet</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Soru Ekleme & Sınav Kağıdı Varsayılanları</Text>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
          <Text style={styles.label}>Soru metni ayrı mı? (Varsayılan)</Text>
          <Switch value={defSoruMetniAyriMi} onValueChange={setDefSoruMetniAyriMi} />
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <Text style={styles.label}>Şıklar ayrı mı? (Varsayılan)</Text>
          <Switch value={defSikkarAyriMi} onValueChange={setDefSikkarAyriMi} />
        </View>

        <Text style={styles.label}>Varsayılan Üst Bilgi (Sınav Başlığı)</Text>
        <TextInput
          style={styles.input}
          value={defUstBilgi}
          onChangeText={setDefUstBilgi}
          placeholder="Örn: 2026-2027 11. SINIF FİZİK YAZILISI"
        />

        <Text style={styles.label}>Varsayılan Alt Bilgi</Text>
        <TextInput
          style={styles.input}
          value={defAltBilgi}
          onChangeText={setDefAltBilgi}
          placeholder="Örn: Başarılar Dileriz - M.G."
        />

        <Text style={styles.label}>Varsayılan Sınav Logosu</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
          <TouchableOpacity
            style={[styles.secondaryBtn, { flex: 1, marginTop: 0 }]}
            onPress={handlePickDefaultLogo}
          >
            <Text style={styles.secondaryBtnText}>{defLogoBase64 ? 'Logoyu Değiştir' : 'Logo Seç'}</Text>
          </TouchableOpacity>
          {!!defLogoBase64 && (
            <TouchableOpacity
              style={[styles.secondaryBtn, { marginTop: 0, backgroundColor: '#fef2f2', paddingHorizontal: 14 }]}
              onPress={() => setDefLogoBase64(null)}
            >
              <Text style={{ color: '#dc2626', fontWeight: '700' }}>Kaldır</Text>
            </TouchableOpacity>
          )}
        </View>
        {!!defLogoBase64 && (
          <Image
            source={{ uri: defLogoBase64 }}
            style={{ width: 90, height: 54, resizeMode: 'contain', marginTop: 8, alignSelf: 'center' }}
          />
        )}

        <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveDefaults}>
          <Text style={styles.primaryBtnText}>Varsayılan Ayarları Kaydet</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Uzak Sunucu Bağlantısı</Text>
        <Text style={styles.label}>API Sunucu Adresi</Text>
        <TextInput
          style={styles.input}
          value={serverUrl}
          onChangeText={setServerUrl}
          autoCapitalize="none"
          placeholder="http://mehmetg.tryasp.net"
        />
        <TouchableOpacity style={styles.secondaryBtn} onPress={handleSaveServer}>
          <Text style={styles.secondaryBtnText}>Sunucu Adresini Kaydet</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
        <Ionicons name="log-out-outline" size={20} color="#dc2626" />
        <Text style={styles.logoutText}>Çıkış Yap</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  metaLine: { fontSize: 13, color: '#475569', marginBottom: 4 },
  bold: { fontWeight: '700', color: '#1e3a8a' },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#f8fafc',
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    marginTop: 10,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#1e3a8a', fontWeight: '700', fontSize: 14 },
  logoutBtn: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    paddingVertical: 13,
    borderRadius: 12,
  },
  logoutText: { color: '#dc2626', fontWeight: '700', fontSize: 15 },
});

