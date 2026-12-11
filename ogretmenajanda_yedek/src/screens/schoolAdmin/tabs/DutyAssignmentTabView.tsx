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
import {
  getTeacherCounselorClass,
  getClassCounselorTeacher,
  isRehberlikLesson,
  getAvailableDutyTeachersForHour,
  normalizeTeacherName,
  isSameTeacher,
} from '../../../utils/counselorService';
import { SchoolAdminCtx } from '../schoolAdminStyles';
import {
  fetchSchoolSubstitutions,
  saveSubstitution,
  deleteSubstitution,
  updateSubstitutionReason,
  getDutyDateForWeekday,
  getTodayDateStr,
  getSavedDutyStatsStartDate,
  fetchSubstitutionStatsRange,
} from '../../../services/dutySubstitutionService';

export function DutyAssignmentTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const {
    handlePrintDutySchedule,
    dutyAssignDay,
    setDutyAssignDay,
    absentTeachers,
    setAbsentTeachers,
    absentTeacherSearch,
    setAbsentTeacherSearch,
    sortedTeachers,
    allSchoolSchedules,
    dutiesList,
    hiddenDutyTeachersBySlot,
    setHiddenDutyTeachersBySlot,
    absentReasons,
    setAbsentReasons,
    dutySubstitutions,
    setDutySubstitutions,
    selectedSchool,
  } = ctx;

  const [manualPickerSlotKey, setManualPickerSlotKey] = useState<string | null>(null);
  const [manualPickerSearch, setManualPickerSearch] = useState<string>('');

  const targetDateStr = useMemo(() => {
    return getDutyDateForWeekday(dutyAssignDay);
  }, [dutyAssignDay]);

  // Seçilen günde/tarihte her öğretmenin kaç kez ikame/nöbetçi olarak görevlendirildiği (ekranda minik rozet için)
  const teacherAssignmentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (dutySubstitutions || []).forEach((sub: any) => {
      const subName = String(sub.substituteTeacherName || '').trim();
      if (!subName) return;
      const key = normalizeTeacherName(subName);
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [dutySubstitutions]);

  const getTeacherAssignedCount = (teacherName: string): number => {
    const key = normalizeTeacherName(teacherName);
    return teacherAssignmentCounts[key] || 0;
  };

  // Seçili istatistik tarih aralığındaki (başlangıç -> bugün) toplam nöbetçi ders doldurma sayıları
  const [periodSubCounts, setPeriodSubCounts] = useState<Record<string, number>>({});
  // Seçili Günde Atanan Nöbetçiler kartı aç/kapa (varsayılan kapalı)
  const [assignedSummaryExpanded, setAssignedSummaryExpanded] = useState<boolean>(false);

  const dutySubstitutionsSignature = useMemo(() => {
    return (dutySubstitutions || [])
      .map((s: any) => `${s.id || ''}:${s.lessonHour}:${s.className || ''}:${s.substituteTeacherName || ''}:${s.absentTeacherName || ''}`)
      .join('|');
  }, [dutySubstitutions]);

  useEffect(() => {
    let mounted = true;
    if (!selectedSchool?.id) return;
    const today = getTodayDateStr();
    getSavedDutyStatsStartDate(selectedSchool.id)
      .then((startStr) => fetchSubstitutionStatsRange(selectedSchool.id, startStr, today))
      .then((res) => {
        if (!mounted || !res) return;
        const map: Record<string, number> = {};
        (res.substituteStats || []).forEach((st) => {
          const key = normalizeTeacherName(st.teacherName);
          if (key) map[key] = st.filledLessonsCount || 0;
        });
        setPeriodSubCounts(map);
      })
      .catch(() => { });
    return () => {
      mounted = false;
    };
  }, [selectedSchool?.id, dutySubstitutionsSignature]);

  const getTeacherPeriodCount = (teacherName: string): number => {
    const key = normalizeTeacherName(teacherName);
    return periodSubCounts[key] || 0;
  };

  // Aynı ders saatinde 2 veya daha fazla farklı sınıfa atanmış nöbetçileri tespit et (Turuncu vurgu için)
  const doubleBookedTeacherHours = useMemo(() => {
    const map = new Map<string, Set<string>>();
    (dutySubstitutions || []).forEach((sub: any) => {
      const subName = String(sub.substituteTeacherName || '').trim();
      if (!subName) return;
      const hour = Number(sub.lessonHour);
      const key = `${hour}_${normalizeTeacherName(subName)}`;
      if (!map.has(key)) map.set(key, new Set<string>());
      map.get(key)!.add(String(sub.className || sub.id || '').trim().toUpperCase());
    });
    return map;
  }, [dutySubstitutions]);

  const isDoubleBookedAtHour = (lessonHour: number, teacherName?: string): boolean => {
    if (!teacherName) return false;
    const set = doubleBookedTeacherHours.get(`${Number(lessonHour)}_${normalizeTeacherName(teacherName)}`);
    return !!set && set.size >= 2;
  };

  // Seçili okul ve gün değiştikçe sunucudaki görevlendirmeleri yükle + 30 saniyede bir otomatik yenile
  useEffect(() => {
    let isMounted = true;
    const refreshSubstitutions = (isInitial: boolean) => {
      if (!selectedSchool?.id) return;
      fetchSchoolSubstitutions(selectedSchool.id, targetDateStr)
        .then((list) => {
          if (!isMounted || !list) return;
          setDutySubstitutions(list || []);
          if (isInitial && list.length > 0) {
            setAbsentReasons((prev: any) => {
              const updated = { ...prev };
              list.forEach((sub: any) => {
                if (sub.absentTeacherName && sub.absenceReason && !updated[sub.absentTeacherName]) {
                  updated[sub.absentTeacherName] = sub.absenceReason;
                }
              });
              return updated;
            });

            // Admin ekranına girildiğinde sunucuda atanmış görevler varsa ilgili gelmeyen öğretmenleri otomatik seçili getir
            setAbsentTeachers((prev: string[]) => {
              const next = [...prev];
              list.forEach((sub: any) => {
                const absName = String(sub.absentTeacherName || '').trim();
                if (!absName) return;
                const matchedTeacher = (sortedTeachers || []).find((t: any) => isSameTeacher(t.fullName, absName));
                const canonical = matchedTeacher?.fullName || absName;
                if (!next.some((existing) => isSameTeacher(existing, canonical))) {
                  next.push(canonical);
                }
              });
              return next;
            });
          }
        })
        .catch(() => { });
    };

    refreshSubstitutions(true);
    const intervalId = setInterval(() => refreshSubstitutions(false), 30000);
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [selectedSchool?.id, targetDateStr]);

  const handleToggleAssignDuty = async (
    slotItem: any,
    lHour: number,
    classNameText: string,
    dutyTeacher: { teacherName: string; dutyPlace: string }
  ) => {
    if (!selectedSchool?.id) {
      Alert.alert('Uyarı', 'Lütfen önce aktif bir okul seçiniz.');
      return;
    }

    const currentReason = (absentReasons && absentReasons[slotItem.teacherName]) || '';
    const existing = (dutySubstitutions || []).find((s: any) =>
      Number(s.lessonHour) === lHour &&
      isSameTeacher(s.absentTeacherName, slotItem.teacherName) &&
      String(s.className || '') === String(classNameText || '')
    );

    if (existing && isSameTeacher(existing.substituteTeacherName, dutyTeacher.teacherName)) {
      const ok = await deleteSubstitution(selectedSchool.id, existing.id);
      if (ok) {
        setDutySubstitutions((prev: any[]) => prev.filter((s) => s.id !== existing.id));
      }
    } else {
      const res = await saveSubstitution(selectedSchool.id, {
        date: targetDateStr,
        dayOfWeek: dutyAssignDay,
        lessonHour: lHour,
        className: classNameText,
        lessonName: slotItem.lessonName || 'Ders',
        absentTeacherName: slotItem.teacherName,
        absenceReason: currentReason,
        substituteTeacherName: dutyTeacher.teacherName,
        dutyPlace: dutyTeacher.dutyPlace || 'Genel Nöbet',
      });
      if (res.success && res.data) {
        setDutySubstitutions((prev: any[]) => {
          const filtered = prev.filter((s) =>
            !(
              Number(s.lessonHour) === lHour &&
              isSameTeacher(s.absentTeacherName, slotItem.teacherName) &&
              String(s.className || '') === String(classNameText || '')
            )
          );
          return [...filtered, res.data];
        });
      } else {
        Alert.alert('Hata', res.error || 'Nöbetçi görevlendirmesi kaydedilemedi.');
      }
    }
  };

  const handleChangeReason = (teacherName: string, reasonText: string) => {
    setAbsentReasons((prev: any) => ({
      ...prev,
      [teacherName]: reasonText,
    }));
    if (selectedSchool?.id) {
      updateSubstitutionReason(selectedSchool.id, targetDateStr, teacherName, reasonText);
    }
  };

  return (
    <View style={{ gap: 14 }}>
                {/* 1. Üst Banner & Açıklama Kartı */}
                <View style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.05,
                  shadowRadius: 6,
                  elevation: 2,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 }}>
                      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="shield-checkmark" size={24} color="#4F46E5" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>
                          Nöbetçi Atama & Telafi Dersi Dağıtımı
                        </Text>
                        <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2, lineHeight: 17 }}>
                          Bugün gelmeyen veya izinli olan öğretmenleri seçin. O günkü dersleri saat saat listelenir ve yanlarında boşta olan nöbetçi öğretmenler aday olarak gösterilir.
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      onPress={handlePrintDutySchedule}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        backgroundColor: '#4F46E5',
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 10,
                        shadowColor: '#4F46E5',
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: 0.15,
                        shadowRadius: 4,
                        elevation: 2,
                      }}
                    >
                      <Ionicons name="print-outline" size={17} color="#FFFFFF" />
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#FFFFFF' }}>
                        Çizelgeyi Yazdır / PDF
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 2. Gün Seçim Çubuğu */}
                <View style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#334155', marginBottom: 8 }}>
                    📅 İşlem Yapılacak Günü Seçin:
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {[
                      { day: 1, name: 'Pazartesi' },
                      { day: 2, name: 'Salı' },
                      { day: 3, name: 'Çarşamba' },
                      { day: 4, name: 'Perşembe' },
                      { day: 5, name: 'Cuma' },
                    ].map((d: any) => {
                      const isSelected = dutyAssignDay === d.day;
                      return (
                        <TouchableOpacity
                          key={d.day}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            paddingHorizontal: 14,
                            paddingVertical: 9,
                            borderRadius: 10,
                            backgroundColor: isSelected ? '#4F46E5' : '#F8FAFC',
                            borderWidth: 1.5,
                            borderColor: isSelected ? '#4F46E5' : '#E2E8F0',
                          }}
                          onPress={() => setDutyAssignDay(d.day)}
                        >
                          <Ionicons
                            name="calendar"
                            size={14}
                            color={isSelected ? '#FFFFFF' : '#64748B'}
                          />
                          <Text style={{
                            fontSize: 12,
                            fontWeight: '800',
                            color: isSelected ? '#FFFFFF' : '#334155',
                          }}>
                            {d.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Atanmış Nöbetçiler Özeti (Sunucudan Yüklenen Son Atamalar) */}
                {dutySubstitutions && dutySubstitutions.length > 0 && (
                  <View style={{
                    backgroundColor: '#FFFBEB',
                    borderRadius: 14,
                    padding: 14,
                    borderWidth: 1.5,
                    borderColor: '#FCD34D',
                    marginBottom: 12,
                  }}>
                    <TouchableOpacity
                      onPress={() => setAssignedSummaryExpanded((prev) => !prev)}
                      activeOpacity={0.75}
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: assignedSummaryExpanded ? 8 : 0 }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="shield-checkmark" size={17} color="#D97706" />
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#92400E' }}>
                          Seçili Günde Atanan Nöbetçiler ({dutySubstitutions.length})
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309' }}>
                          {targetDateStr}
                        </Text>
                        <Ionicons
                          name={assignedSummaryExpanded ? 'chevron-up' : 'chevron-down'}
                          size={18}
                          color="#92400E"
                        />
                      </View>
                    </TouchableOpacity>
                    {assignedSummaryExpanded && (
                    <View style={{ gap: 6 }}>
                      {dutySubstitutions.map((sub: any) => {
                        const isConflict = isDoubleBookedAtHour(Number(sub.lessonHour), sub.substituteTeacherName);
                        return (
                        <View
                          key={sub.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: isConflict ? '#FFF7ED' : '#FFFFFF',
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            borderWidth: isConflict ? 2 : 1,
                            borderColor: isConflict ? '#F97316' : '#FDE68A',
                            gap: 8,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                              <Text style={{ fontSize: 12.5, fontWeight: '800', color: isConflict ? '#9A3412' : '#78350F' }}>
                                {sub.lessonHour}. Ders • {sub.className || 'Şube'} ({sub.lessonName || 'Ders'})
                              </Text>
                              {isConflict && (
                                <View style={{ backgroundColor: '#FFEDD5', borderColor: '#F97316', borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#C2410C' }}>
                                    ⚠️ Çift Sınıf (Aynı Saat)
                                  </Text>
                                </View>
                              )}
                            </View>
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: isConflict ? '#C2410C' : '#047857', marginTop: 1 }}>
                              Nöbetçi: {sub.substituteTeacherName}{sub.dutyPlace ? ` • ${sub.dutyPlace}` : ''}
                            </Text>
                            <Text style={{ fontSize: 11, color: '#B91C1C', marginTop: 1 }}>
                              Gelmeyen: {sub.absentTeacherName}{sub.absenceReason ? ` (${sub.absenceReason})` : ''}
                            </Text>
                          </View>
                          <TouchableOpacity
                            onPress={async () => {
                              if (!selectedSchool?.id) return;
                              const ok = await deleteSubstitution(selectedSchool.id, sub.id);
                              if (ok) {
                                setDutySubstitutions((prev: any[]) => prev.filter((s) => s.id !== sub.id));
                              }
                            }}
                            style={{ padding: 6, backgroundColor: '#FEE2E2', borderRadius: 8 }}
                          >
                            <Ionicons name="trash-outline" size={15} color="#DC2626" />
                          </TouchableOpacity>
                        </View>
                        );
                      })}
                    </View>
                    )}
                  </View>
                )}

                {/* 3. Gelmeyen Öğretmenleri Seçin Kartı (Checkbox Listesi) */}
                <View style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="checkbox" size={18} color="#DC2626" />
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>
                        🚫 Bugün Gelmeyen Öğretmenleri Seçin
                      </Text>
                      {absentTeachers.length > 0 && (
                        <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: '#FCA5A5' }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#DC2626' }}>
                            {absentTeachers.length} Kişi Seçildi
                          </Text>
                        </View>
                      )}
                    </View>

                    {absentTeachers.length > 0 && (
                      <TouchableOpacity
                        onPress={() => setAbsentTeachers([])}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                      >
                        <Ionicons name="trash-outline" size={13} color="#64748B" />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>Seçimleri Temizle</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Arama Kutusu */}
                  <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#F8FAFC',
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    paddingHorizontal: 10,
                    height: 38,
                    marginBottom: 10,
                  }}>
                    <Ionicons name="search" size={16} color="#94A3B8" />
                    <TextInput
                      style={{ flex: 1, marginLeft: 8, fontSize: 12, color: '#0F172A' }}
                      placeholder="Öğretmen adı veya branş ara..."
                      placeholderTextColor="#94A3B8"
                      value={absentTeacherSearch}
                      onChangeText={setAbsentTeacherSearch}
                    />
                    {absentTeacherSearch.length > 0 && (
                      <TouchableOpacity onPress={() => setAbsentTeacherSearch('')}>
                        <Ionicons name="close-circle" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Öğretmen Checkbox Seçim Alanı */}
                  <ScrollView
                    nestedScrollEnabled
                    style={{ maxHeight: 220 }}
                    showsVerticalScrollIndicator={true}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {(() => {
                      const q = absentTeacherSearch.trim().toLowerCase();
                      const list = sortedTeachers.filter((t: any) => {
                        if (!q) return true;
                        return (t.fullName || '').toLowerCase().includes(q) || (t.branch || '').toLowerCase().includes(q);
                      });

                      if (list.length === 0) {
                        return (
                          <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', paddingVertical: 14 }}>
                            Aramaya uygun öğretmen bulunamadı.
                          </Text>
                        );
                      }

                      return (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {list.map((t: any) => {
                            const isAbsent = absentTeachers.includes(t.fullName);
                            const reasonVal = (absentReasons && absentReasons[t.fullName]) || '';
                            return (
                              <View
                                key={t.id || t.fullName}
                                style={{
                                  backgroundColor: isAbsent ? '#FEF2F2' : '#FFFFFF',
                                  borderWidth: 1.5,
                                  borderColor: isAbsent ? '#EF4444' : '#E2E8F0',
                                  borderRadius: 8,
                                  padding: 8,
                                  minWidth: 180,
                                  flex: 1,
                                  maxWidth: 260,
                                }}
                              >
                                <TouchableOpacity
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 8,
                                  }}
                                  onPress={() => {
                                    setAbsentTeachers((prev: any) =>
                                      prev.includes(t.fullName)
                                        ? prev.filter((name: any) => name !== t.fullName)
                                        : [...prev, t.fullName]
                                    );
                                  }}
                                >
                                  <Ionicons
                                    name={isAbsent ? 'checkbox' : 'square-outline'}
                                    size={18}
                                    color={isAbsent ? '#EF4444' : '#94A3B8'}
                                  />
                                  <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: isAbsent ? '#DC2626' : '#1E293B' }} numberOfLines={1}>
                                      {t.fullName}
                                    </Text>
                                    {t.branch && (
                                      <Text style={{ fontSize: 10, color: isAbsent ? '#B91C1C' : '#64748B' }} numberOfLines={1}>
                                        {t.branch}
                                      </Text>
                                    )}
                                  </View>
                                </TouchableOpacity>

                                {/* Seçildiğinde altında açılan isteğe bağlı Gelmeme Nedeni kutucuğu */}
                                {isAbsent && (
                                  <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#FECACA' }}>
                                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#991B1B', marginBottom: 2 }}>
                                      Gelmeme Nedeni (İsteğe bağlı):
                                    </Text>
                                    <TextInput
                                      style={{
                                        backgroundColor: '#FFFFFF',
                                        borderWidth: 1,
                                        borderColor: '#FCA5A5',
                                        borderRadius: 6,
                                        paddingHorizontal: 8,
                                        paddingVertical: 4,
                                        fontSize: 11,
                                        color: '#0F172A',
                                      }}
                                      placeholder="Örn: Raporlu, İzinli, Görevli..."
                                      placeholderTextColor="#94A3B8"
                                      value={reasonVal}
                                      onChangeText={(text) => handleChangeReason(t.fullName, text)}
                                    />
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      );
                    })()}
                  </ScrollView>
                </View>

                {/* 4. Ders Programı ve Eşleştirme Kartları (Gelmeyen Öğretmen Dersi ➔ Müsait Nöbetçi) */}
                <View style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="git-compare-outline" size={18} color="#4F46E5" />
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>
                        Ders Dağıtım & Nöbetçi Eşleştirme Çizelgesi
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={handlePrintDutySchedule}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        backgroundColor: '#EEF2FF',
                        borderWidth: 1.5,
                        borderColor: '#C7D2FE',
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 8,
                      }}
                    >
                      <Ionicons name="print" size={14} color="#4F46E5" />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#4338CA' }}>
                        Yazdır / PDF
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {absentTeachers.length === 0 ? (
                    <View style={{ paddingVertical: 36, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="person-remove-outline" size={44} color="#CBD5E1" />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#64748B', marginTop: 10 }}>
                        Henüz Gelmeyen Öğretmen Seçilmedi
                      </Text>
                      <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', marginTop: 4, maxWidth: 360 }}>
                        Yukarıdaki listeden bugün gelmeyen öğretmenleri işaretleyin. O günkü dersleri ve yerine girebilecek müsait nöbetçiler burada yan yana gösterilecektir.
                      </Text>
                    </View>
                  ) : (() => {
                    // Seçilen gelmeyen öğretmenlerin seçilen gündeki dersleri
                    const absentDaySchedules = (allSchoolSchedules || [])
                      .filter((s: any) => {
                        const sDay = Number(s.dayOfWeek);
                        if (sDay !== dutyAssignDay) return false;
                        return absentTeachers.some((absentName: any) => isSameTeacher(absentName, s.teacherName));
                      })
                      .sort((a: any, b: any) => Number(a.lessonHour || 0) - Number(b.lessonHour || 0));

                    if (absentDaySchedules.length === 0) {
                      const dayNames = ['', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'];
                      return (
                        <View style={{ paddingVertical: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' }}>
                          <Ionicons name="checkmark-done-circle" size={40} color="#10B981" />
                          <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E293B', marginTop: 8 }}>
                            Seçilen Öğretmenlerin Bu Gün Dersi Yok
                          </Text>
                          <Text style={{ fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4 }}>
                            Seçtiğiniz öğretmenlerin {dayNames[dutyAssignDay]} gününde boşluğu bulunmaktadır.
                          </Text>
                        </View>
                      );
                    }

                    return (
                      <View style={{ gap: 12 }}>
                        {absentDaySchedules.map((slotItem: any, sIdx: any) => {
                          const lHour = Number(slotItem.lessonHour || (sIdx + 1));
                          const slotKey = `${dutyAssignDay}_${lHour}_${normalizeTeacherName(slotItem.teacherName)}`;
                          const allAvailableDuty = getAvailableDutyTeachersForHour(
                            dutyAssignDay,
                            lHour,
                            dutiesList,
                            allSchoolSchedules,
                            absentTeachers
                          );
                          const hiddenList = hiddenDutyTeachersBySlot[slotKey] || [];
                          const visibleDutyTeachers = allAvailableDuty.filter((d: any) => !hiddenList.includes(d.teacherName));
                          const hiddenDutyTeachers = allAvailableDuty.filter((d: any) => hiddenList.includes(d.teacherName));

                          const classNameText = slotItem.className || (slotItem.grade && slotItem.section ? `${slotItem.grade}-${slotItem.section}` : slotItem.grade || slotItem.section || '—');

                          return (
                            <View
                              key={slotKey + '_' + sIdx}
                              style={{
                                backgroundColor: '#F8FAFC',
                                borderWidth: 1,
                                borderColor: '#E2E8F0',
                                borderRadius: 12,
                                padding: 12,
                              }}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'stretch', flexWrap: 'wrap', gap: 10 }}>
                                {/* SOL KART: GELMEYEN ÖĞRETMEN VE DERS */}
                                <View style={{
                                  flex: 1,
                                  minWidth: 260,
                                  backgroundColor: '#FFF1F2',
                                  borderWidth: 1.5,
                                  borderColor: '#FECDD3',
                                  borderRadius: 10,
                                  padding: 12,
                                  justifyContent: 'space-between',
                                }}>
                                  <View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                                      <View style={{ backgroundColor: '#E11D48', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                                          ⏰ {lHour}. Ders Saati
                                        </Text>
                                      </View>
                                      <View style={{ backgroundColor: '#FFE4E6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#FDA4AF' }}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#BE123C' }}>
                                          🏫 Şube: {classNameText}
                                        </Text>
                                      </View>
                                    </View>

                                    <Text style={{ fontSize: 14, fontWeight: '800', color: '#881337', marginBottom: 4 }}>
                                      📚 {slotItem.lessonName || 'Ders'}
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#9F1239' }}>
                                      ❌ Gelmeyen: {slotItem.teacherName}
                                    </Text>
                                    {((absentReasons && absentReasons[slotItem.teacherName]) || '') ? (
                                      <View style={{ backgroundColor: '#FFE4E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 4, alignSelf: 'flex-start' }}>
                                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#BE123C' }}>
                                          ⚠️ Sebep: {absentReasons[slotItem.teacherName]}
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>

                                  <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#FFE4E6', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                                      <Ionicons name="arrow-forward-circle" size={14} color="#E11D48" />
                                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#E11D48' }}>
                                        Yerine Nöbetçi Görevlendirilecek ➔
                                      </Text>
                                    </View>
                                    {(() => {
                                      const slotAssigned = (dutySubstitutions || []).find((sub: any) =>
                                        Number(sub.lessonHour) === lHour &&
                                        isSameTeacher(sub.absentTeacherName, slotItem.teacherName) &&
                                        String(sub.className || '') === String(classNameText || '')
                                      );
                                      if (!slotAssigned) return null;
                                      const isSlotConflict = isDoubleBookedAtHour(lHour, slotAssigned.substituteTeacherName);
                                      return (
                                        <View style={{
                                          backgroundColor: isSlotConflict ? '#FFEDD5' : '#DCFCE7',
                                          borderWidth: isSlotConflict ? 1.5 : 1,
                                          borderColor: isSlotConflict ? '#F97316' : '#86EFAC',
                                          paddingHorizontal: 6,
                                          paddingVertical: 2,
                                          borderRadius: 6,
                                        }}>
                                          <Text style={{ fontSize: 10, fontWeight: '800', color: isSlotConflict ? '#C2410C' : '#15803D' }}>
                                            {isSlotConflict ? '⚠️ Çift Sınıf: ' : '✓ Atandı: '}{slotAssigned.substituteTeacherName}
                                          </Text>
                                        </View>
                                      );
                                    })()}
                                  </View>
                                </View>

                                {/* SAĞ KART: MÜSAİT NÖBETÇİ ÖĞRETMENLER */}
                                <View style={{
                                  flex: 1.2,
                                  minWidth: 280,
                                  backgroundColor: '#F0FDF4',
                                  borderWidth: 1.5,
                                  borderColor: '#BBF7D0',
                                  borderRadius: 10,
                                  padding: 12,
                                }}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                      <Ionicons name="shield-checkmark" size={16} color="#16A34A" />
                                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#166534' }}>
                                        Bu Saatte Müsait Nöbetçiler ({visibleDutyTeachers.length})
                                      </Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                      {hiddenDutyTeachers.length > 0 && (
                                        <TouchableOpacity
                                          onPress={() => {
                                            setHiddenDutyTeachersBySlot((prev: any) => {
                                              const copy = { ...prev };
                                              delete copy[slotKey];
                                              return copy;
                                            });
                                          }}
                                          style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}
                                        >
                                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#15803D' }}>
                                            Gizlenenleri Aç ({hiddenDutyTeachers.length})
                                          </Text>
                                        </TouchableOpacity>
                                      )}
                                      <TouchableOpacity
                                        onPress={() => {
                                          if (manualPickerSlotKey === slotKey) {
                                            setManualPickerSlotKey(null);
                                            setManualPickerSearch('');
                                          } else {
                                            setManualPickerSlotKey(slotKey);
                                            setManualPickerSearch('');
                                          }
                                        }}
                                        style={{
                                          backgroundColor: manualPickerSlotKey === slotKey ? '#EEF2FF' : '#F1F5F9',
                                          borderWidth: 1,
                                          borderColor: manualPickerSlotKey === slotKey ? '#6366F1' : '#CBD5E1',
                                          paddingHorizontal: 7,
                                          paddingVertical: 2.5,
                                          borderRadius: 6,
                                          flexDirection: 'row',
                                          alignItems: 'center',
                                          gap: 4,
                                        }}
                                      >
                                        <Ionicons
                                          name={manualPickerSlotKey === slotKey ? 'close-circle' : 'person-add-outline'}
                                          size={12}
                                          color={manualPickerSlotKey === slotKey ? '#4F46E5' : '#475569'}
                                        />
                                        <Text
                                          style={{
                                            fontSize: 10,
                                            fontWeight: '700',
                                            color: manualPickerSlotKey === slotKey ? '#4F46E5' : '#475569',
                                          }}
                                        >
                                          {manualPickerSlotKey === slotKey ? 'Seçiciyi Kapat' : '➕ Diğer Öğretmen Seç'}
                                        </Text>
                                      </TouchableOpacity>
                                    </View>
                                  </View>

                                  {visibleDutyTeachers.length === 0 ? (
                                    <View style={{ paddingVertical: 14, alignItems: 'center', justifyContent: 'center' }}>
                                      <Ionicons name="alert-circle-outline" size={24} color="#D97706" />
                                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: 4, textAlign: 'center' }}>
                                        {allAvailableDuty.length === 0
                                          ? 'Bu ders saatinde dersi boş olan nöbetçi öğretmen bulunmuyor.'
                                          : 'Tüm nöbetçi öğretmenler gizlendi.'}
                                      </Text>
                                    </View>
                                  ) : (
                                    <ScrollView
                                      horizontal
                                      showsHorizontalScrollIndicator={false}
                                      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
                                    >
                                      {visibleDutyTeachers.map((d: any, dIdx: any) => {
                                        const isAssigned = (dutySubstitutions || []).some((sub: any) =>
                                          Number(sub.lessonHour) === lHour &&
                                          isSameTeacher(sub.absentTeacherName, slotItem.teacherName) &&
                                          String(sub.className || '') === String(classNameText || '') &&
                                          isSameTeacher(sub.substituteTeacherName, d.teacherName)
                                        );

                                        return (
                                          <View
                                            key={d.teacherName + '_' + dIdx}
                                            style={{
                                              backgroundColor: isAssigned ? '#ECFDF5' : '#FFFFFF',
                                              borderWidth: isAssigned ? 2 : 1.5,
                                              borderColor: isAssigned ? '#059669' : '#86EFAC',
                                              borderRadius: 8,
                                              padding: 8,
                                              minWidth: 155,
                                              maxWidth: 190,
                                              justifyContent: 'space-between',
                                              elevation: isAssigned ? 2 : 1,
                                              shadowColor: '#000',
                                              shadowOffset: { width: 0, height: 1 },
                                              shadowOpacity: 0.05,
                                              shadowRadius: 2,
                                            }}
                                          >
                                            {/* Üst Satır: Öğretmen Adı ve Minik Göz Simgesi */}
                                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                                                <Text style={{ fontSize: 12, fontWeight: '800', color: isAssigned ? '#065F46' : '#0F172A' }} numberOfLines={1}>
                                                  {d.teacherName}
                                                </Text>
                                                {(() => {
                                                  const count = getTeacherAssignedCount(d.teacherName);
                                                  const periodCount = getTeacherPeriodCount(d.teacherName);
                                                  return (
                                                    <>
                                                      {count > 0 && (
                                                        <View
                                                          style={{
                                                            backgroundColor: isAssigned ? '#059669' : '#4F46E5',
                                                            paddingHorizontal: 5,
                                                            paddingVertical: 1,
                                                            borderRadius: 10,
                                                            minWidth: 16,
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                          }}
                                                          accessibilityLabel={`Bugün ${count} defa görevlendirildi`}
                                                        >
                                                          <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' }}>
                                                            {count}
                                                          </Text>
                                                        </View>
                                                      )}
                                                      {periodCount > 0 && (
                                                        <View
                                                          style={{
                                                            backgroundColor: '#EDE9FE',
                                                            borderWidth: 1,
                                                            borderColor: '#C4B5FD',
                                                            paddingHorizontal: 5,
                                                            paddingVertical: 1,
                                                            borderRadius: 8,
                                                          }}
                                                          accessibilityLabel={`Seçili aralıkta toplam ${periodCount} ders doldurdu`}
                                                        >
                                                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#6D28D9' }}>
                                                            Σ {periodCount}
                                                          </Text>
                                                        </View>
                                                      )}
                                                    </>
                                                  );
                                                })()}
                                              </View>
                                              {/* 👁️ Minik Göz Simgesi (Tıklayınca Gizle / Sağa At) */}
                                              <TouchableOpacity
                                                onPress={() => {
                                                  setHiddenDutyTeachersBySlot((prev: any) => {
                                                    const curr = prev[slotKey] || [];
                                                    return { ...prev, [slotKey]: [...curr, d.teacherName] };
                                                  });
                                                }}
                                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                                style={{
                                                  backgroundColor: '#EEF2FF',
                                                  padding: 3,
                                                  borderRadius: 6,
                                                  borderWidth: 1,
                                                  borderColor: '#C7D2FE',
                                                }}
                                                accessibilityLabel="Kartı gizle / en sağa at"
                                              >
                                                <Ionicons name="eye-off-outline" size={13} color="#4F46E5" />
                                              </TouchableOpacity>
                                            </View>

                                            <View style={{ marginTop: 6 }}>
                                              <View style={{ backgroundColor: isAssigned ? '#D1FAE5' : '#DCFCE7', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start' }}>
                                                <Text style={{ fontSize: 10, fontWeight: '700', color: '#166534' }} numberOfLines={1}>
                                                  📍 {d.dutyPlace}
                                                </Text>
                                              </View>
                                            </View>

                                            {/* Görevlendir Butonu */}
                                            <TouchableOpacity
                                              onPress={() => handleToggleAssignDuty(slotItem, lHour, classNameText, d)}
                                              style={{
                                                marginTop: 8,
                                                paddingVertical: 5,
                                                paddingHorizontal: 8,
                                                borderRadius: 6,
                                                backgroundColor: isAssigned ? '#059669' : '#4F46E5',
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: 4,
                                              }}
                                            >
                                              <Ionicons
                                                name={isAssigned ? 'checkmark-circle' : 'person-add-outline'}
                                                size={13}
                                                color="#FFFFFF"
                                              />
                                              <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>
                                                {isAssigned ? 'Görevlendirildi (Kaldır)' : 'Bu Dersi Ata'}
                                              </Text>
                                            </TouchableOpacity>
                                          </View>
                                        );
                                      })}
                                    </ScrollView>
                                  )}

                                  {/* Mini Liste Açıcı: Dersi Boş Olmayan Nöbetçi veya Nöbetçi Olmayan Öğretmen Seçimi */}
                                  {manualPickerSlotKey === slotKey && (
                                    <View
                                      style={{
                                        marginTop: 10,
                                        padding: 10,
                                        backgroundColor: '#FFFFFF',
                                        borderWidth: 1.5,
                                        borderColor: '#818CF8',
                                        borderRadius: 8,
                                        gap: 6,
                                      }}
                                    >
                                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#3730A3' }}>
                                          ➕ Dersi Boş Olmayan Nöbetçi ya da Nöbetçi Olmayan Öğretmen Seçimi
                                        </Text>
                                        <TouchableOpacity onPress={() => setManualPickerSlotKey(null)}>
                                          <Ionicons name="close" size={16} color="#64748B" />
                                        </TouchableOpacity>
                                      </View>

                                      <TextInput
                                        style={{
                                          backgroundColor: '#F8FAFC',
                                          borderWidth: 1,
                                          borderColor: '#C7D2FE',
                                          borderRadius: 6,
                                          paddingHorizontal: 8,
                                          paddingVertical: 4,
                                          fontSize: 11.5,
                                          color: '#0F172A',
                                        }}
                                        placeholder="Öğretmen adı veya branş filtrele..."
                                        placeholderTextColor="#94A3B8"
                                        value={manualPickerSearch}
                                        onChangeText={setManualPickerSearch}
                                      />

                                      {(() => {
                                        const q = manualPickerSearch.trim().toLowerCase();
                                        const filtered = (sortedTeachers || []).filter((t: any) => {
                                          const tName = String(t.fullName || t.name || '').trim();
                                          if (!tName) return false;
                                          if (isSameTeacher(tName, slotItem.teacherName)) return false;
                                          if (!q) return true;
                                          const tBranch = String(t.branch || '').toLowerCase();
                                          return tName.toLowerCase().includes(q) || tBranch.includes(q);
                                        });

                                        // En üstte önce bugün nöbetçi olanlar (alfabetik), sonra nöbetçi olmayanlar (alfabetik)
                                        const candidates = [...filtered].sort((a: any, b: any) => {
                                          const aName = String(a.fullName || a.name || '').trim();
                                          const bName = String(b.fullName || b.name || '').trim();
                                          const aDuty = (dutiesList || []).some(
                                            (d: any) => (Number(d.dayOfWeek) || 1) === dutyAssignDay && isSameTeacher(d.teacherName, aName)
                                          );
                                          const bDuty = (dutiesList || []).some(
                                            (d: any) => (Number(d.dayOfWeek) || 1) === dutyAssignDay && isSameTeacher(d.teacherName, bName)
                                          );
                                          if (aDuty && !bDuty) return -1;
                                          if (!aDuty && bDuty) return 1;
                                          return aName.localeCompare(bName, 'tr');
                                        });

                                        if (candidates.length === 0) {
                                          return (
                                            <Text style={{ fontSize: 11, color: '#94A3B8', fontStyle: 'italic', paddingVertical: 4 }}>
                                              "{manualPickerSearch}" ile eşleşen öğretmen bulunamadı.
                                            </Text>
                                          );
                                        }

                                        return (
                                          <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled={true}>
                                            {candidates.map((t: any, cIdx: number) => {
                                              const tName = String(t.fullName || t.name || '').trim();
                                              const isAssigned = (dutySubstitutions || []).some(
                                                (sub: any) =>
                                                  Number(sub.lessonHour) === lHour &&
                                                  isSameTeacher(sub.absentTeacherName, slotItem.teacherName) &&
                                                  String(sub.className || '') === String(classNameText || '') &&
                                                  isSameTeacher(sub.substituteTeacherName, tName)
                                              );

                                              const dayDuty = (dutiesList || []).find((d: any) => {
                                                const dNum = Number(d.dayOfWeek) || 1;
                                                return dNum === dutyAssignDay && isSameTeacher(d.teacherName, tName);
                                              });

                                              const busySchedule = (allSchoolSchedules || []).find(
                                                (s: any) =>
                                                  Number(s.dayOfWeek) === dutyAssignDay &&
                                                  Number(s.lessonHour) === lHour &&
                                                  isSameTeacher(s.teacherName, tName)
                                              );

                                              let statusBadge = {
                                                text: '👤 Nöbetçi Değil • Boş',
                                                bg: '#F1F5F9',
                                                color: '#475569',
                                                border: '#CBD5E1',
                                              };
                                              if (isAssigned) {
                                                statusBadge = {
                                                  text: `✓ Bu Saate Atandı${dayDuty?.dutyPlace ? ` (${dayDuty.dutyPlace})` : ''}`,
                                                  bg: '#DCFCE7',
                                                  color: '#15803D',
                                                  border: '#86EFAC',
                                                };
                                              } else if (dayDuty && busySchedule) {
                                                statusBadge = {
                                                  text: `🛡️ Nöbet Yeri: ${dayDuty.dutyPlace || 'Genel'} | ⚠️ Derste (${busySchedule.className || 'Dolu'})`,
                                                  bg: '#FEF3C7',
                                                  color: '#B45309',
                                                  border: '#FDE68A',
                                                };
                                              } else if (dayDuty) {
                                                statusBadge = {
                                                  text: `🛡️ Nöbet Yeri: ${dayDuty.dutyPlace || 'Genel'} | ✓ Dersi Boş (Müsait)`,
                                                  bg: '#DCFCE7',
                                                  color: '#15803D',
                                                  border: '#86EFAC',
                                                };
                                              } else if (busySchedule) {
                                                statusBadge = {
                                                  text: `⚠️ Derste (${busySchedule.className || 'Dolu'}) • Nöbetçi Değil`,
                                                  bg: '#FFE4E6',
                                                  color: '#BE123C',
                                                  border: '#FDA4AF',
                                                };
                                              }

                                              return (
                                                <View
                                                  key={tName + '_' + cIdx}
                                                  style={{
                                                    paddingVertical: 5,
                                                    paddingHorizontal: 8,
                                                    borderBottomWidth: 1,
                                                    borderBottomColor: '#F1F5F9',
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 6,
                                                  }}
                                                >
                                                  <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#0F172A' }}>
                                                        {tName} {t.branch ? `(${t.branch})` : ''}
                                                      </Text>
                                                      {(() => {
                                                        const count = getTeacherAssignedCount(tName);
                                                        const periodCount = getTeacherPeriodCount(tName);
                                                        return (
                                                          <>
                                                            {count > 0 && (
                                                              <View
                                                                style={{
                                                                  backgroundColor: isAssigned ? '#059669' : '#4F46E5',
                                                                  paddingHorizontal: 5,
                                                                  paddingVertical: 1,
                                                                  borderRadius: 10,
                                                                  minWidth: 16,
                                                                  alignItems: 'center',
                                                                  justifyContent: 'center',
                                                                }}
                                                                accessibilityLabel={`Bugün ${count} defa görevlendirildi`}
                                                              >
                                                                <Text style={{ fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' }}>
                                                                  {count}
                                                                </Text>
                                                              </View>
                                                            )}
                                                            {periodCount > 0 && (
                                                              <View
                                                                style={{
                                                                  backgroundColor: '#EDE9FE',
                                                                  borderWidth: 1,
                                                                  borderColor: '#C4B5FD',
                                                                  paddingHorizontal: 5,
                                                                  paddingVertical: 1,
                                                                  borderRadius: 8,
                                                                }}
                                                                accessibilityLabel={`Seçili aralıkta toplam ${periodCount} ders doldurdu`}
                                                              >
                                                                <Text style={{ fontSize: 9, fontWeight: '800', color: '#6D28D9' }}>
                                                                  Σ {periodCount}
                                                                </Text>
                                                              </View>
                                                            )}
                                                          </>
                                                        );
                                                      })()}
                                                      {dayDuty ? (
                                                        <View style={{ backgroundColor: '#DCFCE7', borderColor: '#86EFAC', borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                                                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#15803D' }}>
                                                            🛡️ Nöbet: {dayDuty.dutyPlace || 'Tanımlı'}
                                                          </Text>
                                                        </View>
                                                      ) : null}
                                                    </View>
                                                    <View
                                                      style={{
                                                        backgroundColor: statusBadge.bg,
                                                        borderColor: statusBadge.border,
                                                        borderWidth: 1,
                                                        paddingHorizontal: 5,
                                                        paddingVertical: 1.5,
                                                        borderRadius: 4,
                                                        alignSelf: 'flex-start',
                                                        marginTop: 3,
                                                      }}
                                                    >
                                                      <Text style={{ fontSize: 9.5, fontWeight: '700', color: statusBadge.color }}>
                                                        {statusBadge.text}
                                                      </Text>
                                                    </View>
                                                  </View>

                                                  <TouchableOpacity
                                                    onPress={() =>
                                                      handleToggleAssignDuty(slotItem, lHour, classNameText, {
                                                        teacherName: tName,
                                                        dutyPlace: dayDuty?.dutyPlace || 'Özel Görevlendirme',
                                                      })
                                                    }
                                                    style={{
                                                      backgroundColor: isAssigned ? '#DC2626' : '#4F46E5',
                                                      paddingHorizontal: 8,
                                                      paddingVertical: 4,
                                                      borderRadius: 6,
                                                    }}
                                                  >
                                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>
                                                      {isAssigned ? 'Kaldır' : 'Bu Saate Ata'}
                                                    </Text>
                                                  </TouchableOpacity>
                                                </View>
                                              );
                                            })}
                                          </ScrollView>
                                        );
                                      })()}
                                    </View>
                                  )}
                                </View>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })()}
                </View>
              </View>
  );
}
