import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SchoolAdminCtx } from '../schoolAdminStyles';
import {
  AbsentTeacherStatItem,
  SubstituteTeacherStatItem,
  DutySubstitutionItem,
  getTodayDateStr,
  getSavedDutyStatsStartDate,
  saveDutyStatsStartDate,
  fetchSubstitutionStatsRange,
  fetchSchoolSubstitutions,
  purgeSubstitutionsInRange,
} from '../../../services/dutySubstitutionService';

type AbsentSortField = 'name' | 'days' | 'lessons';
type SubSortField = 'name' | 'lessons' | 'days';

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateStr(str: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!isNaN(dt.getTime())) return dt;
  }
  return new Date();
}

function DatePickerField({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const [showNativePicker, setShowNativePicker] = useState(false);

  if (Platform.OS === 'web') {
    return React.createElement('input', {
      type: 'date',
      value: /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '',
      onChange: (e: any) => {
        const nextVal = e?.target?.value;
        if (nextVal) onChange(nextVal);
      },
      style: {
        width: '100%',
        boxSizing: 'border-box',
        backgroundColor: '#F8FAFC',
        border: '1px solid #CBD5E1',
        borderRadius: 8,
        padding: '7px 10px',
        fontSize: 13,
        fontWeight: 700,
        color: '#0F172A',
        fontFamily: 'inherit',
        cursor: 'pointer',
      },
    });
  }

  return (
    <View>
      <TouchableOpacity
        onPress={() => setShowNativePicker(true)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#F8FAFC',
          borderWidth: 1,
          borderColor: '#CBD5E1',
          borderRadius: 8,
          paddingHorizontal: 10,
          paddingVertical: 8,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
          {value || 'Tarih Seçin'}
        </Text>
        <Ionicons name="calendar-outline" size={16} color="#4F46E5" />
      </TouchableOpacity>
      {showNativePicker && (
        <DateTimePicker
          value={parseDateStr(value)}
          mode="date"
          display="default"
          onChange={(_event: any, selectedDate?: Date) => {
            setShowNativePicker(false);
            if (selectedDate) {
              onChange(formatDateInput(selectedDate));
            }
          }}
        />
      )}
    </View>
  );
}

export function DutyStatsTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const { selectedSchool } = ctx;
  const schoolId = selectedSchool?.id;

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(getTodayDateStr());
  const [loading, setLoading] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [absentStats, setAbsentStats] = useState<AbsentTeacherStatItem[]>([]);
  const [substituteStats, setSubstituteStats] = useState<SubstituteTeacherStatItem[]>([]);
  const [records, setRecords] = useState<DutySubstitutionItem[]>([]);

  // Sıralama state'leri
  const [absentSort, setAbsentSort] = useState<{ field: AbsentSortField; asc: boolean }>({
    field: 'lessons',
    asc: false,
  });
  const [subSort, setSubSort] = useState<{ field: SubSortField; asc: boolean }>({
    field: 'lessons',
    asc: false,
  });

  // Geçmiş nöbet listesi tek tarih seçici (DatePicker)
  const [archivePickerDate, setArchivePickerDate] = useState<string>(getTodayDateStr());
  const [archiveDayRecords, setArchiveDayRecords] = useState<DutySubstitutionItem[]>([]);
  const [loadingArchiveDay, setLoadingArchiveDay] = useState<boolean>(false);

  const loadArchiveForDate = async (dateStr: string) => {
    if (!schoolId || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    setLoadingArchiveDay(true);
    try {
      const list = await fetchSchoolSubstitutions(schoolId, dateStr);
      const filtered = (list || []).filter(
        (r) => r.assignmentType !== 'SINGLE_LESSON' && r.absenceReason !== 'Ders İkamesi / Görevlendirme'
      );
      setArchiveDayRecords(filtered);
    } finally {
      setLoadingArchiveDay(false);
    }
  };

  useEffect(() => {
    if (schoolId && archivePickerDate) {
      loadArchiveForDate(archivePickerDate);
    }
  }, [schoolId, archivePickerDate]);

  // Kayıtları Temizle Modalı
  const [purgeModalVisible, setPurgeModalVisible] = useState<boolean>(false);
  const [purgeStart, setPurgeStart] = useState<string>('');
  const [purgeEnd, setPurgeEnd] = useState<string>('');
  const [purging, setPurging] = useState<boolean>(false);

  // Gelmeyen Öğretmen Detay Popup'ı (Gelmediği günler + sebepleri)
  const [selectedAbsentDetail, setSelectedAbsentDetail] = useState<{
    teacherName: string;
    absentDaysCount: number;
    filledLessonsCount: number;
    dayDetails: Array<{ date: string; reason: string; lessonsCount: number; classes: string[] }>;
  } | null>(null);

  const openAbsentTeacherDetail = (item: AbsentTeacherStatItem) => {
    const norm = (s?: string) => String(s || '').trim().toLocaleLowerCase('tr');
    const targetNorm = norm(item.teacherName);
    const teacherRecords = records.filter((r) => norm(r.absentTeacherName) === targetNorm);

    const byDate = new Map<string, { date: string; reasons: Set<string>; lessonsCount: number; classes: string[] }>();
    teacherRecords.forEach((r) => {
      const d = r.date || 'Bilinmeyen';
      if (!byDate.has(d)) {
        byDate.set(d, { date: d, reasons: new Set<string>(), lessonsCount: 0, classes: [] });
      }
      const entry = byDate.get(d)!;
      entry.lessonsCount += 1;
      if (r.absenceReason && r.absenceReason.trim()) entry.reasons.add(r.absenceReason.trim());
      if (r.className) entry.classes.push(`${r.lessonHour}.D ${r.className}`);
    });

    const dayDetails = Array.from(byDate.values())
      .map((e) => ({
        date: e.date,
        reason: e.reasons.size > 0 ? Array.from(e.reasons).join(', ') : 'Sebep belirtilmedi',
        lessonsCount: e.lessonsCount,
        classes: e.classes,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    setSelectedAbsentDetail({
      teacherName: item.teacherName,
      absentDaysCount: item.absentDaysCount,
      filledLessonsCount: item.filledLessonsCount,
      dayDetails,
    });
  };

  const loadRangeData = async (sDate: string, eDate: string) => {
    if (!schoolId || !sDate || !eDate) return;
    setLoading(true);
    try {
      const res = await fetchSubstitutionStatsRange(schoolId, sDate, eDate);
      if (res) {
        setAbsentStats(res.absentStats || []);
        setSubstituteStats(res.substituteStats || []);
        setRecords(res.records || []);
      }
    } finally {
      setLoading(false);
    }
  };

  // Açılışta: başlangıç tarihi son kaydedilen tarih, bitiş tarihi her zaman BUGÜN
  useEffect(() => {
    let mounted = true;
    const today = getTodayDateStr();
    setEndDate(today);
    if (schoolId) {
      getSavedDutyStatsStartDate(schoolId).then((savedStart) => {
        if (!mounted) return;
        setStartDate(savedStart);
        loadRangeData(savedStart, today);
      });
    }
    return () => {
      mounted = false;
    };
  }, [schoolId]);

  const handleApplyRange = async (nextStart?: string, nextEnd?: string) => {
    const s = (nextStart ?? startDate).trim();
    const e = (nextEnd ?? endDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) {
      Alert.alert('Tarih Formatı', 'Lütfen tarihleri YYYY-AA-GG formatında giriniz (örn: 2026-11-01).');
      return;
    }
    if (s > e) {
      Alert.alert('Geçersiz Aralık', 'Başlangıç tarihi bitiş tarihinden büyük olamaz.');
      return;
    }
    setStartDate(s);
    setEndDate(e);
    if (schoolId) {
      await saveDutyStatsStartDate(schoolId, s);
    }
    await loadRangeData(s, e);
  };

  const applyPreset = (daysBack: number | 'month' | 'year') => {
    const today = new Date();
    const endStr = formatDateInput(today);
    let startD = new Date(today);
    if (daysBack === 'month') {
      startD = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (daysBack === 'year') {
      startD = new Date(today.getFullYear(), 0, 1);
    } else {
      startD.setDate(today.getDate() - daysBack);
    }
    const startStr = formatDateInput(startD);
    handleApplyRange(startStr, endStr);
  };

  const toggleAbsentSort = (field: AbsentSortField) => {
    setAbsentSort((prev) =>
      prev.field === field ? { field, asc: !prev.asc } : { field, asc: field === 'name' }
    );
  };

  const toggleSubSort = (field: SubSortField) => {
    setSubSort((prev) =>
      prev.field === field ? { field, asc: !prev.asc } : { field, asc: field === 'name' }
    );
  };

  const sortedAbsentStats = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    const filtered = absentStats.filter(
      (item) => !q || item.teacherName.toLocaleLowerCase('tr').includes(q)
    );
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (absentSort.field === 'name') cmp = a.teacherName.localeCompare(b.teacherName, 'tr');
      else if (absentSort.field === 'days') cmp = a.absentDaysCount - b.absentDaysCount;
      else cmp = a.filledLessonsCount - b.filledLessonsCount;
      return absentSort.asc ? cmp : -cmp;
    });
  }, [absentStats, searchQuery, absentSort]);

  const sortedSubStats = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    const filtered = substituteStats.filter(
      (item) => !q || item.teacherName.toLocaleLowerCase('tr').includes(q)
    );
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (subSort.field === 'name') cmp = a.teacherName.localeCompare(b.teacherName, 'tr');
      else if (subSort.field === 'days') cmp = a.activeDaysCount - b.activeDaysCount;
      else cmp = a.filledLessonsCount - b.filledLessonsCount;
      return subSort.asc ? cmp : -cmp;
    });
  }, [substituteStats, searchQuery, subSort]);

  const visibleArchiveDayRecords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    if (!q) return archiveDayRecords;
    return archiveDayRecords.filter(
      (r) =>
        (r.absentTeacherName || '').toLocaleLowerCase('tr').includes(q) ||
        (r.substituteTeacherName || '').toLocaleLowerCase('tr').includes(q) ||
        (r.className || '').toLocaleLowerCase('tr').includes(q) ||
        (r.lessonName || '').toLocaleLowerCase('tr').includes(q)
    );
  }, [archiveDayRecords, searchQuery]);

  const handleOpenPurgeModal = () => {
    setPurgeStart(startDate || getTodayDateStr());
    setPurgeEnd(endDate || getTodayDateStr());
    setPurgeModalVisible(true);
  };

  const handleConfirmPurge = () => {
    if (!schoolId) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purgeStart.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(purgeEnd.trim())) {
      Alert.alert('Hata', 'Geçerli bir tarih aralığı giriniz (YYYY-AA-GG).');
      return;
    }

    const runPurge = async () => {
      setPurging(true);
      try {
        const res = await purgeSubstitutionsInRange(schoolId, purgeStart.trim(), purgeEnd.trim());
        if (res.success) {
          setPurgeModalVisible(false);
          Alert.alert('Temizlendi ✅', res.message || `${res.deletedCount} kayıt silindi.`);
          await loadRangeData(startDate, endDate);
        } else {
          Alert.alert('Hata', res.message || 'Kayıtlar temizlenemedi.');
        }
      } finally {
        setPurging(false);
      }
    };

    const confirmMsg = `${purgeStart} ile ${purgeEnd} tarihleri arasındaki tüm nöbetçi görevlendirme kayıtları veritabanından kalıcı olarak silinecektir. Devam etmek istiyor musunuz?`;
    if (Platform.OS === 'web') {
      if (window.confirm(confirmMsg)) runPurge();
    } else {
      Alert.alert('Kayıtları Temizle', confirmMsg, [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Evet, Sil', style: 'destructive', onPress: runPurge },
      ]);
    }
  };

  const sortArrow = (active: boolean, asc: boolean) => (active ? (asc ? ' ▲' : ' ▼') : ' ⇅');

  return (
    <View style={{ gap: 12 }}>
      {/* 1. Tarih Aralığı & Kontrol Kartı */}
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <View>
            <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#0F172A' }}>
              📊 Nöbetçi Görevlendirme İstatistikleri & Arşiv
            </Text>
            <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
              Seçilen başlangıç tarihi kaydedilir; bitiş tarihi varsayılan olarak bugündür. Bu aralık nöbetçi atama rozetlerinde de kullanılır.
            </Text>
          </View>

          <TouchableOpacity
            onPress={handleOpenPurgeModal}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: '#FEF2F2',
              borderWidth: 1,
              borderColor: '#FECACA',
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 9,
            }}
          >
            <Ionicons name="trash-outline" size={14} color="#DC2626" />
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#DC2626' }}>Kayıtları Temizle</Text>
          </TouchableOpacity>
        </View>

        {/* Tarih Girdileri */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', marginBottom: 10 }}>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
              Başlangıç Tarihi (Kalıcı)
            </Text>
            <DatePickerField value={startDate} onChange={setStartDate} />
          </View>

          <View style={{ flex: 1, minWidth: 150 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
              Bitiş Tarihi (Varsayılan: Bugün)
            </Text>
            <DatePickerField value={endDate} onChange={setEndDate} />
          </View>

          <TouchableOpacity
            onPress={() => handleApplyRange()}
            disabled={loading}
            style={{
              backgroundColor: '#4F46E5',
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' }}>Aralığı Uygula</Text>
          </TouchableOpacity>
        </View>

        {/* Hızlı Tarih Presetleri */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {[
            { label: 'Son 7 Gün', action: () => applyPreset(7) },
            { label: 'Son 30 Gün', action: () => applyPreset(30) },
            { label: 'Bu Ay', action: () => applyPreset('month') },
            { label: 'Bu Yıl', action: () => applyPreset('year') },
          ].map((p) => (
            <TouchableOpacity
              key={p.label}
              onPress={p.action}
              style={{
                backgroundColor: '#EEF2FF',
                borderWidth: 1,
                borderColor: '#C7D2FE',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#4338CA' }}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Öğretmen / Sınıf Arama */}
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 9, paddingHorizontal: 10 }}>
          <Ionicons name="search" size={16} color="#94A3B8" />
          <TextInput
            style={{ flex: 1, paddingVertical: 7, paddingHorizontal: 8, fontSize: 13, color: '#0F172A' }}
            placeholder="Öğretmen, şube veya ders ara..."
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
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#4F46E5" style={{ marginVertical: 24 }} />
      ) : (
        <>
          {/* 2. TABLO 1: Gelmeyen Öğretmenler */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#FECACA' }}>
            <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#991B1B', marginBottom: 8 }}>
              🚫 Gelmeyen Öğretmenler & Yerine Doldurulan Dersler ({sortedAbsentStats.length})
            </Text>

            {/* Sıralanabilir Başlık */}
            <View style={{ flexDirection: 'row', backgroundColor: '#FEF2F2', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, marginBottom: 6 }}>
              <TouchableOpacity style={{ flex: 2 }} onPress={() => toggleAbsentSort('name')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#991B1B' }}>
                  Öğretmen{sortArrow(absentSort.field === 'name', absentSort.asc)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, alignItems: 'center' }} onPress={() => toggleAbsentSort('days')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#991B1B' }}>
                  Gelmediği Gün{sortArrow(absentSort.field === 'days', absentSort.asc)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, alignItems: 'center' }} onPress={() => toggleAbsentSort('lessons')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#991B1B' }}>
                  Doldurulan Ders{sortArrow(absentSort.field === 'lessons', absentSort.asc)}
                </Text>
              </TouchableOpacity>
            </View>

            {sortedAbsentStats.length === 0 ? (
              <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', paddingVertical: 14 }}>
                Seçili aralıkta kayıt bulunamadı.
              </Text>
            ) : (
              sortedAbsentStats.map((item, idx) => (
                <TouchableOpacity
                  key={`${item.teacherName}-${idx}`}
                  onPress={() => openAbsentTeacherDetail(item)}
                  activeOpacity={0.7}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: '#F1F5F9',
                    backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#FAFAFA',
                  }}
                >
                  <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                      {item.teacherName}
                    </Text>
                    <Ionicons name="information-circle-outline" size={14} color="#94A3B8" />
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#B91C1C' }}>
                        {item.absentDaysCount} Gün
                      </Text>
                    </View>
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#B45309' }}>
                        {item.filledLessonsCount} Ders
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>

          {/* 3. TABLO 2: Nöbetçi Olarak Ders Dolduran Öğretmenler */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#A7F3D0' }}>
            <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#065F46', marginBottom: 8 }}>
              🛡️ Nöbetçi Olarak Ders Dolduran Öğretmenler ({sortedSubStats.length})
            </Text>

            <View style={{ flexDirection: 'row', backgroundColor: '#ECFDF5', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, marginBottom: 6 }}>
              <TouchableOpacity style={{ flex: 2 }} onPress={() => toggleSubSort('name')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}>
                  Nöbetçi Öğretmen{sortArrow(subSort.field === 'name', subSort.asc)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, alignItems: 'center' }} onPress={() => toggleSubSort('lessons')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}>
                  Doldurduğu Ders{sortArrow(subSort.field === 'lessons', subSort.asc)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, alignItems: 'center' }} onPress={() => toggleSubSort('days')}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}>
                  Görev Günü{sortArrow(subSort.field === 'days', subSort.asc)}
                </Text>
              </TouchableOpacity>
            </View>

            {sortedSubStats.length === 0 ? (
              <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', paddingVertical: 14 }}>
                Seçili aralıkta nöbetçi görevlendirme kaydı bulunamadı.
              </Text>
            ) : (
              sortedSubStats.map((item, idx) => (
                <View
                  key={`${item.teacherName}-${idx}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: '#F1F5F9',
                    backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#FAFAFA',
                  }}
                >
                  <Text style={{ flex: 2, fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                    {item.teacherName}
                  </Text>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#15803D' }}>
                        {item.filledLessonsCount} Saat
                      </Text>
                    </View>
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#4338CA' }}>
                        {item.activeDaysCount} Gün
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* 4. ESKİ TARİHLİ NÖBET LİSTELERİ (TEK TARİH SEÇİCİ) */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#1E293B' }}>
                📅 Eski Tarihli Nöbet Görevlendirmesi
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 200 }}>
                <View style={{ flex: 1, minWidth: 150 }}>
                  <DatePickerField value={archivePickerDate} onChange={setArchivePickerDate} />
                </View>
                <TouchableOpacity
                  onPress={() => loadArchiveForDate(archivePickerDate)}
                  style={{ backgroundColor: '#4F46E5', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 }}
                >
                  <Ionicons name="refresh" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {loadingArchiveDay ? (
              <ActivityIndicator size="small" color="#4F46E5" style={{ marginVertical: 16 }} />
            ) : visibleArchiveDayRecords.length === 0 ? (
              <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', paddingVertical: 14 }}>
                {archivePickerDate} tarihine ait nöbetçi görevlendirme kaydı bulunamadı.
              </Text>
            ) : (
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#4338CA', marginBottom: 4 }}>
                  📆 {archivePickerDate} ({visibleArchiveDayRecords.length} Ders Görevlendirmesi)
                </Text>
                {visibleArchiveDayRecords.map((r) => (
                  <View
                    key={r.id}
                    style={{
                      backgroundColor: '#F8FAFC',
                      borderRadius: 8,
                      padding: 9,
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A' }}>
                      {r.lessonHour}. Ders • {r.className || 'Şube'} ({r.lessonName || 'Ders'})
                    </Text>
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#047857', marginTop: 2 }}>
                      🛡️ Nöbetçi: {r.substituteTeacherName}{r.dutyPlace ? ` • ${r.dutyPlace}` : ''}
                    </Text>
                    <Text style={{ fontSize: 11, color: '#B91C1C', marginTop: 1 }}>
                      🚫 Gelmeyen: {r.absentTeacherName}{r.absenceReason ? ` (${r.absenceReason})` : ''}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </>
      )}

      {/* 📋 GELMEYEN ÖĞRETMEN GÜNLER & SEBEPLER POPUP'I */}
      <Modal
        visible={!!selectedAbsentDetail}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedAbsentDetail(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, maxHeight: '85%', maxWidth: 480, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#991B1B' }}>
                  🚫 {selectedAbsentDetail?.teacherName}
                </Text>
                <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                  {selectedAbsentDetail?.absentDaysCount} Gün Gelmedi • {selectedAbsentDetail?.filledLessonsCount} Ders Dolduruldu ({startDate} — {endDate})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedAbsentDetail(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator>
              <View style={{ gap: 8 }}>
                {(selectedAbsentDetail?.dayDetails || []).map((day) => (
                  <View
                    key={day.date}
                    style={{
                      backgroundColor: '#FEF2F2',
                      borderWidth: 1,
                      borderColor: '#FECACA',
                      borderRadius: 10,
                      padding: 10,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#7F1D1D' }}>
                        📆 {day.date}
                      </Text>
                      <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#B91C1C' }}>
                          {day.lessonsCount} Ders
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#991B1B', marginTop: 4 }}>
                      Sebep: {day.reason}
                    </Text>
                    {day.classes.length > 0 && (
                      <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                        Dersler: {day.classes.join(', ')}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={() => setSelectedAbsentDetail(null)}
              style={{ marginTop: 12, backgroundColor: '#4F46E5', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#FFFFFF' }}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 🗑️ KAYITLARI TEMİZLE MODALI */}
      <Modal visible={purgeModalVisible} transparent animationType="fade" onRequestClose={() => setPurgeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#991B1B' }}>
                🗑️ Nöbet Kayıtlarını Temizle
              </Text>
              <TouchableOpacity onPress={() => setPurgeModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 12 }}>
              Veritabanı şişmesini önlemek için seçeceğiniz tarih aralığındaki nöbetçi görevlendirme kayıtlarını kalıcı olarak silebilirsiniz.
            </Text>

            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Başlangıç Tarihi</Text>
            <View style={{ marginBottom: 10 }}>
              <DatePickerField value={purgeStart} onChange={setPurgeStart} />
            </View>

            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#334155', marginBottom: 4 }}>Bitiş Tarihi</Text>
            <View style={{ marginBottom: 14 }}>
              <DatePickerField value={purgeEnd} onChange={setPurgeEnd} />
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setPurgeModalVisible(false)}
                style={{ flex: 1, paddingVertical: 10, borderRadius: 9, backgroundColor: '#F1F5F9', alignItems: 'center' }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#475569' }}>Vazgeç</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmPurge}
                disabled={purging}
                style={{ flex: 1.5, paddingVertical: 10, borderRadius: 9, backgroundColor: '#DC2626', alignItems: 'center' }}
              >
                {purging ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#FFFFFF' }}>Seçili Aralığı Sil</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
