import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Platform, TouchableOpacity, LogBox, AppState, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';

LogBox.ignoreLogs([
  '[Çarşaf AI',
  '503',
  '429',
  'overloaded',
  'Google sunucuları',
  'thinkingConfig',
]);
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator, BottomTabBar } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { initDatabase } from './src/database/db';
import { activateDefaultSchoolOnStartup, getActiveSchool, School } from './src/database/operations/schoolOperations';
import { Colors } from './src/theme/colors';

import { SchoolThemeProvider, useSchoolTheme } from './src/context/SchoolThemeContext';
import { DrawerProvider, useDrawer } from './src/context/DrawerContext';
import { SideDrawer } from './src/components/SideDrawer';
import { getActiveUserRole, setActiveUserRole, logoutUserRole, UserRole } from './src/utils/roleService';
import {
  getAuthToken,
  clearAuthSession,
  isJwtExpired,
  saveAuthToken,
  getImpersonationBackup,
  clearImpersonationBackup,
  ImpersonationBackup,
} from './src/services/apiClient';
import { refreshAvailableUpdate } from './src/services/appUpdateService';

// Screens
import { HomeScreen } from './src/screens/HomeScreen';
import { ClassesScreen } from './src/screens/ClassesScreen';
import { ClassDetailScreen } from './src/screens/ClassDetailScreen';
import { AssignmentsScreen } from './src/screens/AssignmentsScreen';
import { AssignmentCreateScreen } from './src/screens/AssignmentCreateScreen';
import { AssignmentDetailScreen } from './src/screens/AssignmentDetailScreen';
import { StudentNotesScreen } from './src/screens/StudentNotesScreen';
import { ScheduleScreen } from './src/screens/ScheduleScreen';
import { ScheduleManageScreen } from './src/screens/ScheduleManageScreen';
import { YearlyPlanScreen } from './src/screens/YearlyPlanScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { OperationsScreen } from './src/screens/OperationsScreen';
import { AgendaScreen } from './src/screens/AgendaScreen';
import { RoleSelectScreen } from './src/screens/RoleSelectScreen';
import { StudentDashboardScreen } from './src/screens/StudentDashboardScreen';
import { SuperAdminScreen } from './src/screens/SuperAdminScreen';
import { SchoolAdminScreen } from './src/screens/SchoolAdminScreen';
import { ClassCockpitScreen } from './src/screens/ClassCockpitScreen';
import { MessagesScreen } from './src/screens/MessagesScreen';
import { ExamPlannerScreen } from './src/screens/ExamPlannerScreen';
import { TeacherOptikResultsScreen } from './src/screens/TeacherOptikResultsScreen';
import { ClassicExamScoringScreen } from './src/screens/ClassicExamScoringScreen';
import { requestNotificationPermission } from './src/services/notificationPermissionService';



const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<any>();


function MainTabs() {
  const { themeColor, bgTint } = useSchoolTheme();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === 'web';
  const bottomInset = isWeb ? Math.max(insets.bottom + 12, 20) : Math.max(insets.bottom, 6);
  const tabHeight = isWeb ? 60 + bottomInset : 62;

  return (
    <Tab.Navigator
      detachInactiveScreens={true}
      tabBar={(props) => (
        <View
          style={{
            backgroundColor: bgTint || Colors.background,
            paddingBottom: isWeb ? 0 : bottomInset,
          }}
        >
          <BottomTabBar {...props} />
          {!isWeb && (
            <View
              style={{
                height: 52,
                marginHorizontal: 0,
                marginTop: 0,
                marginBottom: 0,
                borderRadius: 10,
                backgroundColor: '#F97316',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.4 }}>

              </Text>
            </View>
          )}
        </View>
      )}
      screenOptions={{
        headerShown: false,
        ...({ unmountOnBlur: isWeb } as any),
        sceneStyle: { backgroundColor: bgTint || Colors.background },
        tabBarActiveTintColor: themeColor,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: {
          backgroundColor: bgTint || Colors.background,
          borderTopWidth: 1,
          borderTopColor: `${themeColor}25`,
          height: tabHeight,
          paddingBottom: isWeb ? bottomInset : 6,
          paddingTop: 6,
          elevation: 0,
          shadowOpacity: 0,
        },
        tabBarItemStyle: {
          backgroundColor: 'transparent',
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          tabBarLabel: 'Anasayfa',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="ClassesTab"
        component={ClassesScreen}
        options={{
          tabBarLabel: 'Şubeler',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'school' : 'school-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AssignmentsTab"
        component={AssignmentsScreen}
        options={{
          tabBarLabel: 'Ödevler',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'document-text' : 'document-text-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="StudentNotesTab"
        component={StudentNotesScreen}
        options={{
          tabBarLabel: 'Görüşler',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'chatbubbles' : 'chatbubbles-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="ScheduleTab"
        component={ScheduleScreen}
        options={{
          tabBarLabel: 'Program',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'calendar' : 'calendar-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="ReportsTab"
        component={ReportsScreen}
        options={{
          tabBarLabel: 'Raporlar',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'stats-chart' : 'stats-chart-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function AppContent() {
  const [currentRole, setCurrentRole] = useState<UserRole | null>(null);
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [activeSchool, setActiveSchool] = useState<School | null>(null);
  const [adminSubView, setAdminSubView] = useState<'admin' | 'exam_planner'>('admin');
  const [impersonationBackup, setImpersonationBackup] = useState<ImpersonationBackup | null>(null);

  // ⏱️ 10 Dakika Hareketsizlik (Idle) Geri Sayım & Otomatik Çıkış (Tüm Kullanıcılar)
  const IDLE_TIMEOUT_SECONDS = 10 * 60;
  const lastActivityAtRef = useRef<number>(Date.now());
  const idleLoggingOutRef = useRef<boolean>(false);
  const [idleRemainingSeconds, setIdleRemainingSeconds] = useState<number>(IDLE_TIMEOUT_SECONDS);

  const registerUserActivity = () => {
    const now = Date.now();
    if (now - lastActivityAtRef.current > 800) {
      lastActivityAtRef.current = now;
      setIdleRemainingSeconds(IDLE_TIMEOUT_SECONDS);
    }
  };

  useEffect(() => {
    if (!currentRole) {
      idleLoggingOutRef.current = false;
      setIdleRemainingSeconds(IDLE_TIMEOUT_SECONDS);
      return;
    }

    lastActivityAtRef.current = Date.now();
    idleLoggingOutRef.current = false;
    setIdleRemainingSeconds(IDLE_TIMEOUT_SECONDS);

    const triggerIdleLogout = async () => {
      if (idleLoggingOutRef.current) return;
      idleLoggingOutRef.current = true;
      await clearImpersonationBackup();
      setImpersonationBackup(null);
      await logoutUserRole();
      await clearAuthSession();
      setCurrentRole(null);
      setActiveSchool(null);
      Alert.alert(
        'Oturum Zaman Aşımı',
        '10 dakika boyunca işlem yapılmadığı için güvenliğiniz adına oturumunuz otomatik olarak kapatıldı.'
      );
    };

    const tick = () => {
      const elapsed = Math.floor((Date.now() - lastActivityAtRef.current) / 1000);
      const remaining = Math.max(0, IDLE_TIMEOUT_SECONDS - elapsed);
      setIdleRemainingSeconds(remaining);
      if (remaining <= 0) {
        triggerIdleLogout();
      }
    };

    const intervalId = setInterval(tick, 1000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        tick();
      }
    });

    const webEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      webEvents.forEach((evt) => window.addEventListener(evt, registerUserActivity, { passive: true }));
    }

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        webEvents.forEach((evt) => window.removeEventListener(evt, registerUserActivity));
      }
    };
  }, [currentRole]);

  const renderIdleCountdownBadge = () => {
    if (!currentRole) return null;
    const mins = Math.floor(idleRemainingSeconds / 60);
    const secs = idleRemainingSeconds % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const isWarning = idleRemainingSeconds <= 120;
    return (
      <TouchableOpacity
        onPress={registerUserActivity}
        activeOpacity={0.8}
        accessibilityLabel="Oturum hareketsizlik sayacı"
        style={{
          position: 'absolute',
          left: 12,
          bottom: Platform.OS === 'web' ? 14 : 78,
          zIndex: 9998,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: isWarning ? 'rgba(220, 38, 38, 0.92)' : 'rgba(15, 23, 42, 0.78)',
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: isWarning ? '#FCA5A5' : 'rgba(255,255,255,0.22)',
        }}
      >
        <Ionicons name="time-outline" size={13} color="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
          {formatted}
        </Text>
      </TouchableOpacity>
    );
  };
  const { isDrawerOpen, closeDrawer } = useDrawer();

  const loadRoleAndSchool = async () => {
    try {
      const role = await getActiveUserRole();
      const token = await getAuthToken();

      // İdare rollerinde (admin, staff) geçerli bir JWT token bulunamazsa veya süresi dolmuşsa doğrudan giriş ekranına yönlendir
      if ((role === 'admin' || role === 'staff') && (!token || token === 'offline_token' || isJwtExpired(token))) {
        await logoutUserRole();
        await clearAuthSession();
        setCurrentRole(null);
        setActiveSchool(null);
        setRoleLoaded(true);
        return;
      }

      if (role === 'teacher') {
        await activateDefaultSchoolOnStartup();
      }
      const school = await getActiveSchool();
      const backup = await getImpersonationBackup();
      setImpersonationBackup(backup);
      setCurrentRole(role);
      setActiveSchool(school);
    } catch (e) {
      // console.warn('Error loading role/school:', e);
    } finally {
      setRoleLoaded(true);
    }
  };

  useEffect(() => {
    loadRoleAndSchool();

    const onSessionExpired = async () => {
      await clearImpersonationBackup();
      setImpersonationBackup(null);
      await logoutUserRole();
      await clearAuthSession();
      setCurrentRole(null);
      setActiveSchool(null);
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('session-expired', onSessionExpired);
      if (window.location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        window.location.replace('https:' + window.location.href.substring(window.location.protocol.length));
        return;
      }
    }
    setTimeout(() => {
      requestNotificationPermission();
      refreshAvailableUpdate();
    }, 1200);

    return () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('session-expired', onSessionExpired);
      }
    };
  }, []);

  const handleRoleChange = async (newRole: UserRole | null) => {
    if (newRole === null) {
      await clearImpersonationBackup();
      setImpersonationBackup(null);
    }
    await setActiveUserRole(newRole);
    if (newRole === 'teacher') {
      await activateDefaultSchoolOnStartup();
    }
    setCurrentRole(newRole);
    if (newRole) {
      await loadRoleAndSchool();
    }
  };

  const handleExitImpersonation = async () => {
    const backup = impersonationBackup || (await getImpersonationBackup());
    if (!backup) return;
    await saveAuthToken(backup.token, backup.user);
    await clearImpersonationBackup();
    setImpersonationBackup(null);
    await handleRoleChange((backup.role as UserRole) || 'admin');
  };

  const renderImpersonationFloatingBtn = () => {
    if (!impersonationBackup || !currentRole) return null;
    return (
      <TouchableOpacity
        onPress={handleExitImpersonation}
        activeOpacity={0.85}
        style={{
          position: 'absolute',
          right: 16,
          bottom: Platform.OS === 'web' ? 24 : 84,
          zIndex: 9999,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: '#DC2626',
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 999,
          borderWidth: 2,
          borderColor: '#FFFFFF',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.25,
          shadowRadius: 8,
          elevation: 10,
        }}
      >
        <Ionicons name="close-circle" size={18} color="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
          Kullanıcıyı Kapat ({impersonationBackup.targetName})
        </Text>
      </TouchableOpacity>
    );
  };

  if (!roleLoaded) {
    return (
      <View style={styles.splashContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  // 1. Rol seçilmemişse -> Rol seçim ekranı
  if (!currentRole) {
    return (
      <RoleSelectScreen
        onRoleSelected={handleRoleChange}
      />
    );
  }

  // 2. Süper Admin rolü -> Doğrudan Lisans ve Sistem Yönetim Paneli
  if (currentRole === 'superadmin') {
    return (
      <View style={{ flex: 1 }} onTouchStart={registerUserActivity}>
        <SuperAdminScreen
          navigation={{
            goBack: () => handleRoleChange(null),
          }}
        />
        {renderIdleCountdownBadge()}
      </View>
    );
  }

  // 3. Okul Admini / İdareci rolü -> Doğrudan Okul Yönetim Paneli (AI Çarşaf, Öğretmenler, Okul Kodu)
  if (currentRole === 'admin' || currentRole === 'staff') {
    if (adminSubView === 'exam_planner') {
      return (
        <View style={{ flex: 1 }} onTouchStart={registerUserActivity}>
          <ExamPlannerScreen
            navigation={{
              goBack: () => setAdminSubView('admin'),
            }}
          />
          {renderIdleCountdownBadge()}
        </View>
      );
    }
    return (
      <View style={{ flex: 1 }} onTouchStart={registerUserActivity}>
        <SchoolAdminScreen
          navigation={{
            goBack: () => handleRoleChange(null),
            switchToTeacher: () => handleRoleChange('teacher'),
            openExamPlanner: () => setAdminSubView('exam_planner'),
            navigate: (scr: string) => {
              if (scr === 'ExamPlanner') setAdminSubView('exam_planner');
            },
          }}
          onRoleChange={handleRoleChange}
        />
        {renderIdleCountdownBadge()}
        {renderImpersonationFloatingBtn()}
      </View>
    );
  }

  // 4. Veli / Öğrenci rolü -> Süper sade öğrenci & veli paneli
  if (currentRole === 'student' || currentRole === 'parent') {
    return (
      <View style={{ flex: 1 }} onTouchStart={registerUserActivity}>
        <StudentDashboardScreen
          initialMode={currentRole === 'parent' ? 'parent' : 'student'}
          onLogout={() => handleRoleChange(null)}
        />
        {renderIdleCountdownBadge()}
        {renderImpersonationFloatingBtn()}
      </View>
    );
  }

  // 5. Öğretmen rolü -> Tam ajanda ve yan çekmece menü

  return (
    <View style={{ flex: 1 }} onTouchStart={registerUserActivity}>
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Colors.background },
          }}
        >
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen name="StudentNotesTab" component={StudentNotesScreen} />
          <Stack.Screen name="ClassDetail" component={ClassDetailScreen} />
          <Stack.Screen name="AssignmentCreate" component={AssignmentCreateScreen} />
          <Stack.Screen name="AssignmentDetail" component={AssignmentDetailScreen} />
          <Stack.Screen name="ScheduleManage" component={ScheduleManageScreen} />
          <Stack.Screen name="YearlyPlan" component={YearlyPlanScreen} />
          <Stack.Screen name="Operations" component={OperationsScreen} />
          <Stack.Screen name="Agenda" component={AgendaScreen} />
          <Stack.Screen name="SuperAdmin" component={SuperAdminScreen} />
          <Stack.Screen name="SchoolAdmin" component={SchoolAdminScreen} />
          <Stack.Screen name="ExamPlanner" component={ExamPlannerScreen} />
          <Stack.Screen name="ClassCockpit" component={ClassCockpitScreen} />
          <Stack.Screen name="Messages" component={MessagesScreen} />
          <Stack.Screen name="TeacherOptikResults" component={TeacherOptikResultsScreen} />
          <Stack.Screen name="ClassicExamScoring" component={ClassicExamScoringScreen} />
        </Stack.Navigator>
      </NavigationContainer>



      <SideDrawer
        visible={isDrawerOpen}
        onClose={closeDrawer}
        activeSchool={activeSchool}
        currentRole={currentRole}
        onRoleChanged={handleRoleChange}
        onSchoolUpdated={loadRoleAndSchool}
        navigation={navigationRef}
      />

      {renderIdleCountdownBadge()}
      {renderImpersonationFloatingBtn()}
    </View>
  );
}

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const prepare = async () => {
    setDbError(null);
    try {
      await initDatabase();
      try {
        await activateDefaultSchoolOnStartup();
      } catch (err) {
        // console.warn('Default school activation failed:', err);
      }
      setDbReady(true);
    } catch (e: any) {
      console.error('Failed to initialize database:', e);
      setDbError(String(e?.message || e));
    }
  };

  useEffect(() => {
    prepare();
  }, []);

  const handleResetWebStorage = async () => {
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && (navigator as any).storage?.getDirectory) {
          const root = await (navigator as any).storage.getDirectory();
          // @ts-ignore
          for await (const name of root.keys()) {
            try {
              await root.removeEntry(name, { recursive: true });
            } catch { }
          }
        }
        if (typeof window !== 'undefined') {
          if (window.indexedDB?.databases) {
            const dbs = await window.indexedDB.databases();
            for (const db of dbs) {
              if (db.name) window.indexedDB.deleteDatabase(db.name);
            }
          }
          window.location.reload();
        }
      }
    } catch (err) {
      // console.warn('Reset storage failed:', err);
      if (typeof window !== 'undefined') window.location.reload();
    }
  };

  if (dbError) {
    const isLocked = dbError.includes('locked');
    const isVfs = dbError.includes('VFS') || dbError.includes('wa-sqlite') || dbError.includes('Worker');

    return (
      <View style={styles.splashContainer}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.danger} />
        <Text style={styles.splashText}>Veritabanı Açılamadı</Text>
        <Text style={styles.errorText}>
          {isVfs
            ? 'Tarayıcı yerel dosya kilidi (VFS) uyarısı.\n1. Tarayıcınızda bu sitenin açık olduğu başka bir sekme varsa lütfen kapatın.\n2. Veya aşağıdaki butona tıklayarak tarayıcı veritabanını temizleyip yeniden başlatın.'
            : isLocked
              ? 'Veritabanı başka bir işlem tarafından kilitli. Uygulamayı tamamen kapatıp yeniden açın.'
              : dbError}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 18 }}>
          <TouchableOpacity style={styles.retryBtn} onPress={prepare} testID="db-retry-btn">
            <Text style={styles.retryText}>Tekrar Dene</Text>
          </TouchableOpacity>
          {Platform.OS === 'web' && (
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: Colors.danger }]}
              onPress={handleResetWebStorage}
            >
              <Text style={styles.retryText}>Önbelleği Sıfırla ve Yenile</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  if (!dbReady) {
    return (
      <View style={styles.splashContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.splashText}>Öğretmen Ajanda Başlatılıyor...</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SchoolThemeProvider>
        <DrawerProvider>
          <StatusBar style="dark" />
          <AppContent />
        </DrawerProvider>
      </SchoolThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashText: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  errorText: {
    marginTop: 8,
    marginHorizontal: 32,
    fontSize: 13,
    textAlign: 'center',
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 18,
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
