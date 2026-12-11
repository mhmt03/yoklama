import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
  RefreshControl,
  Modal,
  Image,
  Linking,
  Platform,
  InteractionManager,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../../theme/colors';
import { SchoolAdminCtx, styles, HtmlSelect } from '../schoolAdminStyles';
import { StudentExportModal } from '../modals/StudentExportModal';
import { apiRequest } from '../../../services/apiClient';

export function StudentsTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const {
    filteredStudents,
    students,
    handleDeleteAllStudents,
    handleClearAllStudentPhotos,
    handleDownloadStudentTemplate,
    handlePickAndUploadBulkPhotos,
    handlePickWordAndExtractPhotos,
    handlePickPdfAndExtractPhotos,
    handlePickAndExtractPhotosWithAi,
    handlePickAndParseExcel,
    handlePickAndParseExcelWithAi,
    setAddStudentModalVisible,
    selectedClassFilter,
    setSelectedClassFilter,
    selectedGradeFilter,
    setSelectedGradeFilter,
    classes,
    setClassFilterModalVisible,
    studentSearch,
    setStudentSearch,
    studentVisibleCount,
    serverBaseUrl,
    photoUploadingId,
    handleOpenStudentDetail,
    handlePickAndUploadPhoto,
    handleOpenCredentialsModal,
    handleShareViaWhatsApp,
    setEditingStudent,
    setEditStudentModalVisible,
    handleDeleteStudent,
    setStudentVisibleCount,
    selectedSchool,
    allSchoolSchedules,
    sortedTeachers,
    effectivePermissions,
  } = ctx;

  const canManageStudents = effectivePermissions?.['ogrenci.manage'] !== false;
  const canExportReports = effectivePermissions?.['rapor.export'] !== false;

  // İçe Aktarma & Araçlar Hamburger / Açılır Menü State
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  // Özelleştirilebilir Excel Export Modal State
  const [exportModalVisible, setExportModalVisible] = useState(false);
  // Seçili Öğrenciler (Mesaj Kutusu Temizleme vb. Toplu İşlemler İçin)
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [clearingInbox, setClearingInbox] = useState(false);

  const toggleSelectStudent = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    const filteredIds = filteredStudents.map((s: any) => String(s.id)).filter(Boolean);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id: string) => selectedStudentIds.includes(id));
    if (allSelected) {
      setSelectedStudentIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const confirmAndClearInboxes = (clearAll: boolean, targetIds?: string[], label?: string) => {
    const title = clearAll
      ? '🧹 Tüm Öğrencilerin Mesaj Kutularını Temizle'
      : '🧹 Seçilen Öğrencilerin Mesaj Kutularını Temizle';
    const desc = clearAll
      ? `Okuldaki tüm öğrencilerin (${students.length} öğrenci) mesaj kutularındaki mesaj ve duyuruları temizlemek istediğinize emin misiniz?`
      : `${label || `Seçilen ${targetIds?.length || 0} öğrencinin`} mesaj kutusunu temizlemek istediğinize emin misiniz?`;

    const runClear = async () => {
      setClearingInbox(true);
      try {
        const res = await apiRequest<any>('messages/clear-student-inboxes', 'POST', {
          schoolId: selectedSchool?.id,
          clearAllStudents: clearAll,
          studentIds: clearAll ? [] : targetIds,
        });
        if (res.success) {
          const msg = res.data?.message || 'Öğrenci mesaj kutuları başarıyla temizlendi.';
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(msg);
          } else {
            Alert.alert('Başarılı ✅', msg);
          }
          if (!clearAll && targetIds && targetIds.length > 1) {
            setSelectedStudentIds([]);
          }
        } else {
          const err = res.error || 'Mesaj kutuları temizlenemedi.';
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(err);
          } else {
            Alert.alert('Hata', err);
          }
        }
      } catch (e: any) {
        Alert.alert('Hata', e?.message || 'İşlem sırasında bir hata oluştu.');
      } finally {
        setClearingInbox(false);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`${title}\n\n${desc}`)) {
        runClear();
      }
    } else {
      Alert.alert(title, desc, [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Evet, Temizle', style: 'destructive', onPress: runClear },
      ]);
    }
  };

  const availableGrades = useMemo(() => {
    const grades = new Set<string>();
    classes.forEach((c: any) => {
      if (c.grade !== undefined && c.grade !== null && String(c.grade).trim()) {
        grades.add(String(c.grade).trim());
      }
    });
    students.forEach((s: any) => {
      if (s.grade !== undefined && s.grade !== null && String(s.grade).trim()) {
        grades.add(String(s.grade).trim());
      }
    });
    return Array.from(grades).sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.localeCompare(b, 'tr');
    });
  }, [classes, students]);

  const getGradeCount = useCallback((g: string) => {
    return students.filter((s: any) => String(s.grade || '').trim() === g).length;
  }, [students]);

  const getGradeLabel = (g: string) => {
    const s = String(g).trim();
    if (s === '10') return '10\'lar';
    if (s.endsWith('9') || s.endsWith('6')) return s + "\'lar";
    return s + "\'ler";
  };

  const isFiltered = (selectedClassFilter && selectedClassFilter !== 'all') ||
    (selectedGradeFilter && selectedGradeFilter !== 'all') ||
    (studentSearch && studentSearch.trim().length > 0);

  return (
    <View>
      <View style={{ marginBottom: 12 }}>
        {/* Başlık Satırı */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="people" size={18} color="#4F46E5" />
            <Text style={[styles.sectionTitle, { fontSize: 15 }]}>
              Kayıtlı Öğrenciler ({filteredStudents.length}/{students.length})
            </Text>
          </View>
        </View>

        {/* Butonlar ve İşlem Grubu Satırı */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {!canManageStudents && (
            <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>👁️ Salt Görüntüleme Modu (Öğrenci Ekleme/Düzenleme/Silme Kapalı)</Text>
            </View>
          )}

          {/* 1. Hızlı Manuel Ekle Butonu */}
          {canManageStudents && (
            <TouchableOpacity
              style={styles.primaryAddBtn}
              onPress={() => setAddStudentModalVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="person-add" size={13} color="#fff" />
              <Text style={styles.primaryAddBtnText}>+ Yeni Öğrenci</Text>
            </TouchableOpacity>
          )}

          {/* 2. Özelleştirilebilir Öğrenci Excel Export Butonu */}
          {canExportReports && (
            <TouchableOpacity
              style={[styles.primaryAddBtn, { backgroundColor: '#059669' }]}
              onPress={() => setExportModalVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="download-outline" size={13} color="#fff" />
              <Text style={styles.primaryAddBtnText}>📊 Excel Listesi Al</Text>
            </TouchableOpacity>
          )}

          {/* 3. İçe Aktarma & Toplu Yükleme Hamburger / Açılır Menüsü */}
          {canManageStudents && (
            <TouchableOpacity
              style={[
                styles.primaryAddBtn,
                { backgroundColor: importMenuOpen ? '#3730A3' : '#4F46E5', gap: 5 },
              ]}
              onPress={() => setImportMenuOpen(!importMenuOpen)}
              activeOpacity={0.8}
            >
              <Ionicons name="cloud-upload-outline" size={14} color="#fff" />
              <Text style={styles.primaryAddBtnText}>Toplu Yükleme & Fotoğraf</Text>
              <Ionicons
                name={importMenuOpen ? 'chevron-up' : 'chevron-down'}
                size={14}
                color="#fff"
              />
            </TouchableOpacity>
          )}

          {/* 4. Şablon İndir */}
          {canManageStudents && (
            <TouchableOpacity
              style={[styles.primaryAddBtn, { backgroundColor: '#475569' }]}
              onPress={handleDownloadStudentTemplate}
              activeOpacity={0.8}
            >
              <Ionicons name="document-outline" size={13} color="#fff" />
              <Text style={styles.primaryAddBtnText}>Şablon</Text>
            </TouchableOpacity>
          )}

          {/* 5. Silme Butonu */}
          {canManageStudents && students.length > 0 && (
            <TouchableOpacity
              style={[
                styles.dangerHeaderBtn,
                isFiltered && { backgroundColor: '#FEF2F2', borderColor: '#EF4444' }
              ]}
              onPress={handleDeleteAllStudents}
            >
              <Ionicons name="trash-outline" size={13} color="#DC2626" />
              <Text style={[styles.dangerHeaderBtnText, isFiltered && { fontWeight: '800', color: '#DC2626' }]}>
                {isFiltered ? `Filtrelenenleri Sil (${filteredStudents.length})` : `Tümünü Sil (${students.length})`}
              </Text>
            </TouchableOpacity>
          )}

          {/* 6. Öğrenci Seçimi & Mesaj Kutusu Temizleme Butonları */}
          {canManageStudents && students.length > 0 && (
            <>
              <TouchableOpacity
                style={[
                  styles.primaryAddBtn,
                  {
                    backgroundColor:
                      filteredStudents.length > 0 &&
                      filteredStudents.every((s: any) => selectedStudentIds.includes(String(s.id)))
                        ? '#1D4ED8'
                        : '#64748B',
                  },
                ]}
                onPress={handleToggleSelectAllFiltered}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={
                    filteredStudents.length > 0 &&
                    filteredStudents.every((s: any) => selectedStudentIds.includes(String(s.id)))
                      ? 'checkbox'
                      : 'square-outline'
                  }
                  size={13}
                  color="#fff"
                />
                <Text style={styles.primaryAddBtnText}>
                  {filteredStudents.length > 0 &&
                  filteredStudents.every((s: any) => selectedStudentIds.includes(String(s.id)))
                    ? 'Seçimi Kaldır'
                    : `Listeyi Seç (${filteredStudents.length})`}
                </Text>
              </TouchableOpacity>

              {selectedStudentIds.length > 0 && (
                <TouchableOpacity
                  style={[styles.primaryAddBtn, { backgroundColor: '#D97706' }]}
                  onPress={() =>
                    confirmAndClearInboxes(
                      false,
                      selectedStudentIds,
                      `Seçilen ${selectedStudentIds.length} öğrencinin`
                    )
                  }
                  disabled={clearingInbox}
                  activeOpacity={0.8}
                >
                  <Ionicons name="mail-unread-outline" size={13} color="#fff" />
                  <Text style={styles.primaryAddBtnText}>
                    🧹 Seçilenlerin Mesaj Kutusunu Temizle ({selectedStudentIds.length})
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.primaryAddBtn, { backgroundColor: '#EA580C' }]}
                onPress={() => confirmAndClearInboxes(true)}
                disabled={clearingInbox}
                activeOpacity={0.8}
              >
                <Ionicons name="trash-bin-outline" size={13} color="#fff" />
                <Text style={styles.primaryAddBtnText}>
                  🧹 Tüm Öğrencilerin Mesaj Kutularını Temizle
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* 📂 AÇILIR İÇE AKTARMA & FOTOĞRAF MENÜSÜ (Gruplanmış Menü) */}
        {importMenuOpen && (
          <View
            style={{
              backgroundColor: '#F8FAFC',
              borderWidth: 1.5,
              borderColor: '#C7D2FE',
              borderRadius: 12,
              padding: 12,
              marginTop: 8,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="folder-open" size={15} color="#4F46E5" />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E1B4B' }}>
                  Toplu Öğrenci ve Fotoğraf İçe Aktarma Araçları
                </Text>
              </View>
              <TouchableOpacity onPress={() => setImportMenuOpen(false)}>
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {/* Excel Normal */}
              <TouchableOpacity
                style={[styles.primaryAddBtn, { backgroundColor: '#059669' }]}
                onPress={() => {
                  setImportMenuOpen(false);
                  handlePickAndParseExcel();
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="document-text" size={13} color="#fff" />
                <Text style={styles.primaryAddBtnText}>Excel'den Yükle (.xlsx)</Text>
              </TouchableOpacity>

              {/* Excel AI */}
              <TouchableOpacity
                style={[styles.primaryAddBtn, { backgroundColor: '#8B5CF6' }]}
                onPress={() => {
                  setImportMenuOpen(false);
                  handlePickAndParseExcelWithAi();
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="sparkles" size={13} color="#fff" />
                <Text style={styles.primaryAddBtnText}>AI Destekli Excel Analiz</Text>
              </TouchableOpacity>

              {Platform.OS === 'web' && (
                <>
                  {/* Toplu Foto */}
                  <TouchableOpacity
                    style={[styles.primaryAddBtn, { backgroundColor: '#7C3AED' }]}
                    onPress={() => {
                      setImportMenuOpen(false);
                      handlePickAndUploadBulkPhotos();
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="images-outline" size={13} color="#fff" />
                    <Text style={styles.primaryAddBtnText}>Toplu Fotoğraf Yükle</Text>
                  </TouchableOpacity>

                  {/* Word Foto */}
                  <TouchableOpacity
                    style={[styles.primaryAddBtn, { backgroundColor: '#2563EB' }]}
                    onPress={() => {
                      setImportMenuOpen(false);
                      handlePickWordAndExtractPhotos();
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="document-text-outline" size={13} color="#fff" />
                    <Text style={styles.primaryAddBtnText}>Word'den Foto (.docx)</Text>
                  </TouchableOpacity>

                  {/* PDF Foto */}
                  <TouchableOpacity
                    style={[styles.primaryAddBtn, { backgroundColor: '#4338CA' }]}
                    onPress={() => {
                      setImportMenuOpen(false);
                      handlePickPdfAndExtractPhotos();
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="document-attach-outline" size={13} color="#fff" />
                    <Text style={styles.primaryAddBtnText}>PDF'den Foto</Text>
                  </TouchableOpacity>

                  {/* AI Foto */}
                  <TouchableOpacity
                    style={[styles.primaryAddBtn, { backgroundColor: '#9333EA' }]}
                    onPress={() => {
                      setImportMenuOpen(false);
                      handlePickAndExtractPhotosWithAi();
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="sparkles" size={13} color="#fff" />
                    <Text style={styles.primaryAddBtnText}>AI ile Fotoğraf Ayıkla</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        )}
      </View>

      {/* 🏷️ Hızlı Kademe Filtresi (9'lar, 10'lar...) */}
      {availableGrades.length > 0 && (
        <View style={{ marginBottom: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
            <TouchableOpacity
              style={[
                styles.gradeFilterChip,
                selectedGradeFilter === 'all' && styles.gradeFilterChipActive
              ]}
              onPress={() => setSelectedGradeFilter('all')}
              activeOpacity={0.7}
            >
              <Text style={[
                styles.gradeFilterChipText,
                selectedGradeFilter === 'all' && styles.gradeFilterChipTextActive
              ]}>
                Tümü ({students.length})
              </Text>
            </TouchableOpacity>
            {availableGrades.map((g) => {
              const count = getGradeCount(g);
              const active = selectedGradeFilter === g;
              return (
                <TouchableOpacity
                  key={g}
                  style={[
                    styles.gradeFilterChip,
                    active && styles.gradeFilterChipActive
                  ]}
                  onPress={() => {
                    if (selectedGradeFilter === g) {
                      setSelectedGradeFilter('all');
                    } else {
                      setSelectedGradeFilter(g);
                      if (selectedClassFilter !== 'all') {
                        setSelectedClassFilter('all');
                      }
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[
                    styles.gradeFilterChipText,
                    active && styles.gradeFilterChipTextActive
                  ]}>
                    {getGradeLabel(g)} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* 🏫 Şube / Sınıf Filtresi (Listbox / Dropdown) */}
      <View style={styles.classSelectContainer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="filter" size={14} color="#4F46E5" />
            <Text style={styles.classSelectHeaderTitle}>Şube / Sınıf Filtresi :</Text>
          </View>
          {(selectedClassFilter !== 'all' || selectedGradeFilter !== 'all') && (
            <TouchableOpacity
              onPress={() => {
                setSelectedClassFilter('all');
                setSelectedGradeFilter('all');
              }}
              style={styles.clearFilterChip}
            >
              <Ionicons name="close-circle" size={13} color="#4F46E5" />
              <Text style={styles.clearFilterChipText}>Filtreyi Temizle ({students.length})</Text>
            </TouchableOpacity>
          )}
        </View>

        {Platform.OS === 'web' ? (
          <View style={styles.webSelectWrapper}>
            <Ionicons name="school" size={16} color="#4F46E5" style={styles.webSelectIcon} />
            <HtmlSelect
              value={selectedClassFilter}
              onChange={(e: any) => setSelectedClassFilter(e.target.value)}
              style={styles.webSelectBox}
            >
              <option value="all">🏫 Tüm Sınıflar ve Şubeler ({students.length} Kayıtlı Öğrenci)</option>
              {classes.map((c: any) => {
                const tag = c.className || `${c.grade}-${c.section}`;
                const count = students.filter(
                  (s: any) =>
                    `${s.grade}-${s.section}` === tag ||
                    s.className === tag ||
                    (String(s.grade) === String(c.grade) && String(s.section).toUpperCase() === String(c.section).toUpperCase())
                ).length;
                return (
                  <option key={c.id} value={tag}>
                    📚 {tag} Şubesi ({count} Öğrenci)
                  </option>
                );
              })}
            </HtmlSelect>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.mobileSelectPickerBtn}
            onPress={() => setClassFilterModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Ionicons name="school" size={16} color="#4F46E5" />
              <Text style={styles.mobileSelectPickerText}>
                {selectedClassFilter === 'all'
                  ? `Tüm Sınıflar (${students.length} Öğrenci)`
                  : `${selectedClassFilter} Şubesi`}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={16} color="#64748B" />
          </TouchableOpacity>
        )}
      </View>

      {/* Öğrenci Arama Çubuğu */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Öğrenci adı veya numarası ile ara..."
          value={studentSearch}
          onChangeText={setStudentSearch}
          placeholderTextColor={Colors.textMuted}
        />
        {studentSearch.length > 0 && (
          <TouchableOpacity onPress={() => setStudentSearch('')}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {filteredStudents.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="id-card-outline" size={48} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Bu filtreye uygun öğrenci bulunamadı.</Text>
        </View>
      ) : (
        filteredStudents.slice(0, studentVisibleCount).map((student: any) => {
          const photoUrl = student.photoPath ? `${serverBaseUrl}${student.photoPath}` : null;
          const isUploading = photoUploadingId === student.id;
          const isSelectedStudent = selectedStudentIds.includes(String(student.id));

          return (
            <View
              key={student.id}
              style={[
                styles.studentCard,
                isSelectedStudent && { borderColor: '#3B82F6', borderWidth: 1.5, backgroundColor: '#F8FAFC' },
              ]}
            >
              <TouchableOpacity
                style={styles.studentCardTop}
                onPress={() => handleOpenStudentDetail(student)}
                activeOpacity={0.7}
              >
                {/* Çoklu Seçim Checkbox */}
                <TouchableOpacity
                  onPress={() => toggleSelectStudent(String(student.id))}
                  style={{ paddingRight: 8, paddingVertical: 6, justifyContent: 'center' }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name={isSelectedStudent ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={isSelectedStudent ? '#2563EB' : '#94A3B8'}
                  />
                </TouchableOpacity>

                {/* Fotoğraf / Avatar */}
                <TouchableOpacity
                  style={styles.studentPhotoContainer}
                  onPress={() => handlePickAndUploadPhoto(student)}
                  activeOpacity={0.8}
                >
                  {isUploading ? (
                    <ActivityIndicator size="small" color="#4F46E5" />
                  ) : photoUrl ? (
                    <Image source={{ uri: photoUrl }} style={styles.studentPhoto} />
                  ) : (
                    <View style={styles.studentPhotoPlaceholder}>
                      <Text style={styles.studentInitials}>{student.fullName.slice(0, 2).toUpperCase()}</Text>
                    </View>
                  )}
                  {Platform.OS === 'web' && (
                    <View style={styles.cameraBadge}>
                      <Ionicons name="camera" size={12} color="#fff" />
                    </View>
                  )}
                </TouchableOpacity>

                {/* Bilgiler */}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={styles.studentName}>{student.fullName}</Text>
                    <View style={styles.studentClassTag}>
                      <Text style={styles.studentClassTagText}>{student.grade}-{student.section}</Text>
                    </View>
                  </View>

                  <Text style={styles.studentNoText}>Okul No: {student.studentNumber}</Text>

                  {student.parentName && (
                    <Text style={styles.parentText}>
                      👨‍👩‍👧 Veli: {student.parentName} {student.parentPhone ? `(${student.parentPhone})` : ''}
                    </Text>
                  )}
                  {student.studentPhone && (
                    <Text style={[styles.parentText, { color: '#0369A1', marginTop: 2 }]}>
                      📱 Öğr Tel: {student.studentPhone}
                    </Text>
                  )}

                  {/* Giriş Bilgileri Önizleme */}
                  <View style={styles.cardCredPreviewBox}>
                    <View style={styles.cardCredItem}>
                      <Ionicons name="school" size={11} color="#059669" />
                      <Text style={styles.cardCredLabel}>Öğr:</Text>
                      <Text style={[styles.cardCredValue, { color: '#059669' }]}>ooo_{student.studentNumber}</Text>
                    </View>
                    <View style={styles.cardCredDivider} />
                    <View style={styles.cardCredItem}>
                      <Ionicons name="people" size={11} color="#2563EB" />
                      <Text style={styles.cardCredLabel}>Veli:</Text>
                      <Text style={[styles.cardCredValue, { color: '#2563EB' }]}>vvv_{student.studentNumber}</Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Aksiyon Butonları */}
              <View style={styles.studentActionsRow}>
                <TouchableOpacity
                  style={[styles.cardActionBtn, { borderColor: '#10B981', backgroundColor: '#ECFDF5' }]}
                  onPress={() => handleOpenStudentDetail(student)}
                >
                  <Ionicons name="person-circle" size={13} color="#059669" />
                  <Text style={[styles.cardActionBtnText, { color: '#059669', fontWeight: '700' }]}>Detay & Notlar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.cardActionBtn, { borderColor: '#818CF8', backgroundColor: '#EEF2FF' }]}
                  onPress={() => handleOpenCredentialsModal(student)}
                >
                  <Ionicons name="key" size={13} color="#4F46E5" />
                  <Text style={[styles.cardActionBtnText, { color: '#4F46E5', fontWeight: '700' }]}>Giriş & Şifre</Text>
                </TouchableOpacity>

                {ctx?.canImpersonate && (
                  <>
                    <TouchableOpacity
                      style={[styles.cardActionBtn, { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}
                      onPress={() => ctx?.handleImpersonateUser?.('STUDENT', String(student.id), student.fullName)}
                    >
                      <Ionicons name="log-in-outline" size={13} color="#059669" />
                      <Text style={[styles.cardActionBtnText, { color: '#047857', fontWeight: '700' }]}>Öğrenci Olarak Giriş</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.cardActionBtn, { borderColor: '#BFDBFE', backgroundColor: '#EFF6FF' }]}
                      onPress={() => ctx?.handleImpersonateUser?.('PARENT', String(student.id), student.fullName)}
                    >
                      <Ionicons name="people-outline" size={13} color="#2563EB" />
                      <Text style={[styles.cardActionBtnText, { color: '#1D4ED8', fontWeight: '700' }]}>Veli Olarak Giriş</Text>
                    </TouchableOpacity>
                  </>
                )}

                {student.parentPhone && (
                  <TouchableOpacity
                    style={[styles.cardActionBtn, { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' }]}
                    onPress={() => handleShareViaWhatsApp(student)}
                  >
                    <Ionicons name="logo-whatsapp" size={13} color="#16A34A" />
                    <Text style={[styles.cardActionBtnText, { color: '#16A34A', fontWeight: '600' }]}>Veli WhatsApp</Text>
                  </TouchableOpacity>
                )}

                {canManageStudents && (
                  <>
                    <TouchableOpacity
                      style={styles.cardActionBtn}
                      onPress={() => handlePickAndUploadPhoto(student)}
                    >
                      <Ionicons name="camera-outline" size={13} color="#4F46E5" />
                      <Text style={styles.cardActionBtnText}>Fotoğraf</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.cardActionBtn}
                      onPress={() => {
                        setEditingStudent({ ...student });
                        setEditStudentModalVisible(true);
                      }}
                    >
                      <Ionicons name="pencil" size={13} color="#4F46E5" />
                      <Text style={styles.cardActionBtnText}>Düzenle</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.cardActionBtn, { borderColor: '#FED7AA', backgroundColor: '#FFF7ED' }]}
                      onPress={() =>
                        confirmAndClearInboxes(
                          false,
                          [String(student.id)],
                          `'${student.fullName} (${student.studentNumber})' adlı öğrencinin`
                        )
                      }
                    >
                      <Ionicons name="mail-open-outline" size={13} color="#C2410C" />
                      <Text style={[styles.cardActionBtnText, { color: '#C2410C', fontWeight: '700' }]}>
                        Mesaj Kutusunu Temizle
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.cardActionBtn, { borderColor: '#FECACA', backgroundColor: '#FEE2E2' }]}
                      onPress={() => handleDeleteStudent(student.id, student.fullName)}
                    >
                      <Ionicons name="trash-outline" size={13} color="#DC2626" />
                      <Text style={[styles.cardActionBtnText, { color: '#DC2626' }]}>Sil</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          );
        })
      )}
      {filteredStudents.length > studentVisibleCount && (
        <TouchableOpacity
          style={{ alignItems: 'center', paddingVertical: 14, marginVertical: 8, borderRadius: 12, backgroundColor: '#EEF2FF', borderWidth: 1, borderColor: '#C7D2FE' }}
          onPress={() => setStudentVisibleCount((c: any) => c + 40)}
        >
          <Text style={{ color: '#4F46E5', fontWeight: '800', fontSize: 13 }}>
            Daha fazla göster ({filteredStudents.length - studentVisibleCount} öğrenci daha)
          </Text>
        </TouchableOpacity>
      )}

      {/* 📊 Özelleştirilebilir Öğrenci Excel Export Modalı */}
      <StudentExportModal
        visible={exportModalVisible}
        onClose={() => setExportModalVisible(false)}
        school={selectedSchool}
        students={students}
        classes={classes}
        schedules={allSchoolSchedules}
        teachers={sortedTeachers}
      />
    </View>
  );
}
