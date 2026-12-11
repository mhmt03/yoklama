import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SchoolAdminCtx } from '../schoolAdminStyles';
import {
  AcademicYearItem,
  YearTransitionPreview,
  fetchAcademicYears,
  createAcademicYear,
  activateAcademicYear,
  toggleLockAcademicYear,
  fetchTransitionPreview,
  executeYearTransition,
} from '../../../services/academicYearService';

export function YearTransitionTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const { selectedSchool, loadSchoolDetails, loadSchools, setActiveTab } = ctx;
  const schoolId = selectedSchool?.id;

  const [loading, setLoading] = useState(false);
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [activeYear, setActiveYear] = useState<string>('2026-2027');

  const [newYearCode, setNewYearCode] = useState('');
  const [creatingYear, setCreatingYear] = useState(false);

  // Sihirbaz Ayarları
  const [sourceYear, setSourceYear] = useState('');
  const [targetYear, setTargetYear] = useState('');
  const [promoteStudents, setPromoteStudents] = useState(true);
  const [graduateFinalGrade, setGraduateFinalGrade] = useState(true);
  const [copyClasses, setCopyClasses] = useState(true);
  const [copyDuties, setCopyDuties] = useState(true);
  const [copyYearlyPlans, setCopyYearlyPlans] = useState(false);
  const [copySchedules, setCopySchedules] = useState(false);
  const [lockSourceYear, setLockSourceYear] = useState(true);
  const [activateTargetYear, setActivateTargetYear] = useState(true);

  const [preview, setPreview] = useState<YearTransitionPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executing, setExecuting] = useState(false);

  // İstisna Öğrenciler: Sınıf Tekrarı & Hariç Tutulanlar
  const [repeatingIds, setRepeatingIds] = useState<string[]>([]);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [expandedClass, setExpandedClass] = useState<string | null>(null);

  const loadYears = async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await fetchAcademicYears(schoolId);
      if (res.success && res.data) {
        setYears(res.data.years || []);
        const act = res.data.activeAcademicYear || '2026-2027';
        setActiveYear(act);
        if (!sourceYear) setSourceYear(act);
        if (!targetYear) {
          const parts = act.split('-');
          if (parts.length === 2 && !isNaN(Number(parts[0])) && !isNaN(Number(parts[1]))) {
            setTargetYear(`${Number(parts[0]) + 1}-${Number(parts[1]) + 1}`);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadYears();
  }, [schoolId]);

  const handleCreateYear = async () => {
    if (!schoolId || !newYearCode.trim()) return;
    setCreatingYear(true);
    try {
      const res = await createAcademicYear(schoolId, {
        code: newYearCode.trim(),
        setActive: false,
      });
      if (res.success) {
        setNewYearCode('');
        await loadYears();
        Alert.alert('Başarılı', `${newYearCode.trim()} eğitim-öğretim yılı eklendi.`);
      } else {
        Alert.alert('Hata', res.error || 'Dönem oluşturulamadı.');
      }
    } finally {
      setCreatingYear(false);
    }
  };

  const handleActivate = async (code: string) => {
    if (!schoolId) return;
    const res = await activateAcademicYear(schoolId, code);
    if (res.success) {
      await loadYears();
      await loadSchoolDetails?.(schoolId);
      Alert.alert('Aktif Dönem Güncellendi', `Okulun aktif dönemi ${code} olarak ayarlandı.`);
    } else {
      Alert.alert('Hata', res.error || 'Dönem aktifleştirilemedi.');
    }
  };

  const handleToggleLock = async (item: AcademicYearItem) => {
    if (!schoolId) return;
    const res = await toggleLockAcademicYear(schoolId, item.code, !item.isLocked);
    if (res.success) {
      await loadYears();
    } else {
      Alert.alert('Hata', res.error || 'Kilit durumu güncellenemedi.');
    }
  };

  const handleLoadPreview = async () => {
    if (!schoolId) return;
    if (!targetYear.trim()) {
      Alert.alert('Uyarı', 'Lütfen hedef eğitim-öğretim yılını girin (örn: 2027-2028).');
      return;
    }
    setLoadingPreview(true);
    try {
      const res = await fetchTransitionPreview(schoolId, sourceYear || activeYear, targetYear.trim());
      if (res.success && res.data) {
        setPreview(res.data);
        setRepeatingIds([]);
        setExcludedIds([]);
      } else {
        Alert.alert('Hata', res.error || 'Önizleme alınamadı.');
      }
    } finally {
      setLoadingPreview(false);
    }
  };

  const toggleRepeating = (id: string) => {
    setExcludedIds((prev) => prev.filter((x) => x !== id));
    setRepeatingIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleExcluded = (id: string) => {
    setRepeatingIds((prev) => prev.filter((x) => x !== id));
    setExcludedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runTransition = async () => {
    if (!schoolId || !targetYear.trim()) return;
    setExecuting(true);
    try {
      const res = await executeYearTransition(schoolId, {
        sourceYear: sourceYear || activeYear,
        targetYear: targetYear.trim(),
        promoteStudents,
        graduateFinalGrade,
        graduatingGrades: ['12'],
        copyClasses,
        copyDuties,
        copyYearlyPlans,
        copySchedules,
        lockSourceYear,
        activateTargetYear,
        excludedStudentIds: excludedIds,
        repeatingStudentIds: repeatingIds,
      });

      if (res.success && res.data) {
        const d = res.data;
        Alert.alert(
          'Yıl Sonu Aktarımı Tamamlandı',
          `${d.sourceYear} → ${d.targetYear}\n\n` +
            `• Üst Sınıfa Terfi: ${d.promotedCount} öğrenci\n` +
            `• Mezun Olarak İşaretlenen: ${d.graduatedCount} öğrenci\n` +
            `• Sınıf Tekrarı: ${d.repeatedCount} öğrenci\n` +
            `• Oluşturulan Şube: ${d.createdClassesCount}\n` +
            `• Kopyalanan Nöbet: ${d.copiedDuties} | Plan: ${d.copiedPlans} | Program: ${d.copiedSchedules}`
        );
        setPreview(null);
        await loadYears();
        await loadSchools?.();
        await loadSchoolDetails?.(schoolId);
      } else {
        Alert.alert('Hata', res.error || 'Yıl sonu aktarımı başarısız oldu.');
      }
    } finally {
      setExecuting(false);
    }
  };

  const confirmExecute = () => {
    if (!targetYear.trim()) {
      Alert.alert('Uyarı', 'Hedef eğitim-öğretim yılını belirtiniz.');
      return;
    }
    const msg =
      `${sourceYear || activeYear} döneminden ${targetYear.trim()} dönemine geçiş yapılacak.\n\n` +
      `İşlem öncesi sunucuda otomatik güvenlik yedeği alınacaktır. Devam etmek istiyor musunuz?`;

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(msg)) {
        runTransition();
      }
    } else {
      Alert.alert('Yıl Sonu Aktarımını Onayla', msg, [
        { text: 'İptal', style: 'cancel' },
        { text: 'Evet, Aktarımı Başlat', style: 'destructive', onPress: runTransition },
      ]);
    }
  };

  const renderCheck = (
    checked: boolean,
    onToggle: () => void,
    title: string,
    subtitle: string
  ) => (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.75}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: checked ? '#EEF2FF' : '#F8FAFC',
        borderWidth: 1,
        borderColor: checked ? '#C7D2FE' : '#E2E8F0',
        marginBottom: 8,
      }}
    >
      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={21}
        color={checked ? '#4F46E5' : '#94A3B8'}
        style={{ marginTop: 1 }}
      />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B' }}>{title}</Text>
        <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{subtitle}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* 1. KAYITLI EĞİTİM-ÖĞRETİM YILLARI */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 14,
          padding: 14,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          marginBottom: 14,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="calendar" size={20} color="#4F46E5" />
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#1E293B' }}>
              Eğitim-Öğretim Yılları ({years.length})
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setActiveTab('alumni')}
            style={{
              backgroundColor: '#FEF3C7',
              borderColor: '#FDE68A',
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Ionicons name="ribbon" size={14} color="#B45309" />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#92400E' }}>Mezunlar Havuzu →</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator size="small" color="#4F46E5" style={{ marginVertical: 14 }} />
        ) : (
          years.map((y) => (
            <View
              key={y.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: 10,
                borderRadius: 10,
                backgroundColor: y.isActive ? '#EEF2FF' : '#F8FAFC',
                borderWidth: 1,
                borderColor: y.isActive ? '#A5B4FC' : '#E2E8F0',
                marginBottom: 8,
              }}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E293B' }}>{y.code}</Text>
                  {y.isActive && (
                    <View style={{ backgroundColor: '#10B981', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>AKTİF DÖNEM</Text>
                    </View>
                  )}
                  {y.isLocked && (
                    <View style={{ backgroundColor: '#E2E8F0', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#475569' }}>🔒 ARŞİV KİLİTLİ</Text>
                    </View>
                  )}
                </View>
                <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 3 }}>
                  {y.classCount ?? 0} şube • {y.studentCount ?? 0} öğrenci kaydı
                </Text>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => handleToggleLock(y)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#CBD5E1',
                  }}
                >
                  <Ionicons name={y.isLocked ? 'lock-closed' : 'lock-open-outline'} size={15} color="#475569" />
                </TouchableOpacity>
                {!y.isActive && (
                  <TouchableOpacity
                    onPress={() => handleActivate(y.code)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: '#4F46E5',
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' }}>Aktif Yap</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))
        )}

        {/* Yeni Yıl Ekle */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <TextInput
            value={newYearCode}
            onChangeText={setNewYearCode}
            placeholder="Yeni yıl kodu (ör: 2027-2028)"
            placeholderTextColor="#94A3B8"
            style={{
              flex: 1,
              backgroundColor: '#F8FAFC',
              borderWidth: 1,
              borderColor: '#CBD5E1',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 8,
              fontSize: 13,
              color: '#0F172A',
            }}
          />
          <TouchableOpacity
            onPress={handleCreateYear}
            disabled={creatingYear || !newYearCode.trim()}
            style={{
              backgroundColor: '#0F172A',
              borderRadius: 10,
              paddingHorizontal: 14,
              justifyContent: 'center',
              opacity: creatingYear || !newYearCode.trim() ? 0.5 : 1,
            }}
          >
            {creatingYear ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 }}>+ Dönem Ekle</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. YIL SONU AKTARIM SİHİRBAZI */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 14,
          padding: 14,
          borderWidth: 1,
          borderColor: '#C7D2FE',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Ionicons name="swap-vertical" size={22} color="#4F46E5" />
          <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#1E293B' }}>
            Yıl Sonu Aktarım Sihirbazı (Sadece Admin)
          </Text>
        </View>
        <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 12 }}>
          Sene sonunda öğrencileri bir üst sınıfa aktarın, 12. sınıfları Mezun havuzuna taşıyın ve mevcut yılı salt-okunur arşivleyin.
        </Text>

        {/* Kaynak & Hedef Yıl */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Kaynak Dönem</Text>
            <TextInput
              value={sourceYear}
              onChangeText={setSourceYear}
              placeholder="2026-2027"
              style={{
                backgroundColor: '#F8FAFC',
                borderWidth: 1,
                borderColor: '#CBD5E1',
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 13,
                fontWeight: '700',
                color: '#0F172A',
              }}
            />
          </View>
          <View style={{ justifyContent: 'center', paddingTop: 18 }}>
            <Ionicons name="arrow-forward" size={18} color="#4F46E5" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Hedef Yeni Dönem</Text>
            <TextInput
              value={targetYear}
              onChangeText={setTargetYear}
              placeholder="2027-2028"
              style={{
                backgroundColor: '#EEF2FF',
                borderWidth: 1,
                borderColor: '#A5B4FC',
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 13,
                fontWeight: '700',
                color: '#312E81',
              }}
            />
          </View>
        </View>

        {/* Seçenekler */}
        {renderCheck(
          promoteStudents,
          () => setPromoteStudents((v) => !v),
          'Öğrencileri 1 Üst Sınıfa Aktar (9→10, 10→11, 11→12)',
          'Önceki dönemin sınıf/not/optik geçmişi korunarak yeni yıla üst sınıf kaydı açılır.'
        )}
        {renderCheck(
          graduateFinalGrade,
          () => setGraduateFinalGrade((v) => !v),
          '12. Sınıfları Mezun (GRADUATED) Olarak İşaretle',
          'Kayıtları silinmez; mezuniyet yılı ve şubesiyle Mezunlar Havuzuna aktarılır.'
        )}
        {renderCheck(
          copyClasses,
          () => setCopyClasses((v) => !v),
          'Şube Yapısını Yeni Döneme Oluştur',
          'Aktarılan öğrencilerin hedef şubeleri yeni eğitim yılı altında otomatik açılır.'
        )}
        {renderCheck(
          copyDuties,
          () => setCopyDuties((v) => !v),
          'Nöbet Yerlerini & Atamalarını Kopyala',
          'Öğretmenlerin mevcut nöbet gün ve yer tanımları yeni yıla şablon olarak taşınır.'
        )}
        {renderCheck(
          copyYearlyPlans,
          () => setCopyYearlyPlans((v) => !v),
          'Yıllık Planları Yeni Yıla Taşı (+1 Yıl)',
          'Mevcut yıllık plan kazanım ve konuları tarihler +1 yıl kaydırılarak kopyalanır.'
        )}
        {renderCheck(
          copySchedules,
          () => setCopySchedules((v) => !v),
          'Haftalık Ders Programını Şablon Olarak Kopyala',
          'Yeni yılda sıfırdan program yükleyecekseniz kapalı bırakabilirsiniz.'
        )}
        {renderCheck(
          lockSourceYear,
          () => setLockSourceYear((v) => !v),
          'Kaynak Dönemi Salt-Okunur Arşiv Olarak Kilitle',
          'Geçmiş dönem verilerinin yanlışlıkla değiştirilmesini önler.'
        )}
        {renderCheck(
          activateTargetYear,
          () => setActivateTargetYear((v) => !v),
          'Aktarım Sonrası Yeni Dönemi Aktif Yap',
          'Tüm öğretmen, öğrenci ve idareci ekranları otomatik olarak yeni döneme geçer.'
        )}

        {/* Önizleme Butonu */}
        <TouchableOpacity
          onPress={handleLoadPreview}
          disabled={loadingPreview}
          style={{
            backgroundColor: '#EEF2FF',
            borderWidth: 1,
            borderColor: '#A5B4FC',
            borderRadius: 10,
            paddingVertical: 11,
            alignItems: 'center',
            marginTop: 4,
            marginBottom: 10,
          }}
        >
          {loadingPreview ? (
            <ActivityIndicator size="small" color="#4F46E5" />
          ) : (
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#4338CA' }}>
              🔍 Aktarım Önizlemesini Hazırla & İstisnaları Seç
            </Text>
          )}
        </TouchableOpacity>

        {/* Önizleme Sonucu */}
        {preview && (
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
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A', marginBottom: 6 }}>
              Aktarım Özeti ({preview.sourceYear} → {preview.targetYear})
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#166534' }}>
                  Terfi: {Math.max(0, preview.promoteCount - excludedIds.length)}
                </Text>
              </View>
              <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#92400E' }}>
                  Mezun: {preview.graduateCount}
                </Text>
              </View>
              <View style={{ backgroundColor: '#E0E7FF', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#3730A3' }}>
                  Sınıf Tekrarı: {repeatingIds.length}
                </Text>
              </View>
              <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#991B1B' }}>
                  Hariç: {excludedIds.length}
                </Text>
              </View>
            </View>

            {preview.classMappings.map((cm) => {
              const isExpanded = expandedClass === cm.sourceClass;
              return (
                <View
                  key={cm.sourceClass}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 10,
                    padding: 10,
                    borderWidth: 1,
                    borderColor: cm.isGraduating ? '#FDE68A' : '#E2E8F0',
                    marginBottom: 8,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => setExpandedClass(isExpanded ? null : cm.sourceClass)}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>{cm.sourceClass}</Text>
                      <Ionicons name="arrow-forward" size={14} color="#64748B" />
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '800',
                          color: cm.isGraduating ? '#B45309' : '#059669',
                        }}
                      >
                        {cm.targetClass}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#64748B' }}>
                        {cm.studentCount} öğrenci
                      </Text>
                      <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color="#64748B" />
                    </View>
                  </TouchableOpacity>

                  {isExpanded && (
                    <View style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 6 }}>
                      {cm.students.map((st) => {
                        const isRepeat = repeatingIds.includes(st.id);
                        const isExcl = excludedIds.includes(st.id);
                        return (
                          <View
                            key={st.id}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              paddingVertical: 5,
                              borderBottomWidth: 1,
                              borderBottomColor: '#F8FAFC',
                            }}
                          >
                            <Text style={{ fontSize: 12, color: '#334155', flex: 1 }} numberOfLines={1}>
                              {st.studentNumber} • {st.fullName}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <TouchableOpacity
                                onPress={() => toggleRepeating(st.id)}
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 3,
                                  borderRadius: 6,
                                  backgroundColor: isRepeat ? '#4F46E5' : '#F1F5F9',
                                }}
                              >
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: isRepeat ? '#FFFFFF' : '#475569' }}>
                                  Tekrar
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => toggleExcluded(st.id)}
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 3,
                                  borderRadius: 6,
                                  backgroundColor: isExcl ? '#DC2626' : '#F1F5F9',
                                }}
                              >
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: isExcl ? '#FFFFFF' : '#475569' }}>
                                  Hariç
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Aktarımı Başlat */}
        <TouchableOpacity
          onPress={confirmExecute}
          disabled={executing}
          style={{
            backgroundColor: '#059669',
            borderRadius: 12,
            paddingVertical: 13,
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 8,
            opacity: executing ? 0.6 : 1,
          }}
        >
          {executing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="checkmark-done-circle" size={20} color="#FFFFFF" />
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#FFFFFF' }}>
                Yıl Sonu Aktarımını Başlat
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}
