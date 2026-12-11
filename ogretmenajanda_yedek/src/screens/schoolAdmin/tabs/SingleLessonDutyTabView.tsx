import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SchoolAdminCtx } from '../schoolAdminStyles';
import {
  DutySubstitutionItem,
  fetchSchoolSubstitutions,
  saveSubstitution,
  deleteSubstitution,
  getDutyDateForWeekday,
  getTodayDateStr,
  getSavedDutyStatsStartDate,
  fetchSubstitutionStatsRange,
} from '../../../services/dutySubstitutionService';
import {
  getAvailableDutyTeachersForHour,
  isSameTeacher,
  normalizeTeacherName,
} from '../../../utils/counselorService';
import { generateDutyAssignmentHtml, printDutyAssignments } from '../../../utils/dutyPrintService';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

const DAYS = [
  { day: 1, name: 'Pazartesi' },
  { day: 2, name: 'Salı' },
  { day: 3, name: 'Çarşamba' },
  { day: 4, name: 'Perşembe' },
  { day: 5, name: 'Cuma' },
];

const LESSON_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function SingleLessonDutyTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const {
    dutyAssignDay,
    setDutyAssignDay,
    sortedTeachers,
    allSchoolSchedules,
    dutiesList,
    dutySubstitutions,
    setDutySubstitutions,
    selectedSchool,
  } = ctx;

  const schoolId = selectedSchool?.id ? String(selectedSchool.id) : '';

  // 1. Başlık
  const [reportTitle, setReportTitle] = useState<string>('Nöbetçi Öğretmen Görevlendirme Çizelgesi');

  // 2. Gün Seçimi
  const selectedDay = dutyAssignDay || 1;
  const targetDateStr = useMemo(() => {
    return getDutyDateForWeekday(selectedDay);
  }, [selectedDay]);
  const selectedDayObj = DAYS.find((d) => d.day === selectedDay) || DAYS[0];

  // 3. Ders Saati Seçimi
  const [selectedHour, setSelectedHour] = useState<number>(1);

  // 4. Yazdırmaya Dahil Edilecek Satırlar (Checkbox - default açık)
  const [checkedSlotKeys, setCheckedSlotKeys] = useState<Record<string, boolean>>({});

  // 5. Nöbetçi Atama / Değiştirme Modalı
  const [activeSlotToAssign, setActiveSlotToAssign] = useState<any | null>(null);
  const [otherTeacherSearch, setOtherTeacherSearch] = useState<string>('');
  const [savingTeacherName, setSavingTeacherName] = useState<string | null>(null);

  // 6. PDF Önizleme Modalı
  const [pdfHtml, setPdfHtml] = useState<string | null>(null);
  const [pdfModalVisible, setPdfModalVisible] = useState<boolean>(false);

  // Sunucudan o günün mevcut görevlendirmelerini yükle + 30 saniyede bir otomatik yenile
  useEffect(() => {
    let isMounted = true;
    const loadSubs = () => {
      if (!schoolId) return;
      fetchSchoolSubstitutions(schoolId, targetDateStr)
        .then((list) => {
          if (isMounted && list) {
            setDutySubstitutions(list);
          }
        })
        .catch(() => { });
    };
    loadSubs();
    const intervalId = setInterval(loadSubs, 30000);
    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [schoolId, targetDateStr]);

  // Seçili istatistik aralığındaki (başlangıç -> bugün) toplam nöbetçi ders doldurma sayıları
  const [periodSubCounts, setPeriodSubCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let mounted = true;
    if (!schoolId) return;
    const today = getTodayDateStr();
    getSavedDutyStatsStartDate(schoolId)
      .then((startStr) => fetchSubstitutionStatsRange(schoolId, startStr, today))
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
  }, [schoolId, dutySubstitutions?.length]);

  const getTeacherPeriodCount = (name: string): number => {
    return periodSubCounts[normalizeTeacherName(name)] || 0;
  };

  // Aynı ders saatinde 2 veya daha fazla farklı sınıfa atanmış nöbetçileri tespit et (Turuncu vurgu için)
  const doubleBookedAtSelectedHour = useMemo(() => {
    const map = new Map<string, Set<string>>();
    (dutySubstitutions || []).forEach((sub: any) => {
      if (Number(sub.lessonHour) !== selectedHour) return;
      if (Number(sub.dayOfWeek) !== selectedDay && sub.date !== targetDateStr) return;
      const subName = String(sub.substituteTeacherName || '').trim();
      if (!subName) return;
      const key = normalizeTeacherName(subName);
      if (!map.has(key)) map.set(key, new Set<string>());
      map.get(key)!.add(String(sub.className || sub.id || '').trim().toUpperCase());
    });
    return map;
  }, [dutySubstitutions, selectedHour, selectedDay, targetDateStr]);

  // Seçilen günde ve seçilen saatte okuldaki tüm ders programı slotları
  const currentHourSlots = useMemo(() => {
    const list = (allSchoolSchedules || [])
      .filter((s: any) => {
        const sDay = Number(s.dayOfWeek || s.DayOfWeek);
        const sHour = Number(s.lessonHour || s.LessonHour);
        return sDay === selectedDay && sHour === selectedHour;
      })
      .map((s: any) => {
        const cName = s.className || s.ClassName || (s.grade && s.section ? `${s.grade}-${s.section}` : s.grade || '');
        const tName = s.teacherName || s.TeacherName || '';
        const slotKey = `${selectedDay}_${selectedHour}_${cName}_${tName}`;

        // Bu ders slotuna nöbetçi veya başka bir öğretmen atanmış mı?
        const assignedSub = (dutySubstitutions || []).find(
          (sub: any) =>
            Number(sub.lessonHour) === selectedHour &&
            (Number(sub.dayOfWeek) === selectedDay || sub.date === targetDateStr) &&
            String(sub.className || '') === String(cName) &&
            isSameTeacher(sub.absentTeacherName, tName)
        );

        return {
          id: s.id || slotKey,
          slotKey,
          dayOfWeek: selectedDay,
          lessonHour: selectedHour,
          className: cName,
          lessonName: s.lessonName || s.LessonName || 'Ders',
          originalTeacher: tName,
          assignedSub: assignedSub || null,
        };
      })
      .sort((a, b) => a.className.localeCompare(b.className, 'tr'));

    return list;
  }, [allSchoolSchedules, selectedDay, selectedHour, dutySubstitutions, targetDateStr]);

  // Yeni slotlar geldiğinde checkbox'ları default AÇIK yap
  useEffect(() => {
    setCheckedSlotKeys((prev) => {
      const next = { ...prev };
      currentHourSlots.forEach((slot) => {
        if (next[slot.slotKey] === undefined) {
          next[slot.slotKey] = true; // Default açık
        }
      });
      return next;
    });
  }, [currentHourSlots]);

  const toggleSlotCheckbox = (slotKey: string) => {
    setCheckedSlotKeys((prev) => ({
      ...prev,
      [slotKey]: !prev[slotKey],
    }));
  };

  const handleSelectAllCheckboxes = () => {
    const allTrue: Record<string, boolean> = {};
    currentHourSlots.forEach((s) => (allTrue[s.slotKey] = true));
    setCheckedSlotKeys(allTrue);
  };

  const handleClearCheckboxes = () => {
    const allFalse: Record<string, boolean> = {};
    currentHourSlots.forEach((s) => (allFalse[s.slotKey] = false));
    setCheckedSlotKeys(allFalse);
  };

  // O ders saatinde nöbetçi olup dersi boş olan öğretmenler
  const availableDutyTeachers = useMemo(() => {
    return getAvailableDutyTeachersForHour(
      selectedDay,
      selectedHour,
      dutiesList || [],
      allSchoolSchedules || [],
      []
    );
  }, [selectedDay, selectedHour, dutiesList, allSchoolSchedules]);

  // Nöbetçi veya Diğer Öğretmeni Bu Dersi Okutmak Üzere Ata
  const handleAssignTeacherToSlot = async (
    slot: any,
    substituteTeacherName: string,
    dutyPlace: string = 'Nöbetçi Öğretmen'
  ) => {
    if (!schoolId) {
      Alert.alert('Uyarı', 'Aktif okul seçilmedi.');
      return;
    }

    setSavingTeacherName(substituteTeacherName);

    try {
      const res = await saveSubstitution(schoolId, {
        date: targetDateStr,
        dayOfWeek: selectedDay,
        lessonHour: selectedHour,
        className: slot.className,
        lessonName: slot.lessonName,
        absentTeacherName: slot.originalTeacher,
        absenceReason: 'Ders İkamesi / Görevlendirme',
        substituteTeacherName: substituteTeacherName,
        dutyPlace: dutyPlace,
        assignmentType: 'SINGLE_LESSON',
      });

      if (res.success && res.data) {
        setDutySubstitutions((prev: any[]) => {
          const filtered = prev.filter(
            (s) =>
              !(
                Number(s.lessonHour) === selectedHour &&
                isSameTeacher(s.absentTeacherName, slot.originalTeacher) &&
                String(s.className || '') === String(slot.className || '')
              )
          );
          return [...filtered, res.data];
        });
        setActiveSlotToAssign(null);
      } else {
        Alert.alert('Hata', res.error || 'Atama kaydedilemedi.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'İşlem başarısız oldu.');
    } finally {
      setSavingTeacherName(null);
    }
  };

  // Yapılan Atamayı Kaldır (Asıl Öğretmene Geri Döndür)
  const handleRemoveAssignment = async (subId: string) => {
    if (!schoolId) return;
    try {
      const ok = await deleteSubstitution(schoolId, subId);
      if (ok) {
        setDutySubstitutions((prev: any[]) => prev.filter((s) => s.id !== subId));
      } else {
        Alert.alert('Hata', 'Kayıt kaldırılamadı.');
      }
    } catch (e: any) {
      Alert.alert('Hata', e?.message || 'Hata oluştu.');
    }
  };

  // Yazdır / PDF Çıktısı Hazırla
  const handlePrint = () => {
    // Sadece checkbox'ı seçili olan satırlar PDF'e basılır
    const selectedSlots = currentHourSlots.filter((s) => checkedSlotKeys[s.slotKey]);

    if (selectedSlots.length === 0) {
      Alert.alert('Uyarı', 'Lütfen PDF çıktısına dahil etmek için en az bir sınıf/ders satırını işaretleyiniz.');
      return;
    }

    const printSlots = selectedSlots.map((s) => {
      const isAssigned = !!s.assignedSub;
      return {
        lessonHour: selectedHour,
        className: s.className,
        lessonName: s.lessonName,
        absentTeacherName: s.originalTeacher,
        absenceReason: isAssigned ? (s.assignedSub.absenceReason || 'Ders İkamesi') : '',
        assignedTeachers: isAssigned
          ? [
              {
                teacherName: s.assignedSub.substituteTeacherName,
                dutyPlace: s.assignedSub.dutyPlace || 'Görevlendirilen Öğretmen',
              },
            ]
          : [],
      };
    });

    const printOptions = {
      schoolName: selectedSchool?.name || 'Okul Müdürlüğü',
      dayName: `${selectedDayObj.name} - ${selectedHour}. Ders Saati`,
      dateStr: targetDateStr,
      slots: printSlots,
      directorName: reportTitle.trim() || undefined,
      teacherColTitle: 'Öğretmen',
    };

    if (Platform.OS === 'web') {
      printDutyAssignments(printOptions);
    } else {
      const html = generateDutyAssignmentHtml(printOptions);
      setPdfHtml(html);
      setPdfModalVisible(true);
    }
  };

  const handleSharePdf = async () => {
    if (!pdfHtml) return;
    try {
      const fileName = `Nobetci_Atama_${selectedDayObj.name}_${selectedHour}_Ders_${Date.now()}.html`;
      const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
      await FileSystem.writeAsStringAsync(fileUri, pdfHtml, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/html',
          dialogTitle: 'Nöbetçi & Ders Görevlendirme Çizelgesi Paylaş',
          UTI: 'public.html',
        });
      } else {
        Alert.alert('Uyarı', 'Cihazınızda paylaşım desteklenmiyor.');
      }
    } catch (e: any) {
      Alert.alert('Hata', 'Paylaşım yapılamadı: ' + e?.message);
    }
  };

  return (
    <View style={styles.container}>
      {/* 1. BAŞLIK METNİ GİRİŞİ */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Ionicons name="document-text" size={18} color="#4F46E5" />
          <Text style={styles.cardTitle}>Rapor Başlığı:</Text>
        </View>
        <TextInput
          style={styles.titleInput}
          value={reportTitle}
          onChangeText={setReportTitle}
          placeholder="Çizelge veya rapor başlığını yazınız..."
          placeholderTextColor="#94A3B8"
        />
      </View>

      {/* 2. GÜN SEÇİMİ */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>📅 Günü Seçin:</Text>
        <View style={styles.tabGrid}>
          {DAYS.map((d) => {
            const isSelected = selectedDay === d.day;
            return (
              <TouchableOpacity
                key={d.day}
                style={[styles.dayChip, isSelected && styles.dayChipActive]}
                onPress={() => setDutyAssignDay(d.day)}
              >
                <Text style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}>
                  {d.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Seçili Gündeki Atanmış Nöbetçiler Özeti */}
      {dutySubstitutions && dutySubstitutions.length > 0 && (
        <View style={[styles.card, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D', borderWidth: 1.5 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={[styles.cardTitle, { color: '#92400E', marginBottom: 0 }]}>
              🛡️ Seçili Günde Atanan Nöbetçiler ({dutySubstitutions.length})
            </Text>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#B45309' }}>
              {targetDateStr}
            </Text>
          </View>
          <View style={{ gap: 6 }}>
            {dutySubstitutions.map((sub: any) => (
              <TouchableOpacity
                key={sub.id}
                onPress={() => setSelectedHour(Number(sub.lessonHour) || 1)}
                activeOpacity={0.75}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#FFFFFF',
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderWidth: 1,
                  borderColor: Number(sub.lessonHour) === selectedHour ? '#D97706' : '#FDE68A',
                  gap: 8,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#78350F' }}>
                    {sub.lessonHour}. Ders • {sub.className || 'Şube'} ({sub.lessonName || 'Ders'})
                  </Text>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#047857', marginTop: 1 }}>
                    Nöbetçi: {sub.substituteTeacherName}{sub.dutyPlace ? ` • ${sub.dutyPlace}` : ''}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#B91C1C', marginTop: 1 }}>
                    Gelmeyen: {sub.absentTeacherName}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#B45309" />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* 3. DERS SAATİ SEÇİMİ */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>⏰ Ders Saatini Seçin (Kaçıncı Ders):</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {LESSON_HOURS.map((hour) => {
            const isSelected = selectedHour === hour;
            return (
              <TouchableOpacity
                key={hour}
                style={[styles.hourChip, isSelected && styles.hourChipActive]}
                onPress={() => setSelectedHour(hour)}
              >
                <Text style={[styles.hourChipText, isSelected && styles.hourChipTextActive]}>
                  {hour}. Ders
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* 4. SEÇİLEN SAATTEKİ TÜM ŞUBELER VE ÖĞRETMENLER LİSTESİ */}
      <View style={styles.card}>
        <View style={styles.listHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.listHeaderTitle}>
              {selectedDayObj.name} • {selectedHour}. Ders Saatinde Dersteki Sınıflar ({currentHourSlots.length})
            </Text>
            <Text style={styles.listHeaderSub}>
              İstediğiniz öğretmenin yerine nöbetçi veya boş bir öğretmen atayabilirsiniz. Başındaki kutucuklar PDF'e dahil edilecekleri belirler.
            </Text>
          </View>

          <TouchableOpacity style={styles.mainPrintBtn} onPress={handlePrint}>
            <Ionicons name="print-outline" size={17} color="#FFFFFF" />
            <Text style={styles.mainPrintBtnText}>Yazdır / PDF</Text>
          </TouchableOpacity>
        </View>

        {/* Toplu Seçim Butonları */}
        {currentHourSlots.length > 0 && (
          <View style={styles.bulkCheckRow}>
            <TouchableOpacity onPress={handleSelectAllCheckboxes}>
              <Text style={styles.bulkCheckText}>Tümünü Seç</Text>
            </TouchableOpacity>
            <Text style={{ color: '#CBD5E1' }}>•</Text>
            <TouchableOpacity onPress={handleClearCheckboxes}>
              <Text style={styles.bulkCheckText}>Seçimleri Kaldır</Text>
            </TouchableOpacity>
          </View>
        )}

        {currentHourSlots.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="calendar-outline" size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>Bu Ders Saatinde Tanımlı Ders Bulunamadı</Text>
            <Text style={styles.emptySub}>
              {selectedDayObj.name} günü {selectedHour}. saat için haftalık programda ders kaydı yoktur.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {currentHourSlots.map((slot) => {
              const isChecked = !!checkedSlotKeys[slot.slotKey];
              const isAssigned = !!slot.assignedSub;
              const isConflict = isAssigned &&
                (doubleBookedAtSelectedHour.get(normalizeTeacherName(slot.assignedSub.substituteTeacherName))?.size || 0) >= 2;

              return (
                <View
                  key={slot.slotKey}
                  style={[
                    styles.slotRowCard,
                    isAssigned && styles.slotRowCardAssigned,
                    isConflict && {
                      backgroundColor: '#FFF7ED',
                      borderColor: '#F97316',
                      borderWidth: 2,
                    },
                    !isChecked && { opacity: 0.6 },
                  ]}
                >
                  {/* CHECKBOX (Default Açık) */}
                  <TouchableOpacity
                    style={styles.checkboxTouch}
                    onPress={() => toggleSlotCheckbox(slot.slotKey)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={isChecked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={isChecked ? '#4F46E5' : '#94A3B8'}
                    />
                  </TouchableOpacity>

                  {/* Şube & Ders Adı */}
                  <View style={styles.classInfoWrap}>
                    <Text style={styles.classNameBadge}>{slot.className}</Text>
                    <Text style={styles.lessonNameText} numberOfLines={1}>
                      {slot.lessonName}
                    </Text>
                  </View>

                  {/* Asıl Öğretmen vs Görevlendirilen Öğretmen */}
                  <View style={{ flex: 1, paddingHorizontal: 6 }}>
                    <Text style={[styles.teacherMainText, isAssigned && styles.teacherStrikethrough]}>
                      Asıl: <Text style={{ fontWeight: '700' }}>{slot.originalTeacher}</Text>
                    </Text>

                    {isAssigned ? (
                      <View style={[styles.assignedIndicator, isConflict && { flexWrap: 'wrap' }]}>
                        <Ionicons name="arrow-forward" size={12} color={isConflict ? '#C2410C' : '#15803D'} />
                        <Text
                          style={[
                            styles.assignedTeacherName,
                            isConflict && { color: '#C2410C', fontWeight: '800' },
                          ]}
                          numberOfLines={1}
                        >
                          {isConflict ? '⚠️ ' : '🛡️ '}{slot.assignedSub.substituteTeacherName}
                        </Text>
                        {isConflict && (
                          <View style={{ backgroundColor: '#FFEDD5', borderColor: '#F97316', borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}>
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#C2410C' }}>Çift Sınıf</Text>
                          </View>
                        )}
                      </View>
                    ) : (
                      <Text style={styles.noSubText}>Değişiklik yapılmadı</Text>
                    )}
                  </View>

                  {/* Değiştir / Geri Al Butonları */}
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    {isAssigned ? (
                      <TouchableOpacity
                        style={styles.cancelSubBtn}
                        onPress={() => handleRemoveAssignment(slot.assignedSub.id)}
                      >
                        <Ionicons name="close-circle-outline" size={14} color="#DC2626" />
                        <Text style={styles.cancelSubBtnText}>Geri Al</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.changeTeacherBtn}
                        onPress={() => {
                          setOtherTeacherSearch('');
                          setActiveSlotToAssign(slot);
                        }}
                      >
                        <Ionicons name="swap-horizontal" size={14} color="#FFFFFF" />
                        <Text style={styles.changeTeacherBtnText}>Öğretmeni Değiştir</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* MODAL: ÖĞRETMEN SEÇİMİ & DEĞİŞTİRME */}
      <Modal
        visible={!!activeSlotToAssign}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveSlotToAssign(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Ders Öğretmenini Değiştir</Text>
                <Text style={styles.modalSub}>
                  {activeSlotToAssign?.className} — {activeSlotToAssign?.lessonName} ({activeSlotToAssign?.originalTeacher} yerine)
                </Text>
              </View>
              <TouchableOpacity onPress={() => setActiveSlotToAssign(null)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
              {/* BÖLÜM 1: O SAATTE BOŞ OLAN GÜNÜN NÖBETÇİLERİ */}
              <View style={styles.sectionHeader}>
                <Ionicons name="shield-checkmark" size={16} color="#15803D" />
                <Text style={styles.sectionHeaderText}>
                  {selectedDayObj.name} Günü Boş Olan Nöbetçiler ({availableDutyTeachers.length})
                </Text>
              </View>

              {availableDutyTeachers.length === 0 ? (
                <Text style={styles.modalEmptyHint}>
                  Bu ders saatinde nöbetçi olup dersi boş olan öğretmen bulunamadı. Aşağıdan listedeki diğer boş öğretmenlerden birini seçebilirsiniz.
                </Text>
              ) : (
                <View style={{ gap: 6, marginBottom: 14 }}>
                  {availableDutyTeachers.map((duty: any) => {
                    const isSaving = savingTeacherName === duty.teacherName;
                    return (
                      <TouchableOpacity
                        key={duty.teacherName}
                        style={styles.dutyCandidateRow}
                        disabled={isSaving}
                        onPress={() =>
                          handleAssignTeacherToSlot(activeSlotToAssign, duty.teacherName, duty.dutyPlace || 'Nöbetçi')
                        }
                      >
                        <View style={styles.dutyCandidateAvatar}>
                          <Ionicons name="shield-checkmark" size={16} color="#15803D" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.dutyCandidateName}>{duty.teacherName}</Text>
                            {getTeacherPeriodCount(duty.teacherName) > 0 && (
                              <View style={{ backgroundColor: '#EDE9FE', borderWidth: 1, borderColor: '#C4B5FD', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8 }}>
                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#6D28D9' }}>
                                  Σ {getTeacherPeriodCount(duty.teacherName)}
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.dutyCandidatePlace}>📍 Nöbet Yeri: {duty.dutyPlace} • (Dersi Boş)</Text>
                        </View>
                        {isSaving ? (
                          <ActivityIndicator size="small" color="#15803D" />
                        ) : (
                          <View style={styles.assignCandidateBtn}>
                            <Text style={styles.assignCandidateBtnText}>Ata</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* BÖLÜM 2: LİSTEDEN SEÇİLECEK DİĞER ÖĞRETMENLER */}
              <View style={styles.sectionHeader}>
                <Ionicons name="people" size={16} color="#4F46E5" />
                <Text style={styles.sectionHeaderText}>Listeden Başka Bir Öğretmen Ata</Text>
              </View>

              <View style={styles.searchBox}>
                <Ionicons name="search" size={16} color="#94A3B8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Öğretmen ara..."
                  placeholderTextColor="#94A3B8"
                  value={otherTeacherSearch}
                  onChangeText={setOtherTeacherSearch}
                />
              </View>

              <View style={{ gap: 6, paddingBottom: 20 }}>
                {(sortedTeachers || [])
                  .filter((t: any) => {
                    const tName = t.fullName || t.name || '';
                    if (isSameTeacher(tName, activeSlotToAssign?.originalTeacher)) return false;
                    const q = otherTeacherSearch.trim().toLowerCase();
                    return !q || tName.toLowerCase().includes(q) || (t.branch || '').toLowerCase().includes(q);
                  })
                  .map((t: any) => {
                    const tName = t.fullName || t.name;
                    const isSaving = savingTeacherName === tName;

                    // O saatte dersi var mı kontrolü
                    const hasLessonThisHour = (allSchoolSchedules || []).some((s: any) => {
                      const sDay = Number(s.dayOfWeek || s.DayOfWeek);
                      const sHour = Number(s.lessonHour || s.LessonHour);
                      return sDay === selectedDay && sHour === selectedHour && isSameTeacher(s.teacherName || s.TeacherName, tName);
                    });

                    return (
                      <TouchableOpacity
                        key={t.id || tName}
                        style={[styles.dutyCandidateRow, hasLessonThisHour && { opacity: 0.7 }]}
                        disabled={isSaving}
                        onPress={() =>
                          handleAssignTeacherToSlot(
                            activeSlotToAssign,
                            tName,
                            hasLessonThisHour ? 'Dersi Olan Öğretmen' : 'Boş Öğretmen'
                          )
                        }
                      >
                        <View style={[styles.dutyCandidateAvatar, { backgroundColor: '#F1F5F9' }]}>
                          <Text style={{ fontWeight: '800', color: '#475569', fontSize: 13 }}>
                            {tName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.dutyCandidateName}>{tName}</Text>
                          <Text style={styles.dutyCandidatePlace}>
                            {t.branch ? `${t.branch} • ` : ''}
                            {hasLessonThisHour ? '⚠️ Bu saatte dersi var' : '✅ Dersi boş'}
                          </Text>
                        </View>
                        {isSaving ? (
                          <ActivityIndicator size="small" color="#4F46E5" />
                        ) : (
                          <View style={[styles.assignCandidateBtn, { backgroundColor: '#4F46E5' }]}>
                            <Text style={styles.assignCandidateBtnText}>Ata</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MOBİL PDF ÖNİZLEME VE PAYLAŞIM MODALI */}
      <Modal visible={pdfModalVisible} animationType="slide" onRequestClose={() => setPdfModalVisible(false)}>
        <View style={styles.pdfContainer}>
          <View style={styles.pdfHeader}>
            <TouchableOpacity onPress={() => setPdfModalVisible(false)}>
              <Ionicons name="close" size={24} color="#0F172A" />
            </TouchableOpacity>
            <View style={{ flex: 1, paddingHorizontal: 10 }}>
              <Text style={styles.pdfHeaderTitle}>{reportTitle}</Text>
              <Text style={styles.pdfHeaderSub}>
                {selectedDayObj.name} • {selectedHour}. Ders Saati
              </Text>
            </View>
            <TouchableOpacity style={styles.pdfShareActionBtn} onPress={handleSharePdf}>
              <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
              <Text style={styles.pdfShareActionBtnText}>Paylaş</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pdfPaperCenter}>
            <View style={styles.pdfPaperCard}>
              <Ionicons name="document-text" size={48} color="#4F46E5" />
              <Text style={styles.pdfSchoolName}>{selectedSchool?.name || 'Okul Müdürlüğü'}</Text>
              <Text style={styles.pdfMainTitle}>{reportTitle}</Text>
              <Text style={styles.pdfDesc}>
                {selectedDayObj.name} günü {selectedHour}. ders saatine ait işaretlenen sınıfların ve öğretmen değişimlerinin çizelgesi hazırlandı.
              </Text>

              <TouchableOpacity style={styles.pdfBigShareBtn} onPress={handleSharePdf}>
                <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                <Text style={styles.pdfBigShareBtnText}>WhatsApp / Gruplarda Paylaş</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
  },
  titleInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  tabGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  dayChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  dayChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  dayChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  hourChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourChipActive: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  hourChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  hourChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  listHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  listHeaderSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
  },
  mainPrintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EA580C',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    shadowColor: '#EA580C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  mainPrintBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  bulkCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  bulkCheckText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  slotRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  slotRowCardAssigned: {
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
  },
  checkboxTouch: {
    padding: 2,
  },
  classInfoWrap: {
    minWidth: 70,
  },
  classNameBadge: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  lessonNameText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  teacherMainText: {
    fontSize: 12.5,
    color: '#0F172A',
  },
  teacherStrikethrough: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  assignedIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  assignedTeacherName: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#15803D',
  },
  noSubText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  changeTeacherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  changeTeacherBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  cancelSubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cancelSubBtnText: {
    color: '#DC2626',
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  emptyTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
    marginTop: 8,
  },
  emptySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    maxHeight: '85%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 8,
  },
  sectionHeaderText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  modalEmptyHint: {
    fontSize: 11.5,
    color: '#94A3B8',
    fontStyle: 'italic',
    marginBottom: 8,
    lineHeight: 16,
  },
  dutyCandidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    gap: 10,
  },
  dutyCandidateAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dutyCandidateName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  dutyCandidatePlace: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  assignCandidateBtn: {
    backgroundColor: '#15803D',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  assignCandidateBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 7,
    fontSize: 12.5,
    color: '#0F172A',
  },
  pdfContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    paddingTop: Platform.OS === 'ios' ? 44 : 20,
  },
  pdfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  pdfHeaderTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  pdfHeaderSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  pdfShareActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  pdfShareActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  pdfPaperCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  pdfPaperCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pdfSchoolName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 10,
  },
  pdfMainTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
    textAlign: 'center',
  },
  pdfDesc: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  pdfBigShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    width: '100%',
    justifyContent: 'center',
  },
  pdfBigShareBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
