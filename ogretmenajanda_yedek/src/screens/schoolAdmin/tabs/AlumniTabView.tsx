import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SchoolAdminCtx } from '../schoolAdminStyles';
import {
  AlumniItem,
  fetchAlumniList,
  updateAlumniRecord,
} from '../../../services/academicYearService';

export function AlumniTabView({ ctx }: { ctx: SchoolAdminCtx }) {
  const { selectedSchool } = ctx;
  const schoolId = selectedSchool?.id;

  const [loading, setLoading] = useState(false);
  const [alumni, setAlumni] = useState<AlumniItem[]>([]);
  const [graduationYears, setGraduationYears] = useState<string[]>([]);
  const [universities, setUniversities] = useState<string[]>([]);

  // Filtreler
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [universityFilter, setUniversityFilter] = useState<string>('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Düzenleme Modalı
  const [editingItem, setEditingItem] = useState<AlumniItem | null>(null);
  const [editYear, setEditYear] = useState('');
  const [editClass, setEditClass] = useState('');
  const [editUniversity, setEditUniversity] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAlumni = async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await fetchAlumniList(schoolId, {
        graduationYear: selectedYear || undefined,
        university: universityFilter.trim() || undefined,
        department: departmentFilter.trim() || undefined,
        search: searchQuery.trim() || undefined,
      });
      if (res.success && res.data) {
        setAlumni(res.data.alumni || []);
        setGraduationYears(res.data.graduationYears || []);
        setUniversities(res.data.universities || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlumni();
  }, [schoolId, selectedYear]);

  const openEditModal = (item: AlumniItem) => {
    setEditingItem(item);
    setEditYear(item.graduationYear || '');
    setEditClass(item.graduatedClass || '');
    setEditUniversity(item.universityName || '');
    setEditDepartment(item.departmentName || '');
    setEditPhone(item.alumniPhone || '');
    setEditEmail(item.alumniEmail || '');
    setEditNotes(item.alumniNotes || '');
  };

  const handleSaveEdit = async () => {
    if (!schoolId || !editingItem) return;
    setSaving(true);
    try {
      const res = await updateAlumniRecord(schoolId, editingItem.id, {
        graduationYear: editYear,
        graduatedClass: editClass,
        universityName: editUniversity,
        departmentName: editDepartment,
        alumniPhone: editPhone,
        alumniEmail: editEmail,
        alumniNotes: editNotes,
      });
      if (res.success) {
        setEditingItem(null);
        await loadAlumni();
      } else {
        Alert.alert('Hata', res.error || 'Mezun bilgisi güncellenemedi.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (alumni.length === 0) {
      Alert.alert('Bilgi', 'Dışa aktarılacak mezun kaydı bulunamadı.');
      return;
    }
    const headers = ['Ad Soyad', 'Öğrenci No', 'Mezuniyet Yılı', 'Mezun Şube', 'Kazandığı Okul/Üniversite', 'Bölüm', 'Telefon', 'E-Posta', 'Notlar'];
    const escapeCsv = (val?: string | null) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = alumni.map((a) =>
      [
        escapeCsv(a.fullName),
        escapeCsv(a.studentNumber),
        escapeCsv(a.graduationYear),
        escapeCsv(a.graduatedClass),
        escapeCsv(a.universityName),
        escapeCsv(a.departmentName),
        escapeCsv(a.alumniPhone),
        escapeCsv(a.alumniEmail),
        escapeCsv(a.alumniNotes),
      ].join(';')
    );
    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mezunlar_${selectedYear || 'tumu'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      Alert.alert('Mezun Listesi Hazır', `${alumni.length} mezun kaydı filtrelendi. Excel/CSV indirme özelliği web panelinden doğrudan dosya olarak indirilebilir.`);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Üst Arama & Filtre Kartı */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 14,
          padding: 14,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          marginBottom: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="ribbon" size={20} color="#B45309" />
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#1E293B' }}>
              Mezunlar Havuzu ({alumni.length})
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleExportCsv}
            style={{
              backgroundColor: '#ECFDF5',
              borderWidth: 1,
              borderColor: '#A7F3D0',
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Ionicons name="download-outline" size={14} color="#047857" />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#065F46' }}>Etkinlik Listesi (CSV)</Text>
          </TouchableOpacity>
        </View>

        {/* Mezuniyet Yılı Çipleri */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              onPress={() => setSelectedYear('')}
              style={{
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 16,
                backgroundColor: selectedYear === '' ? '#4F46E5' : '#F1F5F9',
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: selectedYear === '' ? '#FFFFFF' : '#475569' }}>
                Tüm Yıllar
              </Text>
            </TouchableOpacity>
            {graduationYears.map((yr) => (
              <TouchableOpacity
                key={yr}
                onPress={() => setSelectedYear(yr)}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: 16,
                  backgroundColor: selectedYear === yr ? '#4F46E5' : '#F1F5F9',
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: selectedYear === yr ? '#FFFFFF' : '#475569' }}>
                  {yr}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {/* Arama, Üniversite ve Bölüm Filtresi */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Ad, soyad veya no ara..."
            placeholderTextColor="#94A3B8"
            style={{
              flex: 1,
              minWidth: 160,
              backgroundColor: '#F8FAFC',
              borderWidth: 1,
              borderColor: '#CBD5E1',
              borderRadius: 9,
              paddingHorizontal: 10,
              paddingVertical: 7,
              fontSize: 12.5,
            }}
          />
          <TextInput
            value={universityFilter}
            onChangeText={setUniversityFilter}
            placeholder="Üniversite filtrele..."
            placeholderTextColor="#94A3B8"
            style={{
              flex: 1,
              minWidth: 150,
              backgroundColor: '#F8FAFC',
              borderWidth: 1,
              borderColor: '#CBD5E1',
              borderRadius: 9,
              paddingHorizontal: 10,
              paddingVertical: 7,
              fontSize: 12.5,
            }}
          />
          <TextInput
            value={departmentFilter}
            onChangeText={setDepartmentFilter}
            placeholder="Bölüm filtrele..."
            placeholderTextColor="#94A3B8"
            style={{
              flex: 1,
              minWidth: 140,
              backgroundColor: '#F8FAFC',
              borderWidth: 1,
              borderColor: '#CBD5E1',
              borderRadius: 9,
              paddingHorizontal: 10,
              paddingVertical: 7,
              fontSize: 12.5,
            }}
          />
          <TouchableOpacity
            onPress={loadAlumni}
            style={{
              backgroundColor: '#4F46E5',
              borderRadius: 9,
              paddingHorizontal: 14,
              justifyContent: 'center',
              paddingVertical: 8,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 }}>Filtrele</Text>
          </TouchableOpacity>
        </View>

        {universities.length > 0 && (
          <Text style={{ fontSize: 11, color: '#64748B', marginTop: 8 }}>
            Kayıtlı Üniversiteler: {universities.slice(0, 6).join(', ')}{universities.length > 6 ? '...' : ''}
          </Text>
        )}
      </View>

      {/* Mezun Listesi */}
      {loading ? (
        <ActivityIndicator size="large" color="#4F46E5" style={{ marginTop: 28 }} />
      ) : alumni.length === 0 ? (
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' }}>
          <Ionicons name="school-outline" size={38} color="#94A3B8" />
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#475569', marginTop: 8 }}>
            Mezun Kaydı Bulunamadı
          </Text>
          <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', marginTop: 4 }}>
            Yıl sonu aktarım sihirbazıyla 12. sınıfları mezun ettiğinizde öğrenciler burada listelenir.
          </Text>
        </View>
      ) : (
        alumni.map((item) => (
          <View
            key={item.id}
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 12,
              padding: 12,
              borderWidth: 1,
              borderColor: '#E2E8F0',
              marginBottom: 8,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>{item.fullName}</Text>
                {item.graduationYear && (
                  <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#92400E' }}>
                      🎓 {item.graduationYear}
                    </Text>
                  </View>
                )}
                {item.graduatedClass && (
                  <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#4338CA' }}>
                      {item.graduatedClass}
                    </Text>
                  </View>
                )}
              </View>

              {(item.universityName || item.departmentName) ? (
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#047857', marginTop: 4 }}>
                  🏛️ {[item.universityName, item.departmentName].filter(Boolean).join(' • ')}
                </Text>
              ) : (
                <Text style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 4 }}>
                  Kazandığı okul / bölüm henüz girilmemiş
                </Text>
              )}

              <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 3 }}>
                No: {item.studentNumber}
                {item.alumniPhone ? `  •  📞 ${item.alumniPhone}` : ''}
                {item.alumniEmail ? `  •  ✉️ ${item.alumniEmail}` : ''}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => openEditModal(item)}
              style={{
                backgroundColor: '#EEF2FF',
                borderWidth: 1,
                borderColor: '#C7D2FE',
                borderRadius: 9,
                paddingHorizontal: 10,
                paddingVertical: 7,
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#4338CA' }}>Düzenle</Text>
            </TouchableOpacity>
          </View>
        ))
      )}

      {/* Mezun Bilgisi Düzenleme Modalı */}
      <Modal visible={!!editingItem} transparent animationType="fade" onRequestClose={() => setEditingItem(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 4 }}>
              Mezun Bilgilerini Düzenle
            </Text>
            <Text style={{ fontSize: 12.5, color: '#64748B', marginBottom: 12 }}>
              {editingItem?.fullName} ({editingItem?.studentNumber})
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>Mezuniyet Yılı</Text>
                <TextInput
                  value={editYear}
                  onChangeText={setEditYear}
                  placeholder="2025-2026"
                  style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>Mezun Şube</Text>
                <TextInput
                  value={editClass}
                  onChangeText={setEditClass}
                  placeholder="12-A"
                  style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13 }}
                />
              </View>
            </View>

            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>Kazandığı Üniversite / Okul</Text>
            <TextInput
              value={editUniversity}
              onChangeText={setEditUniversity}
              placeholder="Örn: İTÜ, ODTÜ, Hacettepe Üniversitesi..."
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13, marginBottom: 8 }}
            />

            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>Kazandığı Bölüm</Text>
            <TextInput
              value={editDepartment}
              onChangeText={setEditDepartment}
              placeholder="Örn: Bilgisayar Mühendisliği, Tıp..."
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13, marginBottom: 8 }}
            />

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>İletişim Tel</Text>
                <TextInput
                  value={editPhone}
                  onChangeText={setEditPhone}
                  placeholder="05..."
                  style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>E-Posta</Text>
                <TextInput
                  value={editEmail}
                  onChangeText={setEditEmail}
                  placeholder="ornek@mail.com"
                  style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13 }}
                />
              </View>
            </View>

            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 3 }}>Etkinlik / Notlar</Text>
            <TextInput
              value={editNotes}
              onChangeText={setEditNotes}
              placeholder="Mezun buluşması notları..."
              multiline
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8, fontSize: 13, minHeight: 56, marginBottom: 14 }}
            />

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setEditingItem(null)}
                style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9, backgroundColor: '#F1F5F9' }}
              >
                <Text style={{ fontWeight: '700', color: '#475569' }}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveEdit}
                disabled={saving}
                style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 9, backgroundColor: '#4F46E5' }}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>Kaydet</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
