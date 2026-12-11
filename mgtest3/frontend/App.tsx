import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AdminScreen } from './src/screens/AdminScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { BankDetailScreen } from './src/screens/BankDetailScreen';
import { BanksScreen } from './src/screens/BanksScreen';
import { CartScreen } from './src/screens/CartScreen';
import { CurriculumScreen } from './src/screens/CurriculumScreen';
import { OptikScreen } from './src/screens/OptikScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { getSavedUser, saveUser } from './src/services/apiService';
import { getBridgeSession } from './src/services/optikService';
import { getCartQuestions } from './src/services/localDbService';
import { BridgeExamSession, KullaniciProfili } from './src/types/models';

type TabKey = 'banks' | 'curriculum' | 'cart' | 'optik' | 'admin' | 'settings';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<KullaniciProfili | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('banks');
  const [openedBankId, setOpenedBankId] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [bridgeSession, setBridgeSession] = useState<BridgeExamSession | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = 'tr';
    }
    (async () => {
      let [saved, cart] = await Promise.all([getSavedUser(), getCartQuestions()]);

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const token = params.get('bridgeSession');
        const mode = (params.get('mode') as any) || 'optik-design';
        if (token) {
          try {
            const sess: BridgeExamSession = await getBridgeSession(token);
            setBridgeSession({ ...sess, mode: sess.mode || mode });
            if (sess.user) {
              saved = sess.user;
              await saveUser(sess.user);
            }
            if (mode === 'bank') {
              setActiveTab('banks');
            } else {
              setActiveTab('optik');
            }
          } catch {}
        }
      }

      setUser(saved);
      setCartCount(cart.length);
      setBooting(false);
    })();
  }, []);

  if (booting) {
    return (
      <SafeAreaProvider>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2563eb" />
        </View>
      </SafeAreaProvider>
    );
  }

  if (!user) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <AuthScreen onSuccess={(u) => setUser(u)} />
      </SafeAreaProvider>
    );
  }

  const handleLogout = async () => {
    await saveUser(null);
    setOpenedBankId(null);
    setUser(null);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
        <StatusBar style="light" />
        {/* Üst Uygulama Başlığı */}
        <View style={styles.header}>
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            onPress={() => {
              setOpenedBankId(null);
              setActiveTab('banks');
            }}
          >
            <Ionicons name="school" size={22} color="#fff" />
            <Text style={styles.headerBrand}>mgtest</Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {Platform.OS === 'web' && (
              <TouchableOpacity
                style={styles.headerApkBtn}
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
                <Ionicons name="logo-android" size={15} color="#bbf7d0" />
                <Text style={styles.headerApkText}>APK</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.headerUser} numberOfLines={1}>
              {user.ad} {user.soyad}
            </Text>
            <TouchableOpacity style={styles.headerLogoutBtn} onPress={handleLogout}>
              <Ionicons name="log-out-outline" size={16} color="#fff" />
              <Text style={styles.headerLogoutText}>Çıkış</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Ana İçerik */}
        <View style={{ flex: 1 }}>
          {activeTab === 'banks' &&
            (openedBankId ? (
              <BankDetailScreen
                bankId={openedBankId}
                onBack={() => setOpenedBankId(null)}
                onCartUpdated={(c) => setCartCount(c)}
              />
            ) : (
              <BanksScreen onOpenBank={(id) => setOpenedBankId(id)} />
            ))}

          {activeTab === 'curriculum' && <CurriculumScreen user={user} />}

          {activeTab === 'cart' && (
            <CartScreen onCartCountChange={(c) => setCartCount(c)} />
          )}

          {activeTab === 'optik' && <OptikScreen user={user} bridgeSession={bridgeSession} />}

          {activeTab === 'admin' && user.kullaniciTuru === 'admin' && (
            <AdminScreen
              admin={user}
              onOpenImportedBank={(id) => {
                setOpenedBankId(id);
                setActiveTab('banks');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsScreen
              user={user}
              onUserUpdated={(u) => setUser(u)}
              onLogout={handleLogout}
            />
          )}
        </View>

        {/* Alt Sekme Çubuğu */}
        <SafeAreaView edges={['bottom']} style={styles.tabBarWrap}>
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => {
                setActiveTab('banks');
              }}
            >
              <Ionicons
                name={activeTab === 'banks' ? 'library' : 'library-outline'}
                size={22}
                color={activeTab === 'banks' ? '#2563eb' : '#64748b'}
              />
              <Text style={[styles.tabLabel, activeTab === 'banks' && styles.tabLabelActive]}>
                Bankalarım
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => {
                setActiveTab('curriculum');
              }}
            >
              <Ionicons
                name={activeTab === 'curriculum' ? 'book' : 'book-outline'}
                size={22}
                color={activeTab === 'curriculum' ? '#2563eb' : '#64748b'}
              />
              <Text style={[styles.tabLabel, activeTab === 'curriculum' && styles.tabLabelActive]}>
                Ders/Konu
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => {
                setActiveTab('cart');
              }}
            >
              <View>
                <Ionicons
                  name={activeTab === 'cart' ? 'cart' : 'cart-outline'}
                  size={22}
                  color={activeTab === 'cart' ? '#2563eb' : '#64748b'}
                />
                {cartCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{cartCount}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.tabLabel, activeTab === 'cart' && styles.tabLabelActive]}>
                Sepet & Test
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => {
                setActiveTab('optik');
              }}
            >
              <Ionicons
                name={activeTab === 'optik' ? 'scan' : 'scan-outline'}
                size={22}
                color={activeTab === 'optik' ? '#2563eb' : '#64748b'}
              />
              <Text style={[styles.tabLabel, activeTab === 'optik' && styles.tabLabelActive]}>
                Optik Form
              </Text>
            </TouchableOpacity>

            {user.kullaniciTuru === 'admin' && (
              <TouchableOpacity
                style={styles.tabItem}
                onPress={() => {
                  setActiveTab('admin');
                }}
              >
                <Ionicons
                  name={activeTab === 'admin' ? 'shield-checkmark' : 'shield-checkmark-outline'}
                  size={22}
                  color={activeTab === 'admin' ? '#2563eb' : '#64748b'}
                />
                <Text style={[styles.tabLabel, activeTab === 'admin' && styles.tabLabelActive]}>
                  Admin
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.tabItem}
              onPress={() => {
                setActiveTab('settings');
              }}
            >
              <Ionicons
                name={activeTab === 'settings' ? 'settings' : 'settings-outline'}
                size={22}
                color={activeTab === 'settings' ? '#2563eb' : '#64748b'}
              />
              <Text style={[styles.tabLabel, activeTab === 'settings' && styles.tabLabelActive]}>
                Ayarlar
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1e3a8a' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },
  header: {
    backgroundColor: '#1e3a8a',
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerBrand: { color: '#fff', fontSize: 19, fontWeight: '800', letterSpacing: 0.3 },
  headerUser: { color: '#bfdbfe', fontSize: 13, fontWeight: '600', maxWidth: 140 },
  headerLogoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  headerLogoutText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  headerApkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(22, 163, 74, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(187, 247, 208, 0.5)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  headerApkText: { color: '#ecfdf5', fontSize: 11, fontWeight: '700' },
  tabBarWrap: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  tabBar: { flexDirection: 'row', paddingVertical: 8 },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  tabLabelActive: { color: '#2563eb', fontWeight: '700' },
  badge: {
    position: 'absolute',
    right: -10,
    top: -4,
    backgroundColor: '#ef4444',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
