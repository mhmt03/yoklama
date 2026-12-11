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
import { SchoolAdminCtx, styles } from '../schoolAdminStyles';
import { apiRequest } from '../../../services/apiClient';

export function LessonsTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const {
    filteredLessons,
    lessons,
    handleDeleteAllLessons,
    handleDownloadYearlyPlanTemplate,
    setAddLessonModalVisible,
    uniqueLessonsCount,
    lessonSearchQuery,
    setLessonSearchQuery,
    lessonGradeFilter,
    setLessonGradeFilter,
    schoolYearlyPlans,
    handleOpenViewYearlyPlan,
    handlePickYearlyPlanFile,
    handleOpenEditLesson,
    handleDeleteLesson,
    selectedSchool,
    loadSchoolData,
    loadAllSchedules,
  } = ctx;

  // Ders Birleştirme Modal State
  const [mergeModalVisible, setMergeModalVisible] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [targetMergeId, setTargetMergeId] = useState<string>('');
  const [mergeTargetName, setMergeTargetName] = useState('');
  const [mergeTargetCode, setMergeTargetCode] = useState('');
  const [mergingLessons, setMergingLessons] = useState(false);

  const openMergeModal = () => {
    setMergeSearch('');
    setSelectedMergeIds([]);
    setTargetMergeId('');
    setMergeTargetName('');
    setMergeTargetCode('');
    setMergeModalVisible(true);
  };

  const toggleMergeSelect = (lesson: any) => {
    const id = String(lesson.id);
    if (selectedMergeIds.includes(id)) {
      const next = selectedMergeIds.filter((x) => x !== id);
      setSelectedMergeIds(next);
      if (targetMergeId === id) {
        const nextTargetId = next[0] || '';
        setTargetMergeId(nextTargetId);
        const nextObj = lessons.find((l: any) => String(l.id) === nextTargetId);
        setMergeTargetName(nextObj?.name || '');
        setMergeTargetCode(nextObj?.shortCode || '');
      }
    } else {
      const next = [...selectedMergeIds, id];
      setSelectedMergeIds(next);
      if (!targetMergeId) {
        setTargetMergeId(id);
        setMergeTargetName(lesson.name || '');
        setMergeTargetCode(lesson.shortCode || '');
      }
    }
  };

  const selectTargetMerge = (lesson: any) => {
    const id = String(lesson.id);
    setTargetMergeId(id);
    setMergeTargetName(lesson.name || '');
    setMergeTargetCode(lesson.shortCode || '');
  };

  const handleConfirmMergeLessons = async () => {
    if (!selectedSchool?.id) return;
    if (selectedMergeIds.length < 2 || !targetMergeId) {
      Alert.alert('Uyarı', 'Birleştirmek için en az 2 ders seçin ve ana (hedef) dersi belirleyin.');
      return;
    }
    const sourceLessonIds = selectedMergeIds.filter((id) => id !== targetMergeId);
    if (sourceLessonIds.length === 0) {
      Alert.alert('Uyarı', 'En az 1 kaynak ders seçilmelidir.');
      return;
    }

    setMergingLessons(true);
    try {
      const res = await apiRequest<any>(`schools/${selectedSchool.id}/lessons/merge`, 'POST', {
        targetLessonId: targetMergeId,
        sourceLessonIds,
        targetName: mergeTargetName.trim() || undefined,
        targetShortCode: mergeTargetCode.trim() || undefined,
      });

      if (res.success && res.data) {
        const d = res.data;
        setMergeModalVisible(false);
        Alert.alert(
          'Dersler Birleştirildi ✅',
          `${d.message}\n\n• Güncellenen Program Slotu: ${d.updatedSchedules ?? 0}\n• Güncellenen Öğretmen Ataması: ${d.updatedTeachers ?? 0}\n• Güncellenen Yıllık Plan: ${d.updatedPlans ?? 0}`
        );
        if (loadSchoolData) await loadSchoolData(selectedSchool.id);
        if (loadAllSchedules) await loadAllSchedules();
      } else {
        Alert.alert('Hata', res.error || 'Ders birleştirme başarısız oldu.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Sunucuya ulaşılamadı.');
    } finally {
      setMergingLessons(false);
    }
  };

  return (
    <View>
                <View style={{ marginBottom: 12 }}>
                  <View style={[styles.sectionHeader, { flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 4 }]}>
                    <Text style={styles.sectionTitle}>
                      Okul Müfredat Dersleri ({filteredLessons.length}/{lessons.length})
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      {lessons.length > 0 && (
                        <TouchableOpacity
                          style={styles.dangerHeaderBtn}
                          onPress={handleDeleteAllLessons}
                        >
                          <Ionicons name="trash-outline" size={13} color="#DC2626" />
                          <Text style={styles.dangerHeaderBtnText}>Tümünü Sil</Text>
                        </TouchableOpacity>
                      )}
                      {lessons.length > 1 && (
                        <TouchableOpacity
                          style={[styles.primaryAddBtn, { backgroundColor: '#7C3AED' }]}
                          onPress={openMergeModal}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="git-merge-outline" size={14} color="#fff" />
                          <Text style={styles.primaryAddBtnText}>Dersleri Birleştir</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[styles.primaryAddBtn, { backgroundColor: '#0284C7' }]}
                        onPress={() => handleDownloadYearlyPlanTemplate()}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="download-outline" size={14} color="#fff" />
                        <Text style={styles.primaryAddBtnText}>Plan Şablonu</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.primaryAddBtn}
                        onPress={() => setAddLessonModalVisible(true)}
                      >
                        <Ionicons name="book" size={15} color="#fff" />
                        <Text style={styles.primaryAddBtnText}>+ Ders Ekle</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={{ fontSize: 11.5, color: '#475569', marginTop: 3 }}>
                    Okulunuzda <Text style={{ fontWeight: '800', color: '#1E293B' }}>{uniqueLessonsCount} farklı ders</Text> bulunmaktadır (kademelere göre ayrılmış toplam {lessons.length} müfredat kaydı).
                  </Text>
                </View>

                {/* Arama & Kademe Filtreleri */}
                <View style={{ backgroundColor: '#F8FAFC', borderRadius: 12, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: '#E2E8F0' }}>
                  {/* Arama Inputu */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: '#CBD5E1', marginBottom: 8 }}>
                    <Ionicons name="search" size={16} color="#94A3B8" />
                    <TextInput
                      style={{ flex: 1, marginLeft: 8, fontSize: 13, color: '#1E293B', padding: 0 }}
                      placeholder="Ders adı, kısa kod veya kademe ara (örn: Seçmeli Fizik, S.FZK, 11)..."
                      placeholderTextColor="#94A3B8"
                      value={lessonSearchQuery}
                      onChangeText={setLessonSearchQuery}
                    />
                    {lessonSearchQuery.length > 0 && (
                      <TouchableOpacity onPress={() => setLessonSearchQuery('')}>
                        <Ionicons name="close-circle" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Kademe Filtre Butonları */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    <TouchableOpacity
                      style={[
                        { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF' },
                        lessonGradeFilter === 'all' && { backgroundColor: '#4F46E5', borderColor: '#4F46E5' }
                      ]}
                      onPress={() => setLessonGradeFilter('all')}
                    >
                      <Text style={[{ fontSize: 12, fontWeight: '700', color: '#475569' }, lessonGradeFilter === 'all' && { color: '#FFFFFF' }]}>
                        Tüm Kademeler ({lessons.length} Kademe / {uniqueLessonsCount} Ders)
                      </Text>
                    </TouchableOpacity>

                    {['9', '10', '11', '12'].map((g: any) => {
                      const count = lessons.filter((l: any) => String(l.grade || '').trim() === g || String(l.grade || '').trim().startsWith(g)).length;
                      const isActive = lessonGradeFilter === g;
                      return (
                        <TouchableOpacity
                          key={g}
                          style={[
                            { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF' },
                            isActive && { backgroundColor: '#0284C7', borderColor: '#0284C7' }
                          ]}
                          onPress={() => setLessonGradeFilter(g as any)}
                        >
                          <Text style={[{ fontSize: 12, fontWeight: '700', color: '#475569' }, isActive && { color: '#FFFFFF' }]}>
                            {g}. Sınıf ({count})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}

                    <TouchableOpacity
                      style={[
                        { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF' },
                        lessonGradeFilter === 'common' && { backgroundColor: '#64748B', borderColor: '#64748B' }
                      ]}
                      onPress={() => setLessonGradeFilter('common')}
                    >
                      <Text style={[{ fontSize: 12, fontWeight: '700', color: '#475569' }, lessonGradeFilter === 'common' && { color: '#FFFFFF' }]}>
                        Ortak / Genel ({lessons.filter((l: any) => !l.grade || l.grade === 'Tüm Kademeler' || l.grade === 'Ortak').length})
                      </Text>
                    </TouchableOpacity>
                  </ScrollView>
                </View>

                {filteredLessons.length === 0 ? (
                  <View style={styles.emptyContainer}>
                    <Ionicons name="book-outline" size={48} color={Colors.textMuted} />
                    <Text style={styles.emptyText}>
                      {lessons.length === 0 ? 'Henüz okulunuza kayıtlı ders bulunmuyor.' : 'Seçilen filtreye uygun ders bulunamadı.'}
                    </Text>
                  </View>
                ) : (
                  filteredLessons.map((lesson: any) => {
                    const lessonPlans = schoolYearlyPlans.filter((p: any) => {
                      const pName = (p.lessonName || '').trim().toLowerCase();
                      const lName = (lesson.name || '').trim().toLowerCase();
                      const nameMatch = pName === lName || pName.includes(lName) || lName.includes(pName);
                      if (!nameMatch) return false;
                      if (lesson.grade && p.grade && p.grade !== 'Tüm Kademeler') {
                        return String(p.grade).trim() === String(lesson.grade).trim();
                      }
                      return true;
                    });
                    const hasPlan = lessonPlans.length > 0;

                    // Kademe Renk Rozeti
                    const gradeNum = String(lesson.grade || '').trim();
                    const isGrade9 = gradeNum === '9';
                    const isGrade10 = gradeNum === '10';
                    const isGrade11 = gradeNum === '11';
                    const isGrade12 = gradeNum === '12';
                    const badgeBg = isGrade9 ? '#DCFCE7' : isGrade10 ? '#E0F2FE' : isGrade11 ? '#EEF2FF' : isGrade12 ? '#F5F3FF' : '#F1F5F9';
                    const badgeBorder = isGrade9 ? '#86EFAC' : isGrade10 ? '#7DD3FC' : isGrade11 ? '#C7D2FE' : isGrade12 ? '#DDD6FE' : '#CBD5E1';
                    const badgeTextColor = isGrade9 ? '#15803D' : isGrade10 ? '#0369A1' : isGrade11 ? '#4338CA' : isGrade12 ? '#6D28D9' : '#475569';

                    return (
                      <View key={lesson.id} style={styles.lessonCard}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {/* Belirgin Kademe Rozeti */}
                            <View style={{
                              backgroundColor: badgeBg,
                              borderColor: badgeBorder,
                              borderWidth: 1.5,
                              paddingHorizontal: 8,
                              paddingVertical: 2.5,
                              borderRadius: 6,
                            }}>
                              <Text style={{ fontSize: 11, fontWeight: '800', color: badgeTextColor }}>
                                {lesson.grade && lesson.grade !== 'Tüm Kademeler' ? `${lesson.grade}. Sınıf` : 'Tüm Kademeler'}
                              </Text>
                            </View>

                            <Text style={[styles.lessonName, { fontSize: 15, fontWeight: '800' }]}>{lesson.name}</Text>
                            {lesson.shortCode && (
                              <View style={styles.shortCodeTag}>
                                <Text style={styles.shortCodeText}>{lesson.shortCode}</Text>
                              </View>
                            )}
                          </View>

                          <Text style={[styles.lessonSub, { marginTop: 4 }]}>
                            Haftalık Ders Yükü: <Text style={{ fontWeight: '700', color: '#1E293B' }}>{lesson.weeklyHours || 2} Saat / Hafta</Text>
                          </Text>

                          {/* Yıllık Plan Durum Göstergesi */}
                          {hasPlan ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
                              <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#16A34A' }}>
                                Yıllık Plan Yüklü ({lessonPlans.length} Hafta)
                              </Text>
                            </View>
                          ) : (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Ionicons name="alert-circle-outline" size={14} color="#D97706" />
                              <Text style={{ fontSize: 11.5, fontWeight: '600', color: '#D97706' }}>
                                Plan Yüklenmedi ({lesson.grade ? `${lesson.grade}. Sınıf Planı Bekleniyor` : 'Genel Plan Bekleniyor'})
                              </Text>
                            </View>
                          )}
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {hasPlan ? (
                            <TouchableOpacity
                              style={[styles.cardActionBtn, { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' }]}
                              onPress={() => handleOpenViewYearlyPlan(lesson, lessonPlans)}
                            >
                              <Ionicons name="eye-outline" size={13} color="#16A34A" />
                              <Text style={[styles.cardActionBtnText, { color: '#16A34A' }]}>Planı Gör</Text>
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity
                              style={[styles.cardActionBtn, { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' }]}
                              onPress={() => handlePickYearlyPlanFile(lesson)}
                            >
                              <Ionicons name="cloud-upload-outline" size={13} color="#16A34A" />
                              <Text style={[styles.cardActionBtnText, { color: '#16A34A' }]}>Plan Yükle</Text>
                            </TouchableOpacity>
                          )}

                          <TouchableOpacity
                            style={[styles.cardActionBtn, { borderColor: '#C7D2FE', backgroundColor: '#EEF2FF' }]}
                            onPress={() => handleOpenEditLesson(lesson)}
                          >
                            <Ionicons name="pencil-outline" size={13} color="#4F46E5" />
                            <Text style={[styles.cardActionBtnText, { color: '#4F46E5' }]}>Düzenle</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.deleteMiniBtn}
                            onPress={() => handleDeleteLesson(lesson.id, `${lesson.name} (${lesson.grade || 'Tüm Kademeler'})`)}
                          >
                            <Ionicons name="trash-outline" size={15} color="#DC2626" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )}

      {/* 🔗 DERSLERİ BİRLEŞTİRME MODALI */}
      <Modal visible={mergeModalVisible} transparent animationType="slide" onRequestClose={() => setMergeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, maxHeight: '90%', maxWidth: 620, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>🔗 Bölünmüş Dersleri Birleştir</Text>
                <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                  Birleştirmek istediğiniz 2 veya daha fazla dersi seçin, ardından ana dersi belirleyin.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setMergeModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={{ backgroundColor: '#EEF2FF', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#C7D2FE' }}>
              <Text style={{ fontSize: 11.5, color: '#3730A3', fontWeight: '600' }}>
                ℹ️ Birleştirme yapıldığında seçilen diğer dersler silinir; öğretmen ders programları, sınıf ders programları, öğretmen ders atamaları, yıllık planlar ve sınav/ödev kayıtları otomatik olarak ana derse aktarılır.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 10, marginBottom: 10 }}>
              <Ionicons name="search" size={16} color="#94A3B8" />
              <TextInput
                style={{ flex: 1, paddingVertical: 8, paddingHorizontal: 8, fontSize: 13, color: '#0F172A' }}
                placeholder="Ders adı, kısa kod veya sınıf düzeyi ara..."
                placeholderTextColor="#94A3B8"
                value={mergeSearch}
                onChangeText={setMergeSearch}
              />
              {mergeSearch.length > 0 && (
                <TouchableOpacity onPress={() => setMergeSearch('')}>
                  <Ionicons name="close-circle" size={16} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={{ maxHeight: 260, marginBottom: 12 }} showsVerticalScrollIndicator>
              {(() => {
                const q = mergeSearch.trim().toLocaleLowerCase('tr');
                const list = lessons.filter((l: any) => {
                  if (!q) return true;
                  return (
                    String(l.name || '').toLocaleLowerCase('tr').includes(q) ||
                    String(l.shortCode || '').toLocaleLowerCase('tr').includes(q) ||
                    String(l.grade || '').toLocaleLowerCase('tr').includes(q)
                  );
                });
                if (list.length === 0) {
                  return (
                    <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', paddingVertical: 20 }}>
                      Eşleşen ders bulunamadı.
                    </Text>
                  );
                }
                return list.map((l: any) => {
                  const id = String(l.id);
                  const isChecked = selectedMergeIds.includes(id);
                  const isTarget = targetMergeId === id;
                  return (
                    <View
                      key={id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: 10,
                        marginBottom: 6,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        borderColor: isTarget ? '#7C3AED' : isChecked ? '#4F46E5' : '#E2E8F0',
                        backgroundColor: isTarget ? '#F5F3FF' : isChecked ? '#EEF2FF' : '#FFFFFF',
                        gap: 8,
                      }}
                    >
                      <TouchableOpacity
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                        onPress={() => toggleMergeSelect(l)}
                      >
                        <Ionicons
                          name={isChecked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={isChecked ? '#4F46E5' : '#94A3B8'}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                            {l.name}
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748B', marginTop: 1 }}>
                            {l.grade ? `${l.grade}. Sınıf` : 'Tüm Kademeler'} • Kod: {l.shortCode || '-'} • {l.weeklyHours || 2} Saat
                          </Text>
                        </View>
                      </TouchableOpacity>

                      {isChecked && (
                        <TouchableOpacity
                          onPress={() => selectTargetMerge(l)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 8,
                            backgroundColor: isTarget ? '#7C3AED' : '#E2E8F0',
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isTarget ? '#FFFFFF' : '#334155' }}>
                            {isTarget ? '★ Ana Ders' : 'Ana Yap'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                });
              })()}
            </ScrollView>

            {selectedMergeIds.length >= 2 && (
              <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                  Birleşecek Derslerin Yeni Adı & Kodu ({selectedMergeIds.length} ders seçili)
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={{ flex: 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, fontSize: 13, color: '#0F172A' }}
                    placeholder="Sonuç ders adı"
                    value={mergeTargetName}
                    onChangeText={setMergeTargetName}
                  />
                  <TextInput
                    style={{ flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, fontSize: 13, color: '#0F172A' }}
                    placeholder="Kısa kod"
                    value={mergeTargetCode}
                    onChangeText={setMergeTargetCode}
                  />
                </View>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => setMergeModalVisible(false)}
                style={{ flex: 1, paddingVertical: 11, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center' }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#475569' }}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmMergeLessons}
                disabled={selectedMergeIds.length < 2 || mergingLessons}
                style={{
                  flex: 2,
                  paddingVertical: 11,
                  borderRadius: 10,
                  backgroundColor: selectedMergeIds.length < 2 || mergingLessons ? '#CBD5E1' : '#7C3AED',
                  alignItems: 'center',
                }}
              >
                {mergingLessons ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#FFFFFF' }}>
                    Seçili Dersleri Birleştir ({selectedMergeIds.length})
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
              </View>
  );
}
