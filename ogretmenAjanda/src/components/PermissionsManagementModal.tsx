import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../services/apiClient';
import {
  PERMISSION_CATALOG,
  PERMISSION_PRESETS,
  PermissionPreset,
  getGroupedPermissionCatalog,
  resolveEffectivePermissions,
  togglePermissionWithDependencies,
  loadSavedPermissionPresets,
  saveCustomPermissionPresets,
  resetPermissionPresetsToDefault,
} from '../utils/permissionCatalog';

interface SchoolItem {
  id: string;
  name: string;
  code: string;
}

interface UserPermissionItem {
  id: string;
  username: string;
  fullName: string;
  role: string;
  schoolId?: string;
  schoolName?: string;
  branch?: string;
  phone?: string;
  email?: string;
  assignedClassesJson?: string;
  assignedLessonsJson?: string;
  assignedSchoolIds: string[];
  permissions?: any;
  isActive: boolean;
  isSuperAdminProtected?: boolean;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onPermissionsUpdated?: () => void;
  initialTab?: 'admins' | 'teachers' | 'templates';
  canManageAdmins?: boolean;
}

export const PermissionsManagementModal: React.FC<Props> = ({
  visible,
  onClose,
  onPermissionsUpdated,
  initialTab,
  canManageAdmins = true,
}) => {
  const [activeTab, setActiveTab] = useState<'admins' | 'teachers' | 'templates'>(initialTab || 'admins');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [schools, setSchools] = useState<SchoolItem[]>([]);
  const [administrators, setAdministrators] = useState<UserPermissionItem[]>([]);
  const [teachers, setTeachers] = useState<UserPermissionItem[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSchoolFilter, setSelectedSchoolFilter] = useState<string>('all');

  // Görev Şablonları & Detaylı Yetki Matrisi Yönetimi
  const [presetsList, setPresetsList] = useState<PermissionPreset[]>([...PERMISSION_PRESETS]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('standart_ogretmen');
  const [editingTemplate, setEditingTemplate] = useState<PermissionPreset>(() => {
    const found = PERMISSION_PRESETS.find((p) => p.id === 'standart_ogretmen') || PERMISSION_PRESETS[0];
    return {
      ...found,
      permissions: resolveEffectivePermissions(found.recommendedRole || 'TEACHER', found.permissions, false),
    };
  });

  // Toplu İşlem (Batch) Durumu
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [batchModalVisible, setBatchModalVisible] = useState<boolean>(false);
  const [batchPerms, setBatchPerms] = useState<{ [key: string]: any }>(() => {
    const teacherPreset = PERMISSION_PRESETS.find((p) => p.id === 'standart_ogretmen');
    return resolveEffectivePermissions('TEACHER', teacherPreset?.permissions || {}, false);
  });
  const [batchTargetSchoolId, setBatchTargetSchoolId] = useState<string>('keep');

  // Tekil Kullanıcı Düzenleme
  const [editingUser, setEditingUser] = useState<UserPermissionItem | null>(null);
  const [editingAssignedSchools, setEditingAssignedSchools] = useState<string[]>([]);
  const [editingPerms, setEditingPerms] = useState<any>({});
  const [editingRole, setEditingRole] = useState<string>('STAFF');

  useEffect(() => {
    if (visible) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      loadOverview();
      setSelectedTeacherIds([]);
    }
  }, [visible, initialTab]);

  const handleSelectTemplateForEdit = (preset: PermissionPreset) => {
    setSelectedTemplateId(preset.id);
    const resolved = resolveEffectivePermissions(
      preset.recommendedRole || 'TEACHER',
      preset.permissions,
      false
    );
    resolved.presetName = preset.permissions?.presetName || preset.title.replace(/^[^\wğüşıöçĞÜŞİÖÇ]+/, '').trim();
    setEditingTemplate({
      ...preset,
      permissions: resolved,
    });
  };

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<any>('permissions/overview');
      if (res.success && res.data) {
        setSchools(res.data.schools || []);
        setAdministrators(res.data.administrators || []);
        setTeachers(res.data.teachers || []);
        const loadedPresets = await loadSavedPermissionPresets(res.data.customTemplates);
        setPresetsList(loadedPresets);
        const currentTarget =
          loadedPresets.find((p) => p.id === selectedTemplateId) ||
          loadedPresets.find((p) => p.id === 'standart_ogretmen') ||
          loadedPresets[0];
        if (currentTarget) {
          handleSelectTemplateForEdit(currentTarget);
        }
      } else {
        const loadedPresets = await loadSavedPermissionPresets();
        setPresetsList(loadedPresets);
        Alert.alert('Bilgi', res.error || 'Yetki verileri alınamadı.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e.message || 'Bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const persistTemplatesEverywhere = async (nextPresets: PermissionPreset[]) => {
    const updated = await saveCustomPermissionPresets(nextPresets);
    setPresetsList(updated);
    try {
      await apiRequest('permissions/templates', 'POST', { templates: updated }, false, true);
    } catch {}
    return updated;
  };

  const handleSaveCurrentTemplate = async (silentAlert = false): Promise<PermissionPreset[]> => {
    const cleanPresetName =
      editingTemplate.permissions?.presetName ||
      editingTemplate.title.replace(/^[^\wğüşıöçĞÜŞİÖÇ]+/, '').trim() ||
      'Özel Şablon';
    const normalizedTemplate: PermissionPreset = {
      ...editingTemplate,
      title: editingTemplate.title.trim() || 'Görev Şablonu',
      subtitle: editingTemplate.subtitle.trim() || 'Özelleştirilmiş görev ve yetki şablonu.',
      permissions: {
        ...editingTemplate.permissions,
        presetName: cleanPresetName,
      },
    };

    const exists = presetsList.some((p) => p.id === normalizedTemplate.id);
    const nextList = exists
      ? presetsList.map((p) => (p.id === normalizedTemplate.id ? normalizedTemplate : p))
      : [...presetsList, normalizedTemplate];

    setSaving(true);
    try {
      const saved = await persistTemplatesEverywhere(nextList);
      setEditingTemplate(normalizedTemplate);
      if (!silentAlert) {
        Alert.alert(
          'Şablon Kaydedildi ✅',
          `"${normalizedTemplate.title}" şablonu güncellendi.\n\nİsterseniz aşağıdaki "Tüm Öğretmenlere Uygula" butonuyla bu şablonu okuldaki öğretmenlerin tamamına tek tıkla aktarabilirsiniz.`
        );
      }
      return saved;
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewCustomTemplate = () => {
    const newId = `custom_${Date.now()}`;
    const basePerms = resolveEffectivePermissions('TEACHER', {}, false);
    basePerms.presetName = 'Özel Öğretmen Şablonu';
    const newPreset: PermissionPreset = {
      id: newId,
      title: '⭐ Özel Öğretmen Şablonu',
      subtitle: 'Okulunuza özel oluşturulmuş görev ve yetki şablonu.',
      badgeColor: '#059669',
      badgeBg: '#D1FAE5',
      icon: 'ribbon',
      recommendedRole: 'TEACHER',
      isCustom: true,
      permissions: basePerms,
    };
    const nextList = [...presetsList, newPreset];
    setPresetsList(nextList);
    handleSelectTemplateForEdit(newPreset);
  };

  const handleDeleteCustomTemplate = async (templateId: string) => {
    const nextList = presetsList.filter((p) => p.id !== templateId);
    const saved = await persistTemplatesEverywhere(nextList);
    const fallback = saved.find((p) => p.id === 'standart_ogretmen') || saved[0];
    if (fallback) handleSelectTemplateForEdit(fallback);
  };

  const handleResetAllTemplates = () => {
    const doReset = async () => {
      setSaving(true);
      try {
        const defaults = await resetPermissionPresetsToDefault();
        setPresetsList(defaults);
        try {
          await apiRequest('permissions/templates', 'POST', { templates: defaults }, false, true);
        } catch {}
        const fallback = defaults.find((p) => p.id === 'standart_ogretmen') || defaults[0];
        if (fallback) handleSelectTemplateForEdit(fallback);
        Alert.alert('Sıfırlandı 🔄', 'Tüm görev ve yetki şablonları fabrika varsayılanlarına döndürüldü.');
      } finally {
        setSaving(false);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Tüm görev şablonlarını varsayılan ayarlarına sıfırlamak istiyor musunuz?')) {
        doReset();
      }
    } else {
      Alert.alert(
        'Varsayılan Şablonlara Dön',
        'Yaptığınız şablon değişiklikleri sıfırlanarak standart şablonlara dönülecek. Onaylıyor musunuz?',
        [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Evet, Sıfırla', style: 'destructive', onPress: doReset },
        ]
      );
    }
  };

  const handleApplyTemplateToTargetGroup = (targetGroup: 'teachers' | 'admins') => {
    const targetList = targetGroup === 'teachers' ? filteredTeachers : filteredAdmins;
    const groupLabel = targetGroup === 'teachers' ? 'Öğretmene' : 'Okul İdarecisine';
    const schoolScopeLabel =
      selectedSchoolFilter === 'all'
        ? 'tüm okullardaki'
        : `"${schools.find((s) => s.id === selectedSchoolFilter)?.name || 'seçili okuldaki'}"`;

    if (targetList.length === 0) {
      Alert.alert('Uyarı', `Uygulanacak kayıtlı ${targetGroup === 'teachers' ? 'öğretmen' : 'idareci'} bulunamadı.`);
      return;
    }

    const doApply = async () => {
      setSaving(true);
      try {
        await handleSaveCurrentTemplate(true);
        const cleanPresetName =
          editingTemplate.permissions?.presetName ||
          editingTemplate.title.replace(/^[^\wğüşıöçĞÜŞİÖÇ]+/, '').trim();
        const permsToApply = {
          ...editingTemplate.permissions,
          presetName: cleanPresetName,
        };

        const res = await apiRequest('permissions/batch-update', 'POST', {
          userIds: targetList.map((u) => u.id),
          permissions: permsToApply,
        });

        if (res.success) {
          Alert.alert(
            'Şablon Toplu Olarak Uygulandı ⚡',
            `"${editingTemplate.title}" şablonundaki tüm yetkiler (${schoolScopeLabel} toplam ${targetList.length} ${groupLabel}) başarıyla uygulandı ve kaydedildi.`
          );
          await loadOverview();
          if (onPermissionsUpdated) onPermissionsUpdated();
        } else {
          Alert.alert('Hata', res.error || 'Toplu uygulama sırasında bir hata oluştu.');
        }
      } catch (e: any) {
        Alert.alert('Hata', e.message || 'İşlem başarısız oldu.');
      } finally {
        setSaving(false);
      }
    };

    const confirmMsg = `"${editingTemplate.title}" şablonundaki yetki ayarlarını ${schoolScopeLabel} ${targetList.length} ${groupLabel} uygulamak istiyor musunuz?\n\n• Yıllık Plan Yükleme: ${editingTemplate.permissions['plan.upload'] !== false ? 'Açık ✅' : 'Kapalı 🔒'}\n• Bireysel Program Yükleme: ${editingTemplate.permissions['bireysel_program.upload'] !== false ? 'Açık ✅' : 'Kapalı 🔒'}\n• Klasik Sınav Okuma: ${editingTemplate.permissions['klasik_sinav.manage'] !== false ? 'Açık ✅' : 'Kapalı 🔒'}`;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(confirmMsg)) {
        doApply();
      }
    } else {
      Alert.alert('Şablonu Tümüne Uygula', confirmMsg, [
        { text: 'Vazgeç', style: 'cancel' },
        { text: `Evet, ${targetList.length} ${groupLabel} Uygula`, onPress: doApply },
      ]);
    }
  };

  // Tekil Kullanıcı Düzenleme Modalını Aç
  const handleOpenEditUser = (user: UserPermissionItem) => {
    setEditingUser(user);
    setEditingRole(user.role);
    setEditingAssignedSchools([...(user.assignedSchoolIds || [])]);
    setEditingPerms(resolveEffectivePermissions(user.role, user.permissions, false));
  };

  const handleToggleSchoolForUser = (schoolId: string) => {
    if (editingAssignedSchools.includes(schoolId)) {
      setEditingAssignedSchools(editingAssignedSchools.filter((id) => id !== schoolId));
    } else {
      setEditingAssignedSchools([...editingAssignedSchools, schoolId]);
    }
  };

  const handleSaveSingleUser = async () => {
    if (!editingUser) return;
    setSaving(true);
    try {
      const res = await apiRequest(`permissions/user/${editingUser.id}`, 'PUT', {
        role: editingRole,
        assignedSchoolIds: editingAssignedSchools,
        schoolId: editingAssignedSchools[0] || editingUser.schoolId,
        permissionsJson: JSON.stringify(editingPerms),
      });

      if (res.success) {
        Alert.alert('Başarılı 🎉', `${editingUser.fullName} kullanıcısının yetkileri güncellendi.`);
        setEditingUser(null);
        await loadOverview();
        if (onPermissionsUpdated) onPermissionsUpdated();
      } else {
        Alert.alert('Hata', res.error || 'Güncellenemedi.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e.message);
    } finally {
      setSaving(false);
    }
  };

  // Öğretmeni veya İdareciyi Doğrudan Okul Admini Yap / Adminlikten Çıkar
  const handleToggleSchoolAdmin = async (user: UserPermissionItem) => {
    const isCurrentlyAdmin = user.role === 'SCHOOL_ADMIN';
    const newRole = isCurrentlyAdmin ? 'STAFF' : 'SCHOOL_ADMIN';
    const roleTitle = isCurrentlyAdmin ? 'Okul İdarecisi (Adminlik Kaldırıldı)' : 'Okul Admini';
    const confirmMsg = isCurrentlyAdmin
      ? `"${user.fullName}" kullanıcısının Okul Admini rolünü kaldırıp Okul İdarecisi yapmak istiyor musunuz?`
      : `"${user.fullName}" kullanıcısını Okul Admini yapmak istiyor musunuz?\n\nOkul Admini tüm yönetim, yetki değiştirme ve kullanıcı girişi (impersonate) ekranlarına erişebilir (okul başına en fazla 5 admin).`;

    const doUpdate = async () => {
      setSaving(true);
      try {
        const nextPerms: Record<string, any> = {
          ...(user.permissions || {}),
          ...(isCurrentlyAdmin ? {} : { 'yetki.manage': true, 'sistem.log_backup': true }),
        };
        const res = await apiRequest(`permissions/user/${user.id}`, 'PUT', {
          role: newRole,
          assignedSchoolIds: user.assignedSchoolIds.length > 0 ? user.assignedSchoolIds : (user.schoolId ? [user.schoolId] : []),
          permissionsJson: JSON.stringify(nextPerms),
        });
        if (res.success) {
          const okMsg = `${user.fullName} artık ${roleTitle}. Değişikliğin etkili olması için kullanıcının çıkış yapıp tekrar giriş yapması gerekir.`;
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(okMsg);
          } else {
            Alert.alert('Güncellendi', okMsg);
          }
          await loadOverview();
          if (onPermissionsUpdated) onPermissionsUpdated();
        } else {
          const errMsg = res.error || 'Admin rolü güncellenemedi.';
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(errMsg);
          } else {
            Alert.alert('Hata', errMsg);
          }
        }
      } catch (err: any) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.alert(err?.message || 'Hata oluştu.');
        } else {
          Alert.alert('Hata', err?.message || 'Hata oluştu.');
        }
      } finally {
        setSaving(false);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(confirmMsg)) {
        await doUpdate();
      }
    } else {
      Alert.alert(isCurrentlyAdmin ? 'Adminliği Kaldır' : 'Okul Admini Yap', confirmMsg, [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Evet, Onayla', onPress: doUpdate },
      ]);
    }
  };

  // Öğretmeni İdareciye Terfi Ettir / Öğretmenliğe İndir
  const handleTogglePromotion = (user: UserPermissionItem) => {
    const isCurrentlyStaff = user.role === 'STAFF' || user.role === 'SCHOOL_ADMIN';
    const newRole = isCurrentlyStaff ? 'TEACHER' : 'STAFF';
    const roleTitle = isCurrentlyStaff ? 'Öğretmen' : 'Okul İdarecisi (Md. Yrd.)';

    Alert.alert(
      'Rol Değiştir',
      `"${user.fullName}" kullanıcısının rolünü "${roleTitle}" olarak değiştirmek istiyor musunuz?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Evet, Değiştir',
          onPress: async () => {
            setSaving(true);
            try {
              const res = await apiRequest(`permissions/user/${user.id}`, 'PUT', {
                role: newRole,
                assignedSchoolIds: user.assignedSchoolIds.length > 0 ? user.assignedSchoolIds : (user.schoolId ? [user.schoolId] : []),
                permissionsJson: JSON.stringify(user.permissions || {}),
              });
              if (res.success) {
                Alert.alert('Güncellendi', `${user.fullName} artık ${roleTitle}.`);
                await loadOverview();
                if (onPermissionsUpdated) onPermissionsUpdated();
              } else {
                Alert.alert('Hata', res.error || 'Rol güncellenemedi.');
              }
            } catch (err: any) {
              Alert.alert('Hata', err.message);
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  // Toplu Seçim İşlemleri
  const handleSelectAllTeachers = () => {
    if (selectedTeacherIds.length === filteredTeachers.length) {
      setSelectedTeacherIds([]);
    } else {
      setSelectedTeacherIds(filteredTeachers.map((t) => t.id));
    }
  };

  const handleToggleSelectTeacher = (id: string) => {
    if (selectedTeacherIds.includes(id)) {
      setSelectedTeacherIds(selectedTeacherIds.filter((tId) => tId !== id));
    } else {
      setSelectedTeacherIds([...selectedTeacherIds, id]);
    }
  };

  // Toplu Yetki Kaydet
  const handleApplyBatchPermissions = async () => {
    if (selectedTeacherIds.length === 0) {
      Alert.alert('Uyarı', 'Lütfen en az bir öğretmen seçin.');
      return;
    }

    setSaving(true);
    try {
      const payload: any = {
        userIds: selectedTeacherIds,
        permissions: batchPerms,
      };

      if (batchTargetSchoolId !== 'keep') {
        payload.assignedSchoolIds = [batchTargetSchoolId];
      }

      const res = await apiRequest('permissions/batch-update', 'POST', payload);
      if (res.success) {
        Alert.alert('Başarılı ⚡', res.data?.message || `${selectedTeacherIds.length} personelin yetkisi güncellendi.`);
        setBatchModalVisible(false);
        setSelectedTeacherIds([]);
        await loadOverview();
        if (onPermissionsUpdated) onPermissionsUpdated();
      } else {
        Alert.alert('Hata', res.error || 'Toplu işlem başarısız oldu.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e.message);
    } finally {
      setSaving(false);
    }
  };

  // Filtrelenmiş Listeler
  const filterList = (list: UserPermissionItem[]) => {
    return list.filter((item) => {
      const matchesSearch =
        item.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.branch && item.branch.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesSchool =
        selectedSchoolFilter === 'all' ||
        (item.assignedSchoolIds && item.assignedSchoolIds.includes(selectedSchoolFilter)) ||
        item.schoolId === selectedSchoolFilter;

      return matchesSearch && matchesSchool;
    });
  };

  const filteredAdmins = filterList(administrators);
  const filteredTeachers = filterList(teachers);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* Üst Başlık */}
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={styles.headerIconCircle}>
                <Ionicons name="shield-checkmark" size={22} color="#7C3AED" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle}>Yetki & Erişim Yönetimi</Text>
                <Text style={styles.headerSubtitle}>
                  Kurum Admini Paneli • Okul idarecileri ve öğretmen yetkileri
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Sekme Seçici */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'admins' && styles.tabBtnActive]}
              onPress={() => setActiveTab('admins')}
            >
              <Ionicons
                name="shield"
                size={15}
                color={activeTab === 'admins' ? '#7C3AED' : '#64748B'}
              />
              <Text style={[styles.tabText, activeTab === 'admins' && styles.tabTextActive]} numberOfLines={1}>
                🛡️ İdareciler ({administrators.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'teachers' && styles.tabBtnActive]}
              onPress={() => setActiveTab('teachers')}
            >
              <Ionicons
                name="people"
                size={15}
                color={activeTab === 'teachers' ? '#0284C7' : '#64748B'}
              />
              <Text style={[styles.tabText, activeTab === 'teachers' && styles.tabTextActive]} numberOfLines={1}>
                👨‍🏫 Öğretmenler ({teachers.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'templates' && { backgroundColor: '#ECFDF5', borderColor: '#059669' },
              ]}
              onPress={() => setActiveTab('templates')}
            >
              <Ionicons
                name="layers"
                size={15}
                color={activeTab === 'templates' ? '#059669' : '#64748B'}
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'templates' && { color: '#047857', fontWeight: '800' },
                ]}
                numberOfLines={1}
              >
                📋 Görev Şablonları & Matris
              </Text>
            </TouchableOpacity>
          </View>

          {/* Arama ve Okul Filtresi */}
          {activeTab !== 'templates' ? (
            <View style={styles.filterRow}>
              <View style={styles.searchWrap}>
                <Ionicons name="search" size={16} color="#94A3B8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="İsim, branş veya kullanıcı adı ara..."
                  placeholderTextColor="#94A3B8"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}
              </View>

              {schools.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 36, marginTop: 8 }}>
                  <TouchableOpacity
                    style={[styles.schoolFilterChip, selectedSchoolFilter === 'all' && styles.schoolFilterChipActive]}
                    onPress={() => setSelectedSchoolFilter('all')}
                  >
                    <Text style={[styles.schoolFilterChipText, selectedSchoolFilter === 'all' && styles.schoolFilterChipTextActive]}>
                      Tüm Okullar
                    </Text>
                  </TouchableOpacity>
                  {schools.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      style={[styles.schoolFilterChip, selectedSchoolFilter === s.id && styles.schoolFilterChipActive]}
                      onPress={() => setSelectedSchoolFilter(s.id)}
                    >
                      <Text style={[styles.schoolFilterChipText, selectedSchoolFilter === s.id && styles.schoolFilterChipTextActive]}>
                        {s.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          ) : (
            schools.length > 1 && (
              <View style={{ marginBottom: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 34 }}>
                  <TouchableOpacity
                    style={[styles.schoolFilterChip, selectedSchoolFilter === 'all' && styles.schoolFilterChipActive]}
                    onPress={() => setSelectedSchoolFilter('all')}
                  >
                    <Text style={[styles.schoolFilterChipText, selectedSchoolFilter === 'all' && styles.schoolFilterChipTextActive]}>
                      Uygulanacak Kapsam: Tüm Okullar ({teachers.length} Öğrt.)
                    </Text>
                  </TouchableOpacity>
                  {schools.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      style={[styles.schoolFilterChip, selectedSchoolFilter === s.id && styles.schoolFilterChipActive]}
                      onPress={() => setSelectedSchoolFilter(s.id)}
                    >
                      <Text style={[styles.schoolFilterChipText, selectedSchoolFilter === s.id && styles.schoolFilterChipTextActive]}>
                        {s.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )
          )}

          {/* Öğretmenler Sekmesinde Toplu İşlem Çubuğu */}
          {activeTab === 'teachers' && (
            <View style={[styles.batchBar, { flexWrap: 'wrap', gap: 6 }]}>
              <TouchableOpacity style={styles.batchSelectAllBtn} onPress={handleSelectAllTeachers}>
                <Ionicons
                  name={
                    selectedTeacherIds.length > 0 && selectedTeacherIds.length === filteredTeachers.length
                      ? 'checkbox'
                      : selectedTeacherIds.length > 0
                      ? 'remove-circle'
                      : 'square-outline'
                  }
                  size={18}
                  color="#0284C7"
                />
                <Text style={styles.batchSelectAllText}>
                  {selectedTeacherIds.length === 0 ? 'Tümünü Seç' : `${selectedTeacherIds.length} Seçildi`}
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: '#ECFDF5',
                    borderWidth: 1,
                    borderColor: '#6EE7B7',
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                  }}
                  onPress={() => {
                    const stdPreset = presetsList.find((p) => p.id === 'standart_ogretmen') || presetsList[0];
                    if (stdPreset) handleSelectTemplateForEdit(stdPreset);
                    setActiveTab('templates');
                  }}
                >
                  <Ionicons name="layers-outline" size={14} color="#047857" />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#047857' }}>
                    📋 Öğretmen Şablonunu Düzenle / Tümüne Uygula
                  </Text>
                </TouchableOpacity>

                {selectedTeacherIds.length > 0 && (
                  <TouchableOpacity
                    style={styles.batchActionBtn}
                    onPress={() => setBatchModalVisible(true)}
                  >
                    <Ionicons name="flash" size={16} color="#fff" />
                    <Text style={styles.batchActionBtnText}>
                      ⚡ Seçilenlere Uygula ({selectedTeacherIds.length})
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* İçerik Listesi */}
          {loading ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <ActivityIndicator size="large" color="#7C3AED" />
              <Text style={{ marginTop: 10, color: '#64748B', fontSize: 13 }}>Yetki listesi yükleniyor...</Text>
            </View>
          ) : (
            <ScrollView style={styles.listContent} showsVerticalScrollIndicator={false}>
              {activeTab === 'templates' ? (
                // 📋 DETAYLI YETKİ MATRİSİ & GÖREV ŞABLONLARI DÜZENLEME SEKMESİ
                <View style={{ paddingBottom: 16 }}>
                  <View
                    style={[
                      styles.infoBanner,
                      { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', marginBottom: 12 },
                    ]}
                  >
                    <Ionicons name="shield-checkmark" size={20} color="#059669" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#065F46', marginBottom: 2 }}>
                        Detaylı Yetki Matrisi & Görev Şablonları Merkezi
                      </Text>
                      <Text style={{ fontSize: 11.5, color: '#047857', lineHeight: 16 }}>
                        Aşağıdan <Text style={{ fontWeight: '800' }}>Standart Branş Öğretmeni</Text>,{' '}
                        <Text style={{ fontWeight: '800' }}>Rehber Öğretmen (PDR)</Text> veya diğer görev şablonlarını seçip
                        yıllık plan yükleme, ders programı yükleme, sınav okuma gibi tüm izinleri özelleştirebilir; ardından{' '}
                        <Text style={{ fontWeight: '800' }}>"Tüm Öğretmenlere Uygula"</Text> butonuyla tek tıkla okuldaki tüm
                        öğretmenlere aktarabilirsiniz.{'\n'}
                        <Text style={{ fontWeight: '700', color: '#065F46' }}>
                          💡 Not: Bir okula bağlı olmadan bireysel giriş yapan bağımsız öğretmenlerde hiçbir kısıtlama uygulanmaz.
                        </Text>
                      </Text>
                    </View>
                  </View>

                  {/* Şablon Seçici Başlık & Yeni Şablon / Sıfırla Butonları */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                      1. Düzenlenecek Görev Şablonunu Seçin ({presetsList.length}):
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: '#EEF2FF',
                          borderWidth: 1,
                          borderColor: '#C7D2FE',
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 8,
                        }}
                        onPress={handleCreateNewCustomTemplate}
                      >
                        <Ionicons name="add-circle" size={14} color="#4F46E5" />
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#4F46E5' }}>+ Yeni Şablon Oluştur</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: '#F8FAFC',
                          borderWidth: 1,
                          borderColor: '#CBD5E1',
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 8,
                        }}
                        onPress={handleResetAllTemplates}
                      >
                        <Ionicons name="refresh" size={13} color="#475569" />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Varsayılana Sıfırla</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Şablon Kartları Listesi */}
                  <View style={{ gap: 6, marginBottom: 14 }}>
                    {presetsList.map((preset) => {
                      const isSel = selectedTemplateId === preset.id;
                      return (
                        <TouchableOpacity
                          key={preset.id}
                          activeOpacity={0.8}
                          onPress={() => handleSelectTemplateForEdit(preset)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            padding: 10,
                            borderRadius: 12,
                            backgroundColor: isSel ? preset.badgeBg : '#F8FAFC',
                            borderWidth: isSel ? 2 : 1,
                            borderColor: isSel ? preset.badgeColor : '#E2E8F0',
                          }}
                        >
                          <View
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              backgroundColor: isSel ? '#FFFFFF' : preset.badgeBg,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name={(preset.icon || 'shield-checkmark') as any} size={18} color={preset.badgeColor} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>{preset.title}</Text>
                              <View
                                style={{
                                  backgroundColor: preset.recommendedRole === 'TEACHER' ? '#E0F2FE' : '#EDE9FE',
                                  paddingHorizontal: 6,
                                  paddingVertical: 1.5,
                                  borderRadius: 5,
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 9.5,
                                    fontWeight: '800',
                                    color: preset.recommendedRole === 'TEACHER' ? '#0369A1' : '#6D28D9',
                                  }}
                                >
                                  {preset.recommendedRole === 'TEACHER' ? '👨‍🏫 Öğretmen Şablonu' : '🛡️ İdareci / Personel Şablonu'}
                                </Text>
                              </View>
                            </View>
                            <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>{preset.subtitle}</Text>
                          </View>
                          {preset.isCustom && (
                            <TouchableOpacity
                              onPress={() => handleDeleteCustomTemplate(preset.id)}
                              style={{
                                padding: 6,
                                borderRadius: 8,
                                backgroundColor: '#FEE2E2',
                              }}
                            >
                              <Ionicons name="trash-outline" size={15} color="#DC2626" />
                            </TouchableOpacity>
                          )}
                          <View
                            style={{
                              backgroundColor: isSel ? preset.badgeColor : '#E2E8F0',
                              paddingHorizontal: 9,
                              paddingVertical: 5,
                              borderRadius: 7,
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: isSel ? '#FFFFFF' : '#475569' }}>
                              {isSel ? '✏️ Düzenleniyor' : 'Seç'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Seçili Şablon Bilgileri ve Rol Ayarı */}
                  <View
                    style={{
                      backgroundColor: '#F8FAFC',
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: '#CBD5E1',
                      marginBottom: 12,
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E293B', marginBottom: 8 }}>
                      2. Seçili Şablon Kimlik Bilgileri ({editingTemplate.title})
                    </Text>

                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      <View style={{ flex: 1, minWidth: 200 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Şablon Adı:</Text>
                        <TextInput
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderWidth: 1,
                            borderColor: '#CBD5E1',
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                            fontSize: 12.5,
                            fontWeight: '700',
                            color: '#0F172A',
                          }}
                          value={editingTemplate.title}
                          onChangeText={(txt) => setEditingTemplate({ ...editingTemplate, title: txt })}
                          placeholder="Şablon Başlığı"
                        />
                      </View>

                      <View style={{ flex: 1.5, minWidth: 240 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Kısa Açıklama:</Text>
                        <TextInput
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderWidth: 1,
                            borderColor: '#CBD5E1',
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                            fontSize: 12,
                            color: '#334155',
                          }}
                          value={editingTemplate.subtitle}
                          onChangeText={(txt) => setEditingTemplate({ ...editingTemplate, subtitle: txt })}
                          placeholder="Şablon açıklaması"
                        />
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#475569' }}>Hedef Grup:</Text>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: editingTemplate.recommendedRole === 'TEACHER' ? '#0284C7' : '#CBD5E1',
                            backgroundColor: editingTemplate.recommendedRole === 'TEACHER' ? '#E0F2FE' : '#FFFFFF',
                          }}
                          onPress={() => setEditingTemplate({ ...editingTemplate, recommendedRole: 'TEACHER' })}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: editingTemplate.recommendedRole === 'TEACHER' ? '#0369A1' : '#64748B' }}>
                            👨‍🏫 Öğretmen Şablonu
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: editingTemplate.recommendedRole === 'STAFF' ? '#7C3AED' : '#CBD5E1',
                            backgroundColor: editingTemplate.recommendedRole === 'STAFF' ? '#EDE9FE' : '#FFFFFF',
                          }}
                          onPress={() => setEditingTemplate({ ...editingTemplate, recommendedRole: 'STAFF' })}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: editingTemplate.recommendedRole === 'STAFF' ? '#6D28D9' : '#64748B' }}>
                            🛡️ İdareci / Personel Şablonu
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                          style={{
                            backgroundColor: '#ECFDF5',
                            borderWidth: 1,
                            borderColor: '#A7F3D0',
                            borderRadius: 7,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                          }}
                          onPress={() => {
                            const next: Record<string, any> = { ...editingTemplate.permissions };
                            PERMISSION_CATALOG.forEach((d) => {
                              next[d.anahtar] = true;
                              if (d.legacyKey) next[d.legacyKey] = true;
                            });
                            setEditingTemplate({ ...editingTemplate, permissions: next });
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#047857' }}>✓ Tümünü Aç</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={{
                            backgroundColor: '#EFF6FF',
                            borderWidth: 1,
                            borderColor: '#BFDBFE',
                            borderRadius: 7,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                          }}
                          onPress={() => {
                            const next: Record<string, any> = { ...editingTemplate.permissions };
                            PERMISSION_CATALOG.forEach((d) => {
                              const isViewOnly = d.anahtar.endsWith('.view') || d.anahtar === 'rapor.export';
                              next[d.anahtar] = isViewOnly;
                              if (d.legacyKey) next[d.legacyKey] = isViewOnly;
                            });
                            setEditingTemplate({ ...editingTemplate, permissions: next });
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>👁️ Sadece Görüntüleme</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  {/* 3. Şablonun Detaylı Yetki Matrisi */}
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B', marginBottom: 4 }}>
                    3. Şablonun Detaylı Modül & İşlem Yetkileri Matrisi:
                  </Text>

                  {getGroupedPermissionCatalog().map((group) => {
                    const activeCount = group.items.filter((it) => editingTemplate.permissions[it.anahtar] !== false).length;
                    return (
                      <View
                        key={group.grup}
                        style={{
                          marginTop: 8,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                          overflow: 'hidden',
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: '#F8FAFC',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderBottomWidth: 1,
                            borderBottomColor: '#E2E8F0',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>{group.grup}</Text>
                          <View
                            style={{
                              backgroundColor: activeCount > 0 ? '#EEF2FF' : '#F1F5F9',
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 99,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '800', color: activeCount > 0 ? '#4F46E5' : '#64748B' }}>
                              {activeCount}/{group.items.length} Açık
                            </Text>
                          </View>
                        </View>

                        {group.items.map((perm) => {
                          const isEnabled = editingTemplate.permissions[perm.anahtar] !== false;
                          return (
                            <TouchableOpacity
                              key={perm.anahtar}
                              activeOpacity={0.75}
                              onPress={() => {
                                const updated = togglePermissionWithDependencies(
                                  editingTemplate.permissions,
                                  perm.anahtar,
                                  !isEnabled,
                                  editingTemplate.recommendedRole || 'TEACHER'
                                );
                                updated.presetName =
                                  editingTemplate.permissions?.presetName ||
                                  editingTemplate.title.replace(/^[^\wğüşıöçĞÜŞİÖÇ]+/, '').trim();
                                setEditingTemplate({
                                  ...editingTemplate,
                                  permissions: updated,
                                });
                              }}
                              style={[
                                styles.permSwitchRow,
                                {
                                  paddingHorizontal: 12,
                                  backgroundColor: isEnabled ? '#FFFFFF' : '#FAFAFA',
                                },
                              ]}
                            >
                              <Ionicons
                                name={isEnabled ? 'checkbox' : 'square-outline'}
                                size={20}
                                color={isEnabled ? '#059669' : '#94A3B8'}
                                style={{ marginRight: 10 }}
                              />
                              <View style={{ flex: 1, paddingRight: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                  <Text style={[styles.permSwitchTitle, !isEnabled && { color: '#64748B' }]}>
                                    {perm.baslik}
                                  </Text>
                                  <View
                                    style={{
                                      backgroundColor: '#F1F5F9',
                                      paddingHorizontal: 5,
                                      paddingVertical: 1,
                                      borderRadius: 4,
                                    }}
                                  >
                                    <Text style={{ fontSize: 9, fontWeight: '700', color: '#64748B' }}>{perm.anahtar}</Text>
                                  </View>
                                </View>
                                <Text style={styles.permSwitchSub}>{perm.aciklama}</Text>
                              </View>
                              <Switch
                                value={isEnabled}
                                onValueChange={(v) => {
                                  const updated = togglePermissionWithDependencies(
                                    editingTemplate.permissions,
                                    perm.anahtar,
                                    v,
                                    editingTemplate.recommendedRole || 'TEACHER'
                                  );
                                  updated.presetName =
                                    editingTemplate.permissions?.presetName ||
                                    editingTemplate.title.replace(/^[^\wğüşıöçĞÜŞİÖÇ]+/, '').trim();
                                  setEditingTemplate({
                                    ...editingTemplate,
                                    permissions: updated,
                                  });
                                }}
                                trackColor={{ false: '#CBD5E1', true: '#6EE7B7' }}
                                thumbColor={isEnabled ? '#059669' : '#F1F5F9'}
                              />
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                  })}

                  {/* Şablon Sınav Sonuçları Kapsamı */}
                  <View
                    style={{
                      marginTop: 12,
                      padding: 12,
                      backgroundColor: '#F8FAFC',
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Ionicons name="stats-chart" size={16} color="#4F46E5" />
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                        🎯 Şablon Sınav Sonuçları & Analiz Yetki Kapsamı
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 8 }}>
                      Bu şablon uygulandığında kullanıcının sınav sonuçlarında görebileceği şube kapsamı:
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {[
                        { key: 'KENDI_SUBELERI', label: '👨‍🏫 Kendi Şubeleri' },
                        { key: 'TUM_OKUL', label: '🏛️ Tüm Okul' },
                        { key: 'GRADE_9', label: '9️⃣ 9. Sınıflar' },
                        { key: 'GRADE_10', label: '🔟 10. Sınıflar' },
                        { key: 'GRADE_11', label: '1️⃣1️⃣ 11. Sınıflar' },
                        { key: 'GRADE_12', label: '1️⃣2️⃣ 12. Sınıflar' },
                        { key: 'GRADE_11_12', label: '🎓 11 ve 12. Sınıflar' },
                      ].map((item) => {
                        const currentScope = editingTemplate.permissions.examResultsScope || 'KENDI_SUBELERI';
                        const isSelected = currentScope === item.key;
                        return (
                          <TouchableOpacity
                            key={item.key}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: isSelected ? '#4F46E5' : '#CBD5E1',
                              backgroundColor: isSelected ? '#EEF2FF' : '#FFFFFF',
                            }}
                            onPress={() =>
                              setEditingTemplate({
                                ...editingTemplate,
                                permissions: { ...editingTemplate.permissions, examResultsScope: item.key },
                              })
                            }
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: isSelected ? '800' : '600',
                                color: isSelected ? '#4F46E5' : '#475569',
                              }}
                            >
                              {item.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* Şablon Kaydet & Toplu Uygula Aksiyon Butonları */}
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <TouchableOpacity
                        style={[
                          styles.saveBtn,
                          {
                            flex: 1,
                            minWidth: 180,
                            marginTop: 0,
                            backgroundColor: '#059669',
                            flexDirection: 'row',
                            justifyContent: 'center',
                            gap: 6,
                          },
                          saving && { opacity: 0.6 },
                        ]}
                        onPress={() => handleSaveCurrentTemplate(false)}
                        disabled={saving}
                      >
                        <Ionicons name="save-outline" size={17} color="#FFFFFF" />
                        <Text style={styles.saveBtnText}>💾 Şablonu Kaydet</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.saveBtn,
                          {
                            flex: 1.4,
                            minWidth: 230,
                            marginTop: 0,
                            backgroundColor: '#0284C7',
                            flexDirection: 'row',
                            justifyContent: 'center',
                            gap: 6,
                          },
                          saving && { opacity: 0.6 },
                        ]}
                        onPress={() => handleApplyTemplateToTargetGroup('teachers')}
                        disabled={saving}
                      >
                        <Ionicons name="flash" size={17} color="#FFFFFF" />
                        <Text style={styles.saveBtnText}>
                          ⚡ Kaydet & Tüm Öğretmenlere Uygula ({filteredTeachers.length})
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {filteredAdmins.length > 0 && (
                      <TouchableOpacity
                        style={[
                          styles.saveBtn,
                          {
                            marginTop: 0,
                            backgroundColor: '#7C3AED',
                            paddingVertical: 10,
                            flexDirection: 'row',
                            justifyContent: 'center',
                            gap: 6,
                          },
                          saving && { opacity: 0.6 },
                        ]}
                        onPress={() => handleApplyTemplateToTargetGroup('admins')}
                        disabled={saving}
                      >
                        <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
                        <Text style={[styles.saveBtnText, { fontSize: 12.5 }]}>
                          🛡️ Bu Şablonu Kaydet & Tüm Okul İdarecilerine Uygula ({filteredAdmins.length})
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ) : activeTab === 'admins' ? (
                // İDARECİLER LİSTESİ
                filteredAdmins.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Ionicons name="shield-outline" size={42} color="#CBD5E1" />
                    <Text style={styles.emptyTitle}>Henüz İdareci Bulunmuyor</Text>
                    <Text style={styles.emptySub}>
                      Öğretmenler sekmesinden herhangi bir öğretmeni "İdareci Yap" butonuyla terfi ettirebilirsiniz.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.infoBanner}>
                      <Ionicons name="information-circle" size={18} color="#7C3AED" />
                      <Text style={styles.infoBannerText}>
                        Okul idarecileri birden fazla olabilir. Yetkilendirildikleri okulların öğretmen, sınıf, öğrenci ve ders programlarını yönetebilirler; ancak okul ekleyemez veya silemezler.
                      </Text>
                    </View>

                    {filteredAdmins.map((admin) => {
                      const eff = resolveEffectivePermissions(admin.role, admin.permissions, false);
                      return (
                      <View key={admin.id} style={styles.userCard}>
                        <View style={styles.userCardHeader}>
                          <View style={styles.userAvatarAdmin}>
                            <Ionicons name="shield-checkmark" size={20} color="#7C3AED" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                              <Text style={styles.userName}>{admin.fullName}</Text>
                              <View style={styles.adminRoleBadge}>
                                <Text style={styles.adminRoleBadgeText}>
                                  {eff.presetName ? `🛡️ ${eff.presetName}` : '🛡️ Okul İdarecisi'}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.userSub}>
                              Kullanıcı Adı: {admin.username} {admin.branch ? `• ${admin.branch}` : ''}
                            </Text>
                          </View>
                        </View>

                        {/* Atanmış Okullar Özeti */}
                        <View style={styles.assignedSchoolsWrap}>
                          <Text style={styles.assignedSchoolsLabel}>Yetkili Olduğu Okullar:</Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                            {admin.assignedSchoolIds && admin.assignedSchoolIds.length > 0 ? (
                              admin.assignedSchoolIds.map((sId) => {
                                const sch = schools.find((s) => s.id === sId);
                                return (
                                  <View key={sId} style={styles.schoolTag}>
                                    <Ionicons name="checkmark-circle" size={13} color="#059669" />
                                    <Text style={styles.schoolTagText}>{sch?.name || 'Okul'}</Text>
                                  </View>
                                );
                              })
                            ) : (
                              <View style={[styles.schoolTag, { backgroundColor: '#FEE2E2', borderColor: '#FECACA' }]}>
                                <Ionicons name="alert-circle" size={13} color="#DC2626" />
                                <Text style={[styles.schoolTagText, { color: '#DC2626' }]}>Okul Atanmadı</Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {/* Detaylı Yetki Rozetleri */}
                        <View style={styles.permPillsRow}>
                          <View style={[styles.permPill, eff['ogretmen.manage'] ? styles.permPillActive : (eff['ogretmen.view'] ? { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' } : styles.permPillInactive)]}>
                            <Text style={[styles.permPillText, eff['ogretmen.manage'] ? styles.permPillTextActive : (eff['ogretmen.view'] ? { color: '#1D4ED8' } : styles.permPillTextInactive)]}>
                              {eff['ogretmen.manage'] ? '✓ Öğretmen: Tam Yetki' : eff['ogretmen.view'] ? '👁️ Öğretmen: Sadece Görür' : '🔒 Öğretmen: Kapalı'}
                            </Text>
                          </View>
                          <View style={[styles.permPill, eff['ogrenci.manage'] ? styles.permPillActive : (eff['ogrenci.view'] ? { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' } : styles.permPillInactive)]}>
                            <Text style={[styles.permPillText, eff['ogrenci.manage'] ? styles.permPillTextActive : (eff['ogrenci.view'] ? { color: '#1D4ED8' } : styles.permPillTextInactive)]}>
                              {eff['ogrenci.manage'] ? '✓ Öğrenci: Düzenler' : eff['ogrenci.view'] ? '👁️ Öğrenci: Sadece Görür' : '🔒 Öğrenci: Kapalı'}
                            </Text>
                          </View>
                          <View style={[styles.permPill, eff['optik.okuma'] ? styles.permPillActive : (eff['sinav.sonuc.view'] ? { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' } : styles.permPillInactive)]}>
                            <Text style={[styles.permPillText, eff['optik.okuma'] ? styles.permPillTextActive : (eff['sinav.sonuc.view'] ? { color: '#1D4ED8' } : styles.permPillTextInactive)]}>
                              {eff['optik.okuma'] ? '✓ Optik: Okuma + Sonuç' : eff['sinav.sonuc.view'] ? '👁️ Sınav: Sadece Sonuç Görür' : '🔒 Sınav: Kapalı'}
                              {eff['optik.mgtest'] ? ' • 🔗 mgtest' : ''}
                            </Text>
                          </View>
                          <View style={[styles.permPill, eff['kelebek.planlama'] ? styles.permPillActive : (eff['kelebek.view'] ? { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' } : styles.permPillInactive)]}>
                            <Text style={[styles.permPillText, eff['kelebek.planlama'] ? styles.permPillTextActive : (eff['kelebek.view'] ? { color: '#1D4ED8' } : styles.permPillTextInactive)]}>
                              {eff['kelebek.planlama'] ? '✓ Kelebek: Yerleşim Yapar' : eff['kelebek.view'] ? '👁️ Kelebek: Sadece Görür' : '🔒 Kelebek: Kapalı'}
                            </Text>
                          </View>
                        </View>

                        {/* Butonlar */}
                        <View style={[styles.cardActionsRow, { flexWrap: 'wrap' }]}>
                          {admin.isSuperAdminProtected || admin.permissions?.superAdminProtected ? (
                            <View style={[styles.permPill, { backgroundColor: '#FEF2F2', borderColor: '#FECACA', paddingVertical: 6, paddingHorizontal: 10 }]}>
                              <Text style={[styles.permPillText, { color: '#B91C1C', fontWeight: '800' }]}>
                                🔒 Süper Admin Ataması (Korumalı — Silinemez / Değiştirilemez)
                              </Text>
                            </View>
                          ) : (
                            <>
                              {canManageAdmins && (
                                <TouchableOpacity
                                  style={[
                                    styles.promoteBtn,
                                    admin.role === 'SCHOOL_ADMIN'
                                      ? { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }
                                      : { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' },
                                  ]}
                                  onPress={() => handleToggleSchoolAdmin(admin)}
                                >
                                  <Ionicons name="ribbon" size={14} color="#B45309" />
                                  <Text style={[styles.promoteBtnText, { color: '#B45309' }]}>
                                    {admin.role === 'SCHOOL_ADMIN' ? '👑 Adminliği Kaldır' : '👑 Admin Yap'}
                                  </Text>
                                </TouchableOpacity>
                              )}

                              {(canManageAdmins || admin.role !== 'SCHOOL_ADMIN') && (
                                <TouchableOpacity
                                  style={styles.demoteBtn}
                                  onPress={() => handleTogglePromotion(admin)}
                                >
                                  <Ionicons name="arrow-down-circle" size={14} color="#64748B" />
                                  <Text style={styles.demoteBtnText}>Öğretmen Yap</Text>
                                </TouchableOpacity>
                              )}

                              <TouchableOpacity
                                style={styles.editPermsBtn}
                                onPress={() => handleOpenEditUser(admin)}
                              >
                                <Ionicons name="settings-outline" size={14} color="#7C3AED" />
                                <Text style={styles.editPermsBtnText}>Detaylı Yetkileri Düzenle</Text>
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      </View>
                      );
                    })}
                  </>
                )
              ) : (
                // ÖĞRETMENLER LİSTESİ
                filteredTeachers.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Ionicons name="people-outline" size={42} color="#CBD5E1" />
                    <Text style={styles.emptyTitle}>Kayıtlı Öğretmen Bulunamadı</Text>
                    <Text style={styles.emptySub}>Arama kriterlerinizi kontrol ediniz.</Text>
                  </View>
                ) : (
                  filteredTeachers.map((teacher) => {
                    const isSelected = selectedTeacherIds.includes(teacher.id);
                    const tEff = resolveEffectivePermissions(teacher.role || 'TEACHER', teacher.permissions, false);
                    return (
                      <View
                        key={teacher.id}
                        style={[styles.userCard, isSelected && { borderColor: '#0284C7', backgroundColor: '#F0F9FF' }]}
                      >
                        <View style={styles.userCardHeader}>
                          <TouchableOpacity
                            onPress={() => handleToggleSelectTeacher(teacher.id)}
                            style={{ marginRight: 8 }}
                          >
                            <Ionicons
                              name={isSelected ? 'checkbox' : 'square-outline'}
                              size={22}
                              color={isSelected ? '#0284C7' : '#94A3B8'}
                            />
                          </TouchableOpacity>

                          <View style={styles.userAvatarTeacher}>
                            <Ionicons name="school" size={20} color="#0284C7" />
                          </View>

                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={styles.userName}>{teacher.fullName}</Text>
                              {teacher.branch && (
                                <View style={styles.branchTag}>
                                  <Text style={styles.branchTagText}>{teacher.branch}</Text>
                                </View>
                              )}
                              {tEff.presetName && (
                                <View style={{ backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 5 }}>
                                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#047857' }}>📋 {tEff.presetName}</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.userSub}>
                              Kullanıcı Adı: {teacher.username} • {teacher.schoolName || 'Okul'}
                            </Text>
                          </View>
                        </View>

                        {/* Hızlı İzin Rozetleri */}
                        <View style={styles.permPillsRow}>
                          <View
                            style={[
                              styles.permPill,
                              tEff['plan.upload'] !== false ? styles.permPillActive : styles.permPillInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff['plan.upload'] !== false ? styles.permPillTextActive : styles.permPillTextInactive,
                              ]}
                            >
                              {tEff['plan.upload'] !== false ? '✓ Yıllık Plan Yükler' : '🔒 Plan Yükleme Kapalı'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.permPill,
                              tEff['bireysel_program.upload'] !== false ? styles.permPillActive : styles.permPillInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff['bireysel_program.upload'] !== false ? styles.permPillTextActive : styles.permPillTextInactive,
                              ]}
                            >
                              {tEff['bireysel_program.upload'] !== false ? '✓ Program Yükler' : '🔒 Program: Sadece Okul'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.permPill,
                              tEff['ogrenci.view'] !== false
                                ? styles.permPillActive
                                : styles.permPillInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff['ogrenci.view'] !== false
                                  ? styles.permPillTextActive
                                  : styles.permPillTextInactive,
                              ]}
                            >
                              {tEff['ogrenci.view'] !== false ? '✓ Tüm Sınıflar' : 'Kısıtlı Şubeler'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.permPill,
                              tEff['ai.use'] !== false
                                ? styles.permPillActive
                                : styles.permPillInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff['ai.use'] !== false
                                  ? styles.permPillTextActive
                                  : styles.permPillTextInactive,
                              ]}
                            >
                              {tEff['ai.use'] !== false ? '✓ AI Açık' : 'AI Kapalı'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.permPill,
                              tEff['rapor.export'] !== false
                                ? styles.permPillActive
                                : styles.permPillInactive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff['rapor.export'] !== false
                                  ? styles.permPillTextActive
                                  : styles.permPillTextInactive,
                              ]}
                            >
                              {tEff['rapor.export'] !== false ? '✓ Rapor Alabilir' : 'Rapor Kapalı'}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.permPill,
                              tEff.examResultsScope && tEff.examResultsScope !== 'KENDI_SUBELERI'
                                ? { backgroundColor: '#EDE9FE', borderColor: '#DDD6FE' }
                                : { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
                            ]}
                          >
                            <Text
                              style={[
                                styles.permPillText,
                                tEff.examResultsScope && tEff.examResultsScope !== 'KENDI_SUBELERI'
                                  ? { color: '#6D28D9' }
                                  : { color: '#15803D' },
                              ]}
                            >
                              🎯 Sınav: {
                                tEff.examResultsScope === 'TUM_OKUL' ? 'Tüm Okul' :
                                tEff.examResultsScope === 'GRADE_9' ? '9. Sınıflar' :
                                tEff.examResultsScope === 'GRADE_10' ? '10. Sınıflar' :
                                tEff.examResultsScope === 'GRADE_11' ? '11. Sınıflar' :
                                tEff.examResultsScope === 'GRADE_12' ? '12. Sınıflar' :
                                tEff.examResultsScope === 'GRADE_11_12' ? '11 ve 12\'ler' : 'Kendi Şubeleri'
                              }
                            </Text>
                          </View>
                        </View>

                        {/* Butonlar */}
                        <View style={[styles.cardActionsRow, { flexWrap: 'wrap' }]}>
                          {canManageAdmins && (
                            <TouchableOpacity
                              style={[styles.promoteBtn, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}
                              onPress={() => handleToggleSchoolAdmin(teacher)}
                            >
                              <Ionicons name="ribbon" size={14} color="#B45309" />
                              <Text style={[styles.promoteBtnText, { color: '#B45309' }]}>👑 Admin Yap</Text>
                            </TouchableOpacity>
                          )}

                          <TouchableOpacity
                            style={styles.promoteBtn}
                            onPress={() => handleTogglePromotion(teacher)}
                          >
                            <Ionicons name="shield-checkmark" size={14} color="#7C3AED" />
                            <Text style={styles.promoteBtnText}>🛡️ İdareci Yap</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.editPermsBtn, { borderColor: '#BAE6FD', backgroundColor: '#F0F9FF' }]}
                            onPress={() => handleOpenEditUser(teacher)}
                          >
                            <Ionicons name="options-outline" size={14} color="#0284C7" />
                            <Text style={[styles.editPermsBtnText, { color: '#0284C7' }]}>Yetkileri Düzenle</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )
              )}
            </ScrollView>
          )}

          {/* TEKİL KULLANICI DÜZENLEME MODALI */}
          <Modal visible={!!editingUser} animationType="slide" transparent>
            <View style={styles.subModalOverlay}>
              <View style={styles.subModalContent}>
                <View style={styles.subModalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.subModalTitle}>⚙️ Yetkileri Yapılandır</Text>
                    <Text style={styles.subModalSubtitle}>{editingUser?.fullName} ({editingUser?.username})</Text>
                  </View>
                  <TouchableOpacity onPress={() => setEditingUser(null)}>
                    <Ionicons name="close" size={24} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
                  {/* Rol Seçimi */}
                  <Text style={styles.inputSectionTitle}>Kullanıcı Rolü</Text>
                  <View style={styles.roleToggleRow}>
                    {canManageAdmins && (
                    <TouchableOpacity
                      style={[
                        styles.roleToggleBtn,
                        editingRole === 'SCHOOL_ADMIN' && {
                          borderColor: '#D97706',
                          backgroundColor: '#FEF3C7',
                        },
                      ]}
                      onPress={() => setEditingRole('SCHOOL_ADMIN')}
                    >
                      <Ionicons
                        name="ribbon"
                        size={16}
                        color={editingRole === 'SCHOOL_ADMIN' ? '#B45309' : '#64748B'}
                      />
                      <Text
                        style={[
                          styles.roleToggleText,
                          editingRole === 'SCHOOL_ADMIN' && { color: '#B45309', fontWeight: '800' },
                        ]}
                      >
                        👑 Okul Admini
                      </Text>
                    </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={[styles.roleToggleBtn, editingRole === 'STAFF' && styles.roleToggleBtnActiveStaff]}
                      onPress={() => setEditingRole('STAFF')}
                    >
                      <Ionicons name="shield-checkmark" size={16} color={editingRole === 'STAFF' ? '#7C3AED' : '#64748B'} />
                      <Text style={[styles.roleToggleText, editingRole === 'STAFF' && { color: '#7C3AED', fontWeight: '800' }]}>
                        🛡️ Okul İdarecisi
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.roleToggleBtn, editingRole === 'TEACHER' && styles.roleToggleBtnActiveTeacher]}
                      onPress={() => setEditingRole('TEACHER')}
                    >
                      <Ionicons name="school" size={16} color={editingRole === 'TEACHER' ? '#0284C7' : '#64748B'} />
                      <Text style={[styles.roleToggleText, editingRole === 'TEACHER' && { color: '#0284C7', fontWeight: '800' }]}>
                        👨‍🏫 Öğretmen
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {editingRole === 'SCHOOL_ADMIN' && (
                    <Text style={{ fontSize: 11, color: '#B45309', marginTop: 6, fontWeight: '600' }}>
                      ℹ️ Okul Admini seçili okulda tam yönetim yetkisine sahip olur. Bir okulda en fazla 5 admin bulunabilir.
                    </Text>
                  )}

                  {/* Yetkili Olduğu Okullar (Çoklu Seçim) */}
                  <Text style={[styles.inputSectionTitle, { marginTop: 14 }]}>
                    Erişebileceği Okullar ({editingAssignedSchools.length}/{schools.length})
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 8 }}>
                    İşaretli okulların tüm verilerini ve panellerini görebilir.
                  </Text>
                  <View style={{ gap: 6 }}>
                    {schools.map((sch) => {
                      const isAssigned = editingAssignedSchools.includes(sch.id);
                      return (
                        <TouchableOpacity
                          key={sch.id}
                          style={[styles.schoolAssignRow, isAssigned && styles.schoolAssignRowActive]}
                          onPress={() => handleToggleSchoolForUser(sch.id)}
                        >
                          <Ionicons
                            name={isAssigned ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={isAssigned ? '#4F46E5' : '#94A3B8'}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.schoolAssignName, isAssigned && { color: '#1E1B4B', fontWeight: '700' }]}>
                              {sch.name}
                            </Text>
                            <Text style={styles.schoolAssignCode}>Kod: {sch.code}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Hızlı Yetki Şablonları (MGFinans Tarzı Rol Ön-Ayarları) */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
                    <Text style={styles.inputSectionTitle}>⚡ Hızlı Yetki Şablonları (Tek Tıkla Uygula)</Text>
                    <TouchableOpacity
                      onPress={() => {
                        handleCreateNewCustomTemplate();
                        setActiveTab('templates');
                      }}
                      style={{
                        backgroundColor: '#EEF2FF',
                        borderWidth: 1,
                        borderColor: '#C7D2FE',
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 7,
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#4338CA' }}>+ Yeni Şablon Tanımla</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 8 }}>
                    Hazır veya özel bir görev profili seçerek yetkileri otomatik doldurabilir, ardından aşağıdan tek tek değiştirebilirsiniz:
                  </Text>
                  <View style={{ gap: 6, marginBottom: 6 }}>
                    {presetsList.map((preset) => {
                      const isActivePreset = editingPerms.presetName === preset.permissions.presetName;
                      return (
                        <TouchableOpacity
                          key={preset.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            padding: 10,
                            borderRadius: 10,
                            backgroundColor: isActivePreset ? preset.badgeBg : '#F8FAFC',
                            borderWidth: 1.5,
                            borderColor: isActivePreset ? preset.badgeColor : '#E2E8F0',
                          }}
                          onPress={() => {
                            if (preset.recommendedRole) {
                              setEditingRole(preset.recommendedRole);
                            }
                            setEditingPerms({
                              ...editingPerms,
                              ...preset.permissions,
                            });
                          }}
                        >
                          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: preset.badgeBg, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name={preset.icon as any} size={17} color={preset.badgeColor} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E293B' }}>{preset.title}</Text>
                            <Text style={{ fontSize: 10.5, color: '#475569', marginTop: 1 }}>{preset.subtitle}</Text>
                          </View>
                          <View style={{ backgroundColor: isActivePreset ? preset.badgeColor : '#E2E8F0', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}>
                            <Text style={{ fontSize: 10, fontWeight: '800', color: isActivePreset ? '#FFFFFF' : '#475569' }}>
                              {isActivePreset ? '✓ Seçili' : 'Uygula'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Tümünü Aç / Salt Görüntüleme Hızlı Butonları */}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 4 }}>
                    <TouchableOpacity
                      style={{ flex: 1, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0', borderRadius: 8, paddingVertical: 7, alignItems: 'center' }}
                      onPress={() => {
                        const next: Record<string, any> = { ...editingPerms, presetName: 'Tam Yetki' };
                        PERMISSION_CATALOG.forEach((d) => {
                          next[d.anahtar] = true;
                          if (d.legacyKey) next[d.legacyKey] = true;
                        });
                        setEditingPerms(next);
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#047857' }}>✓ Tüm Yetkileri Aç</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={{ flex: 1, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 8, paddingVertical: 7, alignItems: 'center' }}
                      onPress={() => {
                        const rehber = PERMISSION_PRESETS.find((p) => p.id === 'rehber_ogretmen');
                        if (rehber) {
                          setEditingPerms({ ...editingPerms, ...rehber.permissions });
                        }
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>👁️ Sadece Görüntüleme (Rehberlik)</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Kategorize Detaylı Yetki Matrisi (MGFinans Stili) */}
                  <Text style={[styles.inputSectionTitle, { marginTop: 14 }]}>
                    📋 Detaylı Modül & İşlem Yetkileri Matrisi
                  </Text>

                  {getGroupedPermissionCatalog().map((group) => {
                    const activeCount = group.items.filter((it) => editingPerms[it.anahtar] !== false).length;
                    return (
                      <View
                        key={group.grup}
                        style={{
                          marginTop: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                          overflow: 'hidden',
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: '#F8FAFC',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderBottomWidth: 1,
                            borderBottomColor: '#E2E8F0',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>{group.grup}</Text>
                          <View style={{ backgroundColor: activeCount > 0 ? '#EEF2FF' : '#F1F5F9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99 }}>
                            <Text style={{ fontSize: 10, fontWeight: '800', color: activeCount > 0 ? '#4F46E5' : '#64748B' }}>
                              {activeCount}/{group.items.length} Açık
                            </Text>
                          </View>
                        </View>

                        {group.items.map((perm) => {
                          const isEnabled = editingPerms[perm.anahtar] !== false;
                          return (
                            <TouchableOpacity
                              key={perm.anahtar}
                              activeOpacity={0.75}
                              onPress={() =>
                                setEditingPerms(
                                  togglePermissionWithDependencies(editingPerms, perm.anahtar, !isEnabled, editingRole)
                                )
                              }
                              style={[
                                styles.permSwitchRow,
                                {
                                  paddingHorizontal: 12,
                                  backgroundColor: isEnabled ? '#FFFFFF' : '#FAFAFA',
                                },
                              ]}
                            >
                              <Ionicons
                                name={isEnabled ? 'checkbox' : 'square-outline'}
                                size={20}
                                color={isEnabled ? '#4F46E5' : '#94A3B8'}
                                style={{ marginRight: 10 }}
                              />
                              <View style={{ flex: 1, paddingRight: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                  <Text style={[styles.permSwitchTitle, !isEnabled && { color: '#64748B' }]}>
                                    {perm.baslik}
                                  </Text>
                                  <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                                    <Text style={{ fontSize: 9, fontWeight: '700', color: '#64748B' }}>{perm.anahtar}</Text>
                                  </View>
                                </View>
                                <Text style={styles.permSwitchSub}>{perm.aciklama}</Text>
                              </View>
                              <Switch
                                value={isEnabled}
                                onValueChange={(v) =>
                                  setEditingPerms(
                                    togglePermissionWithDependencies(editingPerms, perm.anahtar, v, editingRole)
                                  )
                                }
                                trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
                                thumbColor={isEnabled ? '#4F46E5' : '#F1F5F9'}
                              />
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                  })}

                  {/* 🎯 Sınav Sonuçları Kapsamı */}
                  <View style={{ marginTop: 14, padding: 12, backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Ionicons name="stats-chart" size={16} color="#4F46E5" />
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                        🎯 Sınav Sonuçları & Analiz Yetki Kapsamı
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 10 }}>
                      Öğretmenin optik sınav sonuçlarında ve karnelerde görebileceği şube kapsamı:
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {[
                        { key: 'KENDI_SUBELERI', label: '👨‍🏫 Kendi Şubeleri' },
                        { key: 'TUM_OKUL', label: '🏛️ Tüm Okul' },
                        { key: 'GRADE_9', label: '9️⃣ 9. Sınıflar' },
                        { key: 'GRADE_10', label: '🔟 10. Sınıflar' },
                        { key: 'GRADE_11', label: '1️⃣1️⃣ 11. Sınıflar' },
                        { key: 'GRADE_12', label: '1️⃣2️⃣ 12. Sınıflar' },
                        { key: 'GRADE_11_12', label: '🎓 11 ve 12. Sınıflar' },
                      ].map((item) => {
                        const currentScope = editingPerms.examResultsScope || 'KENDI_SUBELERI';
                        const isSelected = currentScope === item.key;
                        return (
                          <TouchableOpacity
                            key={item.key}
                            style={[
                              {
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: isSelected ? '#4F46E5' : '#CBD5E1',
                                backgroundColor: isSelected ? '#EEF2FF' : '#FFFFFF',
                              },
                            ]}
                            onPress={() => setEditingPerms({ ...editingPerms, examResultsScope: item.key })}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: isSelected ? '800' : '600',
                                color: isSelected ? '#4F46E5' : '#475569',
                              }}
                            >
                              {item.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </ScrollView>

                <TouchableOpacity
                  style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                  onPress={handleSaveSingleUser}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.saveBtnText}>Değişiklikleri Kaydet</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* TOPLU YETKİ TANIMLAMA MODALI */}
          <Modal visible={batchModalVisible} animationType="slide" transparent>
            <View style={styles.subModalOverlay}>
              <View style={styles.subModalContent}>
                <View style={styles.subModalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.subModalTitle}>⚡ Toplu Yetki Tanımla</Text>
                    <Text style={styles.subModalSubtitle}>
                      Seçilen {selectedTeacherIds.length} öğretmene toplu yetki uygulanacak.
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setBatchModalVisible(false)}>
                    <Ionicons name="close" size={24} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                  {schools.length > 1 && (
                    <>
                      <Text style={styles.inputSectionTitle}>Okul Ataması (İsteğe Bağlı)</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 }}>
                        <TouchableOpacity
                          style={[styles.batchSchoolChip, batchTargetSchoolId === 'keep' && styles.batchSchoolChipActive]}
                          onPress={() => setBatchTargetSchoolId('keep')}
                        >
                          <Text style={[styles.batchSchoolChipText, batchTargetSchoolId === 'keep' && styles.batchSchoolChipTextActive]}>
                            Mevcut Okullarını Koru
                          </Text>
                        </TouchableOpacity>
                        {schools.map((s) => (
                          <TouchableOpacity
                            key={s.id}
                            style={[styles.batchSchoolChip, batchTargetSchoolId === s.id && styles.batchSchoolChipActive]}
                            onPress={() => setBatchTargetSchoolId(s.id)}
                          >
                            <Text style={[styles.batchSchoolChipText, batchTargetSchoolId === s.id && styles.batchSchoolChipTextActive]}>
                              {s.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </>
                  )}

                  <Text style={[styles.inputSectionTitle, { marginTop: 10 }]}>⚡ Hızlı Şablon Seçimi (Toplu)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {presetsList.map((preset) => (
                      <TouchableOpacity
                        key={preset.id}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          backgroundColor: preset.badgeBg,
                          borderWidth: 1,
                          borderColor: preset.badgeColor,
                        }}
                        onPress={() => setBatchPerms({ ...batchPerms, ...preset.permissions })}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: preset.badgeColor }}>{preset.title}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={[styles.inputSectionTitle, { marginTop: 6 }]}>Uygulanacak Detaylı İzinler</Text>

                  {getGroupedPermissionCatalog().map((group) => (
                    <View key={group.grup} style={{ marginTop: 8 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#4F46E5', marginBottom: 4 }}>{group.grup}</Text>
                      {group.items.map((perm) => {
                        const isEnabled = batchPerms[perm.anahtar] !== false;
                        return (
                          <View key={perm.anahtar} style={styles.permSwitchRow}>
                            <View style={{ flex: 1, paddingRight: 8 }}>
                              <Text style={styles.permSwitchTitle}>{perm.baslik}</Text>
                              <Text style={styles.permSwitchSub}>{perm.aciklama}</Text>
                            </View>
                            <Switch
                              value={isEnabled}
                              onValueChange={(v) =>
                                setBatchPerms(togglePermissionWithDependencies(batchPerms, perm.anahtar, v, 'TEACHER'))
                              }
                            />
                          </View>
                        );
                      })}
                    </View>
                  ))}

                  {/* Toplu Sınav Sonuçları Kapsamı */}
                  <View style={{ marginTop: 12, padding: 12, backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 4 }}>
                      🎯 Sınav Sonuçları Kapsamı (Toplu)
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {[
                        { key: 'KENDI_SUBELERI', label: '👨‍🏫 Kendi Şubeleri' },
                        { key: 'TUM_OKUL', label: '🏛️ Tüm Okul' },
                        { key: 'GRADE_9', label: '9️⃣ 9. Sınıflar' },
                        { key: 'GRADE_10', label: '🔟 10. Sınıflar' },
                        { key: 'GRADE_11', label: '1️⃣1️⃣ 11. Sınıflar' },
                        { key: 'GRADE_12', label: '1️⃣2️⃣ 12. Sınıflar' },
                        { key: 'GRADE_11_12', label: '🎓 11 ve 12. Sınıflar' },
                      ].map((item) => {
                        const currentScope = batchPerms.examResultsScope || 'KENDI_SUBELERI';
                        const isSelected = currentScope === item.key;
                        return (
                          <TouchableOpacity
                            key={item.key}
                            style={[
                              {
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: isSelected ? '#7C3AED' : '#CBD5E1',
                                backgroundColor: isSelected ? '#F5F3FF' : '#FFFFFF',
                              },
                            ]}
                            onPress={() => setBatchPerms({ ...batchPerms, examResultsScope: item.key })}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: isSelected ? '800' : '600',
                                color: isSelected ? '#7C3AED' : '#475569',
                              }}
                            >
                              {item.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </ScrollView>

                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: '#7C3AED' }, saving && { opacity: 0.6 }]}
                  onPress={handleApplyBatchPermissions}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.saveBtnText}>
                      ⚡ {selectedTeacherIds.length} Öğretmene Uygula & Kaydet
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Platform.OS === 'web' ? 24 : 10,
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 20,
    width: '100%',
    maxWidth: 820,
    maxHeight: '92%',
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1E293B',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    marginBottom: 10,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  tabBtnActive: {
    backgroundColor: '#F5F3FF',
    borderColor: '#7C3AED',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#7C3AED',
  },
  filterRow: {
    marginBottom: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    padding: 0,
  },
  schoolFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  schoolFilterChipActive: {
    backgroundColor: '#EDE9FE',
    borderColor: '#7C3AED',
  },
  schoolFilterChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  schoolFilterChipTextActive: {
    color: '#7C3AED',
    fontWeight: '800',
  },
  batchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    marginBottom: 10,
  },
  batchSelectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  batchSelectAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0369A1',
  },
  batchActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0284C7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  batchActionBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#fff',
  },
  listContent: {
    flex: 1,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F5F3FF',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    marginBottom: 12,
  },
  infoBannerText: {
    fontSize: 12,
    color: '#6D28D9',
    flex: 1,
    lineHeight: 16,
  },
  userCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 10,
  },
  userCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  userAvatarAdmin: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userAvatarTeacher: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  userSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  adminRoleBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  adminRoleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  branchTag: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
  },
  branchTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0284C7',
  },
  assignedSchoolsWrap: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  assignedSchoolsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  schoolTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  schoolTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#065F46',
  },
  permPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  permPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  permPillActive: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  permPillInactive: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  permPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  permPillTextActive: {
    color: '#166534',
  },
  permPillTextInactive: {
    color: '#94A3B8',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
  },
  demoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  demoteBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  promoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EDE9FE',
  },
  promoteBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  editPermsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  editPermsBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 320,
  },
  // Alt Modallar (SubModals)
  subModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  subModalContent: {
    backgroundColor: '#fff',
    borderRadius: 18,
    width: '100%',
    maxWidth: 540,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 10,
  },
  subModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  subModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E293B',
  },
  subModalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  inputSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 6,
  },
  roleToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roleToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  roleToggleBtnActiveStaff: {
    backgroundColor: '#F5F3FF',
    borderColor: '#7C3AED',
  },
  roleToggleBtnActiveTeacher: {
    backgroundColor: '#F0F9FF',
    borderColor: '#0284C7',
  },
  roleToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  schoolAssignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  schoolAssignRowActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#6366F1',
  },
  schoolAssignName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  schoolAssignCode: {
    fontSize: 11,
    color: '#64748B',
  },
  permSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  permSwitchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  permSwitchSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  saveBtn: {
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 14,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#fff',
  },
  batchSchoolChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  batchSchoolChipActive: {
    backgroundColor: '#EDE9FE',
    borderColor: '#7C3AED',
  },
  batchSchoolChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  batchSchoolChipTextActive: {
    color: '#7C3AED',
    fontWeight: '800',
  },
});
