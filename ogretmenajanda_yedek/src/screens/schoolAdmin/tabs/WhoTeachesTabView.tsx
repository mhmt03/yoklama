import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SchoolAdminCtx, styles } from '../schoolAdminStyles';

function extractGradeFromClass(cls: any): string {
  if (cls?.grade !== undefined && cls?.grade !== null && String(cls.grade).trim() !== '') {
    return String(cls.grade).trim();
  }
  const name = String(cls?.name || cls?.className || '').trim();
  const match = name.match(/^(\d+)/);
  return match ? match[1] : name || 'Diğer';
}

function getClassLabel(cls: any): string {
  if (cls?.name) return String(cls.name).trim();
  if (cls?.grade && cls?.section) return `${cls.grade}-${cls.section}`;
  return String(cls?.className || 'Sınıf').trim();
}

function normalizeText(val: any): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr');
}

export function WhoTeachesTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const {
    classes = [],
    allSchoolSchedules = [],
    loadingAllSchedules,
    loadAllSchedules,
    teachers = [],
    handleOpenTeacherSchedule,
  } = ctx;

  const [selectionMode, setSelectionMode] = useState<'branch' | 'grade'>('branch');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedGrade, setSelectedGrade] = useState<string>('');
  const [filterQuery, setFilterQuery] = useState<string>('');

  // Sınıfları doğal sırayla diz (örn. 5-A, 5-B, 9-A, 10-A)
  const sortedClasses = useMemo(() => {
    return [...classes].sort((a: any, b: any) =>
      getClassLabel(a).localeCompare(getClassLabel(b), 'tr', { numeric: true })
    );
  }, [classes]);

  // Mevcut sınıf düzeylerini çıkar (5, 6, 7, 8, 9, 10, 11, 12...)
  const gradeLevels = useMemo(() => {
    const map = new Map<string, { grade: string; classCount: number; classIds: Set<string>; classLabels: string[] }>();
    sortedClasses.forEach((cls: any) => {
      const g = extractGradeFromClass(cls);
      const label = getClassLabel(cls);
      if (!map.has(g)) {
        map.set(g, { grade: g, classCount: 0, classIds: new Set<string>(), classLabels: [] });
      }
      const entry = map.get(g)!;
      entry.classCount += 1;
      if (cls.id) entry.classIds.add(String(cls.id));
      entry.classLabels.push(label);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.grade.localeCompare(b.grade, 'tr', { numeric: true })
    );
  }, [sortedClasses]);

  // Varsayılan seçimi ilk şube veya ilk sınıf düzeyine ayarla
  const activeClassObj = useMemo(() => {
    if (selectedClassId) {
      return sortedClasses.find((c: any) => String(c.id) === String(selectedClassId)) || sortedClasses[0] || null;
    }
    return sortedClasses[0] || null;
  }, [sortedClasses, selectedClassId]);

  const activeGradeObj = useMemo(() => {
    if (selectedGrade) {
      return gradeLevels.find((g) => g.grade === selectedGrade) || gradeLevels[0] || null;
    }
    return gradeLevels[0] || null;
  }, [gradeLevels, selectedGrade]);

  // Seçili şube veya sınıf düzeyine ait ders programı kayıtları
  const matchingSlots = useMemo(() => {
    if (!allSchoolSchedules || allSchoolSchedules.length === 0) return [];

    if (selectionMode === 'branch') {
      if (!activeClassObj) return [];
      const targetId = String(activeClassObj.id || '');
      const targetLabelNorm = normalizeText(getClassLabel(activeClassObj));
      const targetAltNorm =
        activeClassObj.grade && activeClassObj.section
          ? normalizeText(`${activeClassObj.grade}-${activeClassObj.section}`)
          : '';

      return allSchoolSchedules.filter((s: any) => {
        if (s.classId && targetId && String(s.classId) === targetId) return true;
        const slotCls = normalizeText(
          s.className || (s.grade && s.section ? `${s.grade}-${s.section}` : '')
        );
        return (!!targetLabelNorm && slotCls === targetLabelNorm) || (!!targetAltNorm && slotCls === targetAltNorm);
      });
    } else {
      if (!activeGradeObj) return [];
      const targetGradeNorm = normalizeText(activeGradeObj.grade);
      const classLabelSet = new Set(activeGradeObj.classLabels.map((l) => normalizeText(l)));

      return allSchoolSchedules.filter((s: any) => {
        if (s.classId && activeGradeObj.classIds.has(String(s.classId))) return true;
        const slotGrade = normalizeText(s.grade);
        if (slotGrade && slotGrade === targetGradeNorm) return true;
        const slotCls = normalizeText(
          s.className || (s.grade && s.section ? `${s.grade}-${s.section}` : '')
        );
        if (classLabelSet.has(slotCls)) return true;
        const match = slotCls.match(/^(\d+)/);
        return !!match && match[1] === targetGradeNorm;
      });
    }
  }, [allSchoolSchedules, selectionMode, activeClassObj, activeGradeObj]);

  // Ders -> Öğretmenler gruplaması
  const groupedLessons = useMemo(() => {
    const lessonMap = new Map<
      string,
      {
        lessonName: string;
        totalHours: number;
        teachersMap: Map<
          string,
          {
            teacherId?: string;
            teacherName: string;
            hours: number;
            branches: Set<string>;
          }
        >;
      }
    >();

    matchingSlots.forEach((s: any) => {
      const rawLesson = String(s.lessonName || s.lessonCode || 'Belirtilmemiş Ders').trim();
      const lessonKey = normalizeText(rawLesson);
      if (!lessonMap.has(lessonKey)) {
        lessonMap.set(lessonKey, {
          lessonName: rawLesson,
          totalHours: 0,
          teachersMap: new Map(),
        });
      }
      const lEntry = lessonMap.get(lessonKey)!;
      lEntry.totalHours += 1;

      const rawTeacher = String(s.teacherName || 'Öğretmen Atanmamış').trim();
      const teacherKey = s.teacherId ? String(s.teacherId) : normalizeText(rawTeacher);
      if (!lEntry.teachersMap.has(teacherKey)) {
        lEntry.teachersMap.set(teacherKey, {
          teacherId: s.teacherId ? String(s.teacherId) : undefined,
          teacherName: rawTeacher,
          hours: 0,
          branches: new Set<string>(),
        });
      }
      const tEntry = lEntry.teachersMap.get(teacherKey)!;
      tEntry.hours += 1;

      const branchLabel = String(
        s.className || (s.grade && s.section ? `${s.grade}-${s.section}` : '')
      ).trim();
      if (branchLabel) tEntry.branches.add(branchLabel);
    });

    const q = normalizeText(filterQuery);

    return Array.from(lessonMap.values())
      .map((l) => ({
        lessonName: l.lessonName,
        totalHours: l.totalHours,
        teachers: Array.from(l.teachersMap.values())
          .map((t) => ({
            ...t,
            branchesList: Array.from(t.branches).sort((a, b) =>
              a.localeCompare(b, 'tr', { numeric: true })
            ),
          }))
          .sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'tr')),
      }))
      .filter((item) => {
        if (!q) return true;
        if (normalizeText(item.lessonName).includes(q)) return true;
        return item.teachers.some(
          (t) =>
            normalizeText(t.teacherName).includes(q) ||
            t.branchesList.some((b) => normalizeText(b).includes(q))
        );
      })
      .sort((a, b) => a.lessonName.localeCompare(b.lessonName, 'tr'));
  }, [matchingSlots, filterQuery]);

  const uniqueTeacherCount = useMemo(() => {
    const set = new Set<string>();
    groupedLessons.forEach((l) => {
      l.teachers.forEach((t) => {
        if (t.teacherName !== 'Öğretmen Atanmamış') {
          set.add(t.teacherId || normalizeText(t.teacherName));
        }
      });
    });
    return set.size;
  }, [groupedLessons]);

  const handlePressTeacher = (teacherId?: string, teacherName?: string) => {
    if (!handleOpenTeacherSchedule) return;
    const found =
      teachers.find((t: any) => teacherId && String(t.id) === String(teacherId)) ||
      teachers.find((t: any) => teacherName && normalizeText(t.fullName) === normalizeText(teacherName));
    if (found) {
      handleOpenTeacherSchedule(found);
    }
  };

  return (
    <View style={styles.radarContainer}>
      {/* Üst Başlık ve Mod Seçimi */}
      <View style={styles.radarSectionCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>
              👩‍🏫 Derse Kim Giriyor?
            </Text>
            <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
              Tek bir şube veya tüm sınıf düzeyi seçerek ders bazlı öğretmen dağılımını görüntüleyin.
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => loadAllSchedules && loadAllSchedules()}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: '#EEF2FF',
              borderWidth: 1,
              borderColor: '#C7D2FE',
            }}
          >
            <Ionicons name="refresh" size={14} color="#4F46E5" />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#4338CA' }}>Programı Yenile</Text>
          </TouchableOpacity>
        </View>

        {/* Mod Geçişi: Tek Şube / Sınıf Düzeyi */}
        <View style={styles.radarSubTabsRow}>
          <TouchableOpacity
            style={[styles.radarSubTabBtn, selectionMode === 'branch' && styles.radarSubTabBtnActive]}
            onPress={() => setSelectionMode('branch')}
          >
            <Ionicons
              name="school"
              size={15}
              color={selectionMode === 'branch' ? '#FFFFFF' : '#475569'}
            />
            <Text style={[styles.radarSubTabText, selectionMode === 'branch' && styles.radarSubTabTextActive]}>
              🏫 Tek Şube Seçimi
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.radarSubTabBtn, selectionMode === 'grade' && styles.radarSubTabBtnActive]}
            onPress={() => setSelectionMode('grade')}
          >
            <Ionicons
              name="layers"
              size={15}
              color={selectionMode === 'grade' ? '#FFFFFF' : '#475569'}
            />
            <Text style={[styles.radarSubTabText, selectionMode === 'grade' && styles.radarSubTabTextActive]}>
              📚 Sınıf Düzeyi Seçimi
            </Text>
          </TouchableOpacity>
        </View>

        {/* Şube veya Sınıf Düzeyi Chip Listesi (Ekran boyutuna göre flex wrap) */}
        {selectionMode === 'branch' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {sortedClasses.map((cls: any) => {
              const isSelected = activeClassObj && String(activeClassObj.id) === String(cls.id);
              return (
                <TouchableOpacity
                  key={cls.id}
                  onPress={() => setSelectedClassId(String(cls.id))}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: isSelected ? '#4F46E5' : '#E2E8F0',
                    backgroundColor: isSelected ? '#4F46E5' : '#F8FAFC',
                    minWidth: 64,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '800', color: isSelected ? '#FFFFFF' : '#1E293B' }}>
                    {getClassLabel(cls)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {gradeLevels.map((g) => {
              const isSelected = activeGradeObj && activeGradeObj.grade === g.grade;
              const title = /^\d+$/.test(g.grade) ? `${g.grade}. Sınıf` : g.grade;
              return (
                <TouchableOpacity
                  key={g.grade}
                  onPress={() => setSelectedGrade(g.grade)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: isSelected ? '#4F46E5' : '#E2E8F0',
                    backgroundColor: isSelected ? '#4F46E5' : '#F8FAFC',
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '800', color: isSelected ? '#FFFFFF' : '#1E293B' }}>
                    {title} ({g.classCount} Şube)
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Arama ve Özet */}
      <View style={styles.radarSectionCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <View>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#1E293B' }}>
              {selectionMode === 'branch'
                ? activeClassObj
                  ? `${getClassLabel(activeClassObj)} Şubesi Ders Öğretmenleri`
                  : 'Şube Seçiniz'
                : activeGradeObj
                  ? `${/^\d+$/.test(activeGradeObj.grade) ? `${activeGradeObj.grade}. Sınıf Düzeyi` : activeGradeObj.grade} (${activeGradeObj.classLabels.join(', ')})`
                  : 'Sınıf Düzeyi Seçiniz'}
            </Text>
            <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
              {groupedLessons.length} Ders • {uniqueTeacherCount} Farklı Öğretmen • {matchingSlots.length} Haftalık Ders Saati
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 10, marginBottom: 12 }}>
          <Ionicons name="search" size={16} color="#94A3B8" />
          <TextInput
            style={{ flex: 1, paddingVertical: 8, paddingHorizontal: 8, fontSize: 13, color: '#0F172A' }}
            placeholder="Ders veya öğretmen adına göre filtrele..."
            placeholderTextColor="#94A3B8"
            value={filterQuery}
            onChangeText={setFilterQuery}
          />
          {filterQuery.length > 0 && (
            <TouchableOpacity onPress={() => setFilterQuery('')}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {loadingAllSchedules ? (
          <ActivityIndicator size="large" color="#4F46E5" style={{ marginVertical: 24 }} />
        ) : groupedLessons.length === 0 ? (
          <View style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Ionicons name="calendar-outline" size={36} color="#CBD5E1" />
            <Text style={{ fontSize: 13, color: '#64748B', marginTop: 8, textAlign: 'center' }}>
              Seçili {selectionMode === 'branch' ? 'şube' : 'sınıf düzeyi'} için kayıtlı ders programı bulunamadı.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {groupedLessons.map((lesson) => {
              const hasMultipleTeachers = lesson.teachers.length > 1;
              return (
                <View
                  key={lesson.lessonName}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: hasMultipleTeachers ? '#C7D2FE' : '#E2E8F0',
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  {/* Ders Başlığı */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: hasMultipleTeachers ? '#4F46E5' : '#10B981' }} />
                      <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>
                        {lesson.lessonName}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {hasMultipleTeachers && (
                        <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#4338CA' }}>
                            {lesson.teachers.length} Öğretmen
                          </Text>
                        </View>
                      )}
                      <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>
                          {lesson.totalHours} Saat/Hafta
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Öğretmenler Listesi */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {lesson.teachers.map((t, idx) => (
                      <TouchableOpacity
                        key={`${t.teacherId || t.teacherName}-${idx}`}
                        activeOpacity={0.75}
                        onPress={() => handlePressTeacher(t.teacherId, t.teacherName)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          backgroundColor: '#F8FAFC',
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                        }}
                      >
                        <Ionicons name="person-circle-outline" size={16} color="#4F46E5" />
                        <View>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B' }}>
                            {t.teacherName}
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748B' }}>
                            {selectionMode === 'grade' && t.branchesList.length > 0
                              ? `${t.branchesList.join(', ')} • ${t.hours} Saat`
                              : `${t.hours} Saat/Hafta`}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}
