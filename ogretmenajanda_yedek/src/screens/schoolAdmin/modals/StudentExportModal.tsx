import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as XLSX from 'xlsx';
import { saveAndShareWorkbook } from '../../../utils/excelService';

interface StudentExportModalProps {
  visible: boolean;
  onClose: () => void;
  school: any;
  students: any[];
  classes: any[];
  schedules?: any[];
  teachers?: any[];
}

export function StudentExportModal({
  visible,
  onClose,
  school,
  students,
  classes,
  schedules = [],
  teachers = [],
}: StudentExportModalProps) {
  // Seçilen Kademeler (Örn: "9", "10", "11", "12")
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  // Seçilen Şubeler (Örn: "9-A", "10-B")
  const [selectedClassNames, setSelectedClassNames] = useState<string[]>([]);

  // Dışa Aktarma Format Seçenekleri
  const [exportStructure, setExportStructure] = useState<'single_sheet' | 'multi_sheet'>('single_sheet');
  const [includeSchoolHeader, setIncludeSchoolHeader] = useState<boolean>(true);
  const [includeCounselor, setIncludeCounselor] = useState<boolean>(true);
  const [includeScheduleSummary, setIncludeScheduleSummary] = useState<boolean>(false);
  const [includeGradeGridColumns, setIncludeGradeGridColumns] = useState<boolean>(true);
  const [gridColumnCount, setGridColumnCount] = useState<number>(5); // 3, 5, 10 boş değerlendirme sütunu

  // Mevcut tüm sınıfları ve kademeleri çıkar
  const availableClasses = useMemo(() => {
    const map = new Map<string, { className: string; grade: string; section: string; count: number }>();
    
    classes.forEach((c: any) => {
      const g = String(c.grade || '').trim();
      const s = String(c.section || '').trim().toUpperCase();
      if (g && s) {
        const cName = `${g}-${s}`;
        const cnt = students.filter(
          (st: any) => String(st.grade || '').trim() === g && String(st.section || '').trim().toUpperCase() === s
        ).length;
        map.set(cName, { className: cName, grade: g, section: s, count: cnt });
      }
    });

    students.forEach((st: any) => {
      const g = String(st.grade || '').trim();
      const s = String(st.section || '').trim().toUpperCase();
      if (g && s) {
        const cName = `${g}-${s}`;
        if (!map.has(cName)) {
          const cnt = students.filter(
            (o: any) => String(o.grade || '').trim() === g && String(o.section || '').trim().toUpperCase() === s
          ).length;
          map.set(cName, { className: cName, grade: g, section: s, count: cnt });
        }
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const gA = parseInt(a.grade, 10) || 0;
      const gB = parseInt(b.grade, 10) || 0;
      if (gA !== gB) return gA - gB;
      return a.section.localeCompare(b.section, 'tr');
    });
  }, [classes, students]);

  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    availableClasses.forEach((c) => set.add(c.grade));
    return Array.from(set).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
  }, [availableClasses]);

  // Kademe filtre tıklaması
  const toggleGrade = (grade: string) => {
    setSelectedGrades((prev) => {
      const exists = prev.includes(grade);
      const nextGrades = exists ? prev.filter((g) => g !== grade) : [...prev, grade];

      // O kademedeki tüm sınıfları da seç veya çıkar
      const gradeClasses = availableClasses.filter((c) => c.grade === grade).map((c) => c.className);
      if (exists) {
        setSelectedClassNames((curr) => curr.filter((cn) => !gradeClasses.includes(cn)));
      } else {
        setSelectedClassNames((curr) => Array.from(new Set([...curr, ...gradeClasses])));
      }
      return nextGrades;
    });
  };

  // Sınıf filtre tıklaması
  const toggleClass = (className: string) => {
    setSelectedClassNames((prev) => {
      return prev.includes(className)
        ? prev.filter((c) => c !== className)
        : [...prev, className];
    });
  };

  const handleSelectAll = () => {
    setSelectedGrades(availableGrades);
    setSelectedClassNames(availableClasses.map((c) => c.className));
  };

  const handleClearSelection = () => {
    setSelectedGrades([]);
    setSelectedClassNames([]);
  };

  // Sınıfın Rehber Öğretmenini Bul
  const getCounselorForClass = (className: string) => {
    // 1. Önce teachers listesinden counselor_class kontrolü
    const matched = teachers.find(
      (t: any) =>
        t.counselorClass &&
        String(t.counselorClass).trim().toUpperCase() === className.trim().toUpperCase()
    );
    if (matched) return matched.fullName || matched.name;

    // 2. Class objesinden counselorName
    const cObj = classes.find(
      (c: any) => `${c.grade}-${c.section}`.toUpperCase() === className.trim().toUpperCase()
    );
    if (cObj?.counselorTeacherName) return cObj.counselorTeacherName;

    return 'Belirtilmedi';
  };

  // Sınıfın Haftalık Ders Programı Özeti
  const getScheduleSummaryForClass = (className: string) => {
    const classSchedules = schedules.filter((s: any) => {
      const cName = s.className || (s.grade && s.section ? `${s.grade}-${s.section}` : s.grade || '');
      return String(cName).trim().toUpperCase() === className.trim().toUpperCase();
    });

    if (classSchedules.length === 0) return 'Program Tanımlanmamış';

    // Dersler ve öğretmenleri grupla
    const map = new Map<string, string>();
    classSchedules.forEach((s: any) => {
      const lName = s.lessonName || 'Ders';
      const tName = s.teacherName || 'Öğretmen';
      map.set(lName, tName);
    });

    return Array.from(map.entries())
      .map(([l, t]) => `${l} (${t})`)
      .join(' • ');
  };

  // EXCEL ÜRETME & İNDİRME
  const handleExportExcel = async () => {
    // Seçili sınıfları al
    const targetClasses = availableClasses.filter((c) => {
      if (selectedClassNames.length > 0) return selectedClassNames.includes(c.className);
      if (selectedGrades.length > 0) return selectedGrades.includes(c.grade);
      return true; // Hiçbiri seçili değilse tümünü al
    });

    if (targetClasses.length === 0) {
      Alert.alert('Uyarı', 'Lütfen dışa aktarılacak en az bir sınıf veya kademe seçiniz.');
      return;
    }

    const schoolName = school?.name || 'Okul Müdürlüğü';
    const schoolCode = school?.code || '';
    const dateStr = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const wb = XLSX.utils.book_new();

    const generateClassSheetData = (c: any) => {
      const classStudents = students
        .filter(
          (st: any) =>
            String(st.grade || '').trim() === c.grade &&
            String(st.section || '').trim().toUpperCase() === c.section
        )
        .sort((a: any, b: any) => {
          const numA = parseInt(a.studentNumber, 10);
          const numB = parseInt(b.studentNumber, 10);
          if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
          return (a.fullName || '').localeCompare(b.fullName || '', 'tr');
        });

      const rows: any[][] = [];

      // 1. Tepe Başlık (Okul Adı)
      if (includeSchoolHeader) {
        rows.push([`🏫 ${schoolName.toUpperCase()}`]);
        rows.push([`Tarih: ${dateStr}`, schoolCode ? `Kurum Kodu: ${schoolCode}` : '']);
        rows.push([]);
      }

      // 2. Sınıf Başlığı ve Rehber Öğretmen
      const counselor = getCounselorForClass(c.className);
      rows.push([
        `Sınıf / Şube: ${c.className}`,
        includeCounselor ? `Sınıf Rehber Öğretmeni: ${counselor}` : '',
        `Mevcut: ${classStudents.length} Öğrenci`,
      ]);

      // 3. Ders Programı Özeti
      if (includeScheduleSummary) {
        const schedSummary = getScheduleSummaryForClass(c.className);
        rows.push([`Dersler & Öğretmenler: ${schedSummary}`]);
      }

      rows.push([]); // Boşluk

      // 4. Tablo Başlıkları
      const headerRow = ['Sıra No', 'Öğrenci No', 'Adı Soyadı', 'Cinsiyet', 'Veli Telefonu'];
      if (includeGradeGridColumns) {
        for (let i = 1; i <= gridColumnCount; i++) {
          headerRow.push(`Puan / Not ${i}`);
        }
      }
      headerRow.push('İmza / Açıklama');
      rows.push(headerRow);

      // 5. Öğrenci Satırları
      classStudents.forEach((st: any, idx: number) => {
        const row = [
          idx + 1,
          st.studentNumber || '—',
          st.fullName || '—',
          st.gender ? (st.gender === 'E' || st.gender === 'Erkek' ? 'Kız' : 'Erkek') : '—',
          st.parentPhone || st.phone || '—',
        ];

        // Boş puan / not kutucukları (kenarlıklı doldurulabilir alanlar)
        if (includeGradeGridColumns) {
          for (let i = 1; i <= gridColumnCount; i++) {
            row.push(''); // Boş hücre
          }
        }
        row.push(''); // İmza alanı
        rows.push(row);
      });

      return rows;
    };

    if (exportStructure === 'multi_sheet') {
      // Her sınıf için ayrı bir çalışma sayfası (Sheet)
      targetClasses.forEach((c) => {
        const rows = generateClassSheetData(c);
        const ws = XLSX.utils.aoa_to_sheet(rows);

        // Sütun Genişlikleri
        ws['!cols'] = [
          { wch: 8 },  // Sıra No
          { wch: 12 }, // No
          { wch: 28 }, // Adı Soyadı
          { wch: 10 }, // Cinsiyet
          { wch: 16 }, // Veli Tel
        ];
        if (includeGradeGridColumns) {
          for (let i = 1; i <= gridColumnCount; i++) {
            ws['!cols'].push({ wch: 14 }); // Boş Puan/Not sütunu
          }
        }
        ws['!cols'].push({ wch: 20 }); // İmza

        // Sheet ismini temizle (en fazla 31 karakter, geçersiz karakterleri temizle)
        const sheetName = c.className.replace(/[:\\/?*\[\]]/g, '').slice(0, 31);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });
    } else {
      // Tüm seçilen sınıflar TEK bir sayfada alt alta
      const allRows: any[][] = [];

      if (includeSchoolHeader) {
        allRows.push([`🏫 ${schoolName.toUpperCase()} - ÖĞRENCİ LİSTESİ`]);
        allRows.push([`Tarih: ${dateStr}`, schoolCode ? `Kurum Kodu: ${schoolCode}` : '']);
        allRows.push([`Dışa Aktarılan Sınıf Sayısı: ${targetClasses.length}`]);
        allRows.push([]);
      }

      targetClasses.forEach((c, cIdx) => {
        const classStudents = students
          .filter(
            (st: any) =>
              String(st.grade || '').trim() === c.grade &&
              String(st.section || '').trim().toUpperCase() === c.section
          )
          .sort((a: any, b: any) => {
            const numA = parseInt(a.studentNumber, 10);
            const numB = parseInt(b.studentNumber, 10);
            if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
            return (a.fullName || '').localeCompare(b.fullName || '', 'tr');
          });

        const counselor = getCounselorForClass(c.className);

        // Sınıf Ayracı Başlığı
        allRows.push([`═══════════════════════════════════════════════════════════════════════`]);
        allRows.push([
          `📚 SINIF: ${c.className}`,
          includeCounselor ? `Rehber Öğretmen: ${counselor}` : '',
          `Mevcut: ${classStudents.length} Öğrenci`,
        ]);

        if (includeScheduleSummary) {
          const schedSummary = getScheduleSummaryForClass(c.className);
          allRows.push([`Dersler: ${schedSummary}`]);
        }
        allRows.push([]);

        // Başlık
        const headerRow = ['Sıra No', 'Sınıf', 'Öğrenci No', 'Adı Soyadı', 'Cinsiyet', 'Veli Tel'];
        if (includeGradeGridColumns) {
          for (let i = 1; i <= gridColumnCount; i++) {
            headerRow.push(`Puan / Not ${i}`);
          }
        }
        headerRow.push('İmza / Açıklama');
        allRows.push(headerRow);

        // Öğrenciler
        classStudents.forEach((st: any, idx: number) => {
          const row = [
            idx + 1,
            c.className,
            st.studentNumber || '—',
            st.fullName || '—',
            st.gender ? (st.gender === 'E' || st.gender === 'Erkek' ? 'Kız' : 'Erkek') : '—',
            st.parentPhone || st.phone || '—',
          ];
          if (includeGradeGridColumns) {
            for (let i = 1; i <= gridColumnCount; i++) {
              row.push('');
            }
          }
          row.push('');
          allRows.push(row);
        });

        allRows.push([]); // Sınıflar arası boşluk
      });

      const ws = XLSX.utils.aoa_to_sheet(allRows);
      ws['!cols'] = [
        { wch: 8 },  // Sıra No
        { wch: 10 }, // Sınıf
        { wch: 12 }, // No
        { wch: 28 }, // Adı Soyadı
        { wch: 10 }, // Cinsiyet
        { wch: 16 }, // Veli Tel
      ];
      if (includeGradeGridColumns) {
        for (let i = 1; i <= gridColumnCount; i++) {
          ws['!cols'].push({ wch: 14 });
        }
      }
      ws['!cols'].push({ wch: 20 });

      XLSX.utils.book_append_sheet(wb, ws, 'Öğrenci Listeleri');
    }

    try {
      const fileName = `Ogrenci_Listesi_${targetClasses.length}_Sinif_${Date.now()}.xlsx`;
      const ok = await saveAndShareWorkbook(wb, fileName);
      if (ok) {
        onClose();
      }
    } catch (e: any) {
      Alert.alert('Hata', 'Excel oluşturulamadı: ' + e?.message);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* HEADER */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.iconWrap}>
                <Ionicons name="document-text" size={20} color="#059669" />
              </View>
              <View>
                <Text style={styles.title}>Öğrenci Listesi Excel Export</Text>
                <Text style={styles.subtitle}>Sınıf & şube seçimi ve özelleştirilebilir rapor formatı</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {/* 1. KADEME VE ŞUBE SEÇİMİ */}
            <View style={styles.sectionBox}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>1. Sınıf Düzeyi & Şube Seçimi</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity onPress={handleSelectAll}>
                    <Text style={styles.actionText}>Tümünü Seç</Text>
                  </TouchableOpacity>
                  <Text style={{ color: '#CBD5E1' }}>•</Text>
                  <TouchableOpacity onPress={handleClearSelection}>
                    <Text style={styles.actionText}>Temizle</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Kademe Filtreleri */}
              <Text style={styles.subLabel}>Kademe:</Text>
              <View style={styles.chipRow}>
                {availableGrades.map((g) => {
                  const isSelected = selectedGrades.includes(g);
                  return (
                    <TouchableOpacity
                      key={g}
                      style={[styles.gradeChip, isSelected && styles.gradeChipActive]}
                      onPress={() => toggleGrade(g)}
                    >
                      <Text style={[styles.gradeChipText, isSelected && styles.gradeChipTextActive]}>
                        {g}. Sınıflar
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Sınıf & Şube Butonları */}
              <Text style={[styles.subLabel, { marginTop: 8 }]}>Şubeler:</Text>
              <View style={styles.classesGrid}>
                {availableClasses.map((c) => {
                  const isSelected =
                    selectedClassNames.includes(c.className) || selectedGrades.includes(c.grade);

                  return (
                    <TouchableOpacity
                      key={c.className}
                      style={[styles.classChip, isSelected && styles.classChipActive]}
                      onPress={() => toggleClass(c.className)}
                    >
                      <Ionicons
                        name={isSelected ? 'checkbox' : 'square-outline'}
                        size={15}
                        color={isSelected ? '#059669' : '#94A3B8'}
                      />
                      <Text style={[styles.classChipText, isSelected && styles.classChipTextActive]}>
                        {c.className}
                      </Text>
                      <Text style={[styles.classChipCount, isSelected && styles.classChipCountActive]}>
                        ({c.count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 2. EXCEL ÇALIŞMA SAYFASI (SHEET) YAPISI */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>2. Sayfa (Sheet) Düzeni</Text>
              <View style={styles.radioGroup}>
                <TouchableOpacity
                  style={[
                    styles.radioOption,
                    exportStructure === 'single_sheet' && styles.radioOptionActive,
                  ]}
                  onPress={() => setExportStructure('single_sheet')}
                >
                  <Ionicons
                    name={exportStructure === 'single_sheet' ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={exportStructure === 'single_sheet' ? '#059669' : '#64748B'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioLabel}>Tek Sayfada Alt Alta (Single Sheet)</Text>
                    <Text style={styles.radioSub}>Seçilen tüm sınıflar tek bir Excel sayfasında toplanır</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.radioOption,
                    exportStructure === 'multi_sheet' && styles.radioOptionActive,
                  ]}
                  onPress={() => setExportStructure('multi_sheet')}
                >
                  <Ionicons
                    name={exportStructure === 'multi_sheet' ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={exportStructure === 'multi_sheet' ? '#059669' : '#64748B'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioLabel}>Her Sınıf Ayrı Sayfada (Multi-Sheet Tabs)</Text>
                    <Text style={styles.radioSub}>Her sınıf için Excel'in altında ayrı bir çalışma sayfası sekmesi açılır</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. BAŞLIK VE İÇERİK SEÇENEKLERİ */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>3. Başlık ve Ek Bilgiler</Text>
              <View style={{ gap: 8 }}>
                <TouchableOpacity
                  style={styles.checkOption}
                  onPress={() => setIncludeSchoolHeader(!includeSchoolHeader)}
                >
                  <Ionicons
                    name={includeSchoolHeader ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={includeSchoolHeader ? '#059669' : '#94A3B8'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkLabel}>Listenin tepesinde Okul Adı & Tarih olsun</Text>
                    <Text style={styles.checkSub}>Resmi okul anteti ve çıktı tarihi yer alır</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.checkOption}
                  onPress={() => setIncludeCounselor(!includeCounselor)}
                >
                  <Ionicons
                    name={includeCounselor ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={includeCounselor ? '#059669' : '#94A3B8'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkLabel}>Sınıf Rehber Öğretmeni bilgisi yer alsın</Text>
                    <Text style={styles.checkSub}>Sınıfın başında sorumlu rehber öğretmenin adı yazılır</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.checkOption}
                  onPress={() => setIncludeScheduleSummary(!includeScheduleSummary)}
                >
                  <Ionicons
                    name={includeScheduleSummary ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={includeScheduleSummary ? '#059669' : '#94A3B8'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkLabel}>Sınıfların ders programı / dersleri de eklensin</Text>
                    <Text style={styles.checkSub}>Sınıfta okutulan dersler ve öğretmenleri özet satır olarak eklenir</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. NOT / PUAN VE DEĞERLENDİRME TABLOSU KENARLIKLARI */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionTitle}>4. Not Girişi & Değerlendirme Çizelgesi</Text>

              <TouchableOpacity
                style={styles.checkOption}
                onPress={() => setIncludeGradeGridColumns(!includeGradeGridColumns)}
              >
                <Ionicons
                  name={includeGradeGridColumns ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={includeGradeGridColumns ? '#059669' : '#94A3B8'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.checkLabel}>Puan, Not veya Yoklama Sütunları Ekle</Text>
                  <Text style={styles.checkSub}>
                    Öğretmenlerin elle not veya yoklama girebilmesi için boş değerlendirme hücreleri oluşturur
                  </Text>
                </View>
              </TouchableOpacity>

              {includeGradeGridColumns && (
                <View style={{ marginTop: 10, paddingLeft: 26, gap: 6 }}>
                  <Text style={styles.subLabel}>Boş Not Sütunu Sayısı:</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {[3, 5, 8, 10].map((cnt) => (
                      <TouchableOpacity
                        key={cnt}
                        style={[
                          styles.countChip,
                          gridColumnCount === cnt && styles.countChipActive,
                        ]}
                        onPress={() => setGridColumnCount(cnt)}
                      >
                        <Text
                          style={[
                            styles.countChipText,
                            gridColumnCount === cnt && styles.countChipTextActive,
                          ]}
                        >
                          {cnt} Sütun
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </View>
          </ScrollView>

          {/* FOOTER ACTION */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.exportBtn} onPress={handleExportExcel}>
              <Ionicons name="download" size={18} color="#FFFFFF" />
              <Text style={styles.exportBtnText}>Excel Raporu Oluştur (.xlsx)</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 10,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  closeBtn: {
    padding: 4,
  },
  sectionBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
  },
  actionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  gradeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  gradeChipActive: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  gradeChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  gradeChipTextActive: {
    color: '#FFFFFF',
  },
  classesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  classChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  classChipActive: {
    borderColor: '#059669',
    backgroundColor: '#ECFDF5',
  },
  classChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  classChipTextActive: {
    color: '#065F46',
  },
  classChipCount: {
    fontSize: 10,
    color: '#64748B',
  },
  classChipCountActive: {
    color: '#059669',
  },
  radioGroup: {
    gap: 8,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
  },
  radioOptionActive: {
    borderColor: '#059669',
    backgroundColor: '#F0FDF4',
  },
  radioLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  radioSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  checkOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 8,
  },
  checkLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  checkSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  countChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  countChipActive: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  countChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  countChipTextActive: {
    color: '#FFFFFF',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    marginTop: 4,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#059669',
  },
  exportBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

