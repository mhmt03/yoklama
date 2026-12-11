import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiLogin, apiRegister, saveUser } from '../services/apiService';
import { KullaniciProfili } from '../types/models';

interface Props {
  onSuccess: (user: KullaniciProfili) => void;
}

export function AuthScreen({ onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [kullaniciAdi, setKullaniciAdi] = useState('');
  const [sifre, setSifre] = useState('');
  const [ad, setAd] = useState('');
  const [soyad, setSoyad] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!kullaniciAdi.trim() || !sifre.trim()) {
      const msg = 'Kullanıcı adı ve şifre zorunludur.';
      setErrorMsg(msg);
      Alert.alert('Eksik Bilgi', msg);
      return;
    }

    if (mode === 'register') {
      if (!ad.trim() || !soyad.trim() || !email.trim()) {
        const msg = 'Ad, soyad ve e-posta alanları zorunludur.';
        setErrorMsg(msg);
        Alert.alert('Eksik Bilgi', msg);
        return;
      }
      if (!email.includes('@') || !email.includes('.')) {
        const msg = 'Geçerli bir e-posta adresi giriniz.';
        setErrorMsg(msg);
        Alert.alert('Geçersiz E-posta', msg);
        return;
      }
      if (sifre.length < 6) {
        const msg = 'Şifre en az 6 karakter olmalıdır.';
        setErrorMsg(msg);
        Alert.alert('Zayıf Şifre', msg);
        return;
      }
    }

    setLoading(true);
    try {
      const user =
        mode === 'login'
          ? await apiLogin(kullaniciAdi.trim(), sifre)
          : await apiRegister({
              kullaniciAdi: kullaniciAdi.trim(),
              sifre,
              ad: ad.trim(),
              soyad: soyad.trim(),
              email: email.trim(),
            });
      onSuccess(user);
    } catch (err: any) {
      const msg = err?.message || 'İşlem başarısız.';
      setErrorMsg(msg);
      Alert.alert('Hata', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleOfflineContinue = async () => {
    const offlineUser: KullaniciProfili = {
      id: 0,
      kullaniciAdi: 'yerel_kullanici',
      ad: 'Yerel',
      soyad: 'Kullanıcı',
      email: '',
      kullaniciTuru: 'user',
      veriTabanSifresi: '',
      sonKullanmaTarihi: '',
      isOffline: true,
    };
    await saveUser(offlineUser);
    onSuccess(offlineUser);
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.brandBox}>
          <View style={styles.logoCircle}>
            <Ionicons name="school" size={38} color="#fff" />
          </View>
          <Text style={styles.title}>mgtest</Text>
          <Text style={styles.subtitle}>Mobil & Web Soru Bankası ve Test Hazırlama</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.tabs}>
            <TouchableOpacity
              style={[styles.tab, mode === 'login' && styles.tabActive]}
              onPress={() => {
                setMode('login');
                setErrorMsg(null);
              }}
            >
              <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>Giriş Yap</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, mode === 'register' && styles.tabActive]}
              onPress={() => {
                setMode('register');
                setErrorMsg(null);
              }}
            >
              <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>Kayıt Ol</Text>
            </TouchableOpacity>
          </View>

          {mode === 'register' && (
            <>
              <View style={styles.trialBanner}>
                <Ionicons name="time-outline" size={16} color="#1e40af" />
                <Text style={styles.trialText}>
                  Yeni kayıtlarda 1 haftalık (7 gün) ücretsiz deneme sürümü tanımlanır.
                </Text>
              </View>
              <TextInput
                style={styles.input}
                placeholder="Ad"
                value={ad}
                onChangeText={setAd}
              />
              <TextInput
                style={styles.input}
                placeholder="Soyad"
                value={soyad}
                onChangeText={setSoyad}
              />
              <TextInput
                style={styles.input}
                placeholder="E-posta"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
            </>
          )}

          <TextInput
            style={styles.input}
            placeholder="Kullanıcı Adı"
            autoCapitalize="none"
            value={kullaniciAdi}
            onChangeText={setKullaniciAdi}
          />
          <TextInput
            style={styles.input}
            placeholder="Şifre"
            secureTextEntry
            value={sifre}
            onChangeText={setSifre}
          />

          {errorMsg && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color="#b91c1c" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <TouchableOpacity style={styles.primaryBtn} onPress={handleSubmit} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur'}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.offlineBtn} onPress={handleOfflineContinue}>
            <Ionicons name="phone-portrait-outline" size={18} color="#475569" />
            <Text style={styles.offlineText}>Çevrimdışı / Yerel (.mg) Modda Devam Et</Text>
          </TouchableOpacity>

          <View style={styles.miniLinksRow}>
            {Platform.OS === 'web' && (
              <TouchableOpacity
                style={styles.apkBtn}
                onPress={() => {
                  if (typeof document !== 'undefined') {
                    const a = document.createElement('a');
                    a.href = '/mgtest.apk';
                    a.download = 'mgtest.apk';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                  }
                }}
              >
                <Ionicons name="logo-android" size={16} color="#15803d" />
                <Text style={styles.apkBtnText}>Android APK İndir</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.ajandaMiniBtn}
              onPress={() => {
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                  try {
                    if (window.top && window.top !== window.self) {
                      window.top.location.href = '/';
                    } else {
                      window.location.href = '/';
                    }
                  } catch {
                    window.location.href = '/';
                  }
                } else {
                  Linking.openURL('https://ogretmenajanda.runasp.net');
                }
              }}
            >
              <Ionicons name="school-outline" size={15} color="#1d4ed8" />
              <Text style={styles.ajandaMiniBtnText}>Öğretmen Ajandası</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#eff6ff' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 20, maxWidth: 460, width: '100%', alignSelf: 'center' },
  brandBox: { alignItems: 'center', marginBottom: 24 },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#1e3a8a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 28, fontWeight: '800', color: '#1e3a8a' },
  subtitle: { fontSize: 13, color: '#475569', textAlign: 'center', marginTop: 4 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  tabs: { flexDirection: 'row', marginBottom: 16, backgroundColor: '#f1f5f9', borderRadius: 10, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, elevation: 2 },
  tabText: { fontWeight: '600', color: '#64748b' },
  tabTextActive: { color: '#1e3a8a', fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    marginBottom: 12,
    backgroundColor: '#f8fafc',
  },
  primaryBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  offlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  offlineText: { color: '#475569', fontWeight: '600', fontSize: 13 },
  apkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    backgroundColor: '#f0fdf4',
    alignSelf: 'center',
  },
  apkBtnText: { color: '#15803d', fontWeight: '700', fontSize: 12 },
  miniLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  ajandaMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    backgroundColor: '#eff6ff',
  },
  ajandaMiniBtnText: { color: '#1d4ed8', fontWeight: '700', fontSize: 12 },
  trialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#dbeafe',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  trialText: { color: '#1e40af', fontSize: 12, fontWeight: '600', flex: 1 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fee2e2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  errorText: { color: '#b91c1c', fontSize: 13, fontWeight: '600', flex: 1 },
});

