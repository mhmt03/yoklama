import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Dimensions,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { School } from '../types';
import { UserRole, setActiveUserRole, logoutUserRole, hasAdminOrStaffCapability, resolveTargetAdminRole } from '../utils/roleService';
import { getActiveUserSession } from '../services/apiClient';
import { TeacherSchoolModal } from './TeacherSchoolModal';
import { subscribeUnreadCount } from '../services/messageNotificationService';
import {
  AppVersionInfo,
  CURRENT_APP_VERSION,
  checkForAppUpdate,
  refreshAvailableUpdate,
  subscribeAvailableUpdate,
} from '../services/appUpdateService';

const SCREEN_WIDTH = Dimensions.get('window').width;
const DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.82, 320);

interface SideDrawerProps {
  visible: boolean;
  onClose: () => void;
  activeSchool: School | null;
  currentRole: UserRole | null;
  onRoleChanged: (role: UserRole | null) => void;
  onSchoolUpdated: () => void;
  navigation: any;
}

export const SideDrawer: React.FC<SideDrawerProps> = ({
  visible,
  onClose,
  activeSchool,
  currentRole,
  onRoleChanged,
  onSchoolUpdated,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const [teacherModalVisible, setTeacherModalVisible] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [availableUpdate, setAvailableUpdate] = useState<AppVersionInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [canSwitchToAdmin, setCanSwitchToAdmin] = useState(false);
  const [targetAdminRole, setTargetAdminRole] = useState<UserRole>('admin');
  const [syncingTeacherData, setSyncingTeacherData] = useState(false);

  const handleManualTeacherDataPull = async () => {
    if (syncingTeacherData) return;
    setSyncingTeacherData(true);
    try {
      const sess = await getActiveUserSession();
      const targetSchoolCode =
        activeSchool?.code ||
        sess?.schoolCode ||
        sess?.affiliatedSchools?.[0]?.code ||
        '';

      if (!targetSchoolCode) {
        Alert.alert('Uyarı', 'Bağlı bir okul kodu bulunamadı. Lütfen önce okul bağlantınızı kontrol edin.');
        return;
      }

      const { syncScheduleFromSchool } = await import('../services/scheduleSyncService');
      const { syncTeacherAssignedClassesAndStudents } = await import('../services/studentSyncService');
      const { syncYearlyPlansFromSchool } = await import('../services/yearlyPlanSyncService');

      await syncScheduleFromSchool(targetSchoolCode);
      await syncTeacherAssignedClassesAndStudents(targetSchoolCode);
      await syncYearlyPlansFromSchool({ providedSchoolCode: targetSchoolCode });

      if (onSchoolUpdated) await onSchoolUpdated();
      Alert.alert(
        'Veriler Güncellendi ✅',
        'Ders programınız, sınıflarınız, öğrenci listeleriniz ve yıllık planlarınız sunucudan başarıyla çekildi.'
      );
    } catch (err: any) {
      Alert.alert('Hata', err?.message || 'Sunucudan veri çekilirken bir hata oluştu.');
    } finally {
      setSyncingTeacherData(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    getActiveUserSession()
      .then((sess) => {
        const capable = hasAdminOrStaffCapability(sess);
        setCanSwitchToAdmin(capable);
        if (capable) {
          setTargetAdminRole(resolveTargetAdminRole(sess));
        }
      })
      .catch(() => setCanSwitchToAdmin(false));
  }, [visible]);

  useEffect(() => {
    return subscribeUnreadCount(setUnreadCount);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const unsub = subscribeAvailableUpdate(setAvailableUpdate);
    if (visible) {
      refreshAvailableUpdate();
    }
    return unsub;
  }, [visible]);

  const handleManualUpdatePress = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      await checkForAppUpdate(false);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleCopyCode = async () => {
    if (activeSchool?.code) {
      await Clipboard.setStringAsync(activeSchool.code);
      Alert.alert('Kopyalandı', `Okul Kodu (${activeSchool.code}) panoya kopyalandı.`);
    }
  };

  const handleSwitchToTeacher = async () => {
    await setActiveUserRole('teacher');
    onRoleChanged('teacher');
    Alert.alert('Bilgi', 'Öğretmen moduna geçildi.');
  };

  const handleLogout = () => {
    const doLogout = async () => {
      // console.log('[SideDrawer] Öğretmen oturumu kapatılıyor...');
      await logoutUserRole();
      onRoleChanged(null);
      onClose();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.reload();
      }
    };

    if (Platform.OS === 'web') {
      doLogout();
    } else {
      Alert.alert('Rol Değiştir', 'Mevcut rolünüzden çıkıp karşılama ekranına dönmek istiyor musunuz?', [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Çıkış Yap',
          style: 'destructive',
          onPress: doLogout,
        },
      ]);
    }
  };

  const handleClearDatabase = () => {
    const doClear = async () => {
      try {
        const { clearLocalDatabase } = await import('../database/operations/cleanupOperations');
        const res = await clearLocalDatabase();
        if (res.success) {
          Alert.alert(
            'Temizlik Tamamlandı',
            'Telefonunuzdaki yerel veritabanı tamamen temizlendi. Kurumunuza ait güncel şube ve ders programınız sistemden yeniden yüklenecektir.',
            [
              {
                text: 'Tamam',
                onPress: () => {
                  onClose();
                  onSchoolUpdated();
                },
              },
            ]
          );
        } else {
          Alert.alert('Hata', res.message || 'Veri temizleme sırasında bir hata oluştu.');
        }
      } catch (err: any) {
        Alert.alert('Hata', err?.message || 'Temizleme başarısız oldu.');
      }
    };

    Alert.alert(
      'Yerel Verileri Temizle',
      'Telefonunuzda kayıtlı tüm yerel sınıflar, öğrenciler, ders programı ve önbellek tamamen silinecektir.\n\nSistemde (sunucuda) olan kurumsal kayıtlarınız bundan etkilenmez.\n\nEski/artık verilerden arınmak için devam etmek istiyor musunuz?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Evet, Verileri Temizle',
          style: 'destructive',
          onPress: doClear,
        },
      ]
    );
  };

  const handleOpenExamPlanner = () => {
    onClose();
    if (currentRole === 'admin' || currentRole === 'staff') {
      if (navigation && navigation.navigate) {
        navigation.navigate('ExamPlanner');
      }
    } else {
      Alert.alert(
        '🔒 Yönetici Erişimi Gerekli',
        'Ortak Yazılı Sınavı Oturma Planı modülü yalnızca Okul Yöneticilerine (Müdür / İdareci) açıktır. Öğretmen kullanıcılarının erişim yetkisi bulunmamaktadır.\n\nYönetici moduna geçmek istiyor musunuz?',
        [
          { text: 'Kapat', style: 'cancel' },
          {
            text: 'Yönetici Moduna Geç',
            style: 'default',
            onPress: async () => {
              await setActiveUserRole('admin');
              onRoleChanged('admin');
            },
          },
        ]
      );
    }
  };

  const navigateToScreen = (screenName: string) => {
    onClose();
    if (navigation && navigation.navigate) {
      navigation.navigate(screenName);
    }
  };

  return (
    <>
      <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
        <View style={styles.overlay}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

          <View style={[styles.drawerContent, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
            {/* Header / Brand */}
            <View style={styles.brandHeader}>
              <TouchableOpacity
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                onPress={() => {
                  onClose();
                  if (navigation?.isReady?.()) {
                    navigation.navigate('Main', { screen: 'HomeTab' });
                  }
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Anasayfaya Git"
              >
                <View style={styles.logoBadge}>
                  <Ionicons name="book" size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandTitle}>Öğretmen Ajanda</Text>
                  <Text style={styles.brandSub}>Çok Rollü Okul Platformu</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* School & Role Card */}
            <View style={styles.schoolCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TouchableOpacity
                  style={{ flex: 1, marginRight: 8 }}
                  onPress={() => {
                    onClose();
                    if (navigation?.isReady?.()) {
                      navigation.navigate('Main', { screen: 'HomeTab' });
                    }
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Ana Sayfaya Dön"
                >
                  <Text style={styles.schoolName} numberOfLines={1}>
                    {activeSchool?.name || 'Okul Tanımlı Değil'}
                  </Text>
                </TouchableOpacity>
                <View style={[styles.roleBadge, currentRole === 'admin' && styles.roleBadgeAdmin]}>
                  <Text style={styles.roleBadgeText}>
                    {currentRole === 'admin' ? 'YÖNETİCİ' : currentRole === 'teacher' ? 'ÖĞRETMEN' : 'VELİ / ÖĞRENCİ'}
                  </Text>
                </View>
              </View>

              {activeSchool?.code ? (
                <View style={styles.schoolCodeRow}>
                  <Text style={styles.schoolCodeLabel}>OKUL KODU:</Text>
                  <Text style={styles.schoolCodeVal}>{activeSchool.code}</Text>
                  <TouchableOpacity onPress={handleCopyCode} style={styles.copySmallBtn}>
                    <Ionicons name="copy-outline" size={13} color="#4F46E5" />
                    <Text style={styles.copySmallBtnText}>Kopyala</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {currentRole === 'teacher' && (
                <TouchableOpacity
                  onPress={handleManualTeacherDataPull}
                  disabled={syncingTeacherData}
                  style={{
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    backgroundColor: '#059669',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 10,
                    opacity: syncingTeacherData ? 0.75 : 1,
                  }}
                  activeOpacity={0.8}
                >
                  {syncingTeacherData ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="cloud-download-outline" size={15} color="#FFFFFF" />
                  )}
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                    {syncingTeacherData ? 'Veri Çekiliyor...' : 'Veri Çek (Güncelle)'}
                  </Text>
                </TouchableOpacity>
              )}

              {currentRole === 'teacher' && canSwitchToAdmin && (
                <TouchableOpacity
                  onPress={async () => {
                    onClose();
                    await setActiveUserRole(targetAdminRole);
                    onRoleChanged(targetAdminRole);
                  }}
                  style={{
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    backgroundColor: '#4F46E5',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 10,
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="shield-checkmark" size={15} color="#FFFFFF" />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                    Yönetici / İdareci Paneline Geç
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {/* SECTION: YÖNETİCİ & SINAV MENÜSÜ (SADECE OKUL YÖNETİCİLERİ) */}
              {(currentRole === 'admin' || currentRole === 'staff') && (
                <View style={styles.menuSection}>
                  <Text style={[styles.sectionTitle, { color: '#7C3AED' }]}>🏛️ SINAV & YÖNETİM MODÜLÜ</Text>

                  <TouchableOpacity
                    style={[styles.menuItem, { backgroundColor: '#F5F3FF', borderRadius: 12, paddingVertical: 11, borderWidth: 1, borderColor: '#DDD6FE' }]}
                    onPress={handleOpenExamPlanner}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.menuIconWrap, { backgroundColor: '#EDE9FE' }]}>
                      <Ionicons name="grid" size={19} color="#7C3AED" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.menuItemTitle, { color: '#6D28D9', fontWeight: '800' }]}>
                          Yazılı Oturma Planı
                        </Text>
                        <View style={{ backgroundColor: '#7C3AED', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#fff' }}>YÖNETİCİ</Text>
                        </View>
                      </View>
                      <Text style={[styles.menuItemSub, { color: '#7C3AED' }]}>
                        Kelebek dağıtım, salon ve ders saati gözetmen planı
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#7C3AED" />
                  </TouchableOpacity>
                </View>
              )}

              {/* SECTION: ÖĞRETMEN MENÜSÜ */}
              <View style={styles.menuSection}>
                <Text style={styles.sectionTitle}>👨‍🏫 ÖĞRETMEN MENÜSÜ</Text>

                {activeSchool?.code ? (
                  <View
                    style={[styles.menuItem, { backgroundColor: '#F0FDF4', borderRadius: 12, paddingVertical: 10 }]}
                  >
                    <View style={[styles.menuIconWrap, { backgroundColor: '#DCFCE7' }]}>
                      <Ionicons name="school" size={18} color="#16A34A" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuItemTitle, { color: '#166534' }]}>Bağlı Kurum Okulu</Text>
                      <Text style={[styles.menuItemSub, { color: '#15803D' }]} numberOfLines={1}>
                        {activeSchool.name}
                      </Text>
                    </View>
                    <View style={{ backgroundColor: '#16A34A', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#fff' }}>Bağlı</Text>
                    </View>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => {
                    onClose();
                    setTeacherModalVisible(true);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#E0F2FE' }]}>
                    <Ionicons name="checkbox" size={18} color="#0284C7" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Girdiğim Sınıf & Branşımı Seç</Text>
                    <Text style={styles.menuItemSub}>Dersine girdiğin şubeleri işaretle</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('ClassCockpit')}
                  activeOpacity={0.7}
                >

                  <View style={[styles.menuIconWrap, { backgroundColor: '#DCFCE7' }]}>
                    <Ionicons name="game-controller" size={18} color="#16A34A" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Canlı Ders Kokpiti</Text>
                    <Text style={styles.menuItemSub}>Defter konusu, yoklama ve hızlı ödev</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { backgroundColor: '#EFF6FF', borderRadius: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#BFDBFE' }]}
                  onPress={() => navigateToScreen('TeacherOptikResults')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#DBEAFE' }]}>
                    <Ionicons name="analytics" size={18} color="#2563EB" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuItemTitle, { color: '#1E40AF', fontWeight: '800' }]}>
                      🎯 Optik Sınav Sonuçları & Analiz
                    </Text>
                    <Text style={[styles.menuItemSub, { color: '#1D4ED8' }]}>
                      Sınav sonuçları, karne dökümü ve branş analizleri
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#2563EB" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuItem, { backgroundColor: '#FEF3C7', borderRadius: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#FDE68A' }]}
                  onPress={() => navigateToScreen('ClassicExamScoring')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#FEF08A' }]}>
                    <Ionicons name="create-outline" size={18} color="#D97706" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuItemTitle, { color: '#B45309', fontWeight: '800' }]}>
                      📝 Klasik Sınav Not Girişi & Analiz
                    </Text>
                    <Text style={[styles.menuItemSub, { color: '#92400E' }]}>
                      Soru bazlı puanlama, başarı analizleri ve Excel çıktısı
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#D97706" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('Messages')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="chatbubbles" size={18} color="#DC2626" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.menuItemTitle}>Kurum İçi Mesajlar</Text>
                      {unreadCount > 0 && (
                        <View style={styles.unreadDrawerBadge}>
                          <Text style={styles.unreadDrawerBadgeText}>{unreadCount}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.menuItemSub}>Öğretmenler & İdare duyuru panosu</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>


              {/* SECTION: HIZLI İŞLEMLER & ARAÇLAR */}
              <View style={styles.menuSection}>
                <Text style={styles.sectionTitle}>⚡ HIZLI İŞLEMLER</Text>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('AssignmentCreate')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: Colors.primaryLight }]}>
                    <Ionicons name="document-text" size={18} color={Colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Yeni Ödev Ver</Text>
                    <Text style={styles.menuItemSub}>Şube & muafiyet işlemleri</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('StudentNotesTab')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: Colors.warningLight }]}>
                    <Ionicons name="chatbubbles" size={18} color={Colors.warningDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Öğrenci Görüşü</Text>
                    <Text style={styles.menuItemSub}>Not & değerlendirme ekle</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('ScheduleTab')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: Colors.secondaryLight }]}>
                    <Ionicons name="calendar" size={18} color={Colors.secondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Ders Programı</Text>
                    <Text style={styles.menuItemSub}>Saat & şubeler</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('ReportsTab')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: Colors.successLight }]}>
                    <Ionicons name="stats-chart" size={18} color={Colors.successDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Excel Raporları</Text>
                    <Text style={styles.menuItemSub}>Dışa aktar & paylaş</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('YearlyPlan')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#F1F5F9' }]}>
                    <Ionicons name="calendar-number" size={18} color={Colors.textPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Yıllık Planlar</Text>
                    <Text style={styles.menuItemSub}>Word/Excel/PDF plan yükleme ve takip</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('Operations')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="options" size={18} color="#DC2626" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>İşlemler & Ayarlar</Text>
                    <Text style={styles.menuItemSub}>Yedekleme, hazır görüşler ve ayarlar</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => navigateToScreen('Agenda')}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#F1F5F9' }]}>
                    <Ionicons name="time" size={18} color="#E11D48" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuItemTitle}>Ajanda & Hatırlatıcılar</Text>
                    <Text style={styles.menuItemSub}>Nöbet ve görev takvimi</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>

                {/* VERİ TEMİZLE (YEREL DB SIFIRLAMA) */}
                <TouchableOpacity
                  style={[styles.menuItem, { backgroundColor: '#FEF2F2', borderRadius: 10, marginTop: 4 }]}
                  onPress={handleClearDatabase}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="trash-bin-outline" size={18} color="#DC2626" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuItemTitle, { color: '#DC2626' }]}>Veri Temizle</Text>
                    <Text style={[styles.menuItemSub, { color: '#B91C1C' }]}>
                      Yerel şube, öğrenci ve program önbelleğini sıfırla
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#DC2626" />
                </TouchableOpacity>
              </View>
            </ScrollView>

            {/* Footer: Güncelleme & Rol Değiştir / Çıkış */}
            <View style={styles.drawerFooter}>
              {Platform.OS !== 'web' && (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    marginBottom: 8,
                    borderWidth: 1.5,
                    borderColor: availableUpdate ? '#F59E0B' : '#E2E8F0',
                    backgroundColor: availableUpdate ? '#FFFBEB' : '#F8FAFC',
                  }}
                  onPress={handleManualUpdatePress}
                  disabled={checkingUpdate}
                  activeOpacity={0.8}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 }}>
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 9,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: availableUpdate ? '#FEF3C7' : '#EEF2FF',
                      }}
                    >
                      <Ionicons
                        name={availableUpdate ? 'cloud-download' : 'refresh-circle-outline'}
                        size={18}
                        color={availableUpdate ? '#D97706' : Colors.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '800',
                          color: availableUpdate ? '#92400E' : Colors.textPrimary,
                        }}
                      >
                        {checkingUpdate
                          ? 'Kontrol ediliyor...'
                          : availableUpdate
                            ? 'Yeni Sürüm Hazır'
                            : 'Uygulamayı Güncelle'}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10.5,
                          color: availableUpdate ? '#B45309' : Colors.textSecondary,
                        }}
                      >
                        {availableUpdate
                          ? `v${CURRENT_APP_VERSION} → v${availableUpdate.version}`
                          : `Sürüm v${CURRENT_APP_VERSION}`}
                      </Text>
                    </View>
                  </View>

                  {availableUpdate ? (
                    <View
                      style={{
                        backgroundColor: '#DC2626',
                        paddingHorizontal: 7,
                        paddingVertical: 3,
                        borderRadius: 10,
                      }}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' }}>
                        YENİ
                      </Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
                <Ionicons name="swap-horizontal" size={18} color="#DC2626" />
                <Text style={styles.logoutBtnText}>Rolü Değiştir / Çıkış Yap</Text>
              </TouchableOpacity>
              <Text style={styles.versionText}>Öğretmen Ajanda v{CURRENT_APP_VERSION} • Çok Rollü Sistem</Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* Öğretmen Modalı */}
      <TeacherSchoolModal
        visible={teacherModalVisible}
        onClose={() => setTeacherModalVisible(false)}
        activeSchool={activeSchool}
        onSchoolChanged={onSchoolUpdated}
      />
    </>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  drawerContent: {
    width: DRAWER_WIDTH,
    backgroundColor: '#FFFFFF',
    height: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 16,
    paddingHorizontal: 16,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: Colors.textPrimary,
  },
  brandSub: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
  },
  schoolCard: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  schoolName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E1B4B',
    flex: 1,
  },
  roleBadge: {
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleBadgeAdmin: {
    backgroundColor: '#FEF3C7',
  },
  roleBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  schoolCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(99, 102, 241, 0.15)',
  },
  schoolCodeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6366F1',
  },
  schoolCodeVal: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#1E1B4B',
    letterSpacing: 1,
  },
  copySmallBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  copySmallBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4F46E5',
  },
  menuSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingLeft: 4,
  },
  adminSwitchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF3C7',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 4,
  },
  adminSwitchIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminSwitchTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  adminSwitchSub: {
    fontSize: 10.5,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 14,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    marginBottom: 2,
  },
  menuIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  menuItemSub: {
    fontSize: 10.5,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  drawerFooter: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  logoutBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  versionText: {
    fontSize: 10,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  unreadDrawerBadge: {
    backgroundColor: '#EF4444',
    borderRadius: 8,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  unreadDrawerBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
});
