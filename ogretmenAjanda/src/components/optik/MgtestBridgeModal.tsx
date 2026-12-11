import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../../services/apiClient';
import { showAlert } from '../../utils/webAlertPolyfill';

const BRIDGE_STORAGE_KEY = 'ogretmenajanda_mgtest_bridge_v1';

interface MgtestBridgeAuth {
  bridgeToken: string;
  user: {
    id: number;
    kullaniciAdi: string;
    ad: string;
    soyad: string;
    soruBankasiYetkisi?: boolean;
    optikTasarimYetkisi?: boolean;
    optikOkumaYetkisi?: boolean;
  };
}

interface Props {
  visible: boolean;
  exam?: any | null;
  onClose: () => void;
  onBridgeUpdated?: () => void;
}

export function MgtestBridgeModal({ visible, exam, onClose, onBridgeUpdated }: Props) {
  const [auth, setAuth] = useState<MgtestBridgeAuth | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [autoConnecting, setAutoConnecting] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [kisiyeOzel, setKisiyeOzel] = useState(true);
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setEmbedUrl(null);
      setAutoConnecting(false);
      return;
    }
    let cancelled = false;
    (async () => {
      // Otomatik SSO köprüsü: Öğretmen Ajandası oturumundaki yetkili kullanıcıyı her açılışta kendi mgtest hesabına bağla
      setAutoConnecting(true);
      setLoggingIn(true);
      try {
        const autoRes = await apiRequest<MgtestBridgeAuth>('MgtestBridge/auto-connect', 'POST', {});
        if (!cancelled && autoRes.success && autoRes.data?.bridgeToken) {
          setAuth(autoRes.data);
          await AsyncStorage.setItem(BRIDGE_STORAGE_KEY, JSON.stringify(autoRes.data));
          return;
        }
      } catch {} finally {
        if (!cancelled) {
          setLoggingIn(false);
          setAutoConnecting(false);
        }
      }

      try {
        const raw = await AsyncStorage.getItem(BRIDGE_STORAGE_KEY);
        if (!cancelled && raw) {
          setAuth(JSON.parse(raw));
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !visible) return;
    const onMsg = async (ev: MessageEvent) => {
      const d = ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'MGTEST_TEMPLATE_LINKED') {
        if (d.sinavId && d.sablonJson) {
          await apiRequest('MgtestBridge/local-link-template', 'POST', {
            sinavId: d.sinavId,
            sablonKodu: d.sablonKodu || '',
            sablonJson: d.sablonJson,
          });
        }
        showAlert('Şablon Bağlandı', `Optik form şablonu (${d.sablonKodu || ''}) bu sınava bağlandı.`);
        onBridgeUpdated?.();
      } else if (d.type === 'MGTEST_RESULTS_PUSHED') {
        if (d.sinavId && Array.isArray(d.results) && d.results.length > 0) {
          const res = await apiRequest<any>('MgtestBridge/local-evaluate', 'POST', {
            sinavId: d.sinavId,
            sablonKodu: d.sablonKodu || '',
            results: d.results,
          });
          if (!res.success) {
            showAlert('Aktarım Hatası', res.error || 'Sonuçlar yerel sınava işlenemedi.');
            return;
          }
        }
        showAlert('Sonuçlar İşlendi', `${d.count || 0} adet okuma sonucu sınava doğrudan aktarıldı.`);
        onBridgeUpdated?.();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [visible, onBridgeUpdated]);

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      showAlert('Eksik Bilgi', 'mgtest kullanıcı adı ve şifrenizi girin.');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await apiRequest<MgtestBridgeAuth>('MgtestBridge/login', 'POST', {
        kullaniciAdi: username.trim(),
        sifre: password,
      });
      if (!res.success || !res.data?.bridgeToken) {
        showAlert('Bağlantı Hatası', res.error || 'mgtest hesabına bağlanılamadı.');
        return;
      }
      setAuth(res.data);
      await AsyncStorage.setItem(BRIDGE_STORAGE_KEY, JSON.stringify(res.data));
      setPassword('');
    } catch (e: any) {
      showAlert('Hata', e?.message || 'Bağlantı kurulamadı.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogoutBridge = async () => {
    await AsyncStorage.removeItem(BRIDGE_STORAGE_KEY);
    setAuth(null);
    setEmbedUrl(null);
  };

  const handleLaunch = async (mode: 'optik-design' | 'optik-scan' | 'bank') => {
    if (!auth?.bridgeToken) return;
    setLaunching(true);
    try {
      const res = await apiRequest<{ sessionToken: string; launchUrl: string }>(
        'MgtestBridge/launch-exam',
        'POST',
        {
          sinavId: exam?.id || null,
          mode,
          bridgeToken: auth.bridgeToken,
          kisiyeOzelMi: kisiyeOzel,
        }
      );
      if (!res.success || !res.data?.launchUrl) {
        showAlert('Açılış Hatası', res.error || 'mgtest oturumu başlatılamadı.');
        return;
      }
      if (Platform.OS === 'web') {
        setEmbedUrl(res.data.launchUrl);
      } else {
        await Linking.openURL(res.data.launchUrl);
      }
    } catch (e: any) {
      showAlert('Hata', e?.message || 'mgtest başlatılamadı.');
    } finally {
      setLaunching(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, embedUrl ? styles.sheetWide : null]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>mgtest Köprüsü (Soru Bankası & Optik)</Text>
              {exam?.sinavAdi && (
                <Text style={styles.subTitle}>
                  Sınav: {exam.sinavAdi}
                  {exam.mgtestSablonKodu ? ` • Şablon: ${exam.mgtestSablonKodu}` : ''}
                </Text>
              )}
            </View>
            {embedUrl && Platform.OS === 'web' && (
              <TouchableOpacity
                style={styles.topBtn}
                onPress={() => {
                  if (typeof window !== 'undefined') window.open(embedUrl, '_blank');
                }}
              >
                <Ionicons name="open-outline" size={16} color="#1d4ed8" />
                <Text style={styles.topBtnTxt}>Yeni Sekmede Aç</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color="#334155" />
            </TouchableOpacity>
          </View>

          {embedUrl && Platform.OS === 'web' ? (
            <View style={{ flex: 1, minHeight: 0 }}>
              <View style={styles.embedBar}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setEmbedUrl(null)}>
                  <Ionicons name="arrow-back" size={15} color="#0f172a" />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#0f172a' }}>
                    Köprü Menüsüne Dön
                  </Text>
                </TouchableOpacity>
                <Text style={{ fontSize: 11, color: '#475569' }}>
                  İşlem bitince sonuçlar otomatik olarak Öğretmen Ajandasına aktarılır.
                </Text>
              </View>
              {/* @ts-ignore web iframe */}
              <iframe
                src={embedUrl}
                style={{
                  width: '100%',
                  height: 'calc(100% - 40px)',
                  minHeight: 0,
                  border: 'none',
                  borderRadius: 8,
                  backgroundColor: '#fff',
                  display: 'block',
                }}
                title="mgtest Köprüsü"
              />
            </View>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
              {autoConnecting && !auth ? (
                <View style={[styles.card, { alignItems: 'center', paddingVertical: 32 }]}>
                  <ActivityIndicator size="large" color="#1d4ed8" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#334155', marginTop: 8 }}>
                    mgtest bağlantısı kuruluyor...
                  </Text>
                </View>
              ) : !auth ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>mgtest Hesabınızla Bağlanın</Text>
                  <Text style={styles.desc}>
                    Yöneticiler, idareciler ve mgtest yetkisi verilmiş öğretmenler kendi mgtest
                    kullanıcı adı ve şifreleriyle giriş yapabilir.
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="mgtest Kullanıcı Adı"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="mgtest Şifre"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                  />
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={handleLogin}
                    disabled={loggingIn}
                  >
                    {loggingIn ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.primaryBtnTxt}>mgtest&apos;e Bağlan</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={styles.userBanner}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '800', color: '#0f172a', fontSize: 14 }}>
                        Bağlı Hesap: {auth.user.ad} {auth.user.soyad} ({auth.user.kullaniciAdi})
                      </Text>
                      <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                        Yetkiler:{' '}
                        {[
                          auth.user.soruBankasiYetkisi ? 'Soru Bankası' : null,
                          auth.user.optikTasarimYetkisi ? 'Optik Tasarım' : null,
                          auth.user.optikOkumaYetkisi ? 'Optik Okuma' : null,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'Yok'}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={handleLogoutBridge}>
                      <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>
                        Bağlantıyı Kes
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {exam && (
                    <View style={styles.card}>
                      <View style={styles.switchRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '700', fontSize: 13, color: '#0f172a' }}>
                            Kişiye Özel Optik Form (Öğrenci Listesi Otomatik Aktarılır)
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748b' }}>
                            Açıkken hedef şubelerdeki tüm öğrencilerin Ad/Soyad/No bilgileri forma
                            otomatik yazılır.
                          </Text>
                        </View>
                        <Switch value={kisiyeOzel} onValueChange={setKisiyeOzel} />
                      </View>
                    </View>
                  )}

                  <View style={{ gap: 10 }}>
                    {auth.user.optikTasarimYetkisi && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#1d4ed8' }]}
                        onPress={() => handleLaunch('optik-design')}
                        disabled={launching}
                      >
                        <Ionicons name="grid-outline" size={20} color="#fff" />
                        <Text style={styles.actionBtnTxt}>
                          {exam
                            ? 'Bu Sınav İçin Optik Form Tasarla & Bas (mgtest)'
                            : 'Optik Form Tasarla & Bas (mgtest)'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {auth.user.optikOkumaYetkisi && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#0f766e' }]}
                        onPress={() => handleLaunch('optik-scan')}
                        disabled={launching}
                      >
                        <Ionicons name="scan-outline" size={20} color="#fff" />
                        <Text style={styles.actionBtnTxt}>
                          {exam
                            ? "Formları Okut & Sonuçları Doğrudan İşle (TXT'siz)"
                            : 'Optik Form Okut & TXT Üret (mgtest)'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {auth.user.soruBankasiYetkisi && (
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#4338ca' }]}
                        onPress={() => handleLaunch('bank')}
                        disabled={launching}
                      >
                        <Ionicons name="library-outline" size={20} color="#fff" />
                        <Text style={styles.actionBtnTxt}>Soru Bankası & Test Hazırla (mgtest)</Text>
                      </TouchableOpacity>
                    )}

                    {launching && <ActivityIndicator size="small" color="#1d4ed8" />}
                  </View>
                </>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  sheet: {
    width: '100%',
    maxWidth: 580,
    minHeight: 380,
    maxHeight: '90%',
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    overflow: 'hidden',
  },
  sheetWide: {
    width: '96%',
    maxWidth: 1240,
    height: '94%',
    maxHeight: '94%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  subTitle: { fontSize: 12, color: '#475569', marginTop: 2 },
  topBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#eff6ff',
    borderRadius: 8,
  },
  topBtnTxt: { fontSize: 12, fontWeight: '700', color: '#1d4ed8' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  embedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#f1f5f9',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  desc: { fontSize: 12, color: '#475569', lineHeight: 18 },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: '#1d4ed8',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  userBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  actionBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
