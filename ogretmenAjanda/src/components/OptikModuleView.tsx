import { Ionicons } from '@expo/vector-icons';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  Switch,
  Platform,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { apiRequest, getActiveSchoolId } from '../services/apiClient';
import { showAlert, showConfirm } from '../utils/webAlertPolyfill';
import {
  downloadAnswerKeyExcelTemplate,
  printOptikAnswerKeyPdf,
  parseAnswerKeyExcelArrayBuffer,
  exportOptikResultsToExcel,
  printOptikResultsTablePdf,
  printOptikStudentReportsPdf,
  printOptikChartsPdf,
  printOptikQuestionsPdf,
  findLessonResultForStudent,
  readTextWithEncodingAutoDetect,
  normalizeLessonKeyFront,
} from './optik/optikExportAndExcelHelpers';
import { MgtestBridgeModal } from './optik/MgtestBridgeModal';

export const parseColInput = (val: any, defaultVal = 0): number => {
  if (val === '' || val === null || val === undefined) return defaultVal;
  const num = parseInt(String(val), 10);
  return isNaN(num) ? defaultVal : num;
};

export const getCanonicalLessonKeyFront = (raw?: string): string => {
  const norm = normalizeLessonKeyFront(raw).replace(/[^A-Z0-9]/g, '');
  if (!norm) return '';
  if (norm === 'TEMELMATEMATIK' || norm === 'TYTMATEMATIK' || norm === 'AYTMATEMATIK' || norm === 'MATEMATIK' || norm === 'MAT' || norm === 'MAT1') {
    return 'MATEMATIK';
  }
  if (norm === 'TURKDILIVEEDEBIYATI' || norm === 'TURKDILI' || norm === 'EDEBIYAT' || norm === 'TDE') {
    return 'EDEBIYAT';
  }
  if (norm === 'TURKCE' || norm === 'TYTTURKCE' || norm === 'TRK') {
    return 'TURKCE';
  }
  if (norm.includes('INKILAP')) {
    return 'INKILAP';
  }
  if (norm.startsWith('DIN') || norm === 'DKAB') {
    return 'DIN';
  }
  if (norm === 'YABANCIDIL' || norm === 'INGILIZCE' || norm === 'ING') {
    return 'INGILIZCE';
  }
  if (norm.startsWith('FELSEFE') || norm === 'FLSF' || norm === 'FEL') {
    return 'FELSEFE';
  }
  if (norm.startsWith('SOSYAL') || norm === 'SOS') {
    return 'SOSYAL';
  }
  if (norm === 'FENBILIMLERI' || norm === 'FENBILGISI' || norm === 'FEN') {
    return 'FEN';
  }
  if (norm === 'FIZIK' || norm === 'FZK' || norm === 'FIZ') {
    return 'FIZIK';
  }
  if (norm === 'KIMYA' || norm === 'KMY' || norm === 'KIM') {
    return 'KIMYA';
  }
  if (norm === 'BIYOLOJI' || norm === 'BYL' || norm === 'BIY') {
    return 'BIYOLOJI';
  }
  if (norm === 'COGRAFYA' || norm === 'CGRFY' || norm === 'COG' || norm === 'COGRAFYA1') {
    return 'COGRAFYA';
  }
  if (norm === 'TARIH' || norm === 'TRH' || norm === 'TAR' || norm === 'TARIH1') {
    return 'TARIH';
  }
  return norm;
};

export const areLessonNamesEquivalentFront = (a?: string, b?: string): boolean => {
  const normA = normalizeLessonKeyFront(a);
  const normB = normalizeLessonKeyFront(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const canA = getCanonicalLessonKeyFront(a);
  const canB = getCanonicalLessonKeyFront(b);
  return Boolean(canA && canA === canB);
};

export const matchFormLessonForExamLesson = (
  examLesson: any,
  examIdx: number,
  formLessons: any[],
  allExamLessons: any[]
): any | null => {
  if (!Array.isArray(formLessons) || formLessons.length === 0 || !examLesson) return null;

  // 1. Birebir normalize isim eşleşmesi
  const exact = formLessons.find(
    (fd) => normalizeLessonKeyFront(fd.dersAdi) === normalizeLessonKeyFront(examLesson.dersAdi)
  );
  if (exact) return exact;

  // 2. Kanonik / eş anlamlı ders adı eşleşmesi (Örn: "Matematik" <-> "Temel Matematik", "KMY" <-> "Kimya")
  const equiv = formLessons.find((fd) => areLessonNamesEquivalentFront(fd.dersAdi, examLesson.dersAdi));
  if (equiv) return equiv;

  // 3. Eğer formda tek blok "Sosyal Bilimler" veya "Fen Bilimleri" varsa alt dersin blok içi ofsetini hesapla
  const examGroupCan = getCanonicalLessonKeyFront(examLesson.dersGrubu || '');
  const examCan = getCanonicalLessonKeyFront(examLesson.dersAdi);
  const isSosyalSub = examGroupCan === 'SOSYAL' || ['TARIH', 'COGRAFYA', 'FELSEFE', 'DIN'].includes(examCan);
  const isFenSub = examGroupCan === 'FEN' || ['FIZIK', 'KIMYA', 'BIYOLOJI'].includes(examCan);

  if (isSosyalSub || isFenSub) {
    const targetGroupCan = isSosyalSub ? 'SOSYAL' : 'FEN';
    const compositeBlock = formLessons.find(
      (fd) => getCanonicalLessonKeyFront(fd.dersAdi) === targetGroupCan && (fd.karakterSayisi || 0) >= 15
    );
    if (compositeBlock) {
      let offset = 0;
      for (let i = 0; i < examIdx; i++) {
        const prevEx = allExamLessons[i];
        const prevGroupCan = getCanonicalLessonKeyFront(prevEx?.dersGrubu || '');
        const prevCan = getCanonicalLessonKeyFront(prevEx?.dersAdi);
        const prevSameGroup = isSosyalSub
          ? prevGroupCan === 'SOSYAL' || ['TARIH', 'COGRAFYA', 'FELSEFE', 'DIN'].includes(prevCan)
          : prevGroupCan === 'FEN' || ['FIZIK', 'KIMYA', 'BIYOLOJI'].includes(prevCan);
        if (prevSameGroup) {
          offset += Number(prevEx?.soruSayisi || 0);
        }
      }
      return {
        ...compositeBlock,
        dersAdi: examLesson.dersAdi,
        baslangicSutun: Number(compositeBlock.baslangicSutun || 0) + offset,
        karakterSayisi: Number(examLesson.soruSayisi || 20),
        _fromCompositeBlock: compositeBlock.dersAdi,
      };
    }
  }

  // 4. Sadece aynı indexteki form dersi sınavdaki başka bir derse ait değilse sıra bazlı eşleştir
  if (examIdx < formLessons.length) {
    const candidate = formLessons[examIdx];
    const belongsToOtherExamLesson = allExamLessons.some(
      (otherEx, otherIdx) =>
        otherIdx !== examIdx && areLessonNamesEquivalentFront(candidate.dersAdi, otherEx.dersAdi)
    );
    if (!belongsToOtherExamLesson) {
      return candidate;
    }
  }

  return null;
};

export interface OptikModuleViewProps {
  schoolId?: string;
  mode: 'admin' | 'teacher' | 'student';
  studentNumber?: string;
  canUseMgtest?: boolean;
}

/**
 * .FMT formatını istemci tarafında anında çözen yardımcı algoritma.
 * Oturum düşmesi veya çevrimdışı olma durumunda tam koruma sağlar.
 */
function parseFmtLocally(fmtContent: string, existingFormName?: string) {
  const lines = fmtContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  let numaraBaslangic = 1, numaraUzunluk = 5;
  let adSoyadBaslangic = 6, adSoyadUzunluk = 20;
  let adSoyadAyriMi = false, soyadBaslangic = 16, soyadUzunluk = 10;
  let sinifBaslangic = 26, sinifUzunluk = 0;
  let kitapcikTuruBaslangic = 30, kitapcikTuruUzunluk = 1;
  const dersler: any[] = [];
  let currentTxtCol = 1;
  let explicitNoFound = false;
  let sira = 1;

  for (const line of lines) {
    const parts = line.split('=').map((p) => p.trim());
    if (parts.length >= 4 && !isNaN(parseInt(parts[0], 10))) {
      const r1 = parseInt(parts[0], 10);
      const r2 = parseInt(parts[1], 10);
      const c1 = parseInt(parts[2], 10);
      const c2 = parseInt(parts[3], 10);
      const direction = (parts[4] || 'D').toUpperCase();
      const normCharset = (parts[5] || '').toUpperCase();
      const rawLabel = parts[parts.length - 1] || parts[parts.length - 2] || '';
      const upper = normalizeLessonKeyFront(rawLabel);
      const txtLen = direction === 'D' ? Math.max(1, r2 - r1 + 1) : Math.max(1, c2 - c1 + 1);
      const txtStart = currentTxtCol;
      currentTxtCol += txtLen;

      if (upper.includes('NO') || upper.includes('NUMARA') || upper.includes('OGRE')) {
        numaraBaslangic = txtStart;
        numaraUzunluk = txtLen;
        explicitNoFound = true;
      } else if (upper.includes('AD') || upper.includes('ISIM') || upper.includes('NAME') || upper.includes('ALAN 3')) {
        adSoyadBaslangic = txtStart;
        adSoyadUzunluk = txtLen;
      } else if (upper.includes('SOYAD')) {
        adSoyadAyriMi = true;
        soyadBaslangic = txtStart;
        soyadUzunluk = txtLen;
      } else if (upper.includes('SINIF') || upper.includes('SUBE')) {
        sinifBaslangic = txtStart;
        sinifUzunluk = txtLen;
      } else if (upper.includes('KITAP')) {
        kitapcikTuruBaslangic = txtStart;
        kitapcikTuruUzunluk = txtLen;
      } else if (direction === 'Y' && (normCharset.includes('ABCD') || normCharset.includes('ABC')) && txtLen >= 3) {
        let dAdi = rawLabel;
        let dGrubu: string | undefined;
        if (upper.includes('TURK') || upper === 'TRK') { dAdi = 'Türkçe'; dGrubu = 'Türkçe'; }
        else if (upper.includes('SOS')) { dAdi = 'Sosyal Bilimler'; dGrubu = 'Sosyal Bilimler'; }
        else if (upper.includes('MAT')) { dAdi = 'Temel Matematik'; dGrubu = 'Temel Matematik'; }
        else if (upper.includes('FEN')) { dAdi = 'Fen Bilimleri'; dGrubu = 'Fen Bilimleri'; }
        else if (upper.includes('FIZ') || upper === 'FZK') { dAdi = 'Fizik'; dGrubu = 'Fen Bilimleri'; }
        else if (upper.includes('KIM') || upper === 'KMY') { dAdi = 'Kimya'; dGrubu = 'Fen Bilimleri'; }
        else if (upper.includes('BIY') || upper === 'BYL') { dAdi = 'Biyoloji'; dGrubu = 'Fen Bilimleri'; }
        else if (upper.includes('TAR') || upper === 'TRH') { dAdi = 'Tarih'; dGrubu = 'Sosyal Bilimler'; }
        else if (upper.includes('COG') || upper.includes('CGR')) { dAdi = 'Coğrafya'; dGrubu = 'Sosyal Bilimler'; }
        else if (upper.includes('FEL') || upper.includes('FLS')) { dAdi = 'Felsefe'; dGrubu = 'Sosyal Bilimler'; }
        else if (upper.includes('DIN') || upper === 'DKAB') { dAdi = 'Din Kültürü'; dGrubu = 'Sosyal Bilimler'; }

        dersler.push({
          dersAdi: dAdi,
          dersGrubu: dGrubu,
          baslangicSutun: txtStart,
          karakterSayisi: txtLen,
          siraNo: sira++,
        });
      } else if (!explicitNoFound && normCharset.includes('0123456789') && txtLen >= 3 && txtLen <= 6) {
        numaraBaslangic = txtStart;
        numaraUzunluk = txtLen;
        explicitNoFound = true;
      }
    }
  }

  return {
    formAdi: existingFormName || 'Çözümlenen .FMT Formu',
    numaraBaslangic,
    numaraUzunluk,
    adSoyadBaslangic,
    adSoyadUzunluk,
    adSoyadAyriMi,
    soyadBaslangic,
    soyadUzunluk,
    sinifBaslangic,
    sinifUzunluk,
    kitapcikTuruBaslangic,
    kitapcikTuruUzunluk,
    dersler,
  };
}

export const OptikModuleView: React.FC<OptikModuleViewProps> = ({
  schoolId,
  mode,
  studentNumber,
  canUseMgtest = false,
}) => {
  const [effectiveSchoolId, setEffectiveSchoolId] = useState<string | undefined>(schoolId);

  useEffect(() => {
    if (schoolId) {
      setEffectiveSchoolId(schoolId);
    } else {
      getActiveSchoolId().then((sid) => {
        if (sid) setEffectiveSchoolId(sid);
      });
    }
  }, [schoolId]);

  const [activeSubTab, setActiveSubTab] = useState<'exams' | 'forms' | 'analytics'>('exams');
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [forms, setForms] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [bridgeModalVisible, setBridgeModalVisible] = useState(false);
  const [bridgeExam, setBridgeExam] = useState<any | null>(null);

  // Analitik & Sonuç State
  const [analyticsTab, setAnalyticsTab] = useState<'results' | 'charts' | 'questions'>('results');
  const [examResults, setExamResults] = useState<any[]>([]);
  const [examResultsMeta, setExamResultsMeta] = useState<any | null>(null);
  const [examStats, setExamStats] = useState<any | null>(null);
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedQuestionLesson, setSelectedQuestionLesson] = useState<string>('');
  const [analyticsClassFilter, setAnalyticsClassFilter] = useState<string>('ALL');
  const [analyticsStatsCache, setAnalyticsStatsCache] = useState<Record<string, any>>({});
  const [statsLoading, setStatsLoading] = useState<boolean>(false);

  // Detaylı Tablo Sıralama ve Çoklu Seçim State'leri
  const [sortField, setSortField] = useState<string>('score');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [selectedResultIds, setSelectedResultIds] = useState<string[]>([]);

  // Öğrenci Detaylı Karne Modalı
  const [reportModalData, setReportModalData] = useState<any | null>(null);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  // Form Tanımlama / Düzenleme Modalı (Sütun numaraları dosyada 1'den başlar!)
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingForm, setEditingForm] = useState<any>({
    id: undefined,
    formAdi: '',
    numaraBaslangic: 1,
    numaraUzunluk: 5,
    adSoyadBaslangic: 6,
    adSoyadUzunluk: 20,
    adSoyadAyriMi: false,
    soyadBaslangic: 26,
    soyadUzunluk: 15,
    sinifBaslangic: 26,
    sinifUzunluk: 4,
    kitapcikTuruBaslangic: 30,
    kitapcikTuruUzunluk: 1,
    sampleLine: '00101ALİ YILMAZ          09A AABCDABCDABCDABCDABCDABCDABCDABCDABCDABCD',
    dersler: [
      { dersAdi: 'Türk Dili ve Edebiyatı', baslangicSutun: 31, karakterSayisi: 20, siraNo: 1 },
      { dersAdi: 'Matematik', baslangicSutun: 51, karakterSayisi: 20, siraNo: 2 },
      { dersAdi: 'Fizik', baslangicSutun: 71, karakterSayisi: 10, siraNo: 3 },
    ],
  });
  const [fmtRawInput, setFmtRawInput] = useState('');
  const [showFmtBox, setShowFmtBox] = useState(false);
  const [parsedFmtFields, setParsedFmtFields] = useState<any[]>([]);

  // Optik Form Sihirbazı İlk 5 Satır & Tıklanan Sütun Ölçer (1-Tabanlı)
  const [wizardSampleLines, setWizardSampleLines] = useState<string[]>([
    '00101ALİ YILMAZ          09A AABCDABCDABCDABCDABCDABCDABCDABCDABCDABCD',
  ]);
  const [wizardActiveLineIdx, setWizardActiveLineIdx] = useState<number>(0);
  const [wizardCursorCol, setWizardCursorCol] = useState<number>(1);
  const [wizardSelLen, setWizardSelLen] = useState<number>(1);
  const [wizardRangeAnchorCol, setWizardRangeAnchorCol] = useState<number | null>(null);

  // Sınav Tanımlama / Düzenleme Modalı
  const [examModalVisible, setExamModalVisible] = useState(false);
  const [tytLinkDropdownOpen, setTytLinkDropdownOpen] = useState(false);
  const [pendingExcelKazanimlar, setPendingExcelKazanimlar] = useState<any[]>([]);
  // Toplu Cevap Anahtarı Yapıştırma & Dağıtma Textbox state'leri (Kitapçık türü bazında örn: { A: '...', B: '...' })
  const [bulkAnswerKeyInputs, setBulkAnswerKeyInputs] = useState<Record<string, string>>({});
  const [editingExam, setEditingExam] = useState<any>({
    id: undefined,
    sinavAdi: '',
    sinavTuru: 'SERBEST',
    bagliTytSinavId: null,
    varsayilanTytPuani: 150,
    uygulamaTarihi: new Date().toISOString().slice(0, 10),
    yanlisDogruyuGotururSayisi: 4,
    hedefSiniflar: '',
    kitapcikTurleri: 'A,B',
    optikFormId: '',
    tabanPuan: 0,
    toplamPuan: 500,
    isPublishedToStudents: false,
    showRankingToStudents: false,
    isVisibleToTeachers: true,
    isVisibleToTeachersClassOnly: false,
    hasKazanimAnalysis: false,
    dersler: [
      { dersAdi: 'Türk Dili ve Edebiyatı', soruSayisi: 20, katsayi: 1.0, siraNo: 1, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
      { dersAdi: 'Matematik', soruSayisi: 20, katsayi: 1.0, siraNo: 2, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
      { dersAdi: 'Fizik', soruSayisi: 10, katsayi: 1.0, siraNo: 3, cevapAnahtariA: 'ABCDABCDAB', cevapAnahtariB: 'BCDABCDABA' },
    ],
  });
  const [draggedLessonIdx, setDraggedLessonIdx] = useState<number | null>(null);

  const moveExamLesson = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    const list = [...(editingExam.dersler || [])];
    if (fromIdx >= list.length || toIdx >= list.length) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const reindexed = list.map((item, i) => ({ ...item, siraNo: i + 1 }));
    setEditingExam((prev: any) => ({ ...prev, dersler: reindexed }));
  };

  // Konu & Kazanım Düzenleme Modalı
  const [kazanimModalVisible, setKazanimModalVisible] = useState(false);
  const [kazanimExam, setKazanimExam] = useState<any | null>(null);
  const [kazanimSelectedLesson, setKazanimSelectedLesson] = useState<string>('');
  const [kazanimItems, setKazanimItems] = useState<any[]>([]);
  const [bulkKazanimText, setBulkKazanimText] = useState<string>('');

  // Optik Okuma (TXT / DAT Değerlendirme) Modalı
  const [evalModalVisible, setEvalModalVisible] = useState(false);
  const [evalExam, setEvalExam] = useState<any | null>(null);
  const [evalFormId, setEvalFormId] = useState<string>('');
  const [evalTxtContent, setEvalTxtContent] = useState<string>('');
  const [evalPreviewResults, setEvalPreviewResults] = useState<any[] | null>(null);
  const [evalFilterClassesEnabled, setEvalFilterClassesEnabled] = useState<boolean>(false);
  const [evalSelectedClasses, setEvalSelectedClasses] = useState<string[]>([]);
  const [evalAvailableClasses, setEvalAvailableClasses] = useState<Array<{ sinif: string; count: number }>>([]);
  const [evalPreviewFilter, setEvalPreviewFilter] = useState<'ALL' | 'MISSING_BOOKLET' | 'UNMATCHED' | 'NAME_MISMATCH'>('ALL');
  const [recentlyMatchedLines, setRecentlyMatchedLines] = useState<number[]>([]);
  const [evalExcludedLines, setEvalExcludedLines] = useState<number[]>([]);
  const [evalRowOverrides, setEvalRowOverrides] = useState<Record<number, any>>({});
  const [evalDiagCounts, setEvalDiagCounts] = useState<{
    unmatchedCount: number;
    nameMismatchCount: number;
    missingBookletCount: number;
  }>({ unmatchedCount: 0, nameMismatchCount: 0, missingBookletCount: 0 });
  const [evalSearchQuery, setEvalSearchQuery] = useState<string>('');
  const [evalCardSort, setEvalCardSort] = useState<'TXT' | 'NAME' | 'NO' | 'RANK'>('TXT');
  const [searchingStudentForLine, setSearchingStudentForLine] = useState<number | null>(null);
  const [studentSearchTerm, setStudentSearchTerm] = useState<string>('');
  const [schoolStudents, setSchoolStudents] = useState<any[]>([]);

  // Değerlendirme ekranında anlık şablon parametresi düzenleme
  const [evalCustomParams, setEvalCustomParams] = useState<any>(null);
  const [isEvalParamsOpen, setIsEvalParamsOpen] = useState(false);
  const [isDetailParamsOpen, setIsDetailParamsOpen] = useState(false);
  const [evalMode, setEvalMode] = useState<'ALL' | 'ONLY_NEW'>('ALL');
  const [isEvalClassPickerOpen, setIsEvalClassPickerOpen] = useState<boolean>(true);
  const [openExamActionMenuId, setOpenExamActionMenuId] = useState<string | null>(null);
  const [isExamDropdownOpen, setIsExamDropdownOpen] = useState<boolean>(false);
  const [txtRulerOneBased, setTxtRulerOneBased] = useState<boolean>(true);
  const txtRulerScrollRef = React.useRef<ScrollView | null>(null);
  const resultsTopScrollRef = React.useRef<ScrollView | null>(null);
  const resultsMainScrollRef = React.useRef<ScrollView | null>(null);
  const isSyncingResultsScrollRef = React.useRef<'TOP' | 'MAIN' | null>(null);
  const [resultsTableContentWidth, setResultsTableContentWidth] = useState<number>(1600);

  // Öğrenci Kodlama ve Detay Düzenleme Modalı (Önizleme Satırı Detayı)
  const [studentDetailModalVisible, setStudentDetailModalVisible] = useState(false);
  const [editingStudentRow, setEditingStudentRow] = useState<any | null>(null);
  const [tempStudentNo, setTempStudentNo] = useState('');
  const [tempStudentName, setTempStudentName] = useState('');
  const [tempStudentClass, setTempStudentClass] = useState('');
  const [tempBooklet, setTempBooklet] = useState('A');
  const [tempRowAnswers, setTempRowAnswers] = useState<Record<string, string>>({});

  const fetchStudentsForSchool = useCallback(async (): Promise<any[]> => {
    const activeSid = effectiveSchoolId || schoolId;
    let list: any[] = [];
    if (activeSid) {
      // 1. sync/students endpoint'ini dene
      try {
        const r1 = await apiRequest<any[]>(`sync/students?schoolId=${activeSid}`, 'GET');
        if (r1.success && Array.isArray(r1.data) && r1.data.length > 0) {
          list = r1.data;
        }
      } catch {}

      // 2. schools/{activeSid}/students endpoint'ini dene
      if (list.length === 0) {
        try {
          const r2 = await apiRequest<any[]>(`schools/${activeSid}/students`, 'GET');
          if (r2.success && Array.isArray(r2.data) && r2.data.length > 0) {
            list = r2.data;
          }
        } catch {}
      }
    }

    // 3. Yerel SQLite kontrolü
    if (list.length === 0) {
      try {
        const { getAllStudentsWithClass } = await import('../database/operations/studentOperations');
        const localList = await getAllStudentsWithClass();
        if (Array.isArray(localList) && localList.length > 0) {
          list = localList.map((st: any) => ({
            id: st.id,
            studentNumber: String(st.student_number || '').trim(),
            fullName: String(st.name || '').trim(),
            grade: st.grade_level ? String(st.grade_level) : '',
            section: st.class_name ? String(st.class_name).replace(/^[0-9]+[-\/]?/, '') : '',
            className: st.class_name || '',
          }));
        }
      } catch {}
    }

    if (list.length > 0) {
      setSchoolStudents(list);
    }
    return list;
  }, [schoolId, effectiveSchoolId]);

  const loadInitialData = useCallback(async () => {
    const activeSid = effectiveSchoolId || schoolId;
    setLoading(true);
    try {
      const schoolQuery = activeSid ? `schoolId=${activeSid}` : '';
      const studentParam = studentNumber ? `&studentNumber=${encodeURIComponent(studentNumber)}` : '';
      const queryStr = schoolQuery ? `${schoolQuery}${studentParam}` : (studentParam ? studentParam.slice(1) : '');
      const examsEndpoint = queryStr ? `Optik/exams?${queryStr}` : 'Optik/exams';
      const formsEndpoint = schoolQuery ? `Optik/forms?${schoolQuery}` : 'Optik/forms';

      const [examsRes, formsRes, stuList] = await Promise.all([
        apiRequest<any[]>(examsEndpoint, 'GET'),
        mode === 'admin'
          ? apiRequest<any[]>(formsEndpoint, 'GET')
          : Promise.resolve({ success: true, data: [] }),
        fetchStudentsForSchool(),
      ]);

      if (examsRes.success && Array.isArray(examsRes.data)) {
        setExams(examsRes.data);
        if (examsRes.data.length > 0 && !selectedExamId) {
          setSelectedExamId(examsRes.data[0].id);
        }
      }
      if (formsRes.success && Array.isArray(formsRes.data)) {
        setForms(formsRes.data);
      }
      if (Array.isArray(stuList) && stuList.length > 0) {
        setSchoolStudents(stuList);
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId, effectiveSchoolId, mode, studentNumber, selectedExamId, fetchStudentsForSchool]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const loadExamAnalyticsAndResults = useCallback(async (examId: string) => {
    if (!examId || mode === 'student') return;
    setActionLoading(true);
    try {
      const [resList, statsRes] = await Promise.all([
        apiRequest<any>(`Optik/exams/${examId}/results`, 'GET'),
        apiRequest<any>(`Optik/exams/${examId}/statistics`, 'GET'),
      ]);

      if (resList.success && resList.data) {
        setExamResults(resList.data.results || []);
        setExamResultsMeta(resList.data.exam || null);
        setSelectedResultIds([]);
      }
      if (statsRes.success && statsRes.data) {
        setExamStats(statsRes.data);
        setAnalyticsClassFilter('ALL');
        setAnalyticsStatsCache({ ALL: statsRes.data });
        const firstLesson = statsRes.data.lessonItemAnalyses?.[0]?.dersAdi || '';
        setSelectedQuestionLesson((prev) => prev || firstLesson);
      } else if (!statsRes.success) {
        console.warn('[OptikModuleView] Sınav istatistikleri alınamadı:', statsRes.error);
      }
    } finally {
      setActionLoading(false);
    }
  }, [mode]);

  const loadStatisticsForClass = useCallback(async (examId: string | null, targetClass: string) => {
    if (!examId || mode === 'student') return;
    const cacheKey = targetClass || 'ALL';
    if (analyticsStatsCache[cacheKey]) {
      setExamStats(analyticsStatsCache[cacheKey]);
      setAnalyticsClassFilter(cacheKey);
      return;
    }

    setStatsLoading(true);
    try {
      const url = cacheKey !== 'ALL'
        ? `Optik/exams/${examId}/statistics?sinif=${encodeURIComponent(cacheKey)}`
        : `Optik/exams/${examId}/statistics`;

      const statsRes = await apiRequest<any>(url, 'GET');
      if (statsRes.success && statsRes.data) {
        setExamStats(statsRes.data);
        setAnalyticsClassFilter(cacheKey);
        setAnalyticsStatsCache((prev) => ({ ...prev, [cacheKey]: statsRes.data }));
      }
    } finally {
      setStatsLoading(false);
    }
  }, [mode, analyticsStatsCache]);


  useEffect(() => {
    if (selectedExamId && (activeSubTab === 'analytics' || mode === 'teacher')) {
      loadExamAnalyticsAndResults(selectedExamId);
    }
  }, [selectedExamId, activeSubTab, mode, loadExamAnalyticsAndResults]);

  // Değerlendirme modalında aktif kullanılan optik form şablonu
  const selectedFormForEval =
    forms.find((f: any) => f.id === (evalFormId || evalExam?.optikFormId || forms[0]?.id)) || forms[0];

  // TXT içeriğindeki ilk veri satırı (canlı parametre önizleme kesiti için)
  const evalFirstLine = useMemo(() => {
    if (!evalTxtContent) return '';
    const lines = evalTxtContent.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
    return lines[0] || '';
  }, [evalTxtContent]);

  // Seçili şablon veya modal değiştiğinde dinamik parametre state'ini senkronize et
  useEffect(() => {
    if (selectedFormForEval) {
      const rawNumBas = selectedFormForEval.numaraBaslangic ?? 0;
      const rawAdBas = selectedFormForEval.adSoyadBaslangic ?? 5;
      const rawNumUz = selectedFormForEval.numaraUzunluk ?? 5;
      // 0/1 kayması kontrolü (numBas == 1 iken adBas <= numUz ise açıkça 0-tabanlıdır)
      const correctedNumBas = (rawNumBas === 1 && rawAdBas > 0 && rawAdBas <= rawNumUz) ? 0 : rawNumBas;

      setEvalCustomParams({
        id: selectedFormForEval.id,
        schoolId: selectedFormForEval.schoolId,
        formAdi: selectedFormForEval.formAdi,
        numaraBaslangic: correctedNumBas,
        numaraUzunluk: selectedFormForEval.numaraUzunluk ?? 5,
        adSoyadBaslangic: selectedFormForEval.adSoyadBaslangic ?? 5,
        adSoyadUzunluk: selectedFormForEval.adSoyadUzunluk ?? 20,
        sinifBaslangic: selectedFormForEval.sinifBaslangic ?? 25,
        sinifUzunluk: selectedFormForEval.sinifUzunluk ?? 4,
        kitapcikTuruBaslangic: selectedFormForEval.kitapcikTuruBaslangic ?? 29,
        kitapcikTuruUzunluk: selectedFormForEval.kitapcikTuruUzunluk ?? 1,
        dersler: (selectedFormForEval.dersler || []).map((d: any, idx: number) => ({
          dersAdi: d.dersAdi,
          dersGrubu: d.dersGrubu || '',
          baslangicSutun: d.baslangicSutun ?? 0,
          karakterSayisi: d.karakterSayisi ?? 20,
          siraNo: d.siraNo || idx + 1,
        })),
      });
    }
  }, [selectedFormForEval?.id, evalModalVisible]);

  // Değerlendirme parametre önizleme kesiti
  const sliceEvalLineRaw = (start: any, len: any, customLine?: string): string => {
    const rawLine = customLine ?? evalFirstLine ?? selectedFormForEval?.sampleLine ?? sampleLine ?? '';
    if (!rawLine) return '';
    const rawS = parseInt(String(start ?? 0), 10) || 0;
    const l = Math.max(1, parseInt(String(len ?? 1), 10) || 1);

    const is1Based =
      evalCustomParams &&
      evalCustomParams.numaraBaslangic >= 1 &&
      evalCustomParams.adSoyadBaslangic >= evalCustomParams.numaraBaslangic + evalCustomParams.numaraUzunluk;

    const s = is1Based && rawS > 0 ? rawS - 1 : Math.max(0, rawS);
    if (s >= rawLine.length) return '';
    return rawLine.substring(s, s + l);
  };

  const sliceEvalLine = (start: any, len: any, customLine?: string) => {
    const rawLine = customLine || evalFirstLine || selectedFormForEval?.sampleLine || sampleLine || '';
    if (!rawLine) return '— (Veri yok)';
    const rawS = parseInt(String(start ?? 0), 10) || 0;
    const l = Math.max(1, parseInt(String(len ?? 1), 10) || 1);

    const is1Based =
      evalCustomParams &&
      evalCustomParams.numaraBaslangic >= 1 &&
      evalCustomParams.adSoyadBaslangic >= evalCustomParams.numaraBaslangic + evalCustomParams.numaraUzunluk;

    const s = is1Based && rawS > 0 ? rawS - 1 : Math.max(0, rawS);
    if (s >= rawLine.length) return '(dışında)';
    const cut = rawLine.substring(s, s + l);
    return cut.length > 0 ? cut : '(boş)';
  };

  // Düzenlenen parametreleri kalıcı olarak şablona kaydetme
  const handleSaveEvalCustomParams = async () => {
    if (!evalCustomParams || !selectedFormForEval) return;
    setActionLoading(true);
    try {
      const activeSid = effectiveSchoolId || schoolId;
      const payload = {
        id: selectedFormForEval.id,
        schoolId: selectedFormForEval.schoolId || activeSid,
        formAdi: (evalCustomParams.formAdi || selectedFormForEval.formAdi).trim(),
        numaraBaslangic: Math.max(0, parseColInput(evalCustomParams.numaraBaslangic, 0)),
        numaraUzunluk: Math.max(1, parseColInput(evalCustomParams.numaraUzunluk, 5)),
        adSoyadBaslangic: Math.max(0, parseColInput(evalCustomParams.adSoyadBaslangic, 5)),
        adSoyadUzunluk: Math.max(1, parseColInput(evalCustomParams.adSoyadUzunluk, 20)),
        adSoyadAyriMi: !!selectedFormForEval.adSoyadAyriMi,
        soyadBaslangic: selectedFormForEval.soyadBaslangic,
        soyadUzunluk: selectedFormForEval.soyadUzunluk,
        sinifBaslangic: Math.max(0, parseColInput(evalCustomParams.sinifBaslangic, 25)),
        sinifUzunluk: Math.max(0, parseColInput(evalCustomParams.sinifUzunluk, 4)),
        kitapcikTuruBaslangic: evalCustomParams.kitapcikTuruBaslangic != null
          ? parseColInput(evalCustomParams.kitapcikTuruBaslangic, 29)
          : null,
        kitapcikTuruUzunluk: evalCustomParams.kitapcikTuruUzunluk != null
          ? parseColInput(evalCustomParams.kitapcikTuruUzunluk, 1)
          : null,
        sampleLine: evalFirstLine || selectedFormForEval.sampleLine || null,
        dersler: (evalCustomParams.dersler || []).map((d: any, idx: number) => ({
          dersAdi: String(d.dersAdi || '').trim(),
          dersGrubu: d.dersGrubu ? String(d.dersGrubu).trim() : null,
          baslangicSutun: Math.max(0, parseColInput(d.baslangicSutun, 0)),
          karakterSayisi: Math.max(1, parseColInput(d.karakterSayisi, 1)),
          siraNo: d.siraNo || idx + 1,
        })),
      };

      const res = await apiRequest<any>('Optik/forms', 'POST', payload);
      if (res.success) {
        showAlert('Şablon Güncellendi 💾', `"${payload.formAdi}" şablonu yeni parametrelerle başarıyla kaydedildi.`);
        await loadInitialData();
      } else {
        showAlert('Hata', res.error || 'Şablon parametreleri kaydedilemedi.');
      }
    } catch (err: any) {
      showAlert('Hata', err.message || 'Şablon parametreleri kaydedilemedi.');
    } finally {
      setActionLoading(false);
    }
  };

  // Görünürlük Anahtarı Güncelleme
  const handleToggleVisibility = async (
    exam: any,
    field: 'isPublishedToStudents' | 'showRankingToStudents' | 'isVisibleToTeachers' | 'isVisibleToTeachersClassOnly',
    value: boolean
  ) => {
    setExams((prev) => prev.map((e) => (e.id === exam.id ? { ...e, [field]: value } : e)));
    const res = await apiRequest<any>(`Optik/exams/${exam.id}/visibility`, 'PUT', {
      [field]: value,
    });
    if (!res.success) {
      showAlert('Hata', res.error || 'Görünürlük ayarı güncellenemedi.');
      loadInitialData();
    }
  };

  // Öğrenci Karnesi Açma
  const handleOpenStudentReport = async (examId: string, studentKey: string) => {
    if (!examId || !studentKey) return;
    setActionLoading(true);
    try {
      const res = await apiRequest<any>(`Optik/exams/${examId}/student-report/${encodeURIComponent(studentKey)}`, 'GET');
      if (res.success && res.data) {
        setReportModalData(res.data);
        setReportModalVisible(true);
      } else {
        showAlert('Karne Bulunamadı', res.error || 'Öğrenciye ait detaylı karne verisi alınamadı.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Filtrelenen veya Seçilen Öğrencilerin Karnelerini Toplu PDF Olarak Alma
  const handleBulkExportReportCardsPdf = async (targetStudents: any[]) => {
    if (!selectedExamId) return;
    if (!targetStudents || targetStudents.length === 0) {
      showAlert('Uyarı', 'Karne PDF alınacak öğrenci bulunmuyor.');
      return;
    }
    setActionLoading(true);
    try {
      const idsToExport =
        selectedResultIds.length > 0
          ? selectedResultIds
          : targetStudents.map((r) => r.id).filter(Boolean);

      const res = await apiRequest<any>(`Optik/exams/${selectedExamId}/bulk-reports`, 'POST', {
        resultIds: idsToExport,
      });

      if (res.success && res.data?.reports?.length > 0) {
        printOptikStudentReportsPdf(res.data.exam, res.data.reports);
      } else {
        showAlert('Hata', res.error || 'Toplu karne verileri alınamadı.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Sonuçlar Ekranından Tekil veya Çoklu Öğrenci Silme
  const handleDeleteResultsFromExam = (idsToDelete: string[], labelInfo: string) => {
    if (!selectedExamId || idsToDelete.length === 0) return;
    showConfirm(
      'Sınav Sonucundan Öğrenci Sil',
      `${labelInfo} bu sınavın değerlendirme listesinden silinecek ve kalan öğrencilerin sınıf/okul sıralamaları yeniden hesaplanacaktır. Onaylıyor musunuz?`,
      async () => {
        setActionLoading(true);
        try {
          const res = await apiRequest<any>(`Optik/exams/${selectedExamId}/results/bulk-delete`, 'POST', {
            resultIds: idsToDelete,
          });
          if (res.success) {
            showAlert('Silindi ✅', res.data?.message || 'Öğrenci sonuçları silindi ve sıralamalar güncellendi.');
            setSelectedResultIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
            await loadInitialData();
            await loadExamAnalyticsAndResults(selectedExamId);
          } else {
            showAlert('Hata', res.error || 'Öğrenci sonucu silinemedi.');
          }
        } finally {
          setActionLoading(false);
        }
      }
    );
  };

  // Excel'den Cevap Anahtarı Yükleme
  const handleUploadAnswerKeyExcel = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];

      let buffer: ArrayBuffer;
      if (Platform.OS === 'web' && (asset as any).file) {
        buffer = await (asset as any).file.arrayBuffer();
      } else {
        const resp = await fetch(asset.uri);
        buffer = await resp.arrayBuffer();
      }

      const parsed = parseAnswerKeyExcelArrayBuffer(buffer, editingExam.dersler || []);
      setEditingExam((prev: any) => ({
        ...prev,
        dersler: parsed.dersler,
      }));
      setPendingExcelKazanimlar(parsed.kazanimlar || []);

      const kazMsg =
        parsed.kazanimlar.length > 0
          ? ` Ayrıca ${parsed.kazanimlar.length} sorunun konu/kazanım bilgisi algılandı (sınav kaydedildiğinde otomatik eklenecek).`
          : '';
      showAlert(
        'Cevap Anahtarı Yüklendi ✅',
        `${parsed.dersler.length} dersin cevap anahtarları Excel şablonundan başarıyla aktarıldı.${kazMsg}`
      );
    } catch (err: any) {
      showAlert('Excel Okuma Hatası', err?.message || 'Cevap anahtarı Excel dosyası okunamadı.');
    }
  };

  // Optik Form Kaydetme
  const handleSaveForm = async () => {
    if (!editingForm.formAdi?.trim()) {
      showAlert('Uyarı', 'Lütfen form şablonu için bir ad giriniz.');
      return;
    }
    setActionLoading(true);
    try {
      const activeSid = effectiveSchoolId || schoolId;
      const safeId =
        editingForm.id && String(editingForm.id).trim() !== '' && String(editingForm.id).length > 10
          ? editingForm.id
          : undefined;

      const cleanDersler = (editingForm.dersler || [])
        .map((d: any, i: number) => ({
          dersAdi: String(d.dersAdi || '').trim(),
          dersGrubu: d.dersGrubu ? String(d.dersGrubu).trim() : null,
          baslangicSutun: parseColInput(d.baslangicSutun, 0),
          karakterSayisi: Math.max(1, parseColInput(d.karakterSayisi, 20)),
          siraNo: parseColInput(d.siraNo, i + 1),
        }))
        .filter((d: any) => d.dersAdi.length > 0);

      const payload = {
        id: safeId,
        schoolId: activeSid || undefined,
        formAdi: editingForm.formAdi.trim(),
        numaraBaslangic: Math.max(0, parseColInput(editingForm.numaraBaslangic, 0)),
        numaraUzunluk: Math.max(1, parseColInput(editingForm.numaraUzunluk, 5)),
        adSoyadBaslangic: Math.max(0, parseColInput(editingForm.adSoyadBaslangic, 5)),
        adSoyadUzunluk: Math.max(1, parseColInput(editingForm.adSoyadUzunluk, 20)),
        adSoyadAyriMi: Boolean(editingForm.adSoyadAyriMi),
        soyadBaslangic:
          editingForm.adSoyadAyriMi && editingForm.soyadBaslangic != null
            ? parseColInput(editingForm.soyadBaslangic, 15)
            : null,
        soyadUzunluk:
          editingForm.adSoyadAyriMi && editingForm.soyadUzunluk != null
            ? parseColInput(editingForm.soyadUzunluk, 10)
            : null,
        sinifBaslangic: Math.max(0, parseColInput(editingForm.sinifBaslangic, 25)),
        sinifUzunluk: Math.max(0, parseColInput(editingForm.sinifUzunluk, 4)),
        kitapcikTuruBaslangic: editingForm.kitapcikTuruBaslangic != null
          ? parseColInput(editingForm.kitapcikTuruBaslangic, 29)
          : null,
        kitapcikTuruUzunluk: editingForm.kitapcikTuruUzunluk != null
          ? Math.max(1, parseColInput(editingForm.kitapcikTuruUzunluk, 1))
          : null,
        fmtRawContent: editingForm.fmtRawContent || fmtRawInput || null,
        sampleLine: editingForm.sampleLine || null,
        dersler: cleanDersler,
      };

      const res = await apiRequest<any>('Optik/forms', 'POST', payload);
      if (res.success) {
        setFormModalVisible(false);
        showAlert('Başarılı ✅', 'Optik form şablonu kaydedildi.');
        await loadInitialData();
      } else {
        showAlert('Hata', res.error || 'Form kaydedilemedi.');
      }
    } catch (err: any) {
      showAlert('Kritik Hata', err?.message || 'Form kaydedilirken bir hata oluştu.');
    } finally {
      setActionLoading(false);
    }
  };

  // .FMT Dosyası Seçme (Bilgisayardan)
  const handlePickFmtFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];
      let text = '';
      if (Platform.OS === 'web' && (asset as any).file) {
        text = await readTextWithEncodingAutoDetect((asset as any).file);
      } else {
        const resp = await fetch(asset.uri);
        const buf = await resp.arrayBuffer();
        text = await readTextWithEncodingAutoDetect(buf);
      }
      setFmtRawInput(text);
    } catch (e: any) {
      showAlert('Dosya Okuma Hatası', e?.message || '.fmt dosyası okunamadı.');
    }
  };

  // Optik Form Sihirbazı İçin Örnek TXT Dosyası Yükleme (İlk 5 Satırı Okur - Türkçe Karakter Destekli)
  const handlePickWizardSampleTxtFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];
      let text = '';
      if (Platform.OS === 'web' && (asset as any).file) {
        text = await readTextWithEncodingAutoDetect((asset as any).file);
      } else {
        const resp = await fetch(asset.uri);
        const buf = await resp.arrayBuffer();
        text = await readTextWithEncodingAutoDetect(buf);
      }
      const firstFive = text
        .split(/\r?\n/)
        .map((l) => l.replace(/\r$/, ''))
        .filter((l) => l.trim().length > 0)
        .slice(0, 5);

      if (firstFive.length === 0) {
        showAlert('Uyarı', 'Seçilen TXT dosyasında dolu satır bulunamadı.');
        return;
      }

      setWizardSampleLines(firstFive);
      setWizardActiveLineIdx(0);
      setWizardCursorCol(1);
      setWizardSelLen(1);
      setWizardRangeAnchorCol(null);
      setEditingForm((prev: any) => ({
        ...prev,
        sampleLine: firstFive[0],
      }));
    } catch (e: any) {
      showAlert('Dosya Okuma Hatası', e?.message || 'Örnek TXT dosyası okunamadı.');
    }
  };

  // Sınav Türü (SERBEST, TYT, AYT, LGS) Şablon ve Puanlama Modeli Uygulayıcı
  const applyExamTypePreset = (presetKey: 'SERBEST' | 'LGS' | 'TYT' | 'AYT' | 'AYT_SAY' | 'AYT_EA' | 'AYT_SOZ') => {
    const makeKeyA = (n: number) => 'ABCD'.repeat(Math.ceil(n / 4)).slice(0, n);
    const makeKeyB = (n: number) => 'BCDA'.repeat(Math.ceil(n / 4)).slice(0, n);

    const mergeWithExistingLessons = (
      presetDersler: any[],
      existingDersler: any[],
      currentSinavTuru: string,
      targetSinavTuru: string,
      isEditingExisting: boolean
    ) => {
      const sameExamType = (currentSinavTuru || 'SERBEST').toUpperCase() === targetSinavTuru.toUpperCase();

      // Yeni sınavda veya farklı bir sınav türüne geçerken doğrudan seçilen türün hazır ders şablonunu yükle
      if (!isEditingExisting || !sameExamType || !Array.isArray(existingDersler) || existingDersler.length === 0) {
        return presetDersler;
      }

      // Aynı sınav türüne sahip mevcut bir sınav düzenleniyorsa ve derslerin çoğu şablonla eşleşiyorsa cevap anahtarlarını koru
      const matchedCount = existingDersler.filter((exD: any) =>
        presetDersler.some((pr: any) => areLessonNamesEquivalentFront(pr.dersAdi, exD.dersAdi))
      ).length;

      if (matchedCount === 0) {
        return presetDersler;
      }

      return existingDersler.map((exD: any, idx: number) => {
        const matchedPreset = presetDersler.find((pr: any) =>
          areLessonNamesEquivalentFront(pr.dersAdi, exD.dersAdi)
        );
        if (matchedPreset) {
          return {
            ...exD,
            dersGrubu: exD.dersGrubu || matchedPreset.dersGrubu,
            katsayi: matchedPreset.katsayi,
            siraNo: exD.siraNo || idx + 1,
          };
        }
        return {
          ...exD,
          siraNo: exD.siraNo || idx + 1,
        };
      });
    };

    if (presetKey === 'SERBEST') {
      setEditingExam((p: any) => ({
        ...p,
        sinavTuru: 'SERBEST',
        tabanPuan: 0,
        toplamPuan: 0,
      }));
      return;
    }

    if (presetKey === 'LGS') {
      const lgsPreset = [
        { dersAdi: 'Türkçe', dersGrubu: 'Sözel Bölüm', soruSayisi: 20, katsayi: 4.0, siraNo: 1, cevapAnahtariA: makeKeyA(20), cevapAnahtariB: makeKeyB(20) },
        { dersAdi: 'T.C. İnkılap Tarihi ve Atatürkçülük', dersGrubu: 'Sözel Bölüm', soruSayisi: 10, katsayi: 1.0, siraNo: 2, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
        { dersAdi: 'Din Kültürü ve Ahlak Bilgisi', dersGrubu: 'Sözel Bölüm', soruSayisi: 10, katsayi: 1.0, siraNo: 3, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
        { dersAdi: 'Yabancı Dil', dersGrubu: 'Sözel Bölüm', soruSayisi: 10, katsayi: 1.0, siraNo: 4, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
        { dersAdi: 'Matematik', dersGrubu: 'Sayısal Bölüm', soruSayisi: 20, katsayi: 4.0, siraNo: 5, cevapAnahtariA: makeKeyA(20), cevapAnahtariB: makeKeyB(20) },
        { dersAdi: 'Fen Bilimleri', dersGrubu: 'Sayısal Bölüm', soruSayisi: 20, katsayi: 4.0, siraNo: 6, cevapAnahtariA: makeKeyA(20), cevapAnahtariB: makeKeyB(20) },
      ];
      setEditingExam((p: any) => ({
        ...p,
        sinavTuru: 'LGS',
        yanlisDogruyuGotururSayisi: 3,
        tabanPuan: 194.75,
        toplamPuan: 500,
        dersler: mergeWithExistingLessons(lgsPreset, p.dersler, p.sinavTuru, 'LGS', Boolean(p.id)),
      }));
      return;
    }

    if (presetKey === 'TYT') {
      const tytPreset = [
        { dersAdi: 'Türkçe', dersGrubu: 'Türkçe', soruSayisi: 40, katsayi: 3.3, siraNo: 1, cevapAnahtariA: makeKeyA(40), cevapAnahtariB: makeKeyB(40) },
        { dersAdi: 'Tarih', dersGrubu: 'Sosyal Bilimler', soruSayisi: 5, katsayi: 3.4, siraNo: 2, cevapAnahtariA: makeKeyA(5), cevapAnahtariB: makeKeyB(5) },
        { dersAdi: 'Coğrafya', dersGrubu: 'Sosyal Bilimler', soruSayisi: 5, katsayi: 3.4, siraNo: 3, cevapAnahtariA: makeKeyA(5), cevapAnahtariB: makeKeyB(5) },
        { dersAdi: 'Felsefe', dersGrubu: 'Sosyal Bilimler', soruSayisi: 5, katsayi: 3.4, siraNo: 4, cevapAnahtariA: makeKeyA(5), cevapAnahtariB: makeKeyB(5) },
        { dersAdi: 'Din Kültürü ve Ahlak Bilgisi', dersGrubu: 'Sosyal Bilimler', soruSayisi: 5, katsayi: 3.4, siraNo: 5, cevapAnahtariA: makeKeyA(5), cevapAnahtariB: makeKeyB(5) },
        { dersAdi: 'Temel Matematik', dersGrubu: 'Temel Matematik', soruSayisi: 40, katsayi: 3.3, siraNo: 6, cevapAnahtariA: makeKeyA(40), cevapAnahtariB: makeKeyB(40) },
        { dersAdi: 'Fizik', dersGrubu: 'Fen Bilimleri', soruSayisi: 7, katsayi: 3.4, siraNo: 7, cevapAnahtariA: makeKeyA(7), cevapAnahtariB: makeKeyB(7) },
        { dersAdi: 'Kimya', dersGrubu: 'Fen Bilimleri', soruSayisi: 7, katsayi: 3.4, siraNo: 8, cevapAnahtariA: makeKeyA(7), cevapAnahtariB: makeKeyB(7) },
        { dersAdi: 'Biyoloji', dersGrubu: 'Fen Bilimleri', soruSayisi: 6, katsayi: 3.4, siraNo: 9, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
      ];
      setEditingExam((p: any) => ({
        ...p,
        sinavTuru: 'TYT',
        yanlisDogruyuGotururSayisi: 4,
        tabanPuan: 100,
        toplamPuan: 500,
        dersler: mergeWithExistingLessons(tytPreset, p.dersler, p.sinavTuru, 'TYT', Boolean(p.id)),
      }));
      return;
    }

    if (presetKey === 'AYT' || presetKey === 'AYT_SAY' || presetKey === 'AYT_EA' || presetKey === 'AYT_SOZ') {
      let aytDersler = [
        { dersAdi: 'Türk Dili ve Edebiyatı', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 24, katsayi: 3.0, siraNo: 1, cevapAnahtariA: makeKeyA(24), cevapAnahtariB: makeKeyB(24) },
        { dersAdi: 'Tarih-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 10, katsayi: 2.8, siraNo: 2, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
        { dersAdi: 'Coğrafya-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 6, katsayi: 3.33, siraNo: 3, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
        { dersAdi: 'Tarih-2', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 11, katsayi: 2.91, siraNo: 4, cevapAnahtariA: makeKeyA(11), cevapAnahtariB: makeKeyB(11) },
        { dersAdi: 'Coğrafya-2', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 11, katsayi: 2.91, siraNo: 5, cevapAnahtariA: makeKeyA(11), cevapAnahtariB: makeKeyB(11) },
        { dersAdi: 'Felsefe Grubu', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 12, katsayi: 2.91, siraNo: 6, cevapAnahtariA: makeKeyA(12), cevapAnahtariB: makeKeyB(12) },
        { dersAdi: 'Din Kültürü ve Ahlak Bilgisi', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 6, katsayi: 2.91, siraNo: 7, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
        { dersAdi: 'Matematik', dersGrubu: 'Matematik', soruSayisi: 40, katsayi: 3.0, siraNo: 8, cevapAnahtariA: makeKeyA(40), cevapAnahtariB: makeKeyB(40) },
        { dersAdi: 'Fizik', dersGrubu: 'Fen Bilimleri', soruSayisi: 14, katsayi: 2.85, siraNo: 9, cevapAnahtariA: makeKeyA(14), cevapAnahtariB: makeKeyB(14) },
        { dersAdi: 'Kimya', dersGrubu: 'Fen Bilimleri', soruSayisi: 13, katsayi: 3.07, siraNo: 10, cevapAnahtariA: makeKeyA(13), cevapAnahtariB: makeKeyB(13) },
        { dersAdi: 'Biyoloji', dersGrubu: 'Fen Bilimleri', soruSayisi: 13, katsayi: 3.07, siraNo: 11, cevapAnahtariA: makeKeyA(13), cevapAnahtariB: makeKeyB(13) },
      ];
      if (presetKey === 'AYT_SAY') {
        aytDersler = [
          { dersAdi: 'Matematik', dersGrubu: 'Matematik', soruSayisi: 40, katsayi: 3.0, siraNo: 1, cevapAnahtariA: makeKeyA(40), cevapAnahtariB: makeKeyB(40) },
          { dersAdi: 'Fizik', dersGrubu: 'Fen Bilimleri', soruSayisi: 14, katsayi: 2.85, siraNo: 2, cevapAnahtariA: makeKeyA(14), cevapAnahtariB: makeKeyB(14) },
          { dersAdi: 'Kimya', dersGrubu: 'Fen Bilimleri', soruSayisi: 13, katsayi: 3.07, siraNo: 3, cevapAnahtariA: makeKeyA(13), cevapAnahtariB: makeKeyB(13) },
          { dersAdi: 'Biyoloji', dersGrubu: 'Fen Bilimleri', soruSayisi: 13, katsayi: 3.07, siraNo: 4, cevapAnahtariA: makeKeyA(13), cevapAnahtariB: makeKeyB(13) },
        ];
      } else if (presetKey === 'AYT_EA') {
        aytDersler = [
          { dersAdi: 'Türk Dili ve Edebiyatı', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 24, katsayi: 3.0, siraNo: 1, cevapAnahtariA: makeKeyA(24), cevapAnahtariB: makeKeyB(24) },
          { dersAdi: 'Tarih-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 10, katsayi: 2.8, siraNo: 2, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
          { dersAdi: 'Coğrafya-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 6, katsayi: 3.33, siraNo: 3, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
          { dersAdi: 'Matematik', dersGrubu: 'Matematik', soruSayisi: 40, katsayi: 3.0, siraNo: 4, cevapAnahtariA: makeKeyA(40), cevapAnahtariB: makeKeyB(40) },
        ];
      } else if (presetKey === 'AYT_SOZ') {
        aytDersler = [
          { dersAdi: 'Türk Dili ve Edebiyatı', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 24, katsayi: 3.0, siraNo: 1, cevapAnahtariA: makeKeyA(24), cevapAnahtariB: makeKeyB(24) },
          { dersAdi: 'Tarih-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 10, katsayi: 2.8, siraNo: 2, cevapAnahtariA: makeKeyA(10), cevapAnahtariB: makeKeyB(10) },
          { dersAdi: 'Coğrafya-1', dersGrubu: 'Türk Dili ve Edebiyatı - Sosyal-1', soruSayisi: 6, katsayi: 3.33, siraNo: 3, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
          { dersAdi: 'Tarih-2', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 11, katsayi: 2.91, siraNo: 4, cevapAnahtariA: makeKeyA(11), cevapAnahtariB: makeKeyB(11) },
          { dersAdi: 'Coğrafya-2', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 11, katsayi: 2.91, siraNo: 5, cevapAnahtariA: makeKeyA(11), cevapAnahtariB: makeKeyB(11) },
          { dersAdi: 'Felsefe Grubu', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 12, katsayi: 2.91, siraNo: 6, cevapAnahtariA: makeKeyA(12), cevapAnahtariB: makeKeyB(12) },
          { dersAdi: 'Din Kültürü ve Ahlak Bilgisi', dersGrubu: 'Sosyal Bilimler-2', soruSayisi: 6, katsayi: 2.91, siraNo: 7, cevapAnahtariA: makeKeyA(6), cevapAnahtariB: makeKeyB(6) },
        ];
      }

      const defaultTytExam = exams.find(
        (ex: any) => ex.id !== editingExam.id && (ex.sinavTuru || '').toUpperCase() === 'TYT'
      );

      setEditingExam((p: any) => ({
        ...p,
        sinavTuru: 'AYT',
        bagliTytSinavId: p.bagliTytSinavId || defaultTytExam?.id || null,
        varsayilanTytPuani: p.varsayilanTytPuani > 0 ? p.varsayilanTytPuani : 150,
        yanlisDogruyuGotururSayisi: 4,
        tabanPuan: 100,
        toplamPuan: 500,
        dersler:
          presetKey === 'AYT'
            ? mergeWithExistingLessons(aytDersler, p.dersler, p.sinavTuru, 'AYT', Boolean(p.id))
            : aytDersler,
      }));
    }
  };

  // .FMT Dosyası Çözümleme (Sunucu Destekli + Yerel Güvenlik Korumalı)
  const handleParseFmt = async () => {
    if (!fmtRawInput.trim()) {
      showAlert('Uyarı', 'Lütfen .fmt dosya içeriğini yapıştırın veya dosya seçin.');
      return;
    }
    setActionLoading(true);

    const applyParsedData = (pf: any, fields: any[], msg: string) => {
      setParsedFmtFields(fields);
      setEditingForm((prev: any) => ({
        ...prev,
        formAdi: pf.formAdi || prev.formAdi,
        numaraBaslangic: pf.numaraBaslangic,
        numaraUzunluk: pf.numaraUzunluk,
        adSoyadBaslangic: pf.adSoyadBaslangic,
        adSoyadUzunluk: pf.adSoyadUzunluk,
        adSoyadAyriMi: pf.adSoyadAyriMi ?? prev.adSoyadAyriMi,
        soyadBaslangic: pf.soyadBaslangic ?? prev.soyadBaslangic,
        soyadUzunluk: pf.soyadUzunluk ?? prev.soyadUzunluk,
        sinifBaslangic: pf.sinifBaslangic,
        sinifUzunluk: pf.sinifUzunluk,
        kitapcikTuruBaslangic: pf.kitapcikTuruBaslangic,
        kitapcikTuruUzunluk: pf.kitapcikTuruUzunluk,
        sampleLine: pf.sampleLine || prev.sampleLine,
        dersler: pf.dersler?.length > 0 ? pf.dersler : prev.dersler,
      }));
      if (pf.sampleLine && wizardSampleLines.length <= 1) {
        setWizardSampleLines([pf.sampleLine]);
      }
      showAlert('Başarılı 🪄', msg);
    };

    try {
      try {
        const res = await apiRequest<any>('Optik/forms/parse-fmt', 'POST', {
          fmtContent: fmtRawInput,
          formName: editingForm.formAdi || 'Çözümlenen Optik Form',
        });
        if (res.success && res.data?.parsedForm) {
          const pf = res.data.parsedForm;
          const fields = Array.isArray(res.data.fmtFields) ? res.data.fmtFields : [];
          applyParsedData(pf, fields, res.data.message || '.FMT başarıyla çözümlendi.');
          return;
        }
      } catch {
        // Sunucuya erişilemez veya oturum geçersizse yerel çözümleyiciye geç
      }

      // YEREL ÇÖZÜMLEME YEDEĞİ (Oturum hatası veya offline durumlara karşı tam koruma):
      try {
        const localPf = parseFmtLocally(fmtRawInput, editingForm.formAdi);
        if (localPf && localPf.dersler && localPf.dersler.length > 0) {
          applyParsedData(localPf, [], `.FMT dosyası başarıyla çözümlendi (${localPf.dersler.length} ders).`);
        } else {
          showAlert('Uyarı', '.FMT formatı çözümlenemedi. Lütfen dosya içeriğini kontrol ediniz.');
        }
      } catch (e: any) {
        showAlert('Hata', e?.message || '.FMT çözümlenemedi.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Sınav Kaydetme
  const handleSaveExam = async () => {
    if (!editingExam.sinavAdi?.trim()) {
      showAlert('Uyarı', 'Lütfen sınav adını giriniz.');
      return;
    }
    setActionLoading(true);
    try {
      const isAyt = (editingExam.sinavTuru || '').toUpperCase().startsWith('AYT');
      const cleanDersler = (editingExam.dersler || []).map((d: any, idx: number) => ({
        ...d,
        siraNo: idx + 1,
      }));
      const res = await apiRequest<any>('Optik/exams', 'POST', {
        ...editingExam,
        dersler: cleanDersler,
        schoolId,
        bagliTytSinavId: isAyt && editingExam.bagliTytSinavId ? editingExam.bagliTytSinavId : null,
        varsayilanTytPuani: isAyt ? Number(editingExam.varsayilanTytPuani) || 150 : 150,
        optikFormId: editingExam.optikFormId || (forms[0]?.id ?? null),
      });
      if (res.success) {
        const savedExamId = res.data?.id || editingExam.id;
        if (savedExamId && pendingExcelKazanimlar.length > 0) {
          await apiRequest<any>(`Optik/exams/${savedExamId}/kazanimlar`, 'POST', {
            items: pendingExcelKazanimlar,
          });
          setPendingExcelKazanimlar([]);
        }
        setExamModalVisible(false);
        showAlert('Başarılı ✅', 'Optik sınav ve cevap anahtarları kaydedildi.');
        loadInitialData();
        if (savedExamId && selectedExamId === savedExamId) {
          loadExamAnalyticsAndResults(savedExamId);
        }
      } else {
        showAlert('Hata', res.error || 'Sınav kaydedilemedi.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteExam = (exam: any) => {
    showConfirm(
      'Optik Sınavı Sil',
      `'${exam.sinavAdi}' sınavını ve değerlendirilmiş tüm öğrenci sonuçlarını silmek istediğinize emin misiniz?`,
      async () => {
        const res = await apiRequest<any>(`Optik/exams/${exam.id}`, 'DELETE');
        if (res.success) {
          if (selectedExamId === exam.id) setSelectedExamId(null);
          loadInitialData();
        } else {
          showAlert('Hata', res.error || 'Sınav silinemedi.');
        }
      }
    );
  };

  const handleClearExamResults = (exam: any) => {
    showConfirm(
      '🧹 Tüm Sonuçları Sil (Sınavı Koru)',
      `'${exam.sinavAdi}' sınavına ait değerlendirilmiş tüm öğrenci sonuçlarını (${exam.participantCount || 0} öğrenci) ve karneleri silmek istediğinize emin misiniz?\n\nNot: Sınav tanımı, dersler, cevap anahtarları ve kazanımlar tekrar değerlendirme yapabilmeniz için korunacaktır.`,
      async () => {
        setActionLoading(true);
        try {
          const res = await apiRequest<any>(`Optik/exams/${exam.id}/results`, 'DELETE');
          if (res.success) {
            showAlert('Sonuçlar Sıfırlandı 🧹', res.data?.message || 'Sınava ait tüm öğrenci sonuçları silindi, sınav tanımı korundu.');
            await loadInitialData();
            if (selectedExamId === exam.id) {
              await loadExamAnalyticsAndResults(exam.id);
            }
          } else {
            showAlert('Hata', res.error || 'Sınav sonuçları silinemedi.');
          }
        } finally {
          setActionLoading(false);
        }
      }
    );
  };

  const handleDeleteForm = (form: any) => {
    showConfirm(
      'Optik Form Şablonunu Sil',
      `"${form.formAdi}" adlı optik form şablonunu silmek istediğinize emin misiniz?`,
      async () => {
        setActionLoading(true);
        try {
          const res = await apiRequest<any>(`Optik/forms/${form.id}`, 'DELETE');
          if (res.success) {
            showAlert('Başarılı ✅', 'Optik form şablonu silindi.');
            loadInitialData();
          } else {
            showAlert('Hata', res.error || 'Form şablonu silinemedi.');
          }
        } finally {
          setActionLoading(false);
        }
      }
    );
  };

  // Kazanım Modalı Açma
  const handleOpenKazanimModal = async (exam: any) => {
    setKazanimExam(exam);
    const firstLesson = exam.dersler?.[0]?.dersAdi || '';
    setKazanimSelectedLesson(firstLesson);
    setActionLoading(true);
    try {
      const res = await apiRequest<any[]>(`Optik/exams/${exam.id}/kazanimlar`, 'GET');
      const existing = res.success && Array.isArray(res.data) ? res.data : [];

      const allRows: any[] = [];
      for (const d of exam.dersler || []) {
        for (let q = 1; q <= d.soruSayisi; q++) {
          const found = existing.find((x: any) => x.dersAdi === d.dersAdi && x.soruNo === q);
          allRows.push({
            dersAdi: d.dersAdi,
            soruNo: q,
            bSoruNo: found?.bSoruNo ?? q,
            konuAdi: found?.konuAdi ?? '',
            kazanimKodu: found?.kazanimKodu ?? '',
            kazanimAciklamasi: found?.kazanimAciklamasi ?? '',
          });
        }
      }
      setKazanimItems(allRows);
      setBulkKazanimText('');
      setKazanimModalVisible(true);
    } finally {
      setActionLoading(false);
    }
  };

  const handleApplyBulkKazanim = () => {
    if (!bulkKazanimText.trim() || !kazanimSelectedLesson) return;
    const lines = bulkKazanimText.split(/\r?\n/).filter((l) => l.trim());
    const updated = [...kazanimItems];

    lines.forEach((line, idx) => {
      const parts = line.split(/[;\t]/).map((s) => s.trim());
      let qNo = idx + 1;
      let konu = parts[0] || '';
      let aciklama = parts[1] || '';

      if (parts.length >= 2 && /^\d+$/.test(parts[0])) {
        qNo = parseInt(parts[0], 10);
        konu = parts[1] || '';
        aciklama = parts[2] || '';
      }

      const targetIdx = updated.findIndex((x) => x.dersAdi === kazanimSelectedLesson && x.soruNo === qNo);
      if (targetIdx !== -1 && konu) {
        updated[targetIdx] = {
          ...updated[targetIdx],
          konuAdi: konu,
          kazanimAciklamasi: aciklama || updated[targetIdx].kazanimAciklamasi,
        };
      }
    });

    setKazanimItems(updated);
    setBulkKazanimText('');
    showAlert('Uygulandı ✅', `${kazanimSelectedLesson} dersi için konu/kazanımlar tablodaki sorulara yerleştirildi.`);
  };

  const handleSaveKazanimlar = async () => {
    if (!kazanimExam) return;
    setActionLoading(true);
    try {
      const filled = kazanimItems.filter((x) => x.konuAdi && x.konuAdi.trim() !== '');
      const res = await apiRequest<any>(`Optik/exams/${kazanimExam.id}/kazanimlar`, 'POST', {
        items: filled,
      });
      if (res.success) {
        setKazanimModalVisible(false);
        showAlert('Başarılı ✅', res.data?.message || 'Konu ve kazanımlar kaydedildi.');
        loadInitialData();
      } else {
        showAlert('Hata', res.error || 'Kazanımlar kaydedilemedi.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Sınav Cevap Anahtarları Eksiklik ve Karakter Sayısı Doğrulayıcı
  const validateExamAnswerKeys = (exam: any): { isValid: boolean; error?: string } => {
    if (!exam || !Array.isArray(exam.dersler) || exam.dersler.length === 0) {
      return { isValid: false, error: 'Sınava ait tanımlı ders bulunamadı.' };
    }
    const rawTurler = exam.kitapcikTurleri || 'A,B';
    const activeBooklets = rawTurler
      .split(',')
      .map((s: string) => s.trim().toUpperCase())
      .filter(Boolean);
    if (activeBooklets.length === 0) activeBooklets.push('A');

    for (const d of exam.dersler) {
      const expected = Number(d.soruSayisi) || 0;
      if (expected <= 0) {
        return { isValid: false, error: `"${d.dersAdi}" dersinin soru sayısı geçerli değil (0 veya boş).` };
      }
      for (const b of activeBooklets) {
        const propName = `cevapAnahtari${b}`;
        const keyVal = String(d[propName] || '').trim();
        if (!keyVal) {
          return {
            isValid: false,
            error: `"${d.dersAdi}" dersi için ${b} kitapçığı cevap anahtarı girilmemiştir (${expected} karakter bekleniyor).\n\nLütfen önce sınavı düzenleyip cevap anahtarını kaydediniz.`,
          };
        }
        if (keyVal.length !== expected) {
          return {
            isValid: false,
            error: `"${d.dersAdi}" dersi ${b} kitapçığı için ${expected} soru tanımlanmış, ancak cevap anahtarında ${keyVal.length} karakter girilmiştir!\n\nEksik veya fazla karakter olduğu için optik okuma yapılamaz. Lütfen önce sınavı düzenleyip cevap anahtarını düzeltiniz.`,
          };
        }
      }
    }
    return { isValid: true };
  };

  // Optik Okuma Modalını Açma
  const handleOpenEvalModal = (exam: any) => {
    const val = validateExamAnswerKeys(exam);
    if (!val.isValid) {
      showAlert('Cevap Anahtarı Uyuşmazlığı ⚠️', val.error);
      return;
    }
    setEvalExam(exam);
    setEvalFormId(exam.optikFormId || forms[0]?.id || '');
    setEvalPreviewResults(null);
    setEvalMode('ALL');
    setEvalFilterClassesEnabled(false);
    setEvalSelectedClasses([]);
    setEvalAvailableClasses([]);
    setEvalPreviewFilter('ALL');
    setEvalSearchQuery('');
    setEvalExcludedLines([]);
    setEvalRowOverrides({});
    setEvalDiagCounts({ unmatchedCount: 0, nameMismatchCount: 0, missingBookletCount: 0 });
    const activeSid = effectiveSchoolId || schoolId;
    if (schoolStudents.length === 0) {
      fetchStudentsForSchool();
    }
    setEvalModalVisible(true);
  };

  const handlePickOpticalTxtFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];

      let text = '';
      if (Platform.OS === 'web' && (asset as any).file) {
        text = await readTextWithEncodingAutoDetect((asset as any).file);
      } else {
        const resp = await fetch(asset.uri);
        const buf = await resp.arrayBuffer();
        text = await readTextWithEncodingAutoDetect(buf);
      }
      setEvalTxtContent(text);
      setEvalAvailableClasses([]);
      setEvalSelectedClasses([]);
      setEvalExcludedLines([]);
      setEvalRowOverrides({});
    } catch (e: any) {
      showAlert('Dosya Okuma Hatası', e?.message || 'Optik dosya okunamadı.');
    }
  };

  // Okuldaki gerçek öğrencilerle tek tıkla örnek optik TXT verisi üretme (test için birkaç hatalı/kitapçıksız örnek de içerir)
  const handleGenerateSampleOpticalLines = async () => {
    if (!evalExam || !schoolId) return;
    setActionLoading(true);
    try {
      const allStu = await fetchStudentsForSchool();
      const students = Array.isArray(allStu) && allStu.length > 0
        ? allStu.slice(0, 25)
        : [
            { studentNumber: '101', fullName: 'ALİ YILMAZ', grade: '9', section: 'A' },
            { studentNumber: '102', fullName: 'AYŞE DEMİR', grade: '9', section: 'A' },
            { studentNumber: '201', fullName: 'CAN YILDIZ', grade: '10', section: 'A' },
          ];

      const selectedForm = forms.find((f) => f.id === evalFormId) || forms[0];
      // Dosyada sütun numaraları 1'den başlar -> dizi indeksi (sütun - 1)
      const toIdx0 = (col1: number | undefined, def1: number) => {
        const val = col1 ?? def1;
        return val > 0 ? val - 1 : 0;
      };
      const numBas = toIdx0(selectedForm?.numaraBaslangic, 1);
      const numUz = selectedForm?.numaraUzunluk ?? 5;
      const adBas = toIdx0(selectedForm?.adSoyadBaslangic, 6);
      const adUz = selectedForm?.adSoyadUzunluk ?? 20;
      const sinifBas = toIdx0(selectedForm?.sinifBaslangic, 26);
      const sinifUz = selectedForm?.sinifUzunluk ?? 4;
      const kitBas = toIdx0(selectedForm?.kitapcikTuruBaslangic, 30);

      const options = ['A', 'B', 'C', 'D', 'E'];
      const generatedLines: string[] = [];

      students.forEach((st: any, idx: number) => {
        const lineArr = new Array(240).fill(' ');
        // Örnek olarak son öğrencide numara hatası, bir önceki öğrencide kitapçık boş bırakma simülasyonu
        const isUnmatchedDemo = idx === students.length - 1 && students.length > 4;
        const isMissingBookletDemo = idx === students.length - 2 && students.length > 4;

        const noStr = isUnmatchedDemo
          ? '99999'.slice(0, numUz)
          : String(st.studentNumber || idx + 1).padStart(numUz, '0').slice(0, numUz);
        for (let i = 0; i < noStr.length; i++) lineArr[numBas + i] = noStr[i];

        const nameStr = String(st.fullName || 'OGRENCI').toUpperCase().padEnd(adUz, ' ').slice(0, adUz);
        for (let i = 0; i < nameStr.length; i++) lineArr[adBas + i] = nameStr[i];

        if (sinifUz > 0) {
          const clsStr = `${st.grade || '9'}${st.section || 'A'}`.padEnd(sinifUz, ' ').slice(0, sinifUz);
          for (let i = 0; i < clsStr.length; i++) lineArr[sinifBas + i] = clsStr[i];
        }

        const booklet = isMissingBookletDemo ? ' ' : idx % 2 === 0 ? 'A' : 'B';
        lineArr[kitBas] = booklet;

        let currentCol0 = 30;
        (evalExam.dersler || []).forEach((d: any, dIdx: number) => {
          const formDers = selectedForm?.dersler?.[dIdx];
          const colStart0 = formDers?.baslangicSutun != null ? toIdx0(formDers.baslangicSutun, 31) : currentCol0;
          const qCount = d.soruSayisi || 20;
          const keyStr = (booklet === 'B' && d.cevapAnahtariB ? d.cevapAnahtariB : d.cevapAnahtariA) || 'ABCDABCDABCDABCDABCD';

          for (let q = 0; q < qCount; q++) {
            const correctChar = keyStr[q] || 'A';
            const roll = (idx * 7 + q * 3 + dIdx * 5) % 10;
            let ans = correctChar;
            if (roll === 8) ans = ' ';
            else if (roll === 9 || (idx % 4 === 3 && q % 3 === 0)) {
              ans = options[(options.indexOf(correctChar) + 1) % 4];
            }
            lineArr[colStart0 + q] = ans;
          }
          currentCol0 = colStart0 + qCount;
        });

        generatedLines.push(lineArr.join('').trimEnd());
      });

      setEvalTxtContent(generatedLines.join('\n'));
      setEvalExcludedLines([]);
      setEvalRowOverrides({});
    } finally {
      setActionLoading(false);
    }
  };

  const normalizeStuNoKey = (no: any): string => {
    const raw = String(no ?? '').trim();
    if (!raw || raw.toUpperCase().startsWith('OPT-')) return '';
    const withoutZeros = raw.replace(/^0+/, '');
    return withoutZeros || '0';
  };

  const findDuplicatePreviewRow = (
    targetLineIndex: number,
    candidateNo?: string,
    candidateStudentId?: string
  ) => {
    if (!evalPreviewResults || evalPreviewResults.length === 0) return null;
    const normCandidateNo = normalizeStuNoKey(candidateNo);
    const candIdStr = candidateStudentId ? String(candidateStudentId).trim() : '';

    return (
      evalPreviewResults.find((row) => {
        if (row.lineIndex === targetLineIndex) return false;
        if (evalExcludedLines.includes(row.lineIndex)) return false;

        if (candIdStr && row.studentId && String(row.studentId).trim() === candIdStr) {
          return true;
        }
        if (normCandidateNo) {
          const rowNo = normalizeStuNoKey(row.ogrenciNo);
          if (rowNo && rowNo === normCandidateNo) {
            return true;
          }
        }
        return false;
      }) || null
    );
  };

  const formatStudentClassForOptik = (st: any): string => {
    if (!st) return '';
    const g = String(st.grade ?? st.sinif ?? '').trim();
    const s = String(st.section ?? st.sube ?? '').trim();
    if (g && s) return `${g}-${s}`;
    if (st.className) return String(st.className).trim();
    if (g || s) return `${g}${s}`.trim();
    return '';
  };

  const handleUpdatePreviewRowOverride = (
    lineIndex: number,
    patch: { ogrenciNo?: string; adSoyad?: string; sinif?: string; kitapcikTuru?: string; studentId?: string }
  ) => {
    // Numaraya göre sistemdeki (veya seçili şubelerdeki) öğrenciyle eşleşiyor mu kontrol et
    let matchedSysStu: any = null;
    if (patch.ogrenciNo !== undefined && schoolStudents.length > 0) {
      const normPatchNo = normalizeStuNoKey(patch.ogrenciNo);
      if (normPatchNo) {
        const normClsKey = (c: string) => String(c || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        const activeSelKeys =
          evalFilterClassesEnabled && evalSelectedClasses.length > 0
            ? new Set(evalSelectedClasses.map(normClsKey))
            : null;
        matchedSysStu = schoolStudents.find((st: any) => {
          if (activeSelKeys) {
            const stCls = `${st.grade || st.sinif || ''}-${st.section || st.sube || ''}`;
            if (!activeSelKeys.has(normClsKey(stCls)) && !activeSelKeys.has(normClsKey(st.className || ''))) {
              return false;
            }
          }
          const sNo = st.studentNumber || st.student_number || st.ogrenciNo || '';
          return normalizeStuNoKey(sNo) === normPatchNo;
        });
      }
    }

    const sysName = matchedSysStu
      ? String(matchedSysStu.fullName || matchedSysStu.name || matchedSysStu.name_surname || matchedSysStu.adSoyad || '').trim()
      : '';
    const sysClass = matchedSysStu ? formatStudentClassForOptik(matchedSysStu) : '';
    const effectivePatch = {
      ...patch,
      ...(patch.adSoyad === undefined && sysName ? { adSoyad: sysName } : {}),
      ...(patch.sinif === undefined && sysClass ? { sinif: sysClass } : {}),
      ...(patch.studentId === undefined && matchedSysStu?.id !== undefined ? { studentId: String(matchedSysStu.id) } : {}),
    };

    setEvalRowOverrides((prev) => {
      const existing = prev[lineIndex] || { lineIndex };
      return {
        ...prev,
        [lineIndex]: {
          ...existing,
          ...effectivePatch,
        },
      };
    });

    if (matchedSysStu || effectivePatch.studentId) {
      setRecentlyMatchedLines((prev) => (prev.includes(lineIndex) ? prev : [...prev, lineIndex]));
    }

    // Anlık görsel güncelleme
    setEvalPreviewResults((prev) =>
      prev
        ? prev.map((r) => {
            if (r.lineIndex !== lineIndex) return r;
            const nextKit = effectivePatch.kitapcikTuru !== undefined ? effectivePatch.kitapcikTuru : r.kitapcikTuru;
            const validKit = nextKit === 'A' || nextKit === 'B' || nextKit === 'C' || nextKit === 'D';
            const nextMatched =
              effectivePatch.ogrenciNo !== undefined ? Boolean(matchedSysStu || effectivePatch.studentId) : r.isMatchedInDb;
            const nextStuId =
              effectivePatch.studentId !== undefined
                ? effectivePatch.studentId
                : effectivePatch.ogrenciNo !== undefined
                ? undefined
                : r.studentId;
            return {
              ...r,
              ogrenciNo: effectivePatch.ogrenciNo !== undefined ? effectivePatch.ogrenciNo : r.ogrenciNo,
              adSoyad: effectivePatch.adSoyad !== undefined ? effectivePatch.adSoyad : r.adSoyad,
              sinif: effectivePatch.sinif !== undefined ? effectivePatch.sinif : r.sinif,
              kitapcikTuru: nextKit,
              hasMissingBooklet: !validKit,
              isMatchedInDb: nextMatched,
              studentId: nextStuId,
              isNameMismatch: effectivePatch.adSoyad !== undefined && nextMatched ? false : r.isNameMismatch,
            };
          })
        : prev
    );
  };

  const handleAssignStudentToPreviewRow = (
    lineIndex: number,
    patch: { ogrenciNo: string; adSoyad: string; sinif: string; studentId?: string }
  ) => {
    const dupRow = findDuplicatePreviewRow(lineIndex, patch.ogrenciNo, patch.studentId);
    if (dupRow) {
      showConfirm(
        '⚠️ Mükerrer Öğrenci Uyarısı!',
        `"${patch.ogrenciNo} - ${patch.adSoyad} (${patch.sinif || 'Şubesiz'})" adlı öğrenci bu sınavda zaten #${Number(dupRow.lineIndex ?? 0) + 1}. TXT satırındaki kayıtla (${dupRow.adSoyad || dupRow.rawAdSoyad || 'Öğrenci'}) eşleşmiş durumda!\n\nAynı öğrenciyi bu satıra (#${Number(lineIndex) + 1}) da atamak istediğinize emin misiniz?`,
        () => {
          handleUpdatePreviewRowOverride(lineIndex, patch);
          setSearchingStudentForLine(null);
        }
      );
      return;
    }

    handleUpdatePreviewRowOverride(lineIndex, patch);
    setSearchingStudentForLine(null);
  };

  const handleExcludePreviewLine = (lineIndex: number) => {
    setEvalExcludedLines((prev) => (prev.includes(lineIndex) ? prev : [...prev, lineIndex]));
    setEvalPreviewResults((prev) => (prev ? prev.filter((r) => r.lineIndex !== lineIndex) : prev));
  };

  const handleBulkExcludePreviewRows = (modeType: 'MISSING_BOOKLET' | 'UNMATCHED') => {
    if (!evalPreviewResults) return;
    const toExclude = evalPreviewResults
      .filter((r) => (modeType === 'MISSING_BOOKLET' ? r.hasMissingBooklet : !r.isMatchedInDb))
      .map((r) => r.lineIndex);

    if (toExclude.length === 0) {
      showAlert('Bilgi', 'Bu kriterde silinecek öğrenci satırı bulunmuyor.');
      return;
    }

    setEvalExcludedLines((prev) => Array.from(new Set([...prev, ...toExclude])));
    setEvalPreviewResults((prev) => (prev ? prev.filter((r) => !toExclude.includes(r.lineIndex)) : prev));
    showAlert(
      'Listeden Çıkarıldı 🗑️',
      `${toExclude.length} öğrenci değerlendirme listesinden çıkarıldı. Dilerseniz "Silinenleri Geri Al" ile geri alabilirsiniz.`
    );
  };

  const handleBulkSetMissingBooklets = async (bookletType: 'A' | 'B' | 'C' | 'D' = 'A') => {
    if (!evalPreviewResults) return;
    const missingRows = evalPreviewResults.filter((r) => r.hasMissingBooklet);
    if (missingRows.length === 0) {
      showAlert('Bilgi', 'Kitapçık türü işaretlemeyen öğrenci bulunmuyor.');
      return;
    }

    const nextOverrides: Record<number, any> = { ...evalRowOverrides };
    missingRows.forEach((r) => {
      const idx = r.lineIndex;
      nextOverrides[idx] = {
        ...(nextOverrides[idx] || { lineIndex: idx }),
        lineIndex: idx,
        kitapcikTuru: bookletType,
      };
    });

    setEvalRowOverrides(nextOverrides);
    setEvalPreviewResults((prev) =>
      prev
        ? prev.map((r) =>
            r.hasMissingBooklet
              ? { ...r, kitapcikTuru: bookletType, hasMissingBooklet: false }
              : r
          )
        : prev
    );

    await handleRunEvaluation(false, undefined, undefined, nextOverrides);
  };

  // Öğrenci Kodlama & Detay Popup'ı Açma
  const handleOpenStudentDetailModal = (r: any) => {
    setEditingStudentRow(r);
    setTempStudentNo(String(r.ogrenciNo || ''));
    setTempStudentName(String(r.adSoyad || ''));
    setTempStudentClass(String(r.sinif || ''));
    setTempBooklet(r.kitapcikTuru && r.kitapcikTuru !== '?' ? r.kitapcikTuru : 'A');

    // Yalnızca kullanıcının daha önce elle değiştirdiği ders kodlamalarını (override) yükle;
    // değiştirilmeyen dersler doğrudan orijinal TXT satırından ve güncel şablon sütunundan canlı okunur.
    const existingOverride = evalRowOverrides[r.lineIndex];
    const ansMap: Record<string, string> = {};
    if (existingOverride?.dersCevaplari) {
      Object.assign(ansMap, existingOverride.dersCevaplari);
    }
    setTempRowAnswers(ansMap);
    setStudentDetailModalVisible(true);
  };

  const handleSaveStudentRowDetail = async () => {
    if (!editingStudentRow) return;
    const lineIndex = editingStudentRow.lineIndex;
    const trimmedNo = tempStudentNo.trim();
    const hasManualAnswerEdits = Object.keys(tempRowAnswers).length > 0;
    const patch: any = {
      lineIndex,
      ogrenciNo: trimmedNo,
      adSoyad: tempStudentName.trim(),
      sinif: tempStudentClass.trim(),
      kitapcikTuru: tempBooklet,
      ...(hasManualAnswerEdits ? { dersCevaplari: tempRowAnswers } : {}),
    };

    const applyAndSave = async () => {
      const nextOverrides = {
        ...evalRowOverrides,
        [lineIndex]: patch,
      };
      setEvalRowOverrides(nextOverrides);

      setStudentDetailModalVisible(false);

      // Otomatik olarak yeni cevap ve kodlamalarla önizlemeyi yeniden değerlendir
      await handleRunEvaluation(false, undefined, undefined, nextOverrides);
    };

    const dupRow = findDuplicatePreviewRow(lineIndex, trimmedNo);
    if (dupRow) {
      showConfirm(
        '⚠️ Mükerrer Öğrenci Uyarısı!',
        `"${trimmedNo} - ${patch.adSoyad}" numaralı öğrenci zaten #${Number(dupRow.lineIndex ?? 0) + 1}. TXT satırındaki kayıtla (${dupRow.adSoyad || dupRow.rawAdSoyad || 'Öğrenci'}) eşleşmiş durumda!\n\nYine de kaydetmek istiyor musunuz?`,
        () => {
          applyAndSave();
        }
      );
      return;
    }

    await applyAndSave();
  };

  const handleRunEvaluation = async (
    saveResults: boolean,
    customExcludedLines?: number[],
    customSelectedClasses?: string[],
    customRowOverrides?: Record<number, any>,
    customEvalMode?: 'ALL' | 'ONLY_NEW'
  ) => {
    if (!evalExam || !evalTxtContent.trim()) {
      showAlert('Uyarı', 'Lütfen optik veri satırlarını yükleyin veya yapıştırın.');
      return;
    }
    const val = validateExamAnswerKeys(evalExam);
    if (!val.isValid) {
      showAlert('Cevap Anahtarı Uyuşmazlığı ⚠️', val.error);
      return;
    }
    const isDetectingClassesOnly = Array.isArray(customSelectedClasses) && customSelectedClasses.length === 0;
    const activeClasses = customSelectedClasses ?? (evalFilterClassesEnabled ? evalSelectedClasses : []);
    if (evalFilterClassesEnabled && activeClasses.length === 0 && !isDetectingClassesOnly && (saveResults || evalAvailableClasses.length > 0)) {
      showAlert('Uyarı', '"Sadece Seçilen Şubeleri Değerlendir" aktif. Lütfen en az bir şube seçiniz.');
      return;
    }

    const activeEvalMode = customEvalMode ?? evalMode;

    setActionLoading(true);
    try {
      const overridesList = Object.values(customRowOverrides ?? evalRowOverrides);

      // Dinamik şablon derslerini sınavın ders isimleriyle ("Temel Matematik" <-> "Matematik" vb.) birebir eşleştir
      let alignedDinamikForm = evalCustomParams || undefined;
      if (evalCustomParams && Array.isArray(evalExam?.dersler) && evalExam.dersler.length > 0) {
        const rawFormDersler = Array.isArray(evalCustomParams.dersler) ? evalCustomParams.dersler : [];
        const examDersler = evalExam.dersler;
        const alignedDersler: any[] = [];

        examDersler.forEach((exDers: any, exIdx: number) => {
          const matched = matchFormLessonForExamLesson(exDers, exIdx, rawFormDersler, examDersler);
          if (matched) {
            alignedDersler.push({
              dersAdi: exDers.dersAdi,
              dersGrubu: exDers.dersGrubu || matched.dersGrubu || '',
              baslangicSutun: Number(matched.baslangicSutun ?? 0),
              karakterSayisi: Number(exDers.soruSayisi || matched.karakterSayisi || 20),
              siraNo: exDers.siraNo || exIdx + 1,
            });
          }
        });

        alignedDinamikForm = {
          ...evalCustomParams,
          dersler: alignedDersler.length > 0 ? alignedDersler : rawFormDersler,
        };
      }

      const res = await apiRequest<any>('Optik/evaluate', 'POST', {
        sinavId: evalExam.id,
        formId: evalFormId || evalExam?.optikFormId || selectedFormForEval?.id || undefined,
        txtContent: evalTxtContent,
        saveResults,
        onlyNewStudents: activeEvalMode === 'ONLY_NEW',
        numarasizlariDahilEt: true,
        selectedClasses: evalFilterClassesEnabled && activeClasses.length > 0 ? activeClasses : undefined,
        excludedLineIndices: customExcludedLines ?? evalExcludedLines,
        rowOverrides: overridesList.length > 0 ? overridesList : undefined,
        dinamikForm: alignedDinamikForm,
      });

      if (res.success && res.data) {
        const resultRows = Array.isArray(res.data.results) ? res.data.results : [];
        setEvalPreviewResults(resultRows);
        setRecentlyMatchedLines([]);
        if (studentDetailModalVisible && editingStudentRow) {
          const updatedRow = resultRows.find((r: any) => r.lineIndex === editingStudentRow.lineIndex);
          if (updatedRow) {
            setEditingStudentRow(updatedRow);
          }
        }
        if (Array.isArray(res.data.availableClasses)) {
          const countByClass: Record<string, number> = {};
          resultRows.forEach((r: any) => {
            const cls = String(r?.sinif || '').trim();
            if (cls) countByClass[cls] = (countByClass[cls] || 0) + 1;
          });
          const normalizedClasses = res.data.availableClasses
            .map((c: any) => {
              if (typeof c === 'string') {
                const s = c.trim();
                return s ? { sinif: s, count: countByClass[s] ?? 0 } : null;
              }
              if (c && typeof c === 'object') {
                const s = String(c.sinif ?? c.Sinif ?? '').trim();
                const cnt = Number(c.count ?? c.Count ?? countByClass[s] ?? 0);
                return s ? { sinif: s, count: cnt } : null;
              }
              return null;
            })
            .filter(Boolean) as Array<{ sinif: string; count: number }>;

          setEvalAvailableClasses((prev) => {
            // Eğer eski sunucu sürümü sadece filtrelenen şubeleri döndürdüyse, önceki tam şube listesini koru
            if (activeClasses.length > 0 && prev.length > normalizedClasses.length) {
              return prev;
            }
            return normalizedClasses;
          });
        }
        setEvalDiagCounts({
          unmatchedCount: res.data.unmatchedCount || 0,
          nameMismatchCount: res.data.nameMismatchCount || 0,
          missingBookletCount: res.data.missingBookletCount || 0,
        });
        if (saveResults) {
          showAlert('Değerlendirme Tamamlandı 🎯', res.data.message);
          setEvalModalVisible(false);
          setSelectedExamId(evalExam.id);
          setActiveSubTab('analytics');
          await loadInitialData();
          await loadExamAnalyticsAndResults(evalExam.id);
        }
      } else {
        showAlert('Değerlendirme Hatası', res.error || 'Optik veriler değerlendirilemedi.');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // =========================================================================
  // ÖĞRENCİ & VELİ GÖRÜNÜMÜ (mode === 'student')
  // =========================================================================
  if (mode === 'student') {
    const participatedExams = exams.filter((exam) => Boolean(exam.myResult));
    return (
      <View style={styles.container}>
        <View style={styles.headerBanner}>
          <Text style={styles.headerBannerTitle}>🎯 Optik Deneme Sınavı Sonuçlarım & Kazanım Karnem</Text>
          <Text style={styles.headerBannerSub}>
            Katıldığınız ve okul idaresi tarafından açıklanan optik sınav sonuçlarınızı, netlerinizi ve konu bazlı eksik kazanımlarınızı buradan inceleyebilirsiniz.
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#2563EB" style={{ marginVertical: 24 }} />
        ) : participatedExams.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyCardTitle}>Katıldığınız açıklanmış bir optik deneme sınavı bulunmuyor</Text>
            <Text style={styles.emptyCardSub}>
              Katıldığınız sınavların sonuçları okul idaresi tarafından erişime açıldığında bu ekranda otomatik olarak listelenecektir.
            </Text>
          </View>
        ) : (
          participatedExams.map((exam) => {
            const myRes = exam.myResult;
            return (
              <View key={exam.id} style={styles.examCard}>
                <View style={styles.examCardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.examTitle}>{exam.sinavAdi}</Text>
                    <Text style={styles.examMeta}>
                      📅 {new Date(exam.uygulamaTarihi).toLocaleDateString('tr-TR')} ·{' '}
                      {exam.yanlisDogruyuGotururSayisi > 0
                        ? `${exam.yanlisDogruyuGotururSayisi} Yanlış 1 Doğruyu Götürür`
                        : 'Yanlış Doğruyu Götürmez'}
                    </Text>
                  </View>
                  {myRes && (
                    <View style={styles.scoreBadge}>
                      <Text style={styles.scoreBadgeLabel}>PUAN</Text>
                      <Text style={styles.scoreBadgeValue}>{myRes.puan}</Text>
                    </View>
                  )}
                </View>

                {myRes && (
                  <>
                    <View style={styles.studentSummaryRow}>
                      <View style={styles.statMiniBox}>
                        <Text style={styles.statMiniVal}>{myRes.toplamDogru}</Text>
                        <Text style={[styles.statMiniLbl, { color: '#16A34A' }]}>Doğru</Text>
                      </View>
                      <View style={styles.statMiniBox}>
                        <Text style={styles.statMiniVal}>{myRes.toplamYanlis}</Text>
                        <Text style={[styles.statMiniLbl, { color: '#DC2626' }]}>Yanlış</Text>
                      </View>
                      <View style={styles.statMiniBox}>
                        <Text style={styles.statMiniVal}>{myRes.toplamBos}</Text>
                        <Text style={[styles.statMiniLbl, { color: '#64748B' }]}>Boş</Text>
                      </View>
                      <View style={[styles.statMiniBox, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                        <Text style={[styles.statMiniVal, { color: '#1D4ED8' }]}>{myRes.toplamNet}</Text>
                        <Text style={[styles.statMiniLbl, { color: '#1D4ED8' }]}>Toplam Net</Text>
                      </View>
                    </View>

                    {/* İdare Sıralamayı Açtıysa Dereceleri Göster */}
                    {exam.showRankingToStudents && myRes.okulSirasi ? (
                      <View style={styles.rankingRow}>
                        <View style={styles.rankChip}>
                          <Text style={styles.rankChipText}>
                            🏆 Okul Derecesi: {myRes.okulSirasi}. / {myRes.toplamKatilimci} Öğrenci
                          </Text>
                        </View>
                        <View style={[styles.rankChip, { backgroundColor: '#F0FDF4', borderColor: '#86EFAC' }]}>
                          <Text style={[styles.rankChipText, { color: '#15803D' }]}>
                            🥇 Sınıf ({myRes.sinif}) Derecesi: {myRes.sinifSirasi}. / {myRes.sinifKatilimci} Öğrenci
                          </Text>
                        </View>
                      </View>
                    ) : null}

                    {/* Ders Bazlı Net Özeti */}
                    <View style={styles.lessonChipsRow}>
                      {(myRes.dersSonuclari || []).map((ds: any, i: number) => (
                        <View key={i} style={styles.lessonNetChip}>
                          <Text style={styles.lessonNetName}>{ds.dersAdi}</Text>
                          <Text style={styles.lessonNetDetail}>
                            {ds.dogruSayisi}D · {ds.yanlisSayisi}Y · <Text style={{ fontWeight: '800', color: '#1D4ED8' }}>{ds.net} Net</Text>
                          </Text>
                        </View>
                      ))}
                    </View>

                    <TouchableOpacity
                      style={styles.openReportBtn}
                      onPress={() => handleOpenStudentReport(exam.id, myRes.id || myRes.ogrenciNo)}
                    >
                      <Text style={styles.openReportBtnText}>📄 Detaylı Konu & Kazanım Karnemi Görüntüle ➔</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            );
          })
        )}

        {renderStudentReportModal()}
      </View>
    );
  }

  // =========================================================================
  // DETAYLI ÖĞRENCİ KARNESİ MODALI (TÜM ROLLER İÇİN ORTAK)
  // =========================================================================
  function renderStudentReportModal() {
    const stu = reportModalData?.student;
    const ex = reportModalData?.exam;
    const lessons = [...(reportModalData?.lessons || [])].sort((a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0));
    const kazanimlar = reportModalData?.kazanimAnalizi || [];

    return (
      <Modal
        visible={reportModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReportModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { maxHeight: '92%' }]}>
            <View style={styles.modalTopBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalLargeTitle}>🎓 Detaylı Sınav & Konu-Kazanım Karnesi</Text>
                <Text style={styles.modalLargeSub}>
                  {ex?.sinavAdi} · {stu?.adSoyad} (No: {stu?.ogrenciNo} · Sınıf: {stu?.sinif} · Kitapçık: {stu?.kitapcikTuru})
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {reportModalData && (
                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                    onPress={() => printOptikStudentReportsPdf(ex, [reportModalData])}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>🖨️ PDF / Yazdır</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.closeBtn} onPress={() => setReportModalVisible(false)}>
                  <Text style={styles.closeBtnText}>✕ Kapat</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView style={{ marginTop: 10 }} showsVerticalScrollIndicator={false}>
              {stu && (
                <>
                  {/* Karne Üst Özet Kartları */}
                  <View style={styles.studentSummaryRow}>
                    <View style={styles.statMiniBox}>
                      <Text style={styles.statMiniVal}>{stu.puan}</Text>
                      <Text style={[styles.statMiniLbl, { color: '#7C3AED' }]}>Sınav Puanı</Text>
                    </View>
                    <View style={styles.statMiniBox}>
                      <Text style={styles.statMiniVal}>{stu.toplamNet}</Text>
                      <Text style={[styles.statMiniLbl, { color: '#1D4ED8' }]}>Öğrenci Net</Text>
                    </View>
                    <View style={styles.statMiniBox}>
                      <Text style={styles.statMiniVal}>{stu.sinifOrtalamaNet}</Text>
                      <Text style={styles.statMiniLbl}>Sınıf Ort. Net</Text>
                    </View>
                    <View style={styles.statMiniBox}>
                      <Text style={styles.statMiniVal}>{stu.okulOrtalamaNet}</Text>
                      <Text style={styles.statMiniLbl}>Okul Ort. Net</Text>
                    </View>
                    {stu.okulSirasi ? (
                      <View style={[styles.statMiniBox, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
                        <Text style={[styles.statMiniVal, { color: '#B45309' }]}>
                          #{stu.okulSirasi}/{stu.toplamKatilimci}
                        </Text>
                        <Text style={[styles.statMiniLbl, { color: '#B45309' }]}>Okul Sırası</Text>
                      </View>
                    ) : null}
                    {stu.sinifSirasi ? (
                      <View style={[styles.statMiniBox, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}>
                        <Text style={[styles.statMiniVal, { color: '#15803D' }]}>
                          #{stu.sinifSirasi}/{stu.sinifKatilimci}
                        </Text>
                        <Text style={[styles.statMiniLbl, { color: '#15803D' }]}>Sınıf Sırası</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* KARNE GÖRSEL GRAFİKLERİ (1. Soru Dağılımı & Genel Net Kıyas + 2. Ders Bazlı Net Karşılaştırma) */}
                  {(() => {
                    const totalQ = Math.max(
                      1,
                      lessons.reduce((acc: number, l: any) => acc + (Number(l.soruSayisi) || 0), 0)
                    );
                    const totD = Number(stu.toplamDogru ?? lessons.reduce((acc: number, l: any) => acc + (Number(l.dogruSayisi) || 0), 0));
                    const totY = Number(stu.toplamYanlis ?? lessons.reduce((acc: number, l: any) => acc + (Number(l.yanlisSayisi) || 0), 0));
                    const totB = Number(stu.toplamBos ?? lessons.reduce((acc: number, l: any) => acc + (Number(l.bosSayisi) || 0), 0));
                    const pctD = Math.round((totD * 100) / totalQ);
                    const pctY = Math.round((totY * 100) / totalQ);
                    const pctB = Math.max(0, 100 - pctD - pctY);

                    const maxNetVal = Math.max(
                      10,
                      totalQ,
                      Number(stu.toplamNet) || 0,
                      Number(stu.sinifOrtalamaNet) || 0,
                      Number(stu.okulOrtalamaNet) || 0
                    );
                    const stuBarH = Math.max(10, Math.round(((Number(stu.toplamNet) || 0) / maxNetVal) * 78));
                    const clsBarH = Math.max(10, Math.round(((Number(stu.sinifOrtalamaNet) || 0) / maxNetVal) * 78));
                    const schBarH = Math.max(10, Math.round(((Number(stu.okulOrtalamaNet) || 0) / maxNetVal) * 78));

                    return (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                        {/* Grafik 1: Soru Dağılımı & Genel Net Kıyas Grafiği */}
                        <View
                          style={{
                            flex: 1,
                            minWidth: 270,
                            backgroundColor: '#FFFFFF',
                            borderWidth: 1,
                            borderColor: '#CBD5E1',
                            borderRadius: 12,
                            padding: 12,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '900', color: '#1E3A8A', marginBottom: 8 }}>
                            🎯 Genel Soru Dağılımı & Ortalamalar Kıyas Grafiği
                          </Text>

                          {/* Yığılmış (Stacked) Doğru / Yanlış / Boş Dağılım Barı */}
                          <View style={{ marginBottom: 10 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                              <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#15803D' }}>
                                ✔ Doğru: {totD} (%{pctD})
                              </Text>
                              <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#DC2626' }}>
                                ✘ Yanlış: {totY} (%{pctY})
                              </Text>
                              <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>
                                ○ Boş: {totB} (%{pctB})
                              </Text>
                            </View>
                            <View
                              style={{
                                height: 14,
                                borderRadius: 999,
                                backgroundColor: '#E2E8F0',
                                flexDirection: 'row',
                                overflow: 'hidden',
                              }}
                            >
                              {pctD > 0 && <View style={{ width: `${pctD}%`, backgroundColor: '#16A34A', height: '100%' }} />}
                              {pctY > 0 && <View style={{ width: `${pctY}%`, backgroundColor: '#DC2626', height: '100%' }} />}
                              {pctB > 0 && <View style={{ width: `${pctB}%`, backgroundColor: '#CBD5E1', height: '100%' }} />}
                            </View>
                          </View>

                          {/* Dikey Sütun Kıyaslama: Öğrenci vs Sınıf vs Okul */}
                          <View
                            style={{
                              flexDirection: 'row',
                              alignItems: 'flex-end',
                              justifyContent: 'space-around',
                              height: 112,
                              backgroundColor: '#F8FAFC',
                              borderRadius: 10,
                              paddingVertical: 8,
                              paddingHorizontal: 10,
                              borderWidth: 1,
                              borderColor: '#E2E8F0',
                            }}
                          >
                            {[
                              { label: 'Öğrenci Net', val: stu.toplamNet, h: stuBarH, color: '#2563EB' },
                              { label: 'Sınıf Ort.', val: stu.sinifOrtalamaNet, h: clsBarH, color: '#10B981' },
                              { label: 'Okul Ort.', val: stu.okulOrtalamaNet, h: schBarH, color: '#F59E0B' },
                            ].map((item, idx) => (
                              <View key={idx} style={{ alignItems: 'center', flex: 1 }}>
                                <Text style={{ fontSize: 11, fontWeight: '900', color: item.color, marginBottom: 3 }}>
                                  {item.val}
                                </Text>
                                <View
                                  style={{
                                    width: 32,
                                    height: item.h,
                                    backgroundColor: item.color,
                                    borderTopLeftRadius: 6,
                                    borderTopRightRadius: 6,
                                    borderBottomLeftRadius: 2,
                                    borderBottomRightRadius: 2,
                                  }}
                                />
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#334155', marginTop: 4 }}>
                                  {item.label}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>

                        {/* Grafik 2: Ders Bazlı Öğrenci / Sınıf / Okul Net Karşılaştırma Grafiği */}
                        <View
                          style={{
                            flex: 1.3,
                            minWidth: 290,
                            backgroundColor: '#FFFFFF',
                            borderWidth: 1,
                            borderColor: '#CBD5E1',
                            borderRadius: 12,
                            padding: 12,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 4 }}>
                            <Text style={{ fontSize: 12, fontWeight: '900', color: '#1E3A8A' }}>
                              📊 Ders Bazlı Net Karşılaştırma Grafiği
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#2563EB' }}>■ Öğrenci</Text>
                              <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#10B981' }}>■ Sınıf</Text>
                              <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#F59E0B' }}>■ Okul</Text>
                            </View>
                          </View>

                          <View style={{ gap: 7 }}>
                            {lessons.map((l: any, lIdx: number) => {
                              const qMax = Math.max(1, Number(l.soruSayisi) || 20);
                              const sPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.net) || 0) / qMax) * 100)));
                              const cPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.sinifOrtalamaNet) || 0) / qMax) * 100)));
                              const oPct = Math.min(100, Math.max(2, Math.round((Math.max(0, Number(l.okulOrtalamaNet) || 0) / qMax) * 100)));

                              return (
                                <View key={lIdx}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                                      {l.dersAdi} ({l.soruSayisi} S.)
                                    </Text>
                                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#475569' }}>
                                      Öğr: <Text style={{ color: '#2563EB', fontWeight: '900' }}>{l.net}</Text> · Snf:{' '}
                                      <Text style={{ color: '#10B981', fontWeight: '800' }}>{l.sinifOrtalamaNet}</Text> · Okl:{' '}
                                      <Text style={{ color: '#F59E0B', fontWeight: '800' }}>{l.okulOrtalamaNet}</Text>
                                    </Text>
                                  </View>
                                  <View style={{ backgroundColor: '#F1F5F9', borderRadius: 4, padding: 2.5, gap: 2 }}>
                                    <View style={{ height: 4.5, width: `${sPct}%`, backgroundColor: '#2563EB', borderRadius: 2 }} />
                                    <View style={{ height: 3.5, width: `${cPct}%`, backgroundColor: '#10B981', borderRadius: 2 }} />
                                    <View style={{ height: 3.5, width: `${oPct}%`, backgroundColor: '#F59E0B', borderRadius: 2 }} />
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      </View>
                    );
                  })()}

                  {/* Ders Grubu Özet Kartları (Fen Bilimleri, Sosyal Bilimler vb.) */}
                  {Array.isArray(reportModalData?.grupOzetleri) && reportModalData.grupOzetleri.length > 0 && (
                    <View style={{ marginBottom: 14, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 10 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                        🏷️ Ders Grubu Toplam Netleri:
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {reportModalData.grupOzetleri.map((grp: any, gIdx: number) => (
                          <View key={gIdx} style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F172A' }}>{grp.grupAdi}</Text>
                            <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                              {grp.dogruSayisi}D · {grp.yanlisSayisi}Y · <Text style={{ fontWeight: '800', color: '#1D4ED8' }}>{grp.net} Net</Text> (%{grp.basariYuzdesi})
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}

                  {/* Son Sınavların Karşılaştırmalı Sonuçları (Aynı Sınav Türü Gelişim Takibi) */}
                  {(() => {
                    const currentExamType = String(reportModalData?.exam?.sinavTuru || 'SERBEST').trim().toUpperCase();
                    const sameTypeRecentExams = (Array.isArray(reportModalData?.recentExams) ? reportModalData.recentExams : []).filter(
                      (re: any) => String(re?.sinavTuru || currentExamType).trim().toUpperCase() === currentExamType
                    );
                    if (sameTypeRecentExams.length === 0) return null;

                    const lessonNamesOrder: string[] = [];
                    const seenNorms = new Set<string>();
                    lessons.forEach((l: any) => {
                      const nk = normalizeLessonKeyFront(l.dersAdi);
                      if (l.dersAdi && !seenNorms.has(nk)) {
                        seenNorms.add(nk);
                        lessonNamesOrder.push(l.dersAdi);
                      }
                    });
                    sameTypeRecentExams.forEach((re: any) => {
                      (re.dersler || []).forEach((d: any) => {
                        const nk = normalizeLessonKeyFront(d.dersAdi);
                        if (d.dersAdi && !seenNorms.has(nk)) {
                          seenNorms.add(nk);
                          lessonNamesOrder.push(d.dersAdi);
                        }
                      });
                    });

                    return (
                      <View style={{ marginBottom: 14, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E3A8A', marginBottom: 6 }}>
                          📈 Son {currentExamType} Sınavları Karşılaştırmalı Sonuçları ({sameTypeRecentExams.length} Sınav · Toplam Puan & Ders Bazlı)
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View>
                            <View style={{ flexDirection: 'row', backgroundColor: '#EFF6FF', borderBottomWidth: 1, borderColor: '#BFDBFE', paddingVertical: 6, paddingHorizontal: 8 }}>
                              <Text style={{ width: 82, fontSize: 10, fontWeight: '800', color: '#1E3A8A' }}>Tarih</Text>
                              <Text style={{ width: 150, fontSize: 10, fontWeight: '800', color: '#1E3A8A' }}>Sınav Adı</Text>
                              {lessonNamesOrder.map((lName, lIdx) => (
                                <Text key={lIdx} style={{ width: 72, fontSize: 9.5, fontWeight: '800', color: '#334155', textAlign: 'center' }} numberOfLines={1}>
                                  {lName}
                                </Text>
                              ))}
                              <Text style={{ width: 76, fontSize: 10, fontWeight: '800', color: '#1D4ED8', textAlign: 'center' }}>Toplam Net</Text>
                              <Text style={{ width: 72, fontSize: 10, fontWeight: '800', color: '#7C3AED', textAlign: 'center' }}>Toplam Puan</Text>
                              {(currentExamType === 'TYT' || currentExamType === 'AYT') && (
                                <>
                                  <Text style={{ width: 66, fontSize: 10, fontWeight: '800', color: '#059669', textAlign: 'center' }}>SAY Puan</Text>
                                  <Text style={{ width: 66, fontSize: 10, fontWeight: '800', color: '#0284C7', textAlign: 'center' }}>EA Puan</Text>
                                  <Text style={{ width: 66, fontSize: 10, fontWeight: '800', color: '#D97706', textAlign: 'center' }}>SÖZ Puan</Text>
                                </>
                              )}
                              <Text style={{ width: 64, fontSize: 10, fontWeight: '800', color: '#B45309', textAlign: 'center' }}>Okul Sıra</Text>
                            </View>
                            {sameTypeRecentExams.map((re: any, reIdx: number) => {
                              const isCurrent = Boolean(re.isCurrentExam || re.sinavId === reportModalData?.exam?.id);
                              const prevExam = reIdx + 1 < sameTypeRecentExams.length ? sameTypeRecentExams[reIdx + 1] : null;
                              const puanDiff = prevExam ? Number((Number(re.puan || 0) - Number(prevExam.puan || 0)).toFixed(2)) : null;

                              return (
                                <View
                                  key={reIdx}
                                  style={{
                                    flexDirection: 'row',
                                    borderBottomWidth: 1,
                                    borderColor: '#E2E8F0',
                                    paddingVertical: 6,
                                    paddingHorizontal: 8,
                                    backgroundColor: isCurrent ? '#EEF2FF' : reIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                                    alignItems: 'center',
                                  }}
                                >
                                  <Text style={{ width: 82, fontSize: 10, color: '#475569' }}>
                                    {re.uygulamaTarihi ? new Date(re.uygulamaTarihi).toLocaleDateString('tr-TR') : '-'}
                                  </Text>
                                  <View style={{ width: 150, paddingRight: 6 }}>
                                    <Text style={{ fontSize: 10, fontWeight: isCurrent ? '800' : '700', color: isCurrent ? '#3730A3' : '#0F172A' }} numberOfLines={1}>
                                      {isCurrent ? '★ ' : ''}{re.sinavAdi}
                                    </Text>
                                  </View>
                                  {lessonNamesOrder.map((lName, lIdx) => {
                                    const matchedD = (re.dersler || []).find((d: any) =>
                                      areLessonNamesEquivalentFront(d.dersAdi, lName) || normalizeLessonKeyFront(d.dersAdi) === normalizeLessonKeyFront(lName)
                                    );
                                    return (
                                      <Text key={lIdx} style={{ width: 72, fontSize: 10.5, fontWeight: '700', color: matchedD ? '#0F172A' : '#94A3B8', textAlign: 'center' }}>
                                        {matchedD ? matchedD.net : '-'}
                                      </Text>
                                    );
                                  })}
                                  <Text style={{ width: 76, fontSize: 11, fontWeight: '800', color: '#1D4ED8', textAlign: 'center' }}>
                                    {re.toplamNet}
                                  </Text>
                                  <View style={{ width: 72, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#7C3AED', textAlign: 'center' }}>
                                      {re.puan}
                                    </Text>
                                    {puanDiff !== null && puanDiff !== 0 && (
                                      <Text style={{ fontSize: 8.5, fontWeight: '800', color: puanDiff > 0 ? '#15803D' : '#DC2626' }}>
                                        {puanDiff > 0 ? `+${puanDiff}` : puanDiff}
                                      </Text>
                                    )}
                                  </View>
                                  {(currentExamType === 'TYT' || currentExamType === 'AYT') && (
                                    <>
                                      <Text style={{ width: 66, fontSize: 10.5, fontWeight: '800', color: '#059669', textAlign: 'center' }}>
                                        {re.sayPuan ?? '-'}
                                      </Text>
                                      <Text style={{ width: 66, fontSize: 10.5, fontWeight: '800', color: '#0284C7', textAlign: 'center' }}>
                                        {re.eaPuan ?? '-'}
                                      </Text>
                                      <Text style={{ width: 66, fontSize: 10.5, fontWeight: '800', color: '#D97706', textAlign: 'center' }}>
                                        {re.sozPuan ?? '-'}
                                      </Text>
                                    </>
                                  )}
                                  <Text style={{ width: 64, fontSize: 10, fontWeight: '700', color: '#B45309', textAlign: 'center' }}>
                                    {re.okulSirasi ? `#${re.okulSirasi}` : '-'}
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        </ScrollView>
                      </View>
                    );
                  })()}

                  {/* 1. Ders Bazlı Karşılaştırma ve Cevap Anahtarı Şeridi */}
                  <Text style={styles.sectionHeading}>📚 Ders Bazlı Performans & Soru Cevap Anahtarı</Text>
                  {lessons.map((l: any, idx: number) => {
                    const currentExamType = String(reportModalData?.exam?.sinavTuru || 'SERBEST').trim().toUpperCase();
                    const sameTypeRecent = (Array.isArray(reportModalData?.recentExams) ? reportModalData.recentExams : []).filter(
                      (re: any) => String(re?.sinavTuru || currentExamType).trim().toUpperCase() === currentExamType
                    );
                    const lessonHistory = sameTypeRecent
                      .map((re: any) => {
                        const dMatch = (re.dersler || []).find((d: any) =>
                          areLessonNamesEquivalentFront(d.dersAdi, l.dersAdi) || normalizeLessonKeyFront(d.dersAdi) === normalizeLessonKeyFront(l.dersAdi)
                        );
                        return dMatch
                          ? {
                              sinavAdi: re.sinavAdi,
                              isCurrent: Boolean(re.isCurrentExam || re.sinavId === reportModalData?.exam?.id),
                              net: dMatch.net,
                            }
                          : null;
                      })
                      .filter(Boolean) as Array<{ sinavAdi: string; isCurrent: boolean; net: number }>;

                    return (
                    <View key={idx} style={styles.reportLessonBox}>
                      <View style={styles.reportLessonHeader}>
                        <Text style={styles.reportLessonTitle}>
                          {l.dersAdi}
                          {l.dersGrubu ? <Text style={{ fontSize: 11, fontWeight: '600', color: '#6366F1' }}> ({l.dersGrubu})</Text> : null}
                        </Text>
                        <Text style={styles.reportLessonStats}>
                          {l.dogruSayisi}D · {l.yanlisSayisi}Y · {l.bosSayisi}B ·{' '}
                          <Text style={{ fontWeight: '800', color: '#1D4ED8' }}>{l.net} Net</Text> (Sınıf Ort: {l.sinifOrtalamaNet} · Okul Ort: {l.okulOrtalamaNet})
                        </Text>
                      </View>

                      {lessonHistory.length > 1 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#475569' }}>
                              📊 {currentExamType} Kıyas:
                            </Text>
                            {lessonHistory.map((lh, lhIdx) => (
                              <View
                                key={lhIdx}
                                style={{
                                  backgroundColor: lh.isCurrent ? '#DBEAFE' : '#F1F5F9',
                                  borderWidth: 1,
                                  borderColor: lh.isCurrent ? '#93C5FD' : '#CBD5E1',
                                  borderRadius: 6,
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                }}
                              >
                                <Text style={{ fontSize: 9.5, fontWeight: lh.isCurrent ? '800' : '600', color: lh.isCurrent ? '#1D4ED8' : '#334155' }}>
                                  {lh.sinavAdi}: {lh.net} Net
                                </Text>
                              </View>
                            ))}
                          </View>
                        </ScrollView>
                      )}

                      {/* Başarı Çubuğu */}
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.min(100, l.basariYuzdesi)}%`,
                              backgroundColor: l.basariYuzdesi >= 75 ? '#10B981' : l.basariYuzdesi >= 50 ? '#3B82F6' : '#EF4444',
                            },
                          ]}
                        />
                      </View>

                      {/* Soru Soru Optik Şerit */}
                      {(l.sorular || []).length > 12 && (
                        <Text style={{ fontSize: 10, color: '#64748B', marginTop: 6, fontStyle: 'italic' }}>
                          ↔️ Tüm {l.sorular.length} soruyu görmek için yatay kaydırınız:
                        </Text>
                      )}
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={true}
                        nestedScrollEnabled={true}
                        style={{ marginTop: 6, width: '100%' }}
                        contentContainerStyle={{ paddingBottom: 6 }}
                      >
                        <View style={{ flexDirection: 'row', gap: 4 }}>
                          {(l.sorular || []).map((q: any) => {
                            const bg =
                              q.durum === 'DOGRU'
                                ? '#DCFCE7'
                                : q.durum === 'YANLIS'
                                ? '#FEE2E2'
                                : '#F1F5F9';
                            const fg =
                              q.durum === 'DOGRU'
                                ? '#15803D'
                                : q.durum === 'YANLIS'
                                ? '#DC2626'
                                : '#64748B';
                            return (
                              <View key={q.soruNo} style={[styles.qCell, { backgroundColor: bg }]}>
                                <Text style={styles.qCellNum}>{q.soruNo}</Text>
                                <Text style={[styles.qCellAns, { color: fg }]}>{q.ogrenciCevabi}</Text>
                                <Text style={styles.qCellKey}>{q.dogruCevap}</Text>
                              </View>
                            );
                          })}
                        </View>
                      </ScrollView>
                    </View>
                    );
                  })}

                  {/* Soru Bazlı Konu ve Doğru/Öğrenci Cevabı Tablosu (karne örnek.pdf Sayfa 2 gibi) */}
                  {(() => {
                    const qList: any[] = [];
                    lessons.forEach((l: any) => {
                      (l.sorular || []).forEach((q: any) => {
                        if (q.konuAdi || q.kazanimAciklamasi) {
                          qList.push({ ...q, dersAdi: l.dersAdi });
                        }
                      });
                    });
                    if (qList.length === 0) return null;

                    return (
                      <View style={{ marginBottom: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 8 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A', marginBottom: 6 }}>
                          📋 Soru Bazlı Konu & Doğru / Öğrenci Cevabı Analizi
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View>
                            <View style={{ flexDirection: 'row', backgroundColor: '#F1F5F9', paddingVertical: 5, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: '#CBD5E1' }}>
                              <Text style={{ width: 35, fontSize: 9.5, fontWeight: '800', textAlign: 'center' }}>No</Text>
                              <Text style={{ width: 110, fontSize: 9.5, fontWeight: '800' }}>Ders</Text>
                              <Text style={{ width: 220, fontSize: 9.5, fontWeight: '800' }}>Konu / Kazanım</Text>
                              <Text style={{ width: 35, fontSize: 9.5, fontWeight: '800', textAlign: 'center' }}>DC</Text>
                              <Text style={{ width: 35, fontSize: 9.5, fontWeight: '800', textAlign: 'center' }}>ÖC</Text>
                              <Text style={{ width: 45, fontSize: 9.5, fontWeight: '800', textAlign: 'center' }}>Durum</Text>
                            </View>
                            {qList.map((qr: any, qIdx: number) => {
                              const isCorr = qr.durum === 'DOGRU';
                              const isWrn = qr.durum === 'YANLIS';
                              const bg = isCorr ? '#DCFCE7' : isWrn ? '#FEE2E2' : '#F1F5F9';
                              const fg = isCorr ? '#15803D' : isWrn ? '#DC2626' : '#64748B';
                              const icon = isCorr ? '✔' : isWrn ? '✘' : '-';
                              return (
                                <View key={qIdx} style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: '#F1F5F9', paddingVertical: 4, paddingHorizontal: 6, alignItems: 'center' }}>
                                  <Text style={{ width: 35, fontSize: 9, textAlign: 'center', fontWeight: '700' }}>{qr.soruNo}</Text>
                                  <Text style={{ width: 110, fontSize: 9, fontWeight: '600', color: '#334155' }} numberOfLines={1}>{qr.dersAdi}</Text>
                                  <Text style={{ width: 220, fontSize: 9, color: '#0F172A' }} numberOfLines={1}>{qr.konuAdi || qr.kazanimAciklamasi}</Text>
                                  <Text style={{ width: 35, fontSize: 9.5, textAlign: 'center', fontWeight: '800' }}>{qr.dogruCevap}</Text>
                                  <Text style={{ width: 35, fontSize: 9.5, textAlign: 'center', fontWeight: '800', color: fg }}>{qr.ogrenciCevabi}</Text>
                                  <View style={{ width: 45, alignItems: 'center' }}>
                                    <View style={{ backgroundColor: bg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 3 }}>
                                      <Text style={{ fontSize: 9, fontWeight: '800', color: fg }}>{icon}</Text>
                                    </View>
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </ScrollView>
                      </View>
                    );
                  })()}

                  {/* 2. Konu & Kazanım Analizi Tablosu */}
                  <Text style={styles.sectionHeading}>🎯 Konu ve Kazanım Bazlı Başarı Analizi</Text>
                  {kazanimlar.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <Text style={styles.emptyCardSub}>
                        Bu sınav için henüz soru-konu/kazanım eşleştirmesi tanımlanmamış. İdare veya öğretmen panelinden kazanımlar eklendiğinde burada otomatik konu analizi görüntülenir.
                      </Text>
                    </View>
                  ) : (
                    kazanimlar.map((k: any, i: number) => {
                      const badgeBg =
                        k.basariYuzdesi >= 75 ? '#DCFCE7' : k.basariYuzdesi >= 50 ? '#FEF3C7' : '#FEE2E2';
                      const badgeFg =
                        k.basariYuzdesi >= 75 ? '#15803D' : k.basariYuzdesi >= 50 ? '#B45309' : '#DC2626';

                      return (
                        <View key={i} style={styles.kazanimRowCard}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.kazanimTopicTitle}>
                              [{k.dersAdi}] {k.konuAdi}
                            </Text>
                            {k.kazanimAciklamasi ? (
                              <Text style={styles.kazanimDescText}>{k.kazanimAciklamasi}</Text>
                            ) : null}
                            <Text style={styles.kazanimCountsText}>
                              Toplam {k.toplamSoru} Soru: {k.dogruSayisi} Doğru · {k.yanlisSayisi} Yanlış · {k.bosSayisi} Boş
                            </Text>
                          </View>
                          <View style={[styles.badge, { backgroundColor: badgeBg, alignSelf: 'center' }]}>
                            <Text style={[styles.badgeText, { color: badgeFg }]}>
                              %{k.basariYuzdesi} ({k.durum})
                            </Text>
                          </View>
                        </View>
                      );
                    })
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  }

  // =========================================================================
  // ÖĞRENCİ OPTİK KODLAMA & DETAY DÜZENLEME MODALI (POPUP)
  // =========================================================================
  function renderStudentDetailModal() {
    if (!studentDetailModalVisible || !editingStudentRow || !evalExam) return null;

    const row = editingStudentRow;
    const lessons = evalExam.dersler || [];

    return (
      <Modal
        visible={studentDetailModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setStudentDetailModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { maxWidth: 780, maxHeight: '92%' }]}>
            <View style={styles.modalTopBar}>
              <View>
                <Text style={styles.modalLargeTitle}>
                  ✏️ Öğrenci Kodlama & Detay Düzenleme
                </Text>
                <Text style={styles.modalLargeSub}>
                  📄 TXT Satırı: #{Number(row.lineIndex ?? 0) + 1} · 🏆 Sınav Derecesi: #{row.okulSirasi ?? '-'} · {row.adSoyad || 'Öğrenci'} ({row.sinif || 'Şubesiz'})
                </Text>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setStudentDetailModalVisible(false)}
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 10, paddingRight: 4 }}>
              {/* Orijinal Optik Satır */}
              <View style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, padding: 8, marginBottom: 10 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
                  📄 Orijinal Optik TXT Satırı:
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                  <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 11.5, color: '#0F172A' }}>
                    {row.orijinalSatir || 'Satır verisi bulunamadı.'}
                  </Text>
                </ScrollView>
              </View>

              {/* Optik Şablon Parametrelerini Doğrudan Bu Ekranda Gör & Düzenle & Kaydet */}
              <View style={{ backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <TouchableOpacity
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}
                    onPress={() => setIsDetailParamsOpen(!isDetailParamsOpen)}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A' }}>
                      📐 Optik Form Şablon Parametreleri ({selectedFormForEval?.formAdi || 'Şablon'})
                    </Text>
                    <Text style={{ fontSize: 11, color: '#2563EB', fontWeight: '700' }}>
                      {isDetailParamsOpen ? '▲ Gizle' : '▼ Parametreleri Düzenle'}
                    </Text>
                  </TouchableOpacity>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <TouchableOpacity
                      style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', paddingVertical: 3 }]}
                      onPress={async () => {
                        await handleSaveEvalCustomParams();
                        await handleRunEvaluation(false);
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                        💾 Şablona Kaydet
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {isDetailParamsOpen && evalCustomParams && (
                  <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                    <Text style={{ fontSize: 10.5, color: '#475569', marginBottom: 8 }}>
                      💡 Sütun başlangıçlarını ve uzunluklarını bu öğrencinin orijinal satırına göre ayarlayabilir, kaydedip anında test edebilirsiniz.
                    </Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {/* Numara */}
                      <View style={{ flex: 1, minWidth: 200, backgroundColor: '#FFFFFF', padding: 6, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1E293B' }}>👤 Öğrenci Numarası</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
                          <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.numaraBaslangic ?? 0)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, numaraBaslangic: parseColInput(t, 0) }))}
                          />
                          <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.numaraUzunluk ?? 5)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, numaraUzunluk: parseColInput(t, 5) }))}
                          />
                        </View>
                        <Text style={{ fontSize: 10, color: '#047857', fontWeight: '700', marginTop: 3 }}>
                          Kesit: [{sliceEvalLine(evalCustomParams.numaraBaslangic, evalCustomParams.numaraUzunluk, row.orijinalSatir)}]
                        </Text>
                      </View>

                      {/* Ad Soyad */}
                      <View style={{ flex: 1, minWidth: 200, backgroundColor: '#FFFFFF', padding: 6, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1E293B' }}>📝 Ad Soyad</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
                          <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.adSoyadBaslangic ?? 5)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, adSoyadBaslangic: parseColInput(t, 5) }))}
                          />
                          <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.adSoyadUzunluk ?? 20)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, adSoyadUzunluk: parseColInput(t, 20) }))}
                          />
                        </View>
                        <Text style={{ fontSize: 10, color: '#047857', fontWeight: '700', marginTop: 3 }}>
                          Kesit: [{sliceEvalLine(evalCustomParams.adSoyadBaslangic, evalCustomParams.adSoyadUzunluk, row.orijinalSatir)}]
                        </Text>
                      </View>

                      {/* Şube */}
                      <View style={{ flex: 1, minWidth: 200, backgroundColor: '#FFFFFF', padding: 6, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1E293B' }}>🏫 Sınıf / Şube</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
                          <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.sinifBaslangic ?? 25)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, sinifBaslangic: parseColInput(t, 25) }))}
                          />
                          <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.sinifUzunluk ?? 4)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, sinifUzunluk: parseColInput(t, 4) }))}
                          />
                        </View>
                        <Text style={{ fontSize: 10, color: '#047857', fontWeight: '700', marginTop: 3 }}>
                          Kesit: [{sliceEvalLine(evalCustomParams.sinifBaslangic, evalCustomParams.sinifUzunluk, row.orijinalSatir)}]
                        </Text>
                      </View>

                      {/* Kitapçık */}
                      <View style={{ flex: 1, minWidth: 200, backgroundColor: '#FFFFFF', padding: 6, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1E293B' }}>📖 Kitapçık Türü</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
                          <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.kitapcikTuruBaslangic ?? 29)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruBaslangic: parseColInput(t, 29) }))}
                          />
                          <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                          <TextInput
                            style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                            keyboardType="numeric"
                            value={String(evalCustomParams.kitapcikTuruUzunluk ?? 1)}
                            onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruUzunluk: parseColInput(t, 1) }))}
                          />
                        </View>
                        <Text style={{ fontSize: 10, color: '#047857', fontWeight: '700', marginTop: 3 }}>
                          Kesit: [{sliceEvalLine(evalCustomParams.kitapcikTuruBaslangic, evalCustomParams.kitapcikTuruUzunluk, row.orijinalSatir)}]
                        </Text>
                      </View>
                    </View>

                    {/* Ders Koordinatları */}
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E293B', marginTop: 8, marginBottom: 4 }}>
                      📚 Ders Cevap Alanları:
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {(evalCustomParams.dersler || []).map((d: any, dIdx: number) => (
                        <View key={dIdx} style={{ flex: 1, minWidth: 160, backgroundColor: '#FFFFFF', padding: 6, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                          <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#0F172A' }}>{d.dersAdi}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 }}>
                            <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                            <TextInput
                              style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                              keyboardType="numeric"
                              value={String(d.baslangicSutun ?? 0)}
                              onChangeText={(t) => {
                                const arr = [...evalCustomParams.dersler];
                                arr[dIdx] = { ...arr[dIdx], baslangicSutun: parseColInput(t, 0) };
                                setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                              }}
                            />
                            <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Krk:</Text>
                            <TextInput
                              style={[styles.compactNumInput, { width: 38, textAlign: 'center', height: 24, fontSize: 11 }]}
                              keyboardType="numeric"
                              value={String(d.karakterSayisi ?? 20)}
                              onChangeText={(t) => {
                                const arr = [...evalCustomParams.dersler];
                                arr[dIdx] = { ...arr[dIdx], karakterSayisi: parseColInput(t, 20) };
                                setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                              }}
                            />
                          </View>
                          <Text style={{ fontSize: 10, color: '#047857', fontWeight: '700', marginTop: 2 }}>
                            Kesit: [{sliceEvalLine(d.baslangicSutun, d.karakterSayisi, row.orijinalSatir)}]
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>

              {/* Öğrenci Temel Bilgileri */}
              <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 12, marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A', marginBottom: 8 }}>
                  👤 Öğrenci Kimlik ve Kitapçık Bilgileri
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  <View style={{ width: 110 }}>
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>Öğrenci No</Text>
                    <TextInput
                      style={[styles.textInput, { marginTop: 4 }]}
                      value={tempStudentNo}
                      onChangeText={setTempStudentNo}
                    />
                  </View>

                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>Ad Soyad</Text>
                    <TextInput
                      style={[styles.textInput, { marginTop: 4 }]}
                      value={tempStudentName}
                      onChangeText={setTempStudentName}
                    />
                  </View>

                  <View style={{ width: 90 }}>
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>Sınıf / Şube</Text>
                    <TextInput
                      style={[styles.textInput, { marginTop: 4 }]}
                      value={tempStudentClass}
                      onChangeText={setTempStudentClass}
                    />
                  </View>

                  <View>
                    <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '700' }}>Kitapçık Türü</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                      {['A', 'B', 'C', 'D'].map((bType) => {
                        const isSel = tempBooklet === bType;
                        return (
                          <TouchableOpacity
                            key={bType}
                            style={[
                              styles.bookletPickBtn,
                              isSel && styles.bookletPickBtnActive,
                              { minWidth: 34, height: 34 },
                            ]}
                            onPress={() => setTempBooklet(bType)}
                          >
                            <Text style={[styles.bookletPickBtnText, isSel && { color: '#FFFFFF' }]}>
                              {bType}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>

                {row.dbStudentName && row.isNameMismatch && (
                  <View style={{ marginTop: 8, padding: 6, backgroundColor: '#FFF7ED', borderRadius: 6, borderWidth: 1, borderColor: '#FDBA74' }}>
                    <Text style={{ fontSize: 11, color: '#C2410C', fontWeight: '600' }}>
                      ℹ️ Sistemdeki Kayıtlı Öğrenci: {row.dbStudentName} ({row.dbStudentClass || 'Şubesiz'})
                    </Text>
                  </View>
                )}
              </View>

              {/* Ders Ders Kodlamalar ve Karşılaştırma */}
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A', marginBottom: 8 }}>
                🔑 Ders Kodlamaları ve Cevap Anahtarı Karşılaştırması ({tempBooklet} Kitapçığı)
              </Text>

              {lessons.map((d: any, dIdx: number) => {
                const qCount = d.soruSayisi || 20;
                const activeKey = (
                  tempBooklet === 'B' ? d.cevapAnahtariB :
                  tempBooklet === 'C' ? d.cevapAnahtariC :
                  tempBooklet === 'D' ? d.cevapAnahtariD :
                  d.cevapAnahtariA
                ) || d.cevapAnahtariA || '';

                const formLessonsList = evalCustomParams?.dersler || selectedFormForEval?.dersler || [];
                const matchedFormDers = matchFormLessonForExamLesson(d, dIdx, formLessonsList, lessons);
                const liveSlicedAns =
                  matchedFormDers && row.orijinalSatir
                    ? sliceEvalLineRaw(matchedFormDers.baslangicSutun, qCount, row.orijinalSatir).toUpperCase()
                    : null;

                const serverAns =
                  row.dersSonuclari?.find((ds: any) => areLessonNamesEquivalentFront(ds.dersAdi, d.dersAdi))?.ogrenciCevaplari || '';

                const rawStudentAns =
                  tempRowAnswers[d.dersAdi] !== undefined
                    ? tempRowAnswers[d.dersAdi]
                    : liveSlicedAns !== null
                    ? liveSlicedAns
                    : serverAns;

                const studentAns = rawStudentAns.slice(0, qCount);

                return (
                  <View
                    key={dIdx}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: '#E2E8F0',
                      borderRadius: 10,
                      padding: 10,
                      marginBottom: 10,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>
                          {d.siraNo || dIdx + 1}. {d.dersAdi} ({qCount} Soru)
                        </Text>
                        {matchedFormDers ? (
                          <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: '#1D4ED8' }}>
                              📍 Şablon: Sütun {matchedFormDers.baslangicSutun}–{Number(matchedFormDers.baslangicSutun) + qCount - 1} ({matchedFormDers.dersAdi})
                            </Text>
                          </View>
                        ) : (
                          <View style={{ backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#DC2626' }}>
                              ⚠️ Şablonda bu ders tanımlı değil!
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>
                        İşaretlenen: {studentAns.replace(/\s+/g, '').length} / {qCount} Soru
                      </Text>
                    </View>

                    {/* Cevap Anahtarı Gösterimi */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#047857', width: 140 }}>
                        Cevap Anahtarı ({tempBooklet}):
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 12, fontWeight: '700', color: '#047857', letterSpacing: 2 }}>
                          {activeKey || '(Tanımsız)'}
                        </Text>
                      </ScrollView>
                    </View>

                    {/* Öğrenci Kodlaması Düzenleme */}
                    <View style={{ marginBottom: 6 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#1D4ED8', marginBottom: 2 }}>
                        Öğrenci Kodlaması (Düzenlenebilir):
                      </Text>
                      <TextInput
                        style={[
                          styles.textInput,
                          {
                            fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                            fontSize: 12,
                            letterSpacing: 2,
                            paddingVertical: 6,
                          },
                        ]}
                        value={studentAns}
                        autoCapitalize="characters"
                        maxLength={qCount}
                        placeholder={`${qCount} soru kodlamasını giriniz...`}
                        onChangeText={(text) => {
                          const up = text.toUpperCase();
                          setTempRowAnswers((prev) => ({
                            ...prev,
                            [d.dersAdi]: up,
                          }));
                        }}
                      />
                    </View>

                    {/* Soru Soru Karşılaştırma Kutucukları */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                      <View style={{ flexDirection: 'row', gap: 3 }}>
                        {Array.from({ length: qCount }).map((_, qIdx) => {
                          const keyChar = activeKey[qIdx] || ' ';
                          const stuChar = studentAns[qIdx] || ' ';
                          const isBlank = stuChar === ' ' || stuChar === '*' || stuChar === '-' || !stuChar;
                          const isCorrect = !isBlank && (keyChar === 'H' || stuChar === keyChar);
                          const isCancel = keyChar === 'X';

                          let bg = '#F1F5F9';
                          let fg = '#64748B';
                          let border = '#CBD5E1';
                          if (isCancel) {
                            bg = '#E0E7FF'; fg = '#4338CA'; border = '#A5B4FC';
                          } else if (isCorrect) {
                            bg = '#DCFCE7'; fg = '#15803D'; border = '#86EFAC';
                          } else if (!isBlank) {
                            bg = '#FEE2E2'; fg = '#DC2626'; border = '#FCA5A5';
                          }

                          return (
                            <View
                              key={qIdx}
                              style={{
                                width: 26,
                                paddingVertical: 3,
                                alignItems: 'center',
                                backgroundColor: bg,
                                borderWidth: 1,
                                borderColor: border,
                                borderRadius: 4,
                              }}
                            >
                              <Text style={{ fontSize: 9, color: '#94A3B8', fontWeight: '700' }}>{qIdx + 1}</Text>
                              <Text style={{ fontSize: 11, fontWeight: '800', color: fg }}>{stuChar === ' ' ? '-' : stuChar}</Text>
                            </View>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </View>
                );
              })}
            </ScrollView>

            {/* Sabit Footer Butonları */}
            <View style={[styles.modalBtnRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 10, marginTop: 6 }]}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setStudentDetailModalVisible(false)}
              >
                <Text style={styles.modalCancelBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { minWidth: 200 }]}
                onPress={handleSaveStudentRowDetail}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>💾 Kaydet & Sonucu Güncelle</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  // =========================================================================
  // ÖĞRETMEN VE ADMİN GÖRÜNÜMÜ (mode === 'admin' | mode === 'teacher')
  // =========================================================================
  const uniqueClasses = Array.from(new Set(examResults.map((r) => r.sinif).filter(Boolean))).sort();
  const allAvailableClasses = React.useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(uniqueClasses)) {
      uniqueClasses.forEach((c) => set.add(c));
    }
    if (Array.isArray(examStats?.classComparisons)) {
      examStats.classComparisons.forEach((c: any) => {
        if (c.sinif && c.sinif !== 'Belirsiz') set.add(c.sinif);
      });
    }
    if (Array.isArray(examStats?.availableClasses)) {
      examStats.availableClasses.forEach((c: string) => set.add(c));
    }
    return Array.from(set).filter(Boolean).sort();
  }, [uniqueClasses, examStats]);

  // Sınavdaki derslerin sıralı listesini belirle
  const activeExamObj = exams.find((e) => e.id === selectedExamId) || examResultsMeta;
  const examLessonNames: string[] = React.useMemo(() => {
    const rawDersler = [...(examResultsMeta?.dersler || activeExamObj?.dersler || [])];
    rawDersler.sort((a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0));
    const fromMeta = rawDersler
      .map((d: any) => d.dersAdi)
      .filter(Boolean);
    if (fromMeta.length > 0) return Array.from(new Set(fromMeta));
    const set = new Set<string>();
    examResults.forEach((r) => {
      (r.dersSonuclari || []).forEach((ds: any) => {
        if (ds.dersAdi) set.add(ds.dersAdi);
      });
    });
    return Array.from(set);
  }, [examResultsMeta, activeExamObj, examResults]);

  const examLessonGroupMap = React.useMemo(() => {
    const map = new Map<string, string>();
    const dersler = examResultsMeta?.dersler || activeExamObj?.dersler || [];
    dersler.forEach((d: any) => {
      if (d.dersAdi && d.dersGrubu) {
        map.set(d.dersAdi, d.dersGrubu);
      }
    });
    if (map.size === 0) {
      examResults.forEach((r) => {
        (r.dersSonuclari || []).forEach((ds: any) => {
          if (ds.dersAdi && ds.dersGrubu) {
            map.set(ds.dersAdi, ds.dersGrubu);
          }
        });
      });
    }
    return map;
  }, [examResultsMeta, activeExamObj, examResults]);

  const multiLessonGroups = React.useMemo(() => {
    const groupLessonsMap = new Map<string, string[]>();
    examLessonNames.forEach((lName) => {
      const grp = examLessonGroupMap.get(lName);
      if (grp && grp.trim()) {
        const list = groupLessonsMap.get(grp) || [];
        list.push(lName);
        groupLessonsMap.set(grp, list);
      }
    });
    const result = new Map<string, string[]>();
    groupLessonsMap.forEach((lessons, grp) => {
      if (lessons.length >= 2) {
        result.set(grp, lessons);
      }
    });
    return result;
  }, [examLessonNames, examLessonGroupMap]);

  const getStudentGroupNet = React.useCallback((student: any, grpName: string) => {
    const gLessons = multiLessonGroups.get(grpName) || [];
    let total = 0;
    gLessons.forEach((ln) => {
      const ds = findLessonResultForStudent(student, ln);
      if (ds) total += Number(ds.net) || 0;
    });
    return Math.round(total * 100) / 100;
  }, [multiLessonGroups]);

  const getStudentGroupCorrect = React.useCallback((student: any, grpName: string) => {
    const gLessons = multiLessonGroups.get(grpName) || [];
    let total = 0;
    gLessons.forEach((ln) => {
      const ds = findLessonResultForStudent(student, ln);
      if (ds) total += Number(ds.dogruSayisi) || 0;
    });
    return total;
  }, [multiLessonGroups]);

  const getStudentGroupWrong = React.useCallback((student: any, grpName: string) => {
    const gLessons = multiLessonGroups.get(grpName) || [];
    let total = 0;
    gLessons.forEach((ln) => {
      const ds = findLessonResultForStudent(student, ln);
      if (ds) total += Number(ds.yanlisSayisi) || 0;
    });
    return total;
  }, [multiLessonGroups]);

  const filteredResults = examResults.filter((r) => {
    if (classFilter !== 'ALL' && r.sinif !== classFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        String(r.adSoyad || '').toLowerCase().includes(q) ||
        String(r.ogrenciNo || '').toLowerCase().includes(q) ||
        String(r.sinif || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleToggleSort = (field: string, defaultDir: 'asc' | 'desc' = 'desc') => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDirection(defaultDir);
    }
  };

  const sortedResults = React.useMemo(() => {
    const arr = [...filteredResults];
    const dir = sortDirection === 'asc' ? 1 : -1;
    arr.sort((a, b) => {
      if (sortField === 'score') {
        const diff = (Number(a.puan) || 0) - (Number(b.puan) || 0);
        if (diff !== 0) return diff * dir;
        return ((Number(a.toplamNet) || 0) - (Number(b.toplamNet) || 0)) * dir;
      }
      if (sortField === 'totalNet') {
        return ((Number(a.toplamNet) || 0) - (Number(b.toplamNet) || 0)) * dir;
      }
      if (sortField === 'totalCorrect') {
        return ((Number(a.toplamDogru) || 0) - (Number(b.toplamDogru) || 0)) * dir;
      }
      if (sortField === 'totalWrong') {
        return ((Number(a.toplamYanlis) || 0) - (Number(b.toplamYanlis) || 0)) * dir;
      }
      if (sortField === 'name') {
        return String(a.adSoyad || '').localeCompare(String(b.adSoyad || ''), 'tr') * dir;
      }
      if (sortField === 'studentNo') {
        const nA = parseInt(String(a.ogrenciNo || '').replace(/\D/g, ''), 10);
        const nB = parseInt(String(b.ogrenciNo || '').replace(/\D/g, ''), 10);
        if (!isNaN(nA) && !isNaN(nB) && nA !== nB) return (nA - nB) * dir;
        return String(a.ogrenciNo || '').localeCompare(String(b.ogrenciNo || ''), 'tr') * dir;
      }
      if (sortField === 'class') {
        const cCmp = String(a.sinif || '').localeCompare(String(b.sinif || ''), 'tr', { numeric: true });
        if (cCmp !== 0) return cCmp * dir;
        return ((Number(b.puan) || 0) - (Number(a.puan) || 0));
      }
      if (sortField.startsWith('lessonNet:')) {
        const lName = sortField.slice('lessonNet:'.length);
        const dA = findLessonResultForStudent(a, lName)?.net ?? 0;
        const dB = findLessonResultForStudent(b, lName)?.net ?? 0;
        return (Number(dA) - Number(dB)) * dir;
      }
      if (sortField.startsWith('lessonCorrect:')) {
        const lName = sortField.slice('lessonCorrect:'.length);
        const dA = findLessonResultForStudent(a, lName)?.dogruSayisi ?? 0;
        const dB = findLessonResultForStudent(b, lName)?.dogruSayisi ?? 0;
        return (Number(dA) - Number(dB)) * dir;
      }
      if (sortField.startsWith('groupNet:')) {
        const gName = sortField.slice('groupNet:'.length);
        const netA = getStudentGroupNet(a, gName);
        const netB = getStudentGroupNet(b, gName);
        return (Number(netA) - Number(netB)) * dir;
      }
      if (sortField.startsWith('groupCorrect:')) {
        const gName = sortField.slice('groupCorrect:'.length);
        const corA = getStudentGroupCorrect(a, gName);
        const corB = getStudentGroupCorrect(b, gName);
        return (Number(corA) - Number(corB)) * dir;
      }
      return 0;
    });
    return arr;
  }, [filteredResults, sortField, sortDirection]);

  const getSortDescription = () => {
    const dirLbl = sortDirection === 'asc' ? 'Artan ↑' : 'Azalan ↓';
    if (sortField === 'score') return `Puana Göre (${dirLbl})`;
    if (sortField === 'totalNet') return `Toplam Nete Göre (${dirLbl})`;
    if (sortField === 'totalCorrect') return `Toplam Doğruya Göre (${dirLbl})`;
    if (sortField === 'totalWrong') return `Toplam Yanlışa Göre (${dirLbl})`;
    if (sortField === 'name') return `Ada Göre (${dirLbl})`;
    if (sortField === 'studentNo') return `Öğrenci Numarasına Göre (${dirLbl})`;
    if (sortField === 'class') return `Sınıfa / Şubeye Göre (${dirLbl})`;
    if (sortField.startsWith('lessonNet:')) return `${sortField.slice(10)} Netine Göre (${dirLbl})`;
    if (sortField.startsWith('lessonCorrect:')) return `${sortField.slice(14)} Doğrusuna Göre (${dirLbl})`;
    if (sortField.startsWith('groupNet:')) return `[${sortField.slice(9)}] Grup Netine Göre (${dirLbl})`;
    if (sortField.startsWith('groupCorrect:')) return `[${sortField.slice(13)}] Grup Doğrusuna Göre (${dirLbl})`;
    return dirLbl;
  };

  // Canlı örnek satır önizlemesi (Optik Form Sihirbazı için - Dosyada sütun numaraları 1'den başlar, kodda indeks 0'dan başlar)
  const sampleLine = editingForm.sampleLine || '';
  const slicePreview = (startCol1Based: number, len: number) => {
    if (!sampleLine || len <= 0) return '-';
    const startIdx0 = startCol1Based > 0 ? startCol1Based - 1 : 0;
    if (startIdx0 < 0 || startIdx0 >= sampleLine.length) return '(boş)';
    return sampleLine.substring(startIdx0, startIdx0 + len) || '(boş)';
  };

  return (
    <View style={styles.container}>
      {/* Üst Sekme Çubuğu */}
      {mode === 'admin' ? (
        <View style={styles.subTabBar}>
          <TouchableOpacity
            style={[styles.subTabBtn, activeSubTab === 'exams' && styles.subTabBtnActive]}
            onPress={() => setActiveSubTab('exams')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'exams' && styles.subTabTextActive]}>
              📝 Optik Sınavlar & Okuma ({exams.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.subTabBtn, activeSubTab === 'forms' && styles.subTabBtnActive]}
            onPress={() => setActiveSubTab('forms')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'forms' && styles.subTabTextActive]}>
              📋 Optik Form Şablonları ({forms.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.subTabBtn, activeSubTab === 'analytics' && styles.subTabBtnActive]}
            onPress={() => setActiveSubTab('analytics')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'analytics' && styles.subTabTextActive]}>
              📊 Sonuçlar, Karneler & İstatistikler
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.headerBanner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerBannerTitle}>🎯 Branş & Sınıf Optik Sınav Analizlerim</Text>
              <Text style={styles.headerBannerSub}>
                Derse girdiğiniz şubelerin optik sınav sonuçlarını, soru zorluk/çeldirici analizlerini ve tekrar edilmesi gereken kazanımları inceleyebilirsiniz.
              </Text>
            </View>
            {canUseMgtest && (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#0f766e' }]}
                onPress={() => {
                  setBridgeExam(null);
                  setBridgeModalVisible(true);
                }}
              >
                <Text style={styles.primaryBtnText}>🔗 mgtest (Soru Bankası & Optik)</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* 1. ADMİN: OPTİK SINAVLAR VE OKUMA SEKMESİ */}
      {mode === 'admin' && activeSubTab === 'exams' && (
        <View>
          <View style={styles.topActionBar}>
            <Text style={styles.sectionHeading}>📝 Tanımlı Optik Sınavlar</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#0f766e' }]}
                onPress={() => {
                  setBridgeExam(null);
                  setBridgeModalVisible(true);
                }}
              >
                <Text style={styles.primaryBtnText}>🔗 mgtest Köprüsü</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
              onPress={() => {
                setEditingExam({
                  id: undefined,
                  sinavAdi: `${new Date().getFullYear()} Kurumsal Deneme Sınavı - ${exams.length + 1}`,
                  sinavTuru: 'SERBEST',
                  bagliTytSinavId: null,
                  varsayilanTytPuani: 150,
                  uygulamaTarihi: new Date().toISOString().slice(0, 10),
                  yanlisDogruyuGotururSayisi: 4,
                  hedefSiniflar: '',
                  kitapcikTurleri: 'A,B',
                  optikFormId: forms[0]?.id || '',
                  tabanPuan: 0,
                  toplamPuan: 0,
                  isPublishedToStudents: false,
                  showRankingToStudents: false,
                  isVisibleToTeachers: true,
                  isVisibleToTeachersClassOnly: false,
                  hasKazanimAnalysis: false,
                  dersler: [
                    { dersAdi: 'Türk Dili ve Edebiyatı', soruSayisi: 20, katsayi: 1.0, siraNo: 1, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
                    { dersAdi: 'Matematik', soruSayisi: 20, katsayi: 1.0, siraNo: 2, cevapAnahtariA: 'ABCDABCDABCDABCDABCD', cevapAnahtariB: 'BCDABCDABCDABCDABCDA' },
                    { dersAdi: 'Fizik', soruSayisi: 10, katsayi: 1.0, siraNo: 3, cevapAnahtariA: 'ABCDABCDAB', cevapAnahtariB: 'BCDABCDABA' },
                  ],
                });
                setExamModalVisible(true);
              }}
            >
              <Text style={styles.primaryBtnText}>+ Yeni Optik Sınav Oluştur</Text>
            </TouchableOpacity>
            </View>
          </View>

          {exams.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyCardTitle}>Henüz tanımlı bir optik sınav bulunmuyor</Text>
              <Text style={styles.emptyCardSub}>
                "+ Yeni Optik Sınav Oluştur" butonuna tıklayarak cevap anahtarlarını tanımlayabilir ve optik TXT dosyasını okutabilirsiniz.
              </Text>
            </View>
          ) : (
            exams.map((exam) => (
              <View key={exam.id} style={styles.examCard}>
                <View style={styles.examCardHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={styles.examTitle}>{exam.sinavAdi}</Text>
                      <View
                        style={{
                          backgroundColor:
                            exam.sinavTuru === 'TYT'
                              ? '#DBEAFE'
                              : exam.sinavTuru === 'AYT'
                              ? '#F3E8FF'
                              : exam.sinavTuru === 'LGS'
                              ? '#FEF3C7'
                              : '#E2E8F0',
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 6,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color:
                              exam.sinavTuru === 'TYT'
                                ? '#1D4ED8'
                                : exam.sinavTuru === 'AYT'
                                ? '#6D28D9'
                                : exam.sinavTuru === 'LGS'
                                ? '#B45309'
                                : '#334155',
                          }}
                        >
                          {exam.sinavTuru === 'SERBEST' || !exam.sinavTuru
                            ? 'SERBEST (Sadece Net)'
                            : exam.sinavTuru}
                        </Text>
                      </View>
                      {exam.sinavTuru === 'AYT' && (
                        <View
                          style={{
                            backgroundColor: '#EEF2FF',
                            borderWidth: 1,
                            borderColor: '#C7D2FE',
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: 6,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#3730A3' }}>
                            🔗 Bağlı TYT: {exam.bagliTytSinavAdi || 'Seçilmedi'} · Girilmeyen TYT Taban: {exam.varsayilanTytPuani ?? 150} Puan
                          </Text>
                        </View>
                      )}
                      <View
                        style={{
                          backgroundColor: '#F0FDF4',
                          borderWidth: 1,
                          borderColor: '#BBF7D0',
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                          borderRadius: 6,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#15803D' }}>
                          📋 Şablon: {forms.find((f: any) => f.id === exam.optikFormId)?.formAdi || forms[0]?.formAdi || 'Varsayılan'}
                        </Text>
                      </View>
                      {exam.mgtestSablonKodu && (
                        <View
                          style={{
                            backgroundColor: '#ECFEFF',
                            borderWidth: 1,
                            borderColor: '#A5F3FC',
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 6,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#0E7490' }}>
                            🔗 mgtest Form: {exam.mgtestSablonKodu} • {(exam.dersler || []).reduce((s: number, d: any) => s + (d.soruSayisi || 0), 0)} Soru Anahtarı
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.examMeta}>
                      📅 {new Date(exam.uygulamaTarihi).toLocaleDateString('tr-TR')} · 👥 Katılımcı: {exam.participantCount} Öğrenci · 📈 Ort. Net: {exam.averageNet}
                      {exam.sinavTuru && exam.sinavTuru !== 'SERBEST' ? ` · 🏆 Ort. Puan: ${exam.averageScore}` : ''}
                    </Text>
                  </View>
                  {/* Ana İşlem Butonları ve Hamburger Menü Tetikleyicisi */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <TouchableOpacity
                      style={[styles.smallActionBtn, { backgroundColor: '#0f766e', borderColor: '#0d9488' }]}
                      onPress={() => {
                        setBridgeExam(exam);
                        setBridgeModalVisible(true);
                      }}
                    >
                      <Text style={[styles.smallActionBtnText, { color: '#FFF', fontWeight: '800' }]}>🔗 mgtest</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.smallActionBtn, { backgroundColor: '#2563EB', borderColor: '#1D4ED8' }]}
                      onPress={() => handleOpenEvalModal(exam)}
                    >
                      <Text style={[styles.smallActionBtnText, { color: '#FFF', fontWeight: '800' }]}>🎯 Optik TXT Okut</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                      onPress={() => {
                        setSelectedExamId(exam.id);
                        setActiveSubTab('analytics');
                      }}
                    >
                      <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontWeight: '800' }]}>📊 Sonuç & Analiz</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.smallActionBtn,
                        {
                          backgroundColor: openExamActionMenuId === exam.id ? '#1E293B' : '#F1F5F9',
                          borderColor: openExamActionMenuId === exam.id ? '#0F172A' : '#CBD5E1',
                          paddingHorizontal: 11,
                        },
                      ]}
                      onPress={() =>
                        setOpenExamActionMenuId((prev) => (prev === exam.id ? null : exam.id))
                      }
                    >
                      <Text
                        style={[
                          styles.smallActionBtnText,
                          {
                            color: openExamActionMenuId === exam.id ? '#FFFFFF' : '#334155',
                            fontWeight: '800',
                          },
                        ]}
                      >
                        ☰ İşlemler {openExamActionMenuId === exam.id ? '▲' : '▾'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Açılır Hamburger İşlem Menüsü */}
                {openExamActionMenuId === exam.id && (
                  <View
                    style={{
                      marginTop: 10,
                      padding: 10,
                      backgroundColor: '#F8FAFC',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: '#CBD5E1',
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 8,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginRight: 4 }}>
                        🔑 Anahtar & Kazanım:
                      </Text>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#FFFFFF', borderColor: '#86EFAC' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          downloadAnswerKeyExcelTemplate(exam);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#166534' }]}>📊 Cevap Anahtarı (Excel)</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#DCFCE7', borderColor: '#4ADE80' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          printOptikAnswerKeyPdf(exam);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#15803D', fontWeight: '800' }]}>🖨️ Cevap Anahtarı (PDF)</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#F3E8FF', borderColor: '#D8B4FE' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          handleOpenKazanimModal(exam);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#7E22CE' }]}>
                          📑 Kazanımlar ({exam.kazanimCount || 0})
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#475569', marginRight: 4 }}>
                        ⚙️ Yönetim:
                      </Text>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          const sortedDersler = [...(exam.dersler || [])].sort((a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0));
                          setEditingExam({
                            ...exam,
                            dersler: sortedDersler,
                            sinavTuru: exam.sinavTuru || 'SERBEST',
                            bagliTytSinavId: exam.bagliTytSinavId || null,
                            varsayilanTytPuani: exam.varsayilanTytPuani ?? 150,
                            uygulamaTarihi: new Date(exam.uygulamaTarihi).toISOString().slice(0, 10),
                          });
                          setExamModalVisible(true);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#334155' }]}>✏️ Sınavı Düzenle</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          handleClearExamResults(exam);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#C2410C' }]}>
                          🧹 Tüm Sonuçları Sil ({exam.participantCount || 0})
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                        onPress={() => {
                          setOpenExamActionMenuId(null);
                          handleDeleteExam(exam);
                        }}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#DC2626' }]}>🗑️ Sınavı Sil</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* 3 Temel Görünürlük ve Yetki Anahtarı */}
                <View style={styles.visibilityBar}>
                  <View style={styles.visibilitySwitchItem}>
                    <Text style={styles.visibilityLabel}>🎓 Öğrenci & Veliye Açık</Text>
                    <Switch
                      value={!!exam.isPublishedToStudents}
                      onValueChange={(v) => handleToggleVisibility(exam, 'isPublishedToStudents', v)}
                    />
                  </View>

                  <View style={styles.visibilitySwitchItem}>
                    <Text style={styles.visibilityLabel}>🏆 Öğrenciye Sıralama/Derece Göster</Text>
                    <Switch
                      value={!!exam.showRankingToStudents}
                      onValueChange={(v) => handleToggleVisibility(exam, 'showRankingToStudents', v)}
                    />
                  </View>

                  <View style={styles.visibilitySwitchItem}>
                    <Text style={styles.visibilityLabel}>👨‍🏫 Öğretmenlere Açık (Branş/Sınıf İzole)</Text>
                    <Switch
                      value={!!exam.isVisibleToTeachers}
                      onValueChange={(v) => handleToggleVisibility(exam, 'isVisibleToTeachers', v)}
                    />
                  </View>

                  <View style={styles.visibilitySwitchItem}>
                    <Text style={styles.visibilityLabel}>🏫 Öğretmenlere Açık (Sınıf İzole)</Text>
                    <Switch
                      value={!!exam.isVisibleToTeachersClassOnly}
                      onValueChange={(v) => handleToggleVisibility(exam, 'isVisibleToTeachersClassOnly', v)}
                    />
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {/* 2. ADMİN: OPTİK FORM ŞABLONLARI SEKMESİ */}
      {mode === 'admin' && activeSubTab === 'forms' && (
        <View>
          <View style={styles.topActionBar}>
            <Text style={styles.sectionHeading}>📋 Optik Form Koordinat Şablonları (Sütun No 1'den Başlar)</Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                const defLine = '00101ALİ YILMAZ          09A AABCDABCDABCDABCDABCDABCDABCDABCDABCDABCD';
                setEditingForm({
                  id: undefined,
                  formAdi: `Optik Form Şablonu - ${forms.length + 1}`,
                  numaraBaslangic: 1,
                  numaraUzunluk: 5,
                  adSoyadBaslangic: 6,
                  adSoyadUzunluk: 20,
                  sinifBaslangic: 26,
                  sinifUzunluk: 4,
                  kitapcikTuruBaslangic: 30,
                  kitapcikTuruUzunluk: 1,
                  sampleLine: defLine,
                  dersler: [
                    { dersAdi: 'Türk Dili ve Edebiyatı', baslangicSutun: 31, karakterSayisi: 20, siraNo: 1 },
                    { dersAdi: 'Matematik', baslangicSutun: 51, karakterSayisi: 20, siraNo: 2 },
                  ],
                });
                setWizardSampleLines([defLine]);
                setWizardActiveLineIdx(0);
                setWizardCursorCol(1);
                setWizardSelLen(1);
                setWizardRangeAnchorCol(null);
                setParsedFmtFields([]);
                setFormModalVisible(true);
              }}
            >
              <Text style={styles.primaryBtnText}>+ Yeni Optik Form Şablonu</Text>
            </TouchableOpacity>
          </View>

          {forms.map((f) => (
            <View key={f.id} style={styles.examCard}>
              <View style={styles.examCardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.examTitle}>{f.formAdi}</Text>
                  <Text style={styles.examMeta}>
                    Öğrenci No: Sütun {f.numaraBaslangic}..{f.numaraBaslangic + f.numaraUzunluk - 1} ({f.numaraUzunluk} hane) ·{' '}
                    {f.adSoyadAyriMi
                      ? `Ad: Sütun ${f.adSoyadBaslangic}..${f.adSoyadBaslangic + f.adSoyadUzunluk - 1} · Soyad: Sütun ${f.soyadBaslangic}..${(f.soyadBaslangic || 1) + (f.soyadUzunluk || 10) - 1} (Ayrı Alanlar)`
                      : `Ad Soyad: Sütun ${f.adSoyadBaslangic}..${f.adSoyadBaslangic + f.adSoyadUzunluk - 1} (${f.adSoyadUzunluk} hane, Tek Alan)`}{' '}
                    · Sınıf: {f.sinifUzunluk > 0 ? `Sütun ${f.sinifBaslangic}..${f.sinifBaslangic + f.sinifUzunluk - 1}` : 'Yok'} · Kitapçık: Sütun {f.kitapcikTuruBaslangic ?? '-'}
                  </Text>
                  <View style={styles.lessonChipsRow}>
                    {(f.dersler || []).map((d: any, i: number) => (
                      <View key={i} style={styles.lessonNetChip}>
                        <Text style={styles.lessonNetName}>{d.dersAdi}</Text>
                        <Text style={styles.lessonNetDetail}>
                          Sütun: {d.baslangicSutun}..{d.baslangicSutun + d.karakterSayisi - 1} ({d.karakterSayisi} Soru)
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}
                    onPress={() => {
                      setEditingForm(f);
                      setWizardSampleLines([f.sampleLine || '00101ALİ YILMAZ          09A AABCDABCDABCDABCDABCDABCDABCDABCDABCDABCD']);
                      setWizardActiveLineIdx(0);
                      setWizardCursorCol(1);
                      setWizardSelLen(1);
                      setWizardRangeAnchorCol(null);
                      setParsedFmtFields([]);
                      setFormModalVisible(true);
                    }}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>✏️ Düzenle</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                    onPress={() => handleDeleteForm(f)}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#DC2626' }]}>🗑️ Sil</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* 3. SONUÇLAR, KARNELER VE GÖRSEL İSTATİSTİKLER (ADMİN & ÖĞRETMEN) */}
      {(activeSubTab === 'analytics' || mode === 'teacher') && (
        <View>
          {/* Şık Açılır Sınav Seçici (Dropdown) */}
          <View style={{ marginBottom: 10, zIndex: 20 }}>
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#FFFFFF',
                borderWidth: 1.5,
                borderColor: isExamDropdownOpen ? '#2563EB' : '#CBD5E1',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                shadowColor: '#0F172A',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.05,
                shadowRadius: 3,
                elevation: 2,
              }}
              onPress={() => setIsExamDropdownOpen((prev) => !prev)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, flexWrap: 'wrap' }}>
                <View style={{ backgroundColor: '#DBEAFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                    🎯 {activeExamObj?.sinavTuru || 'SINAV'}
                  </Text>
                </View>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                  {activeExamObj ? activeExamObj.sinavAdi : 'İncelenecek Sınavı Seçiniz...'}
                </Text>
                {activeExamObj && (
                  <Text style={{ fontSize: 11.5, color: '#64748B', fontWeight: '600' }}>
                    · 📅 {new Date(activeExamObj.uygulamaTarihi).toLocaleDateString('tr-TR')} · 👥 {activeExamObj.participantCount || 0} Öğr. · 📈 Ort. Net: {activeExamObj.averageNet ?? 0}
                  </Text>
                )}
              </View>

              <View
                style={{
                  backgroundColor: isExamDropdownOpen ? '#2563EB' : '#EFF6FF',
                  borderWidth: 1,
                  borderColor: isExamDropdownOpen ? '#1D4ED8' : '#BFDBFE',
                  borderRadius: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  marginLeft: 8,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: isExamDropdownOpen ? '#FFFFFF' : '#1D4ED8' }}>
                  Sınav Değiştir ({exams.length}) {isExamDropdownOpen ? '▲' : '▾'}
                </Text>
              </View>
            </TouchableOpacity>

            {isExamDropdownOpen && (
              <View
                style={{
                  marginTop: 4,
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  borderRadius: 10,
                  maxHeight: 250,
                  overflow: 'hidden',
                  shadowColor: '#0F172A',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.1,
                  shadowRadius: 8,
                  elevation: 5,
                }}
              >
                <ScrollView nestedScrollEnabled={true}>
                  {exams.map((ex, idx) => {
                    const isSel = selectedExamId === ex.id;
                    return (
                      <TouchableOpacity
                        key={ex.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12,
                          paddingVertical: 9,
                          backgroundColor: isSel ? '#EFF6FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                          borderBottomWidth: idx < exams.length - 1 ? 1 : 0,
                          borderBottomColor: '#E2E8F0',
                        }}
                        onPress={() => {
                          setSelectedExamId(ex.id);
                          setIsExamDropdownOpen(false);
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                          <Text style={{ fontSize: 13 }}>{isSel ? '🔘' : '⚪'}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 12.5, fontWeight: isSel ? '800' : '700', color: isSel ? '#1D4ED8' : '#0F172A' }}>
                              {ex.sinavAdi}
                            </Text>
                            <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 1 }}>
                              📅 {new Date(ex.uygulamaTarihi).toLocaleDateString('tr-TR')} · Tür: {ex.sinavTuru || 'SERBEST'} · Ort. Net: {ex.averageNet ?? 0}
                            </Text>
                          </View>
                        </View>
                        <View
                          style={{
                            backgroundColor: isSel ? '#2563EB' : '#F1F5F9',
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 6,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isSel ? '#FFFFFF' : '#334155' }}>
                            👥 {ex.participantCount || 0} Öğr.
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </View>

          {!selectedExamId ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyCardTitle}>İncelenecek bir optik sınav seçiniz</Text>
            </View>
          ) : (
            <>
              {/* Alt Görünüm Seçici */}
              <View style={styles.analyticsSwitchRow}>
                <TouchableOpacity
                  style={[styles.analyticsSwitchBtn, analyticsTab === 'results' && styles.analyticsSwitchBtnActive]}
                  onPress={() => setAnalyticsTab('results')}
                >
                  <Text style={[styles.analyticsSwitchText, analyticsTab === 'results' && { color: '#1D4ED8' }]}>
                    🏆 Öğrenci Sonuçları & Karneler ({examResults.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.analyticsSwitchBtn, analyticsTab === 'charts' && styles.analyticsSwitchBtnActive]}
                  onPress={() => setAnalyticsTab('charts')}
                >
                  <Text style={[styles.analyticsSwitchText, analyticsTab === 'charts' && { color: '#1D4ED8' }]}>
                    📊 Okul & Şube Başarı Grafikleri
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.analyticsSwitchBtn, analyticsTab === 'questions' && styles.analyticsSwitchBtnActive]}
                  onPress={() => setAnalyticsTab('questions')}
                >
                  <Text style={[styles.analyticsSwitchText, analyticsTab === 'questions' && { color: '#1D4ED8' }]}>
                    🔬 Soru, Çeldirici & Kazanım Analizi
                  </Text>
                </TouchableOpacity>
              </View>

              {actionLoading ? (
                <ActivityIndicator size="large" color="#2563EB" style={{ marginVertical: 24 }} />
              ) : analyticsTab === 'results' ? (
                /* A. DETAYLI ÖĞRENCİ SONUÇ TABLOSU (DERS DERS D/Y/NET, SIRALAMA, EXCEL/PDF, TOPLU KARNE & ÖĞRENCİ SİLME) */
                <View style={styles.examCard}>
                  {/* 1. Arama & Sınıf Filtre Çubuğu */}
                  <View style={styles.filterBar}>
                    <TextInput
                      style={[styles.textInput, { flex: 1, minWidth: 200 }]}
                      placeholder="🔍 Öğrenci adı, numarası veya sınıf ara..."
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                    />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <TouchableOpacity
                        style={[styles.classFilterChip, classFilter === 'ALL' && styles.classFilterChipActive]}
                        onPress={() => setClassFilter('ALL')}
                      >
                        <Text style={[styles.classFilterText, classFilter === 'ALL' && { color: '#FFF' }]}>
                          Tüm Sınıflar ({examResults.length})
                        </Text>
                      </TouchableOpacity>
                      {uniqueClasses.map((cls) => {
                        const clsCount = examResults.filter((x) => x.sinif === cls).length;
                        return (
                          <TouchableOpacity
                            key={cls}
                            style={[styles.classFilterChip, classFilter === cls && styles.classFilterChipActive]}
                            onPress={() => setClassFilter(cls)}
                          >
                            <Text style={[styles.classFilterText, classFilter === cls && { color: '#FFF' }]}>
                              {cls} ({clsCount})
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>

                  {/* 2. Toplu Dışa Aktarım (Excel, PDF Liste, Toplu Karne PDF) ve Toplu Silme Çubuğu (Sıralama tablo sütun başlıklarına tıklanarak yapılır) */}
                  <View style={styles.exportActionBar}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155' }}>
                      📋 Gösterilen: <Text style={{ color: '#1D4ED8', fontWeight: '800' }}>{sortedResults.length} Öğrenci</Text>
                      {selectedResultIds.length > 0 ? ` · Seçili: ${selectedResultIds.length} Öğrenci` : ''}
                    </Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' }]}
                        onPress={() =>
                          exportOptikResultsToExcel(
                            activeExamObj?.sinavAdi || 'Optik Sınav',
                            sortedResults,
                            examLessonNames
                          )
                        }
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#047857' }]}>
                          📊 Sonuç Listesi Excel (.xlsx)
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                        onPress={() =>
                          printOptikResultsTablePdf(
                            activeExamObj?.sinavAdi || 'Optik Sınav',
                            activeExamObj?.uygulamaTarihi
                              ? new Date(activeExamObj.uygulamaTarihi).toLocaleDateString('tr-TR')
                              : '-',
                            classFilter === 'ALL' ? 'Tüm Sınıflar' : `${classFilter} Şubesi`,
                            getSortDescription(),
                            sortedResults,
                            examLessonNames
                          )
                        }
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                          🖨️ Sonuç Listesi PDF
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#F5F3FF', borderColor: '#C4B5FD' }]}
                        onPress={() => handleBulkExportReportCardsPdf(sortedResults)}
                        disabled={actionLoading}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#6D28D9' }]}>
                          📑 {selectedResultIds.length > 0
                            ? `Seçili (${selectedResultIds.length}) Karneyi PDF Al`
                            : `Filtrelenen (${sortedResults.length}) Karneyi PDF Al`}
                        </Text>
                      </TouchableOpacity>

                      {mode === 'admin' && selectedResultIds.length > 0 && (
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}
                          onPress={() =>
                            handleDeleteResultsFromExam(
                              selectedResultIds,
                              `Seçilen ${selectedResultIds.length} öğrenci`
                            )
                          }
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#DC2626' }]}>
                            🗑️ Seçilenleri Sil ({selectedResultIds.length})
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>

                  {/* 4. Zengin Ders Bazlı (D / Y / Net) Sonuç Tablosu */}
                  {sortedResults.length === 0 ? (
                    <Text style={{ padding: 16, color: '#64748B', textAlign: 'center' }}>
                      Bu kriterlere uygun değerlendirilmiş öğrenci sonucu bulunamadı.
                    </Text>
                  ) : (
                    <View style={{ marginTop: 6 }}>
                      {(() => {
                        const maxNoChars = Math.max(
                          6,
                          ...sortedResults.map((r) => String(r.ogrenciNo || '').length)
                        );
                        const maxNameChars = Math.max(
                          10,
                          ...sortedResults.map((r) => String(r.adSoyad || '').length)
                        );
                        const maxClassChars = Math.max(
                          5,
                          ...sortedResults.map((r) => String(r.sinif || '').length)
                        );

                        const wCheck = 28;
                        const wRank = 42;
                        const wNo = Math.max(46, Math.min(68, maxNoChars * 6.5 + 10));
                        const wName = Math.max(105, Math.min(155, maxNameChars * 6.2 + 12));
                        const wClass = Math.max(42, Math.min(58, maxClassChars * 6.5 + 10));
                        const wBooklet = 32;

                        const wLD = 26;
                        const wLY = 26;
                        const wLNet = 38;
                        const wLesson = wLD + wLY + wLNet; // 90

                        const wGD = 28;
                        const wGY = 28;
                        const wGNet = 40;
                        const wGroup = wGD + wGY + wGNet; // 96

                        const wTD = 30;
                        const wTY = 30;
                        const wTB = 26;
                        const wTNet = 44;
                        const wTotal = wTD + wTY + wTB + wTNet; // 130

                        const wScore = 66;
                        const wActions = mode === 'admin' ? 92 : 60;

                        return (
                          <>
                            {/* ÜST YATAY KAYDIRMA (SCROLL) ÇUBUĞU (BAŞLIKSIZ KOMPAKT) */}
                            <View
                              style={{
                                backgroundColor: '#F8FAFC',
                                borderWidth: 1,
                                borderColor: '#CBD5E1',
                                borderRadius: 6,
                                paddingVertical: 2,
                                paddingHorizontal: 4,
                                marginBottom: 4,
                              }}
                            >
                              <ScrollView
                                ref={resultsTopScrollRef}
                                horizontal
                                showsHorizontalScrollIndicator={true}
                                scrollEventThrottle={16}
                                onScroll={(e) => {
                                  if (isSyncingResultsScrollRef.current === 'MAIN') return;
                                  isSyncingResultsScrollRef.current = 'TOP';
                                  const x = e.nativeEvent.contentOffset.x;
                                  resultsMainScrollRef.current?.scrollTo({ x, animated: false });
                                  setTimeout(() => {
                                    if (isSyncingResultsScrollRef.current === 'TOP') {
                                      isSyncingResultsScrollRef.current = null;
                                    }
                                  }, 30);
                                }}
                              >
                                <View style={{ width: resultsTableContentWidth, height: 8 }} />
                              </ScrollView>
                            </View>

                            <ScrollView
                              ref={resultsMainScrollRef}
                              horizontal
                              showsHorizontalScrollIndicator={true}
                              scrollEventThrottle={16}
                              onScroll={(e) => {
                                if (isSyncingResultsScrollRef.current === 'TOP') return;
                                isSyncingResultsScrollRef.current = 'MAIN';
                                const x = e.nativeEvent.contentOffset.x;
                                resultsTopScrollRef.current?.scrollTo({ x, animated: false });
                                setTimeout(() => {
                                  if (isSyncingResultsScrollRef.current === 'MAIN') {
                                    isSyncingResultsScrollRef.current = null;
                                  }
                                }, 30);
                              }}
                            >
                              <View
                                onLayout={(e) => {
                                  const w = e.nativeEvent.layout.width;
                                  if (w > 200 && Math.abs(w - resultsTableContentWidth) > 5) {
                                    setResultsTableContentWidth(w);
                                  }
                                }}
                              >
                                {/* TABLO ÜST BAŞLIK SATIRI 1 (DERS GRUPLARI) */}
                                <View style={styles.tableHeaderRowTop}>
                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wCheck, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 }]}
                                    onPress={() => {
                                      const allFilteredIds = sortedResults.map((r) => r.id).filter(Boolean);
                                      const allSelected =
                                        allFilteredIds.length > 0 &&
                                        allFilteredIds.every((id) => selectedResultIds.includes(id));
                                      if (allSelected) {
                                        setSelectedResultIds((prev) => prev.filter((id) => !allFilteredIds.includes(id)));
                                      } else {
                                        setSelectedResultIds((prev) => Array.from(new Set([...prev, ...allFilteredIds])));
                                      }
                                    }}
                                  >
                                    <Text style={styles.tHeaderText}>
                                      {sortedResults.length > 0 &&
                                      sortedResults.every((r) => selectedResultIds.includes(r.id))
                                        ? '☑️'
                                        : '⬜'}
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wRank, paddingHorizontal: 2 }]}
                                    onPress={() => handleToggleSort('score', 'desc')}
                                  >
                                    <Text style={styles.tHeaderText}>Okul</Text>
                                    <Text style={styles.tHeaderSubText}>Sıra</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wRank, paddingHorizontal: 2 }]}
                                    onPress={() => handleToggleSort('class', 'asc')}
                                  >
                                    <Text style={styles.tHeaderText}>Sınıf</Text>
                                    <Text style={styles.tHeaderSubText}>Sıra</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wNo, paddingHorizontal: 3 }]}
                                    onPress={() => handleToggleSort('studentNo', 'asc')}
                                  >
                                    <Text style={styles.tHeaderText} numberOfLines={1}>
                                      No{sortField === 'studentNo' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[
                                      styles.tCell,
                                      { width: wName, alignItems: 'flex-start', paddingLeft: 6, paddingRight: 4 },
                                      Platform.OS === 'web'
                                        ? ({ position: 'sticky', left: 0, zIndex: 12, backgroundColor: '#1E293B', borderRightWidth: 2, borderRightColor: '#475569' } as any)
                                        : null,
                                    ]}
                                    onPress={() => handleToggleSort('name', 'asc')}
                                  >
                                    <Text style={styles.tHeaderText} numberOfLines={1}>
                                      Ad Soyad {sortField === 'name' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wClass, paddingHorizontal: 2 }]}
                                    onPress={() => handleToggleSort('class', 'asc')}
                                  >
                                    <Text style={styles.tHeaderText} numberOfLines={1}>
                                      Sınıf{sortField === 'class' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                    </Text>
                                  </TouchableOpacity>

                                  <View style={[styles.tCell, { width: wBooklet, paddingHorizontal: 2 }]}>
                                    <Text style={styles.tHeaderText}>Kit.</Text>
                                  </View>

                                  {/* Her Ders İçin 3 Sütunluk (D / Y / Net) Başlık Grubu ve Çoklu Gruplar İçin Grup Toplam Sütunu */}
                                  {examLessonNames.map((lName) => {
                                    const grp = examLessonGroupMap.get(lName);
                                    const isMulti = grp && multiLessonGroups.has(grp);
                                    const isLastInGroup = isMulti && multiLessonGroups.get(grp)![multiLessonGroups.get(grp)!.length - 1] === lName;

                                    return (
                                      <React.Fragment key={lName}>
                                        <View style={[styles.tLessonGroupHeader, { width: wLesson }]}>
                                          <TouchableOpacity
                                            onPress={() => handleToggleSort(`lessonNet:${lName}`, 'desc')}
                                            style={{ paddingVertical: 2, paddingHorizontal: 2, alignItems: 'center' }}
                                          >
                                            {grp ? (
                                              <Text style={{ fontSize: 8, color: '#93C5FD', fontWeight: '800' }} numberOfLines={1}>
                                                {grp}
                                              </Text>
                                            ) : null}
                                            <Text style={[styles.tLessonGroupTitle, { fontSize: 10 }]} numberOfLines={1}>
                                              {lName}
                                            </Text>
                                          </TouchableOpacity>
                                          <View style={styles.tLessonSubRow}>
                                            <TouchableOpacity
                                              style={[styles.tSubCell, { width: wLD, paddingHorizontal: 1 }]}
                                              onPress={() => handleToggleSort(`lessonCorrect:${lName}`, 'desc')}
                                            >
                                              <Text style={[styles.tSubHeaderText, { color: '#15803D', fontSize: 10 }]}>
                                                D{sortField === `lessonCorrect:${lName}` ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                              </Text>
                                            </TouchableOpacity>
                                            <View style={[styles.tSubCell, { width: wLY, paddingHorizontal: 1 }]}>
                                              <Text style={[styles.tSubHeaderText, { color: '#DC2626', fontSize: 10 }]}>Y</Text>
                                            </View>
                                            <TouchableOpacity
                                              style={[styles.tSubCell, { width: wLNet, backgroundColor: '#DBEAFE', paddingHorizontal: 1 }]}
                                              onPress={() => handleToggleSort(`lessonNet:${lName}`, 'desc')}
                                            >
                                              <Text style={[styles.tSubHeaderText, { color: '#1D4ED8', fontWeight: '900', fontSize: 10 }]}>
                                                Net{sortField === `lessonNet:${lName}` ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                              </Text>
                                            </TouchableOpacity>
                                          </View>
                                        </View>

                                        {/* Ders Grubunun Son Dersi İse: Grup Toplam Sütunu */}
                                        {isLastInGroup && (
                                          <View style={[styles.tLessonGroupHeader, { width: wGroup, backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}>
                                            <TouchableOpacity
                                              onPress={() => handleToggleSort(`groupNet:${grp}`, 'desc')}
                                              style={{ paddingVertical: 2, paddingHorizontal: 2, alignItems: 'center' }}
                                            >
                                              <Text style={{ fontSize: 8, color: '#1D4ED8', fontWeight: '900' }}>⚡ GRUP</Text>
                                              <Text style={[styles.tLessonGroupTitle, { color: '#1E3A8A', fontSize: 10 }]} numberOfLines={1}>
                                                {grp}
                                              </Text>
                                            </TouchableOpacity>
                                            <View style={styles.tLessonSubRow}>
                                              <TouchableOpacity
                                                style={[styles.tSubCell, { width: wGD, paddingHorizontal: 1 }]}
                                                onPress={() => handleToggleSort(`groupCorrect:${grp}`, 'desc')}
                                              >
                                                <Text style={[styles.tSubHeaderText, { color: '#15803D', fontSize: 10 }]}>
                                                  D{sortField === `groupCorrect:${grp}` ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                                </Text>
                                              </TouchableOpacity>
                                              <View style={[styles.tSubCell, { width: wGY, paddingHorizontal: 1 }]}>
                                                <Text style={[styles.tSubHeaderText, { color: '#DC2626', fontSize: 10 }]}>Y</Text>
                                              </View>
                                              <TouchableOpacity
                                                style={[styles.tSubCell, { width: wGNet, backgroundColor: '#DBEAFE', paddingHorizontal: 1 }]}
                                                onPress={() => handleToggleSort(`groupNet:${grp}`, 'desc')}
                                              >
                                                <Text style={[styles.tSubHeaderText, { color: '#1D4ED8', fontWeight: '900', fontSize: 10 }]}>
                                                  Net{sortField === `groupNet:${grp}` ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                                </Text>
                                              </TouchableOpacity>
                                            </View>
                                          </View>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}

                                  {/* TOPLAM GRUBU (Top. D / Y / B / Net) */}
                                  <View style={[styles.tLessonGroupHeader, { width: wTotal, backgroundColor: '#DCFCE7' }]}>
                                    <TouchableOpacity
                                      onPress={() => handleToggleSort('totalNet', 'desc')}
                                      style={{ paddingVertical: 3, alignItems: 'center' }}
                                    >
                                      <Text style={[styles.tLessonGroupTitle, { color: '#166534', fontSize: 10 }]}>GENEL TOPLAM</Text>
                                    </TouchableOpacity>
                                    <View style={styles.tLessonSubRow}>
                                      <TouchableOpacity
                                        style={[styles.tSubCell, { width: wTD, paddingHorizontal: 1 }]}
                                        onPress={() => handleToggleSort('totalCorrect', 'desc')}
                                      >
                                        <Text style={[styles.tSubHeaderText, { color: '#15803D', fontSize: 10 }]}>
                                          D{sortField === 'totalCorrect' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                        </Text>
                                      </TouchableOpacity>
                                      <TouchableOpacity
                                        style={[styles.tSubCell, { width: wTY, paddingHorizontal: 1 }]}
                                        onPress={() => handleToggleSort('totalWrong', 'desc')}
                                      >
                                        <Text style={[styles.tSubHeaderText, { color: '#DC2626', fontSize: 10 }]}>
                                          Y{sortField === 'totalWrong' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                        </Text>
                                      </TouchableOpacity>
                                      <View style={[styles.tSubCell, { width: wTB, paddingHorizontal: 1 }]}>
                                        <Text style={[styles.tSubHeaderText, { color: '#64748B', fontSize: 10 }]}>B</Text>
                                      </View>
                                      <TouchableOpacity
                                        style={[styles.tSubCell, { width: wTNet, backgroundColor: '#BFDBFE', paddingHorizontal: 1 }]}
                                        onPress={() => handleToggleSort('totalNet', 'desc')}
                                      >
                                        <Text style={[styles.tSubHeaderText, { color: '#1E3A8A', fontWeight: '900', fontSize: 10 }]}>
                                          Net{sortField === 'totalNet' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                        </Text>
                                      </TouchableOpacity>
                                    </View>
                                  </View>

                                  <TouchableOpacity
                                    style={[styles.tCell, { width: wScore, backgroundColor: '#F3E8FF', paddingHorizontal: 2 }]}
                                    onPress={() => handleToggleSort('score', 'desc')}
                                  >
                                    <Text style={[styles.tHeaderText, { color: '#6D28D9' }]}>
                                      PUAN{sortField === 'score' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                                    </Text>
                                  </TouchableOpacity>

                                  <View style={[styles.tCell, { width: wActions, paddingHorizontal: 2 }]}>
                                    <Text style={styles.tHeaderText}>İşlem</Text>
                                  </View>
                                </View>

                                {/* ÖĞRENCİ SATIRLARI */}
                                {sortedResults.map((r, rIdx) => {
                                  const isChecked = selectedResultIds.includes(r.id);
                                  return (
                                    <View
                                      key={r.id || rIdx}
                                      style={[
                                        styles.tableDataRow,
                                        { backgroundColor: isChecked ? '#EFF6FF' : rIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' },
                                      ]}
                                    >
                                      <TouchableOpacity
                                        style={[styles.tDataCell, { width: wCheck, paddingHorizontal: 1 }]}
                                        onPress={() => {
                                          setSelectedResultIds((prev) =>
                                            prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                                          );
                                        }}
                                      >
                                        <Text style={{ fontSize: 12 }}>{isChecked ? '☑️' : '⬜'}</Text>
                                      </TouchableOpacity>

                                      <View style={[styles.tDataCell, { width: wRank, paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                                          #{r.okulSirasi ?? rIdx + 1}
                                        </Text>
                                      </View>

                                      <View style={[styles.tDataCell, { width: wRank, paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#15803D' }}>
                                          #{r.sinifSirasi ?? '-'}
                                        </Text>
                                      </View>

                                      <View style={[styles.tDataCell, { width: wNo, paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }} numberOfLines={1}>
                                          {r.ogrenciNo}
                                        </Text>
                                      </View>

                                      <View
                                        style={[
                                          styles.tDataCell,
                                          { width: wName, alignItems: 'flex-start', paddingHorizontal: 6 },
                                          Platform.OS === 'web'
                                            ? ({
                                                position: 'sticky',
                                                left: 0,
                                                zIndex: 10,
                                                backgroundColor: isChecked ? '#EFF6FF' : rIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                                                borderRightWidth: 2,
                                                borderRightColor: '#CBD5E1',
                                              } as any)
                                            : null,
                                        ]}
                                      >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                                          {r.adSoyad}
                                        </Text>
                                      </View>

                                      <View style={[styles.tDataCell, { width: wClass, paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }} numberOfLines={1}>
                                          {r.sinif}
                                        </Text>
                                      </View>

                                      <View style={[styles.tDataCell, { width: wBooklet, paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>
                                          {r.kitapcikTuru}
                                        </Text>
                                      </View>

                                      {/* Ders Ders D / Y / Net Hücreleri ve Çoklu Gruplar İçin Grup Toplam Hücreleri */}
                                      {examLessonNames.map((lName) => {
                                        const ds = findLessonResultForStudent(r, lName);
                                        const grp = examLessonGroupMap.get(lName);
                                        const isMulti = grp && multiLessonGroups.has(grp);
                                        const isLastInGroup = isMulti && multiLessonGroups.get(grp)![multiLessonGroups.get(grp)!.length - 1] === lName;

                                        return (
                                          <React.Fragment key={lName}>
                                            <View style={{ flexDirection: 'row', width: wLesson }}>
                                              <View style={[styles.tDataCell, { width: wLD, paddingHorizontal: 1 }]}>
                                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#15803D' }}>
                                                  {ds?.dogruSayisi ?? 0}
                                                </Text>
                                              </View>
                                              <View style={[styles.tDataCell, { width: wLY, paddingHorizontal: 1 }]}>
                                                <Text style={{ fontSize: 11, color: '#DC2626' }}>
                                                  {ds?.yanlisSayisi ?? 0}
                                                </Text>
                                              </View>
                                              <View style={[styles.tDataCell, { width: wLNet, backgroundColor: '#F0F9FF', paddingHorizontal: 1 }]}>
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                                                  {ds?.net ?? 0}
                                                </Text>
                                              </View>
                                            </View>

                                            {/* Grup Toplam Hücreleri */}
                                            {isLastInGroup && (
                                              <View style={{ flexDirection: 'row', width: wGroup, backgroundColor: '#F0F9FF', borderRightWidth: 1, borderRightColor: '#BAE6FD' }}>
                                                <View style={[styles.tDataCell, { width: wGD, paddingHorizontal: 1 }]}>
                                                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#15803D' }}>
                                                    {getStudentGroupCorrect(r, grp)}
                                                  </Text>
                                                </View>
                                                <View style={[styles.tDataCell, { width: wGY, paddingHorizontal: 1 }]}>
                                                  <Text style={{ fontSize: 11, color: '#DC2626' }}>
                                                    {getStudentGroupWrong(r, grp)}
                                                  </Text>
                                                </View>
                                                <View style={[styles.tDataCell, { width: wGNet, backgroundColor: '#E0F2FE', paddingHorizontal: 1 }]}>
                                                  <Text style={{ fontSize: 11, fontWeight: '900', color: '#0284C7' }}>
                                                    {getStudentGroupNet(r, grp)}
                                                  </Text>
                                                </View>
                                              </View>
                                            )}
                                          </React.Fragment>
                                        );
                                      })}

                                      {/* Genel Toplam D / Y / B / Net Hücreleri */}
                                      <View style={{ flexDirection: 'row', width: wTotal }}>
                                        <View style={[styles.tDataCell, { width: wTD, paddingHorizontal: 1 }]}>
                                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#15803D' }}>
                                            {r.toplamDogru}
                                          </Text>
                                        </View>
                                        <View style={[styles.tDataCell, { width: wTY, paddingHorizontal: 1 }]}>
                                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
                                            {r.toplamYanlis}
                                          </Text>
                                        </View>
                                        <View style={[styles.tDataCell, { width: wTB, paddingHorizontal: 1 }]}>
                                          <Text style={{ fontSize: 10, color: '#64748B' }}>{r.toplamBos}</Text>
                                        </View>
                                        <View style={[styles.tDataCell, { width: wTNet, backgroundColor: '#EFF6FF', paddingHorizontal: 1 }]}>
                                          <Text style={{ fontSize: 11, fontWeight: '900', color: '#1D4ED8' }}>
                                            {r.toplamNet}
                                          </Text>
                                        </View>
                                      </View>

                                      {/* Puan Hücresi */}
                                      <View style={[styles.tDataCell, { width: wScore, backgroundColor: '#FAF5FF', paddingHorizontal: 2 }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '900', color: '#6D28D9' }} numberOfLines={1}>
                                          {(activeExamObj?.sinavTuru || 'SERBEST').toUpperCase() === 'SERBEST'
                                            ? 'Net'
                                            : r.puan}
                                        </Text>
                                        {(activeExamObj?.sinavTuru || '').toUpperCase().startsWith('AYT') &&
                                          r.tytPuan !== undefined &&
                                          r.tytPuan !== null && (
                                            <Text
                                              style={{
                                                fontSize: 8,
                                                fontWeight: '700',
                                                color: r.tytGirildiMi ? '#1D4ED8' : '#B45309',
                                                marginTop: 1,
                                              }}
                                              numberOfLines={1}
                                            >
                                              TYT:{r.tytPuan}
                                            </Text>
                                          )}
                                      </View>

                                      {/* İşlem Butonları (Karne & Sil) */}
                                      <View
                                        style={[
                                          styles.tDataCell,
                                          {
                                            width: wActions,
                                            flexDirection: 'row',
                                            gap: 3,
                                            justifyContent: 'center',
                                            paddingHorizontal: 2,
                                          },
                                        ]}
                                      >
                                        <TouchableOpacity
                                          style={[styles.karneBtn, { paddingHorizontal: 6, paddingVertical: 4 }]}
                                          onPress={() => handleOpenStudentReport(selectedExamId, r.id || r.ogrenciNo)}
                                        >
                                          <Text style={[styles.karneBtnText, { fontSize: 10 }]}>📄 Karne</Text>
                                        </TouchableOpacity>

                                        {mode === 'admin' && (
                                          <TouchableOpacity
                                            style={[styles.deleteRowMiniBtn, { paddingHorizontal: 5, paddingVertical: 4 }]}
                                            onPress={() =>
                                              handleDeleteResultsFromExam(
                                                [r.id],
                                                `'${r.adSoyad} (${r.ogrenciNo})'`
                                              )
                                            }
                                          >
                                            <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '800' }}>🗑️</Text>
                                          </TouchableOpacity>
                                        )}
                                      </View>
                                    </View>
                                  );
                                })}
                              </View>
                            </ScrollView>
                          </>
                        );
                      })()}
                    </View>
                  )}
                </View>
              ) : analyticsTab === 'charts' ? (
                /* B. OKUL VE ŞUBE GÖRSEL BAŞARI GRAFİKLERİ */
                !examStats ? (
                  actionLoading ? (
                    <View style={{ padding: 40, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginVertical: 12 }}>
                      <ActivityIndicator size="large" color="#2563EB" />
                      <Text style={{ marginTop: 12, fontSize: 14, fontWeight: '700', color: '#334155' }}>
                        📊 Başarı Grafikleri Hesaplanıyor...
                      </Text>
                      <Text style={{ marginTop: 4, fontSize: 12, color: '#64748B' }}>
                        Okul ve şube istatistikleri sunucudan alınıyor, lütfen bekleyiniz.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ padding: 26, alignItems: 'center', backgroundColor: '#FEF2F2', borderRadius: 12, borderWidth: 1, borderColor: '#FCA5A5', marginVertical: 12 }}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: '#DC2626', marginBottom: 6 }}>
                        ⚠️ Başarı Grafikleri Yüklenemedi
                      </Text>
                      <Text style={{ fontSize: 13, color: '#7F1D1D', textAlign: 'center', marginBottom: 14 }}>
                        Sınav istatistik verileri henüz hesaplanamadı veya sunucudan alınamadı.
                      </Text>
                      <TouchableOpacity
                        style={{ backgroundColor: '#2563EB', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                        onPress={() => loadExamAnalyticsAndResults(selectedExamId)}
                      >
                        <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>🔄 Yeniden Getir / Hesapla</Text>
                      </TouchableOpacity>
                    </View>
                  )
                ) : (
                  <View style={{ gap: 14, marginTop: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', paddingHorizontal: 12, paddingVertical: 7 }]}
                        onPress={() => printOptikChartsPdf(activeExamObj, examStats)}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#DC2626', fontSize: 12 }]}>
                          🖨️ Başarı Grafiklerini PDF Al
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {/* 1. Modern Genel KPI Kartları */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                      {[
                        {
                          icon: '👥',
                          title: 'Sınava Katılım',
                          value: `${examStats.schoolSummary?.participantCount ?? 0}`,
                          sub: `Katılım Oranı: %${examStats.schoolSummary?.participationRate ?? 0}`,
                          accent: '#0284C7',
                          bg: '#F0F9FF',
                          border: '#BAE6FD',
                        },
                        {
                          icon: '🎯',
                          title: 'Okul Ortalama Net',
                          value: `${examStats.schoolSummary?.averageNet ?? 0}`,
                          sub: 'Tüm dersler genel net ort.',
                          accent: '#2563EB',
                          bg: '#EFF6FF',
                          border: '#BFDBFE',
                        },
                        {
                          icon: '📊',
                          title: 'Ortalama Puan',
                          value: `${examStats.schoolSummary?.averageScore ?? 0}`,
                          sub: `Min: ${examStats.schoolSummary?.minScore ?? '-'} · Maks: ${examStats.schoolSummary?.maxScore ?? '-'}`,
                          accent: '#7C3AED',
                          bg: '#F5F3FF',
                          border: '#DDD6FE',
                        },
                        {
                          icon: '🏆',
                          title: 'En Yüksek Puan',
                          value: `${examStats.schoolSummary?.maxScore ?? 0}`,
                          sub: 'Okul zirve derecesi',
                          accent: '#059669',
                          bg: '#ECFDF5',
                          border: '#A7F3D0',
                        },
                      ].map((kpi, idx) => (
                        <View
                          key={idx}
                          style={{
                            flex: 1,
                            minWidth: 185,
                            backgroundColor: '#FFFFFF',
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: kpi.border,
                            borderLeftWidth: 5,
                            borderLeftColor: kpi.accent,
                            padding: 14,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            shadowColor: '#0F172A',
                            shadowOpacity: 0.04,
                            shadowRadius: 6,
                            shadowOffset: { width: 0, height: 2 },
                            elevation: 2,
                          }}
                        >
                          <View
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 12,
                              backgroundColor: kpi.bg,
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderWidth: 1,
                              borderColor: kpi.border,
                            }}
                          >
                            <Text style={{ fontSize: 20 }}>{kpi.icon}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>
                              {kpi.title}
                            </Text>
                            <Text style={{ fontSize: 22, fontWeight: '900', color: kpi.accent, marginTop: 1 }}>
                              {kpi.value}
                            </Text>
                            <Text style={{ fontSize: 11, fontWeight: '600', color: '#475569', marginTop: 2 }} numberOfLines={1}>
                              {kpi.sub}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>

                    {/* 2. Puan Aralığı Dağılım Grafiği (Dikey Sütun + Yatay Dağılım) */}
                    <View
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 16,
                        padding: 18,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        shadowColor: '#0F172A',
                        shadowOpacity: 0.04,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 3 },
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                        <View>
                          <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A' }}>
                            📈 Puan Aralığı Dağılım Analizi
                          </Text>
                          <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                            Öğrencilerin puan dilimlerine göre yoğunluk ve yüzdelik dağılımı
                          </Text>
                        </View>
                        <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: '#BFDBFE' }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                            Toplam {examStats.schoolSummary?.participantCount ?? 0} Öğrenci
                          </Text>
                        </View>
                      </View>

                      {/* Dikey Sütun (Histogram) Görünümü */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'flex-end',
                          justifyContent: 'space-around',
                          height: 155,
                          backgroundColor: '#F8FAFC',
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          paddingTop: 22,
                          paddingBottom: 12,
                          marginBottom: 16,
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                        }}
                      >
                        {(examStats.schoolSummary?.scoreDistribution || []).map((b: any, i: number) => {
                          const total = Math.max(1, examStats.schoolSummary?.participantCount || 1);
                          const pct = Math.round((b.count * 100) / total);
                          const barH = Math.max(8, Math.round((pct / 100) * 90));
                          const barColor = b.color || '#3B82F6';
                          return (
                            <View key={i} style={{ alignItems: 'center', flex: 1, maxWidth: 90 }}>
                              <Text style={{ fontSize: 11, fontWeight: '900', color: barColor, marginBottom: 2 }}>
                                {b.count} Öğr.
                              </Text>
                              <Text style={{ fontSize: 9, fontWeight: '700', color: '#64748B', marginBottom: 5 }}>
                                %{pct}
                              </Text>
                              <View
                                style={{
                                  width: '54%',
                                  minWidth: 24,
                                  maxWidth: 44,
                                  height: barH,
                                  backgroundColor: barColor,
                                  borderTopLeftRadius: 8,
                                  borderTopRightRadius: 8,
                                  borderBottomLeftRadius: 3,
                                  borderBottomRightRadius: 3,
                                }}
                              />
                              <Text
                                style={{ fontSize: 10, fontWeight: '800', color: '#334155', marginTop: 6, textAlign: 'center' }}
                                numberOfLines={1}
                              >
                                {b.label}
                              </Text>
                            </View>
                          );
                        })}
                      </View>

                      {/* Yatay Detay Barları */}
                      <View style={{ gap: 8 }}>
                        {(examStats.schoolSummary?.scoreDistribution || []).map((b: any, i: number) => {
                          const total = Math.max(1, examStats.schoolSummary?.participantCount || 1);
                          const pct = Math.round((b.count * 100) / total);
                          const barColor = b.color || '#3B82F6';
                          return (
                            <View
                              key={i}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 10,
                                backgroundColor: '#F8FAFC',
                                paddingHorizontal: 10,
                                paddingVertical: 7,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: '#F1F5F9',
                              }}
                            >
                              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: barColor }} />
                              <Text style={{ width: 105, fontSize: 12, fontWeight: '800', color: '#1E293B' }} numberOfLines={1}>
                                {b.label}
                              </Text>
                              <View
                                style={{
                                  flex: 1,
                                  height: 10,
                                  backgroundColor: '#E2E8F0',
                                  borderRadius: 999,
                                  overflow: 'hidden',
                                }}
                              >
                                <View
                                  style={{
                                    width: `${Math.max(pct > 0 ? 3 : 0, pct)}%`,
                                    height: '100%',
                                    backgroundColor: barColor,
                                    borderRadius: 999,
                                  }}
                                />
                              </View>
                              <View style={{ width: 92, alignItems: 'flex-end' }}>
                                <Text style={{ fontSize: 11, fontWeight: '800', color: barColor }}>
                                  {b.count} Öğr. (%{pct})
                                </Text>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    {/* 3. Ders Bazında Başarı Yüzdesi & Net Ortalamaları (Modern Kart Grid) */}
                    <View
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 16,
                        padding: 18,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        shadowColor: '#0F172A',
                        shadowOpacity: 0.04,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 3 },
                      }}
                    >
                      <View style={{ marginBottom: 14 }}>
                        <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A' }}>
                          📚 Ders Bazında Başarı Yüzdesi & Net Ortalamaları
                        </Text>
                        <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                          Her ders için ortalama doğru, yanlış, net ve genel başarı oranı
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                        {(examStats.lessonAverages || []).map((la: any, i: number) => {
                          const rate = Number(la.basariYuzdesi || 0);
                          const accent = rate >= 70 ? '#10B981' : rate >= 45 ? '#3B82F6' : rate >= 25 ? '#F59E0B' : '#EF4444';
                          const badgeBg = rate >= 70 ? '#ECFDF5' : rate >= 45 ? '#EFF6FF' : rate >= 25 ? '#FFFBEB' : '#FEF2F2';
                          const badgeBorder = rate >= 70 ? '#A7F3D0' : rate >= 45 ? '#BFDBFE' : rate >= 25 ? '#FDE68A' : '#FECACA';

                          return (
                            <View
                              key={i}
                              style={{
                                flex: 1,
                                minWidth: 250,
                                backgroundColor: '#F8FAFC',
                                borderRadius: 12,
                                padding: 12,
                                borderWidth: 1,
                                borderColor: '#E2E8F0',
                                borderTopWidth: 4,
                                borderTopColor: accent,
                              }}
                            >
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                <View style={{ flex: 1, paddingRight: 8 }}>
                                  <Text style={{ fontSize: 13, fontWeight: '900', color: '#0F172A' }} numberOfLines={1}>
                                    {la.dersAdi}
                                  </Text>
                                  <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>
                                    Toplam {la.soruSayisi} Soru
                                  </Text>
                                </View>
                                <View
                                  style={{
                                    backgroundColor: badgeBg,
                                    borderColor: badgeBorder,
                                    borderWidth: 1,
                                    paddingHorizontal: 8,
                                    paddingVertical: 4,
                                    borderRadius: 8,
                                    alignItems: 'center',
                                  }}
                                >
                                  <Text style={{ fontSize: 12, fontWeight: '900', color: accent }}>%{rate}</Text>
                                  <Text style={{ fontSize: 8, fontWeight: '700', color: accent }}>BAŞARI</Text>
                                </View>
                              </View>

                              {/* D / Y / Net Mini Rozetleri */}
                              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                                <View style={{ flex: 1, backgroundColor: '#DCFCE7', paddingVertical: 5, paddingHorizontal: 6, borderRadius: 6, alignItems: 'center' }}>
                                  <Text style={{ fontSize: 9, fontWeight: '700', color: '#166534' }}>ORT. DOĞRU</Text>
                                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#15803D' }}>{la.ortalamaDogru}</Text>
                                </View>
                                <View style={{ flex: 1, backgroundColor: '#FEE2E2', paddingVertical: 5, paddingHorizontal: 6, borderRadius: 6, alignItems: 'center' }}>
                                  <Text style={{ fontSize: 9, fontWeight: '700', color: '#991B1B' }}>ORT. YANLIŞ</Text>
                                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#DC2626' }}>{la.ortalamaYanlis}</Text>
                                </View>
                                <View style={{ flex: 1, backgroundColor: '#DBEAFE', paddingVertical: 5, paddingHorizontal: 6, borderRadius: 6, alignItems: 'center' }}>
                                  <Text style={{ fontSize: 9, fontWeight: '700', color: '#1E40AF' }}>ORT. NET</Text>
                                  <Text style={{ fontSize: 12, fontWeight: '900', color: '#1D4ED8' }}>{la.ortalamaNet}</Text>
                                </View>
                              </View>

                              {/* İlerleme Çubuğu */}
                              <View style={{ height: 8, backgroundColor: '#E2E8F0', borderRadius: 999, overflow: 'hidden' }}>
                                <View
                                  style={{
                                    width: `${Math.min(100, Math.max(2, rate))}%`,
                                    height: '100%',
                                    backgroundColor: accent,
                                    borderRadius: 999,
                                  }}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    {/* 4. Sınıf / Şube Karşılaştırmalı Başarı Analizi */}
                    <View
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 16,
                        padding: 18,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        shadowColor: '#0F172A',
                        shadowOpacity: 0.04,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 3 },
                      }}
                    >
                      <View style={{ marginBottom: 14 }}>
                        <Text style={{ fontSize: 16, fontWeight: '900', color: '#0F172A' }}>
                          🏫 Sınıf / Şube Karşılaştırmalı Başarı Sıralaması
                        </Text>
                        <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                          Şubelerin ortalama net, puan ve şube birincisi karşılaştırması
                        </Text>
                      </View>

                      <View style={{ gap: 10 }}>
                        {(examStats.classComparisons || []).map((cc: any, i: number) => {
                          const pct = Math.min(100, Math.max(4, Math.round((Number(cc.ortalamaPuan || 0) / 500) * 100)));
                          const rankMedal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
                          const isTop3 = i < 3;
                          const barColor = i === 0 ? '#F59E0B' : i === 1 ? '#6366F1' : i === 2 ? '#10B981' : '#3B82F6';

                          return (
                            <View
                              key={i}
                              style={{
                                backgroundColor: isTop3 ? '#F8FAFC' : '#FFFFFF',
                                borderRadius: 12,
                                padding: 12,
                                borderWidth: 1,
                                borderColor: i === 0 ? '#FCD34D' : '#E2E8F0',
                              }}
                            >
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <View
                                    style={{
                                      width: 32,
                                      height: 32,
                                      borderRadius: 8,
                                      backgroundColor: i === 0 ? '#FEF3C7' : '#EFF6FF',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      borderWidth: 1,
                                      borderColor: i === 0 ? '#FDE68A' : '#BFDBFE',
                                    }}
                                  >
                                    <Text style={{ fontSize: isTop3 ? 16 : 12, fontWeight: '900', color: '#1E3A8A' }}>
                                      {rankMedal}
                                    </Text>
                                  </View>
                                  <View>
                                    <Text style={{ fontSize: 14, fontWeight: '900', color: '#0F172A' }}>
                                      {cc.sinif} Şubesi
                                    </Text>
                                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>
                                      👥 {cc.katilimciSayisi} Öğrenci Katıldı
                                    </Text>
                                  </View>
                                </View>

                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE', alignItems: 'center' }}>
                                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#1D4ED8' }}>ORT. NET</Text>
                                    <Text style={{ fontSize: 13, fontWeight: '900', color: '#1E3A8A' }}>{cc.ortalamaNet}</Text>
                                  </View>
                                  <View style={{ backgroundColor: '#F5F3FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#DDD6FE', alignItems: 'center' }}>
                                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#6D28D9' }}>ORT. PUAN</Text>
                                    <Text style={{ fontSize: 13, fontWeight: '900', color: '#5B21B6' }}>{cc.ortalamaPuan}</Text>
                                  </View>
                                </View>
                              </View>

                              {/* Şube Başarı Çubuğu */}
                              <View style={{ height: 9, backgroundColor: '#E2E8F0', borderRadius: 999, overflow: 'hidden', marginBottom: 8 }}>
                                <View
                                  style={{
                                    width: `${pct}%`,
                                    height: '100%',
                                    backgroundColor: barColor,
                                    borderRadius: 999,
                                  }}
                                />
                              </View>

                              {/* Şube Birincisi Rozeti */}
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFBEB', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#FDE68A' }}>
                                  <Text style={{ fontSize: 11 }}>🏆</Text>
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#92400E' }}>
                                    Şube Birincisi: <Text style={{ fontWeight: '900', color: '#78350F' }}>{cc.birinciOgrenci}</Text>
                                  </Text>
                                </View>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B' }}>
                                  Puan Dilimi: %{pct}
                                </Text>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    {/* 5. Sınav Türüne Göre Son Sınavların Karşılaştırmalı Gelişimi */}
                    {Array.isArray(examStats.recentSameTypeExams) && examStats.recentSameTypeExams.length > 0 && (() => {
                      const sameTypeList = examStats.recentSameTypeExams;
                      const examTypeLbl = String(examStats?.exam?.sinavTuru || activeExamObj?.sinavTuru || 'SERBEST').toUpperCase();
                      const maxAvgNet = Math.max(1, ...sameTypeList.map((x: any) => Number(x.averageNet || 0)));
                      return (
                        <View
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: 12,
                            padding: 14,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                          }}
                        >
                          <Text style={{ fontSize: 14, fontWeight: '900', color: '#0F172A', marginBottom: 4 }}>
                            📈 Son {examTypeLbl} Sınavları Okul/Şube Karşılaştırması ({sameTypeList.length} Sınav)
                          </Text>
                          <Text style={{ fontSize: 11.5, color: '#64748B', marginBottom: 10 }}>
                            Aynı sınav türündeki son sınavların ortalama net, ortalama puan ve en yüksek puan gelişimi.
                          </Text>
                          <View style={{ gap: 8 }}>
                            {sameTypeList.map((se: any, seIdx: number) => {
                              const pctW = Math.max(4, Math.min(100, Math.round((Number(se.averageNet || 0) / maxAvgNet) * 100)));
                              const isCur = Boolean(se.isCurrentExam);
                              return (
                                <View
                                  key={se.sinavId || seIdx}
                                  style={{
                                    backgroundColor: isCur ? '#EEF2FF' : '#F8FAFC',
                                    borderWidth: 1,
                                    borderColor: isCur ? '#A5B4FC' : '#E2E8F0',
                                    borderRadius: 8,
                                    padding: 10,
                                  }}
                                >
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: isCur ? '#3730A3' : '#0F172A' }}>
                                      {isCur ? '★ ' : ''}{se.sinavAdi} ({se.uygulamaTarihi ? new Date(se.uygulamaTarihi).toLocaleDateString('tr-TR') : '-'})
                                    </Text>
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>
                                      👥 {se.participantCount ?? 0} Öğr. · 🎯 Ort. Net: <Text style={{ color: '#1D4ED8', fontWeight: '900' }}>{se.averageNet ?? 0}</Text> · 📊 Ort. Puan: <Text style={{ color: '#7C3AED', fontWeight: '900' }}>{se.averageScore ?? 0}</Text> · 🏆 Maks: <Text style={{ color: '#059669', fontWeight: '900' }}>{se.maxScore ?? 0}</Text>
                                    </Text>
                                  </View>
                                  <View style={{ height: 8, backgroundColor: '#E2E8F0', borderRadius: 4, overflow: 'hidden' }}>
                                    <View style={{ width: `${pctW}%`, height: '100%', backgroundColor: isCur ? '#4F46E5' : '#3B82F6', borderRadius: 4 }} />
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })()}
                  </View>
                )
              ) : analyticsTab === 'questions' ? (
                /* C. SORU ZORLUK İNDEKSİ, ÇELDİRİCİ & KONU-KAZANIM ANALİZİ */
                !examStats ? (
                  actionLoading ? (
                    <View style={{ padding: 40, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginVertical: 12 }}>
                      <ActivityIndicator size="large" color="#2563EB" />
                      <Text style={{ marginTop: 12, fontSize: 14, fontWeight: '700', color: '#334155' }}>
                        🔬 Soru ve Çeldirici Analizleri Hesaplanıyor...
                      </Text>
                      <Text style={{ marginTop: 4, fontSize: 12, color: '#64748B' }}>
                        Şık işaretlenme dağılımları ve konu/kazanım verileri getiriliyor.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ padding: 26, alignItems: 'center', backgroundColor: '#FEF2F2', borderRadius: 12, borderWidth: 1, borderColor: '#FCA5A5', marginVertical: 12 }}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: '#DC2626', marginBottom: 6 }}>
                        ⚠️ Soru Analizleri Yüklenemedi
                      </Text>
                      <Text style={{ fontSize: 13, color: '#7F1D1D', textAlign: 'center', marginBottom: 14 }}>
                        Soru zorluk indeksleri ve şık işaretlenme verileri sunucudan alınamadı.
                      </Text>
                      <TouchableOpacity
                        style={{ backgroundColor: '#2563EB', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                        onPress={() => loadExamAnalyticsAndResults(selectedExamId)}
                      >
                        <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>🔄 Yeniden Getir / Hesapla</Text>
                      </TouchableOpacity>
                    </View>
                  )
                ) : (
                  <View>
                    {/* 1. En Çok Fire Verilen Konu ve Kazanımlar */}
                    {/* 🏫 Şube / Sınıf Filtre Çubuğu (Şubeye Özel Çeldirici & Kazanım Analizi) */}
                    <View
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 12,
                        padding: 12,
                        marginBottom: 12,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 1 },
                        shadowOpacity: 0.05,
                        shadowRadius: 2,
                        elevation: 1,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="filter" size={16} color="#2563EB" />
                          <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                            🏫 Şube / Sınıf Filtresi (Şubeye Özel Çeldirici Analizi):
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', paddingHorizontal: 10, paddingVertical: 4 }]}
                            onPress={() => printOptikQuestionsPdf(activeExamObj, examStats, analyticsClassFilter)}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#DC2626', fontSize: 11 }]}>
                              🖨️ Soru & Çeldirici Analizini PDF Al
                            </Text>
                          </TouchableOpacity>
                          <View
                            style={{
                              backgroundColor: analyticsClassFilter === 'ALL' ? '#F1F5F9' : '#EFF6FF',
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: analyticsClassFilter === 'ALL' ? '#CBD5E1' : '#BFDBFE',
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '800', color: analyticsClassFilter === 'ALL' ? '#475569' : '#1D4ED8' }}>
                            {analyticsClassFilter === 'ALL'
                              ? `Tüm Okul (${examStats?.schoolSummary?.participantCount || 0} Öğrenci)`
                              : `${analyticsClassFilter} Şubesi (${examStats?.schoolSummary?.participantCount || 0} Öğrenci)`}
                          </Text>
                        </View>
                        </View>
                      </View>

                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row' }}>
                        <TouchableOpacity
                          style={[
                            styles.classFilterChip,
                            analyticsClassFilter === 'ALL' && styles.classFilterChipActive,
                          ]}
                          onPress={() => loadStatisticsForClass(selectedExamId, 'ALL')}
                        >
                          <Text
                            style={[
                              styles.classFilterText,
                              analyticsClassFilter === 'ALL' && { color: '#FFF' },
                            ]}
                          >
                            🏫 Tüm Şubeler ({examResults.length || examStats?.schoolSummary?.totalSchoolStudents || 0})
                          </Text>
                        </TouchableOpacity>

                        {allAvailableClasses.map((cls: string) => {
                          const isAct = analyticsClassFilter === cls;
                          const clsCount = examResults.filter((x: any) => x.sinif === cls).length;
                          return (
                            <TouchableOpacity
                              key={cls}
                              style={[
                                styles.classFilterChip,
                                isAct && styles.classFilterChipActive,
                              ]}
                              onPress={() => loadStatisticsForClass(selectedExamId, cls)}
                            >
                              <Text
                                style={[
                                  styles.classFilterText,
                                  isAct && { color: '#FFF' },
                                ]}
                              >
                                {cls} {clsCount > 0 ? `(${clsCount})` : ''}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>

                      {statsLoading && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 }}>
                          <ActivityIndicator size="small" color="#2563EB" />
                          <Text style={{ fontSize: 12, color: '#64748B', fontWeight: '600' }}>
                            {analyticsClassFilter} şubesi için çeldiriciler ve soru zorlukları hesaplanıyor...
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* 1. En Çok Fire Verilen Konu ve Kazanımlar */}
                    <View style={styles.examCard}>
                      <Text style={styles.sectionHeading}>
                        🎯 Konu & Kazanım Başarı Özeti {analyticsClassFilter !== 'ALL' ? `(${analyticsClassFilter} Şubesi)` : '(Tüm Şubeler)'}
                      </Text>
                      {(examStats.topicSummaries || []).length === 0 ? (
                        <Text style={{ fontSize: 12, color: '#64748B' }}>
                          Bu sınav için henüz konu/kazanım eşleştirmesi girilmemiştir.
                        </Text>
                      ) : (
                        (examStats.topicSummaries || []).map((t: any, i: number) => (
                          <View key={i} style={styles.kazanimRowCard}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.kazanimTopicTitle}>
                                [{t.dersAdi}] {t.konuAdi}
                              </Text>
                              {t.kazanimAciklamasi ? (
                                <Text style={styles.kazanimDescText}>{t.kazanimAciklamasi}</Text>
                              ) : null}
                              <Text style={styles.kazanimCountsText}>
                                Doğru: {t.toplamDogru} · Yanlış: {t.toplamYanlis} · Boş: {t.toplamBos}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.badge,
                                {
                                  backgroundColor:
                                    t.basariYuzdesi >= 75 ? '#DCFCE7' : t.basariYuzdesi >= 50 ? '#FEF3C7' : '#FEE2E2',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.badgeText,
                                  {
                                    color:
                                      t.basariYuzdesi >= 75 ? '#15803D' : t.basariYuzdesi >= 50 ? '#B45309' : '#DC2626',
                                  },
                                ]}
                              >
                                %{t.basariYuzdesi} · {t.durum}
                              </Text>
                            </View>
                          </View>
                        ))
                      )}
                    </View>

                    {/* 2. Ders Ders Soru Zorluk ve Şık (Çeldirici) Dağılımı */}
                    <View style={styles.examCard}>
                      <Text style={styles.sectionHeading}>🔬 Soru Zorluk İndeksi ve Çeldirici (Şık) Analizi {analyticsClassFilter !== 'ALL' ? `(${analyticsClassFilter} Şubesi)` : '(Tüm Şubeler)'}</Text>
                      {(() => {
                        const activeLesson = selectedQuestionLesson || examStats.lessonItemAnalyses?.[0]?.dersAdi || '';
                        return (
                          <>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                              {(examStats.lessonItemAnalyses || []).map((la: any) => {
                                const isSelected = activeLesson === la.dersAdi;
                                return (
                                  <TouchableOpacity
                                    key={la.dersAdi}
                                    style={[
                                      styles.classFilterChip,
                                      isSelected && styles.classFilterChipActive,
                                    ]}
                                    onPress={() => setSelectedQuestionLesson(la.dersAdi)}
                                  >
                                    <Text
                                      style={[
                                        styles.classFilterText,
                                        isSelected && { color: '#FFF' },
                                      ]}
                                    >
                                      {la.dersAdi}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </ScrollView>

                            {(
                              examStats.lessonItemAnalyses?.find((x: any) => x.dersAdi === activeLesson)?.sorular ||
                              examStats.lessonItemAnalyses?.[0]?.sorular ||
                              []
                            ).map((q: any) => {
                              const getOptCount = (secMap: any, optKey: string) => {
                                if (!secMap) return 0;
                                const upper = optKey.toUpperCase();
                                const lower = optKey.toLowerCase();
                                return Number(secMap[upper] ?? secMap[lower] ?? 0);
                              };

                              const getEmptyCount = (secMap: any) => {
                                if (!secMap) return 0;
                                return Number(secMap.Bos ?? secMap.bos ?? secMap.BOS ?? 0);
                              };

                              const correctKey = String(q.dogruCevapA || '').toUpperCase().trim();
                              const optionsList = ['A', 'B', 'C', 'D', 'E'];
                              const optCounts: Record<string, number> = {};
                              let sumOptions = 0;
                              optionsList.forEach((opt) => {
                                const c = getOptCount(q.secenekDagilimi, opt);
                                optCounts[opt] = c;
                                sumOptions += c;
                              });
                              const countBos = getEmptyCount(q.secenekDagilimi) || (Number(q.bosSayisi) || 0);

                              const totalStudents = Math.max(
                                (Number(q.dogruSayisi) || 0) + (Number(q.yanlisSayisi) || 0) + (Number(q.bosSayisi) || 0),
                                sumOptions + countBos
                              );

                              const pctDogru = totalStudents > 0 ? Math.round(((Number(q.dogruSayisi) || 0) * 1000) / totalStudents) / 10 : (Number(q.dogruYuzdesi) || 0);
                              const pctYanlis = totalStudents > 0 ? Math.round(((Number(q.yanlisSayisi) || 0) * 1000) / totalStudents) / 10 : 0;
                              const pctBos = totalStudents > 0 ? Math.round((countBos * 1000) / totalStudents) / 10 : 0;

                              // En Güçlü Çeldirici (Doğru cevap dışındaki en çok işaretlenen şık)
                              let topDistractorKey = '';
                              let topDistractorCount = 0;
                              optionsList.forEach((opt) => {
                                if (opt !== correctKey) {
                                  const count = optCounts[opt];
                                  if (count > topDistractorCount) {
                                    topDistractorCount = count;
                                    topDistractorKey = opt;
                                  }
                                }
                              });

                              const diffBg = pctDogru >= 75 ? '#DCFCE7' : pctDogru >= 45 ? '#FEF3C7' : '#FEE2E2';
                              const diffColor = pctDogru >= 75 ? '#15803D' : pctDogru >= 45 ? '#B45309' : '#DC2626';

                              return (
                                <View
                                  key={q.soruNo}
                                  style={{
                                    backgroundColor: '#FFFFFF',
                                    borderRadius: 12,
                                    padding: 14,
                                    marginBottom: 12,
                                    borderWidth: 1,
                                    borderColor: '#E2E8F0',
                                    shadowColor: '#000',
                                    shadowOffset: { width: 0, height: 1 },
                                    shadowOpacity: 0.05,
                                    shadowRadius: 3,
                                    elevation: 1,
                                  }}
                                >
                                  {/* Üst Başlık Satırı */}
                                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
                                      <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#C7D2FE' }}>
                                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#4F46E5' }}>Soru #{q.soruNo}</Text>
                                      </View>
                                      <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                                        {q.konuAdi || `Soru #${q.soruNo}`}
                                      </Text>
                                    </View>

                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                      <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#86EFAC' }}>
                                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#166534' }}>
                                          Cevap: {correctKey || '-'}
                                        </Text>
                                      </View>
                                      <View style={{ backgroundColor: diffBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: diffColor }}>
                                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: diffColor }}>
                                          %{pctDogru} ({q.zorlukDuzeyi})
                                        </Text>
                                      </View>
                                    </View>
                                  </View>

                                  {q.kazanimAciklamasi ? (
                                    <Text style={{ fontSize: 11.5, color: '#64748B', marginBottom: 8, fontStyle: 'italic' }}>
                                      🎯 {q.kazanimAciklamasi}
                                    </Text>
                                  ) : null}

                                  {/* 📊 Segmented Genel Başarı Çubuğu (Doğru / Yanlış / Boş) */}
                                  <View style={{ marginVertical: 6 }}>
                                    <View style={{ height: 14, backgroundColor: '#E2E8F0', borderRadius: 7, overflow: 'hidden', flexDirection: 'row' }}>
                                      {pctDogru > 0 && (
                                        <View style={{ width: `${pctDogru}%`, backgroundColor: '#10B981' }} />
                                      )}
                                      {pctYanlis > 0 && (
                                        <View style={{ width: `${pctYanlis}%`, backgroundColor: '#EF4444' }} />
                                      )}
                                      {pctBos > 0 && (
                                        <View style={{ width: `${pctBos}%`, backgroundColor: '#94A3B8' }} />
                                      )}
                                    </View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5, flexWrap: 'wrap', gap: 6 }}>
                                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#15803D' }}>
                                          ✅ Doğru: {q.dogruSayisi} (%{pctDogru})
                                        </Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
                                          ❌ Yanlış: {q.yanlisSayisi} (%{pctYanlis})
                                        </Text>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>
                                          ⚪ Boş: {countBos} (%{pctBos})
                                        </Text>
                                      </View>
                                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#475569' }}>
                                        Toplam: {totalStudents} öğrenci
                                      </Text>
                                    </View>
                                  </View>

                                  {/* 🔬 Şık Dağılımı ve Çeldirici Grafiği */}
                                  <View
                                    style={{
                                      marginTop: 10,
                                      backgroundColor: '#F8FAFC',
                                      borderRadius: 10,
                                      padding: 10,
                                      borderWidth: 1,
                                      borderColor: '#E2E8F0',
                                    }}
                                  >
                                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 4 }}>
                                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#334155' }}>
                                        📊 Şık İşaretlenme Dağılımı ve Çeldirici Grafiği:
                                      </Text>
                                      {topDistractorKey && topDistractorCount > 0 ? (
                                        <View style={{ backgroundColor: '#FEF2F2', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, borderWidth: 1, borderColor: '#FCA5A5' }}>
                                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#DC2626' }}>
                                            ⚠️ {analyticsClassFilter !== 'ALL' ? `${analyticsClassFilter} İçin ` : ''}En Güçlü Çeldirici: {topDistractorKey} ({topDistractorCount} öğr. - %{totalStudents > 0 ? Math.round((topDistractorCount * 1000) / totalStudents) / 10 : 0})
                                          </Text>
                                        </View>
                                      ) : null}
                                    </View>

                                    <View style={{ gap: 6 }}>
                                      {optionsList.map((opt) => {
                                        const count = optCounts[opt];
                                        const optPct = totalStudents > 0 ? Math.round((count * 1000) / totalStudents) / 10 : 0;
                                        const isCorrect = opt === correctKey;
                                        const isTopDistractor = !isCorrect && opt === topDistractorKey && count > 0;

                                        const barColor = isCorrect
                                          ? '#10B981'
                                          : isTopDistractor
                                            ? '#F43F5E'
                                            : count > 0
                                              ? '#6366F1'
                                              : '#CBD5E1';

                                        return (
                                          <View
                                            key={opt}
                                            style={{
                                              flexDirection: 'row',
                                              alignItems: 'center',
                                              gap: 8,
                                              backgroundColor: isCorrect ? '#F0FDF4' : isTopDistractor ? '#FFF1F2' : '#FFFFFF',
                                              paddingVertical: 5,
                                              paddingHorizontal: 8,
                                              borderRadius: 8,
                                              borderWidth: 1,
                                              borderColor: isCorrect ? '#BBF7D0' : isTopDistractor ? '#FECDD3' : '#E2E8F0',
                                            }}
                                          >
                                            {/* Şık Harfi Rozeti */}
                                            <View
                                              style={{
                                                width: 26,
                                                height: 26,
                                                borderRadius: 13,
                                                backgroundColor: isCorrect ? '#16A34A' : isTopDistractor ? '#E11D48' : '#F1F5F9',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                borderWidth: 1,
                                                borderColor: isCorrect ? '#15803D' : isTopDistractor ? '#BE123C' : '#CBD5E1',
                                              }}
                                            >
                                              <Text
                                                style={{
                                                  fontSize: 12,
                                                  fontWeight: '900',
                                                  color: isCorrect || isTopDistractor ? '#FFFFFF' : '#334155',
                                                }}
                                              >
                                                {opt}
                                              </Text>
                                            </View>

                                            {/* Görsel İlerleme Çubuğu */}
                                            <View
                                              style={{
                                                flex: 1,
                                                height: 14,
                                                backgroundColor: '#F1F5F9',
                                                borderRadius: 7,
                                                overflow: 'hidden',
                                                borderWidth: 0.5,
                                                borderColor: '#E2E8F0',
                                              }}
                                            >
                                              <View
                                                style={{
                                                  width: `${Math.min(100, Math.max(optPct, count > 0 ? 3 : 0))}%`,
                                                  height: '100%',
                                                  backgroundColor: barColor,
                                                  borderRadius: 7,
                                                }}
                                              />
                                            </View>

                                            {/* Sayı ve Yüzde Değeri */}
                                            <View style={{ minWidth: 95, alignItems: 'flex-end' }}>
                                              <Text
                                                style={{
                                                  fontSize: 11.5,
                                                  fontWeight: isCorrect || isTopDistractor ? '800' : '700',
                                                  color: isCorrect ? '#15803D' : isTopDistractor ? '#BE123C' : '#334155',
                                                }}
                                              >
                                                {count} öğr. (%{optPct})
                                              </Text>
                                            </View>

                                            {/* Etiket */}
                                            <View style={{ width: 85, alignItems: 'flex-start' }}>
                                              {isCorrect ? (
                                                <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4 }}>
                                                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#166534' }}>✓ Doğru</Text>
                                                </View>
                                              ) : isTopDistractor ? (
                                                <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4 }}>
                                                  <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#DC2626' }}>⚠️ Çeldirici</Text>
                                                </View>
                                              ) : null}
                                            </View>
                                          </View>
                                        );
                                      })}

                                      {/* Boş Bırakanlar Çubuğu */}
                                      <View
                                        style={{
                                          flexDirection: 'row',
                                          alignItems: 'center',
                                          gap: 8,
                                          backgroundColor: '#FFFFFF',
                                          paddingVertical: 5,
                                          paddingHorizontal: 8,
                                          borderRadius: 8,
                                          borderWidth: 1,
                                          borderColor: '#E2E8F0',
                                        }}
                                      >
                                        <View
                                          style={{
                                            width: 26,
                                            height: 26,
                                            borderRadius: 13,
                                            backgroundColor: '#F1F5F9',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            borderWidth: 1,
                                            borderColor: '#CBD5E1',
                                          }}
                                        >
                                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B' }}>Boş</Text>
                                        </View>
                                        <View
                                          style={{
                                            flex: 1,
                                            height: 12,
                                            backgroundColor: '#F1F5F9',
                                            borderRadius: 6,
                                            overflow: 'hidden',
                                            borderWidth: 0.5,
                                            borderColor: '#E2E8F0',
                                          }}
                                        >
                                          <View
                                            style={{
                                              width: `${Math.min(100, Math.max(pctBos, countBos > 0 ? 3 : 0))}%`,
                                              height: '100%',
                                              backgroundColor: '#94A3B8',
                                              borderRadius: 6,
                                            }}
                                          />
                                        </View>
                                        <View style={{ minWidth: 95, alignItems: 'flex-end' }}>
                                          <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>
                                            {countBos} öğr. (%{pctBos})
                                          </Text>
                                        </View>
                                        <View style={{ width: 85 }} />
                                      </View>
                                    </View>
                                  </View>
                                </View>
                              );
                            })}
                          </>
                        );
                      })()}
                    </View>
                  </View>
                )
              ) : null}
            </>
          )}
        </View>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: OPTİK FORM TANIMLAMA SİHİRBAZI & .FMT PARSER                 */}
      {/* ===================================================================== */}
      <Modal visible={formModalVisible} transparent animationType="fade" onRequestClose={() => setFormModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { height: '90%', maxHeight: '94%', display: 'flex', flexDirection: 'column' }]}>
            <View style={styles.modalTopBar}>
              <Text style={styles.modalLargeTitle}>📋 Optik Form Sihirbazı & 1-Tabanlı Koordinat Doğrulama</Text>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setFormModalVisible(false)}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1, marginTop: 10 }} contentContainerStyle={{ paddingBottom: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <Text style={styles.inputLabel}>Form Şablon Adı:</Text>
                <TouchableOpacity onPress={() => setShowFmtBox(!showFmtBox)}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#7C3AED' }}>
                    🪄 {showFmtBox ? '.FMT Kutusunu Gizle' : '.FMT Dosyası / Metni Çözümle'}
                  </Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.textInput}
                value={editingForm.formAdi}
                onChangeText={(t) => setEditingForm((p: any) => ({ ...p, formAdi: t }))}
                placeholder="Örn: LGS / YKS 120 Soru Standart Optik Form"
              />

              {/* 1-Tabanlı Sütun Numaralandırma Bilgi Kutusu */}
              <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 8, padding: 8, marginTop: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E40AF' }}>
                  ℹ️ Sütun Numarası Kuralı: Optik TXT dosyalarında sütun numaraları 1'den başlar (1. karakter = Sütun 1). Sistem arka planda kodlama indeksine (0-tabanlı) otomatik çevirir; bu nedenle başlangıç sütunlarını doğrudan 1'den başlayarak giriniz.
                </Text>
              </View>

              {showFmtBox && (
                <View style={[styles.fmtBox, { marginTop: 10 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#4C1D95' }}>
                      🪄 OMR .FMT İçeriğini Yapıştırın veya Dosyadan Yükleyin (Koordinat ve Yön bilgisinden 1-tabanlı sütunları otomatik çıkarır):
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' }]}
                        onPress={() =>
                          setFmtRawInput(
                            '61=46=04=D=*= =\n' +
                              '33=61=02=21=K=D=ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ=X2=Alan 3=\n' +
                              '01=10=02=09=K=D=0123456789=X2=okulkod=\n' +
                              '01=10=11=15=K=D=0123456789=X2=okulkod=\n' +
                              '13=13=08=10=K=Y=A B=X2=kitap=\n' +
                              '20=29=02=15=K=D=0123456789=X2=TC=\n' +
                              '16=55=24=28=K=Y=ABCDE=X2=türk=\n' +
                              '16=61=30=34=K=Y=ABCDE=X2=sos=\n' +
                              '16=55=36=40=K=Y=ABCDE=X2=mat=\n' +
                              '16=61=42=46=K=Y=ABCDE=X2=fen='
                          )
                        }
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#5B21B6' }]}>📋 Örnek OMR .FMT Yükle</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#DDD6FE', borderColor: '#A78BFA' }]}
                        onPress={handlePickFmtFile}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#4C1D95' }]}>📂 .FMT Dosyası Seç</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <TextInput
                    style={[styles.textInput, { height: 115, textAlignVertical: 'top', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 12 }]}
                    multiline
                    value={fmtRawInput}
                    onChangeText={setFmtRawInput}
                    placeholder={'61=46=04=D=*= =\n33=61=02=21=K=D=ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ=X2=Alan 3=\n01=10=02=09=K=D=0123456789=X2=okulkod=\n13=13=08=10=K=Y=A B=X2=kitap=\n16=55=24=28=K=Y=ABCDE=X2=türk='}
                  />
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
                    <TouchableOpacity style={styles.primaryBtn} onPress={handleParseFmt}>
                      <Text style={styles.primaryBtnText}>🪄 .FMT Koordinatlarını Otomatik Çözümle</Text>
                    </TouchableOpacity>
                    <Text style={{ fontSize: 11, color: '#5B21B6', flex: 1 }}>
                      Format: SatırBaş=SatırBit=SütunBaş=SütunBit=K=D/Y=KarakterDizisi=X2=AlanAdı= (D: Dikey sütun sayısı kadar, Y: Yatay satır sayısı kadar karakter üretir).
                    </Text>
                  </View>

                  {parsedFmtFields.length > 0 && (
                    <View style={{ marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#DDD6FE' }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#4C1D95', marginBottom: 6 }}>
                        ✅ Çözümlenen .FMT Alanları (1-Tabanlı TXT Sütun Haritası):
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {parsedFmtFields.map((pf: any, idx: number) => (
                          <View
                            key={idx}
                            style={{
                              backgroundColor: '#F5F3FF',
                              borderWidth: 1,
                              borderColor: '#C4B5FD',
                              borderRadius: 6,
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#4C1D95' }}>
                              #{pf.sira}: {pf.etiket}{' '}
                              <Text style={{ fontWeight: '600', color: '#6D28D9' }}>
                                [Sütun {pf.baslangicSutun}–{pf.bitisSutun} · {pf.uzunluk} kar. · {pf.yon === 'D' ? 'Dikey' : pf.yon === 'Y' ? 'Yatay' : pf.yon}]
                              </Text>
                            </Text>
                            <Text style={{ fontSize: 10, color: '#64748B' }}>{pf.atananAlan}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* =============================================================== */}
              {/* CANLI DOĞRULAMA: ÖRNEK TXT (İLK 5 SATIR) & TIKLANABİLİR CETVEL */}
              {/* =============================================================== */}
              <View style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, padding: 10, marginTop: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <View>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                      🔍 Canlı Doğrulama İçin Örnek Optik TXT (İlk 5 Satır) & Sütun Bulucu
                    </Text>
                    <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                      Örnek TXT yükleyin; satırdaki herhangi bir karakterin önüne tıkladığınızda veya seçtiğinizde kaçıncı sütunda olduğunu (1'den başlayarak) anında görün.
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                    onPress={handlePickWizardSampleTxtFile}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                      📂 Örnek TXT Yükle (İlk 5 Satır)
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* İlk 5 Satır Seçici Sekmeler */}
                {wizardSampleLines.length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155', marginBottom: 4 }}>
                      📄 Dosyadan Okunan İlk {wizardSampleLines.length} Satır (İncelemek istediğiniz satıra tıklayın):
                    </Text>
                    {wizardSampleLines.map((ln, idx) => {
                      const isActive = wizardActiveLineIdx === idx;
                      return (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => {
                            setWizardActiveLineIdx(idx);
                            setEditingForm((p: any) => ({ ...p, sampleLine: ln }));
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: isActive ? '#DBEAFE' : '#FFFFFF',
                            borderWidth: 1,
                            borderColor: isActive ? '#3B82F6' : '#E2E8F0',
                            borderRadius: 6,
                            paddingHorizontal: 8,
                            paddingVertical: 5,
                            marginBottom: 4,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: isActive ? '#1D4ED8' : '#64748B', width: 58 }}>
                            {idx + 1}. Satır:
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              flex: 1,
                              fontSize: 11,
                              fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                              color: '#0F172A',
                            }}
                          >
                            {ln}
                          </Text>
                          <Text style={{ fontSize: 10, color: '#475569', marginLeft: 6 }}>({ln.length} krk)</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {/* Tıklanan Karakterin Sütun Numarası Gösterge Paneli */}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    backgroundColor: '#FEF3C7',
                    borderWidth: 1,
                    borderColor: '#F59E0B',
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    marginTop: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 12, fontWeight: '900', color: '#92400E' }}>
                      📍 Tıklanan Sütun (1-Tabanlı):{' '}
                      <Text style={{ fontSize: 14, color: '#B45309' }}>
                        {wizardCursorCol ? `${wizardCursorCol}. Sütun` : 'Henüz tıklanmadı'}
                      </Text>
                    </Text>
                    {wizardCursorCol && (editingForm.sampleLine || '')[wizardCursorCol - 1] !== undefined && (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#78350F' }}>
                        Karakter: "{(editingForm.sampleLine || '')[wizardCursorCol - 1]}"
                      </Text>
                    )}
                    {wizardSelLen > 1 && wizardCursorCol && (
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#1D4ED8' }}>
                        | Seçilen Aralık: {wizardCursorCol}–{wizardCursorCol + wizardSelLen - 1} (Uzunluk: {wizardSelLen})
                      </Text>
                    )}
                  </View>
                  <Text style={{ fontSize: 11, color: '#78350F' }}>
                    Toplam Satır Uzunluğu: {(editingForm.sampleLine || '').length} karakter
                  </Text>
                </View>

                {/* Metin Kutusu (İmleç Tıklaması / Seçim Yakalayıcı) */}
                <Text style={[styles.inputLabel, { marginTop: 8 }]}>
                  Aktif Örnek Satır (Metin içinde bir karakterin önüne tıklayın veya fareyle blok seçin):
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                      fontSize: 13,
                      backgroundColor: '#FFFFFF',
                    },
                  ]}
                  value={editingForm.sampleLine}
                  onChangeText={(t) => setEditingForm((p: any) => ({ ...p, sampleLine: t }))}
                  onSelectionChange={(e) => {
                    const start = e.nativeEvent.selection.start ?? 0;
                    const end = e.nativeEvent.selection.end ?? start;
                    const col1Based = start + 1;
                    const len = Math.max(1, end - start);
                    setWizardCursorCol(col1Based);
                    setWizardSelLen(len);
                  }}
                />

                {/* İnteraktif Tıklanabilir Karakter ve 1-Tabanlı Sütun Cetveli */}
                {(editingForm.sampleLine || '').length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 4 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>
                        📏 Tıklanabilir Sütun Cetveli (İlk tıklama = Başlangıç sütunu, İkinci tıklama = Bitiş sütunu ve uzunluk):
                      </Text>
                      {wizardRangeAnchorCol !== null && (
                        <TouchableOpacity onPress={() => setWizardRangeAnchorCol(null)}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
                            ✕ Aralık Seçimini Sıfırla
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ backgroundColor: '#0F172A', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 4 }}>
                      <View style={{ flexDirection: 'row' }}>
                        {Array.from(String(editingForm.sampleLine || '')).map((ch: string, cIdx: number) => {
                          const colNum = cIdx + 1; // 1-Based column
                          const isSelected =
                            wizardCursorCol !== null &&
                            colNum >= wizardCursorCol &&
                            colNum < wizardCursorCol + Math.max(1, wizardSelLen);
                          const isCursorStart = wizardCursorCol === colNum;
                          return (
                            <TouchableOpacity
                              key={cIdx}
                              onPress={() => {
                                if (wizardRangeAnchorCol === null) {
                                  setWizardRangeAnchorCol(colNum);
                                  setWizardCursorCol(colNum);
                                  setWizardSelLen(1);
                                } else {
                                  const sCol = Math.min(wizardRangeAnchorCol, colNum);
                                  const eCol = Math.max(wizardRangeAnchorCol, colNum);
                                  setWizardCursorCol(sCol);
                                  setWizardSelLen(eCol - sCol + 1);
                                  setWizardRangeAnchorCol(null);
                                }
                              }}
                              style={{
                                width: 22,
                                alignItems: 'center',
                                paddingVertical: 3,
                                borderRightWidth: 1,
                                borderRightColor: '#1E293B',
                                backgroundColor: isCursorStart
                                  ? '#F59E0B'
                                  : isSelected
                                  ? '#2563EB'
                                  : colNum % 10 === 0
                                  ? '#1E293B'
                                  : 'transparent',
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 9,
                                  fontWeight: colNum % 5 === 0 || isSelected ? '800' : '500',
                                  color: isCursorStart ? '#0F172A' : isSelected ? '#FFFFFF' : colNum % 5 === 0 ? '#38BDF8' : '#94A3B8',
                                }}
                              >
                                {colNum}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: '800',
                                  fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                                  color: isCursorStart ? '#0F172A' : '#F8FAFC',
                                  marginTop: 2,
                                }}
                              >
                                {ch === ' ' ? '␣' : ch}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>

                    {/* Seçili Sütunu / Aralığı Tek Tıkla Parametreye Aktarma Butonları */}
                    {wizardCursorCol !== null && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>
                          ⚡ Seçili ({wizardCursorCol}. Sütun{wizardSelLen > 1 ? `, ${wizardSelLen} krk` : ''}) değerini ata:
                        </Text>
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', paddingVertical: 4 }]}
                          onPress={() =>
                            setEditingForm((p: any) => ({
                              ...p,
                              numaraBaslangic: wizardCursorCol,
                              ...(wizardSelLen > 1 ? { numaraUzunluk: wizardSelLen } : {}),
                            }))
                          }
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontSize: 11 }]}>→ Öğrenci No</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', paddingVertical: 4 }]}
                          onPress={() =>
                            setEditingForm((p: any) => ({
                              ...p,
                              adSoyadBaslangic: wizardCursorCol,
                              ...(wizardSelLen > 1 ? { adSoyadUzunluk: wizardSelLen } : {}),
                            }))
                          }
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontSize: 11 }]}>
                            {editingForm.adSoyadAyriMi ? '→ Ad' : '→ Ad Soyad'}
                          </Text>
                        </TouchableOpacity>
                        {editingForm.adSoyadAyriMi && (
                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#F5F3FF', borderColor: '#C4B5FD', paddingVertical: 4 }]}
                            onPress={() =>
                              setEditingForm((p: any) => ({
                                ...p,
                                soyadBaslangic: wizardCursorCol,
                                ...(wizardSelLen > 1 ? { soyadUzunluk: wizardSelLen } : {}),
                              }))
                            }
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#6D28D9', fontSize: 11 }]}>→ Soyad</Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', paddingVertical: 4 }]}
                          onPress={() =>
                            setEditingForm((p: any) => ({
                              ...p,
                              sinifBaslangic: wizardCursorCol,
                              ...(wizardSelLen > 1 ? { sinifUzunluk: wizardSelLen } : {}),
                            }))
                          }
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontSize: 11 }]}>→ Sınıf/Şube</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', paddingVertical: 4 }]}
                          onPress={() =>
                            setEditingForm((p: any) => ({
                              ...p,
                              kitapcikTuruBaslangic: wizardCursorCol,
                              ...(wizardSelLen > 1 ? { kitapcikTuruUzunluk: wizardSelLen } : {}),
                            }))
                          }
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontSize: 11 }]}>→ Kitapçık</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* Ad & Soyad Yapı Seçimi (Aynı Alanda mı, Ayrı Alanlarda mı?) */}
              <View
                style={{
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                  borderRadius: 8,
                  padding: 10,
                  marginTop: 10,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                  👤 Ad & Soyad Alan Yapısı Seçimi:
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => setEditingForm((p: any) => ({ ...p, adSoyadAyriMi: false }))}
                    style={{
                      flex: 1,
                      minWidth: 160,
                      backgroundColor: !editingForm.adSoyadAyriMi ? '#EFF6FF' : '#FFFFFF',
                      borderWidth: !editingForm.adSoyadAyriMi ? 2 : 1,
                      borderColor: !editingForm.adSoyadAyriMi ? '#2563EB' : '#CBD5E1',
                      borderRadius: 6,
                      padding: 8,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: !editingForm.adSoyadAyriMi ? '#1D4ED8' : '#334155' }}>
                      {!editingForm.adSoyadAyriMi ? '☑️ ' : '⬜ '}
                      Ad ve Soyad Aynı Alanda
                    </Text>
                    <Text style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>
                      Tek bir blok içinde hem ad hem soyad yer alır (Örn: "ALİ YILMAZ").
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setEditingForm((p: any) => ({ ...p, adSoyadAyriMi: true }))}
                    style={{
                      flex: 1,
                      minWidth: 160,
                      backgroundColor: editingForm.adSoyadAyriMi ? '#F5F3FF' : '#FFFFFF',
                      borderWidth: editingForm.adSoyadAyriMi ? 2 : 1,
                      borderColor: editingForm.adSoyadAyriMi ? '#7C3AED' : '#CBD5E1',
                      borderRadius: 6,
                      padding: 8,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: editingForm.adSoyadAyriMi ? '#6D28D9' : '#334155' }}>
                      {editingForm.adSoyadAyriMi ? '☑️ ' : '⬜ '}
                      Ad ve Soyad Ayrı Alanlarda
                    </Text>
                    <Text style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>
                      Ad ayrı sütunda, Soyad ayrı sütunda kodlanır (Değerlendirirken otomatik birleştirilir).
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Koordinat Girişleri (1-Tabanlı) + Canlı Kesit Önizlemesi */}
              <View style={styles.coordGrid}>
                <View style={styles.coordItem}>
                  <Text style={styles.coordTitle}>
                    Öğrenci No (Önizleme: "{slicePreview(editingForm.numaraBaslangic, editingForm.numaraUzunluk)}")
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                    <TextInput
                      style={styles.compactNumInput}
                      keyboardType="numeric"
                      value={String(editingForm.numaraBaslangic)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, numaraBaslangic: parseInt(t || '1', 10) || 1 }))}
                      placeholder="1"
                    />
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                    <TextInput
                      style={[styles.compactNumInput, { width: 56 }]}
                      keyboardType="numeric"
                      value={String(editingForm.numaraUzunluk)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, numaraUzunluk: parseInt(t || '5', 10) || 5 }))}
                      placeholder="5"
                    />
                  </View>
                </View>

                {editingForm.adSoyadAyriMi ? (
                  <>
                    <View style={styles.coordItem}>
                      <Text style={styles.coordTitle}>
                        Öğrenci Adı (Önizleme: "{slicePreview(editingForm.adSoyadBaslangic, editingForm.adSoyadUzunluk)}")
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                        <TextInput
                          style={styles.compactNumInput}
                          keyboardType="numeric"
                          value={String(editingForm.adSoyadBaslangic)}
                          onChangeText={(t) => setEditingForm((p: any) => ({ ...p, adSoyadBaslangic: parseInt(t || '1', 10) || 1 }))}
                          placeholder="1"
                        />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                        <TextInput
                          style={[styles.compactNumInput, { width: 56 }]}
                          keyboardType="numeric"
                          value={String(editingForm.adSoyadUzunluk)}
                          onChangeText={(t) => setEditingForm((p: any) => ({ ...p, adSoyadUzunluk: parseInt(t || '12', 10) || 12 }))}
                          placeholder="12"
                        />
                      </View>
                    </View>

                    <View style={styles.coordItem}>
                      <Text style={styles.coordTitle}>
                        Öğrenci Soyadı (Önizleme: "{slicePreview(editingForm.soyadBaslangic ?? 21, editingForm.soyadUzunluk ?? 12)}")
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                        <TextInput
                          style={styles.compactNumInput}
                          keyboardType="numeric"
                          value={String(editingForm.soyadBaslangic ?? 21)}
                          onChangeText={(t) => setEditingForm((p: any) => ({ ...p, soyadBaslangic: parseInt(t || '1', 10) || 1 }))}
                          placeholder="1"
                        />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                        <TextInput
                          style={[styles.compactNumInput, { width: 56 }]}
                          keyboardType="numeric"
                          value={String(editingForm.soyadUzunluk ?? 12)}
                          onChangeText={(t) => setEditingForm((p: any) => ({ ...p, soyadUzunluk: parseInt(t || '12', 10) || 12 }))}
                          placeholder="12"
                        />
                      </View>
                      <Text style={{ fontSize: 10, color: '#4338CA', marginTop: 4, fontWeight: '700' }}>
                        🔗 Birleşik: "{slicePreview(editingForm.adSoyadBaslangic, editingForm.adSoyadUzunluk)} {slicePreview(editingForm.soyadBaslangic ?? 21, editingForm.soyadUzunluk ?? 12)}"
                      </Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.coordItem}>
                    <Text style={styles.coordTitle}>
                      Ad Soyad (Önizleme: "{slicePreview(editingForm.adSoyadBaslangic, editingForm.adSoyadUzunluk)}")
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                      <TextInput
                        style={styles.compactNumInput}
                        keyboardType="numeric"
                        value={String(editingForm.adSoyadBaslangic)}
                        onChangeText={(t) => setEditingForm((p: any) => ({ ...p, adSoyadBaslangic: parseInt(t || '1', 10) || 1 }))}
                        placeholder="1"
                      />
                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                      <TextInput
                        style={[styles.compactNumInput, { width: 56 }]}
                        keyboardType="numeric"
                        value={String(editingForm.adSoyadUzunluk)}
                        onChangeText={(t) => setEditingForm((p: any) => ({ ...p, adSoyadUzunluk: parseInt(t || '20', 10) || 20 }))}
                        placeholder="20"
                      />
                    </View>
                  </View>
                )}

                <View style={styles.coordItem}>
                  <Text style={styles.coordTitle}>
                    Sınıf/Şube (Önizleme: "{slicePreview(editingForm.sinifBaslangic, editingForm.sinifUzunluk)}")
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                    <TextInput
                      style={styles.compactNumInput}
                      keyboardType="numeric"
                      value={String(editingForm.sinifBaslangic)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, sinifBaslangic: parseInt(t || '1', 10) || 1 }))}
                      placeholder="1"
                    />
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                    <TextInput
                      style={[styles.compactNumInput, { width: 56 }]}
                      keyboardType="numeric"
                      value={String(editingForm.sinifUzunluk)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, sinifUzunluk: parseInt(t || '4', 10) || 4 }))}
                      placeholder="4"
                    />
                  </View>
                </View>

                <View style={styles.coordItem}>
                  <Text style={styles.coordTitle}>
                    Kitapçık (Önizleme: "{slicePreview(editingForm.kitapcikTuruBaslangic ?? 30, editingForm.kitapcikTuruUzunluk ?? 1)}")
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>Başl:</Text>
                    <TextInput
                      style={styles.compactNumInput}
                      keyboardType="numeric"
                      value={String(editingForm.kitapcikTuruBaslangic ?? 30)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, kitapcikTuruBaslangic: parseInt(t || '1', 10) || 1 }))}
                      placeholder="1"
                    />
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B', marginLeft: 2 }}>Uzn:</Text>
                    <TextInput
                      style={[styles.compactNumInput, { width: 56 }]}
                      keyboardType="numeric"
                      value={String(editingForm.kitapcikTuruUzunluk ?? 1)}
                      onChangeText={(t) => setEditingForm((p: any) => ({ ...p, kitapcikTuruUzunluk: parseInt(t || '1', 10) || 1 }))}
                      placeholder="1"
                    />
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                <Text style={styles.sectionHeading}>📚 Formdaki Ders Sütunları (1-Tabanlı Başlangıç Sütunu & Soru Sayısı)</Text>
                <TouchableOpacity
                  style={{ cursor: 'pointer' as any }}
                  onPress={() => {
                    const list = [...(editingForm.dersler || [])];
                    const last = list[list.length - 1];
                    const nextStart = last ? last.baslangicSutun + last.karakterSayisi : 31;
                    list.push({
                      dersAdi: `Ders ${list.length + 1}`,
                      baslangicSutun: nextStart,
                      karakterSayisi: 20,
                      siraNo: list.length + 1,
                    });
                    setEditingForm((p: any) => ({ ...p, dersler: list }));
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>+ Ders Sütunu Ekle</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 6, marginBottom: 4, marginTop: 4, alignItems: 'center' }}>
                <Text style={{ flex: 2, minWidth: 90, fontSize: 11, fontWeight: '700', color: '#64748B' }}>Ders Adı</Text>
                <Text style={{ flex: 1.2, minWidth: 65, fontSize: 11, fontWeight: '700', color: '#64748B' }}>Grup (Opsiyonel)</Text>
                <Text style={{ width: 68, fontSize: 11, fontWeight: '700', color: '#64748B', textAlign: 'center' }}>Başl. Sütun</Text>
                <Text style={{ width: 58, fontSize: 11, fontWeight: '700', color: '#64748B', textAlign: 'center' }}>Soru Say.</Text>
                <View style={{ width: 85 }} />
              </View>

              {(editingForm.dersler || []).map((d: any, idx: number) => (
                <View key={idx} style={{ marginBottom: 6, backgroundColor: '#F8FAFC', padding: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <TextInput
                      style={[styles.textInput, { flex: 2, minWidth: 90, paddingVertical: 5, fontSize: 12 }]}
                      value={d.dersAdi}
                      placeholder="Ders Adı"
                      onChangeText={(t) => {
                        const arr = [...editingForm.dersler];
                        arr[idx] = { ...arr[idx], dersAdi: t };
                        setEditingForm((p: any) => ({ ...p, dersler: arr }));
                      }}
                    />
                    <TextInput
                      style={[styles.textInput, { flex: 1.2, minWidth: 65, paddingVertical: 5, fontSize: 12 }]}
                      value={d.dersGrubu || ''}
                      placeholder="Grup"
                      onChangeText={(t) => {
                        const arr = [...editingForm.dersler];
                        arr[idx] = { ...arr[idx], dersGrubu: t };
                        setEditingForm((p: any) => ({ ...p, dersler: arr }));
                      }}
                    />
                    <TextInput
                      style={styles.compactNumInput}
                      keyboardType="numeric"
                      value={String(d.baslangicSutun)}
                      placeholder="1.."
                      onChangeText={(t) => {
                        const arr = [...editingForm.dersler];
                        arr[idx] = { ...arr[idx], baslangicSutun: parseInt(t || '1', 10) || 1 };
                        setEditingForm((p: any) => ({ ...p, dersler: arr }));
                      }}
                    />
                    <TextInput
                      style={[styles.compactNumInput, { width: 58 }]}
                      keyboardType="numeric"
                      value={String(d.karakterSayisi)}
                      placeholder="Soru"
                      onChangeText={(t) => {
                        const arr = [...editingForm.dersler];
                        arr[idx] = { ...arr[idx], karakterSayisi: parseInt(t || '10', 10) || 10 };
                        setEditingForm((p: any) => ({ ...p, dersler: arr }));
                      }}
                    />
                    {wizardCursorCol !== null && (
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#DBEAFE', borderColor: '#93C5FD', paddingVertical: 4, paddingHorizontal: 6, cursor: 'pointer' as any }]}
                        onPress={() => {
                          const arr = [...editingForm.dersler];
                          arr[idx] = {
                            ...arr[idx],
                            baslangicSutun: wizardCursorCol,
                            ...(wizardSelLen > 1 ? { karakterSayisi: wizardSelLen } : {}),
                          };
                          setEditingForm((p: any) => ({ ...p, dersler: arr }));
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#1D4ED8' }}>📍 Sütun Al</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={{ cursor: 'pointer' as any }}
                      onPress={() => {
                        const arr = editingForm.dersler.filter((_: any, i: number) => i !== idx);
                        setEditingForm((p: any) => ({ ...p, dersler: arr }));
                      }}
                    >
                      <Text style={{ color: '#DC2626', fontWeight: '700', paddingHorizontal: 6, fontSize: 14 }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 10, color: '#475569', marginTop: 3 }}>
                    Sütun {d.baslangicSutun}–{d.baslangicSutun + d.karakterSayisi - 1} ({d.karakterSayisi} krk) Önizleme: "{slicePreview(d.baslangicSutun, d.karakterSayisi)}"
                  </Text>
                </View>
              ))}
            </ScrollView>

            {/* SABİT FOOTER BUTON ÇUBUĞU - HER ZAMAN EKRANDA VE TIKLANABİLİR */}
            <View style={[styles.modalBtnRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12, marginTop: 6 }]}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { cursor: 'pointer' as any }]}
                onPress={() => setFormModalVisible(false)}
                {...({ onClick: () => setFormModalVisible(false) } as any)}
              >
                <Text style={styles.modalCancelBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { cursor: 'pointer' as any, minWidth: 220 }]}
                onPress={handleSaveForm}
                disabled={actionLoading}
                accessibilityRole="button"
                {...({ onClick: handleSaveForm } as any)}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>💾 Form Şablonunu Kaydet</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL 2: OPTİK SINAV & CEVAP ANAHTARI TANIMLAMA                        */}
      {/* ===================================================================== */}
      <Modal visible={examModalVisible} transparent animationType="fade" onRequestClose={() => setExamModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { maxHeight: '94%' }]}>
            <View style={styles.modalTopBar}>
              <Text style={styles.modalLargeTitle}>📝 Optik Sınav Türü, Format & Cevap Anahtarı Tanımlama</Text>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setExamModalVisible(false)}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 10 }}>
              {/* SINAV TÜRÜ SEÇİMİ (SERBEST, LGS, TYT, AYT) */}
              <View style={{ backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, marginBottom: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A', marginBottom: 6 }}>
                  🎯 Sınav Türü ve Puan Hesaplama Sistemi Seçin:
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {(
                    [
                      { key: 'SERBEST', label: '📊 Serbest Sınav (Sadece Net)', desc: 'Puan hesaplanmaz, sadece Doğru / Yanlış / Net hesabı ve net sıralaması yapılır.' },
                      { key: 'LGS', label: '🎓 LGS (8. Sınıf - 90 Soru)', desc: '3 Yanlış 1 Doğruyu götürür. Katsayılar: Türkçe/Mat/Fen (4), İnkılap/Din/İng (1). 100–500 Puan.' },
                      { key: 'TYT', label: '🏛️ YKS - TYT (120 Soru)', desc: '4 Yanlış 1 Doğruyu götürür. Türkçe (3.3), Sosyal (3.4), Temel Mat (3.3), Fen (3.4) + 100 Taban Puan.' },
                      { key: 'AYT', label: '🚀 YKS - AYT (Alan Sınavı)', desc: '4 Yanlış 1 Doğruyu götürür. SAY / EA / SÖZ alan katsayıları + 100 Taban Puan (500 tam puan).' },
                    ] as const
                  ).map((st) => {
                    const isSelected = (editingExam.sinavTuru || 'SERBEST').toUpperCase() === st.key;
                    return (
                      <TouchableOpacity
                        key={st.key}
                        onPress={() => applyExamTypePreset(st.key)}
                        style={{
                          flex: 1,
                          minWidth: 180,
                          backgroundColor: isSelected ? '#EFF6FF' : '#FFFFFF',
                          borderWidth: isSelected ? 2 : 1,
                          borderColor: isSelected ? '#2563EB' : '#CBD5E1',
                          borderRadius: 8,
                          padding: 8,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: isSelected ? '#1D4ED8' : '#0F172A' }}>
                          {isSelected ? '☑️ ' : '⬜ '}
                          {st.label}
                        </Text>
                        <Text style={{ fontSize: 10, color: '#475569', marginTop: 3 }}>{st.desc}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {(editingExam.sinavTuru || 'SERBEST').toUpperCase() === 'AYT' && (
                  <View style={{ marginTop: 10 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#4338CA' }}>⚡ AYT Hazır Ders Şablonu Yükle:</Text>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EEF2FF', borderColor: '#A5B4FC' }]}
                        onPress={() => applyExamTypePreset('AYT')}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#3730A3' }]}>Tüm AYT (160 Soru)</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EEF2FF', borderColor: '#A5B4FC' }]}
                        onPress={() => applyExamTypePreset('AYT_SAY')}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#3730A3' }]}>AYT Sayısal (80 Soru)</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EEF2FF', borderColor: '#A5B4FC' }]}
                        onPress={() => applyExamTypePreset('AYT_EA')}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#3730A3' }]}>AYT Eşit Ağırlık (80 Soru)</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EEF2FF', borderColor: '#A5B4FC' }]}
                        onPress={() => applyExamTypePreset('AYT_SOZ')}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#3730A3' }]}>AYT Sözel (80 Soru)</Text>
                      </TouchableOpacity>
                    </View>

                    {/* BAĞLI TYT SINAVI SEÇİMİ VE GİRİLMEYEN TYT VARSAYILAN TABAN PUANI */}
                    <View
                      style={{
                        marginTop: 10,
                        backgroundColor: '#EEF2FF',
                        borderWidth: 1,
                        borderColor: '#C7D2FE',
                        borderRadius: 8,
                        padding: 10,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#312E81', marginBottom: 4 }}>
                        🔗 AYT Puan Hesabı İçin Bağlı TYT Sınavı (%40 TYT + %60 AYT):
                      </Text>
                      <Text style={{ fontSize: 11, color: '#4338CA', marginBottom: 8 }}>
                        YKS (AYT) puanı hesaplanırken öğrencinin seçtiğiniz TYT sınavından aldığı puanın %40'ı ile AYT puanının %60'ı birleştirilir. Öğrenci bağlı TYT sınavına girmemişse aşağıdaki varsayılan TYT taban puanı (100 veya 150 gibi) kullanılır.
                      </Text>

                      {(() => {
                        const tytExamsOnly = exams.filter(
                          (ex: any) => ex.id !== editingExam.id && (ex.sinavTuru || '').toUpperCase() === 'TYT'
                        );
                        const selectedTytExam = tytExamsOnly.find((ex: any) => ex.id === editingExam.bagliTytSinavId);

                        return (
                          <View style={{ marginBottom: 10 }}>
                            <TouchableOpacity
                              onPress={() => setTytLinkDropdownOpen((prev) => !prev)}
                              style={{
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                backgroundColor: '#FFFFFF',
                                borderWidth: 1.5,
                                borderColor: selectedTytExam ? '#2563EB' : '#CBD5E1',
                                borderRadius: 8,
                                paddingHorizontal: 12,
                                paddingVertical: 9,
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: '700', color: selectedTytExam ? '#1D4ED8' : '#334155', flex: 1 }} numberOfLines={1}>
                                {selectedTytExam
                                  ? `🏛️ [TYT] ${selectedTytExam.sinavAdi} (${selectedTytExam.participantCount || 0} Öğr.)`
                                  : 'Bağlı TYT Yok (Varsayılan Taban Puanı Kullan)'}
                              </Text>
                              <Text style={{ fontSize: 11, fontWeight: '800', color: '#4338CA', marginLeft: 8 }}>
                                {tytLinkDropdownOpen ? '▲ Kapat' : `▼ TYT Seç (${tytExamsOnly.length})`}
                              </Text>
                            </TouchableOpacity>

                            {tytLinkDropdownOpen && (
                              <View
                                style={{
                                  marginTop: 4,
                                  backgroundColor: '#FFFFFF',
                                  borderWidth: 1,
                                  borderColor: '#C7D2FE',
                                  borderRadius: 8,
                                  maxHeight: 180,
                                  overflow: 'hidden',
                                }}
                              >
                                <ScrollView nestedScrollEnabled={true}>
                                  <TouchableOpacity
                                    onPress={() => {
                                      setEditingExam((p: any) => ({ ...p, bagliTytSinavId: null }));
                                      setTytLinkDropdownOpen(false);
                                    }}
                                    style={{
                                      paddingHorizontal: 12,
                                      paddingVertical: 9,
                                      borderBottomWidth: 1,
                                      borderBottomColor: '#E2E8F0',
                                      backgroundColor: !editingExam.bagliTytSinavId ? '#EEF2FF' : '#FFFFFF',
                                    }}
                                  >
                                    <Text style={{ fontSize: 11.5, fontWeight: !editingExam.bagliTytSinavId ? '800' : '600', color: !editingExam.bagliTytSinavId ? '#4338CA' : '#334155' }}>
                                      {!editingExam.bagliTytSinavId ? '☑️ ' : '⬜ '}
                                      Bağlı TYT Yok (Varsayılan Taban Puanı Kullan)
                                    </Text>
                                  </TouchableOpacity>

                                  {tytExamsOnly.length === 0 ? (
                                    <Text style={{ padding: 10, fontSize: 11, color: '#64748B', fontStyle: 'italic' }}>
                                      Henüz TYT türünde tanımlı bir sınav bulunmuyor.
                                    </Text>
                                  ) : (
                                    tytExamsOnly.map((ex: any) => {
                                      const isLinked = editingExam.bagliTytSinavId === ex.id;
                                      return (
                                        <TouchableOpacity
                                          key={ex.id}
                                          onPress={() => {
                                            setEditingExam((p: any) => ({ ...p, bagliTytSinavId: ex.id }));
                                            setTytLinkDropdownOpen(false);
                                          }}
                                          style={{
                                            paddingHorizontal: 12,
                                            paddingVertical: 9,
                                            borderBottomWidth: 1,
                                            borderBottomColor: '#E2E8F0',
                                            backgroundColor: isLinked ? '#EFF6FF' : '#FFFFFF',
                                          }}
                                        >
                                          <Text style={{ fontSize: 11.5, fontWeight: isLinked ? '800' : '600', color: isLinked ? '#1D4ED8' : '#1E293B' }}>
                                            {isLinked ? '☑️ ' : '⬜ '}
                                            🏛️ [TYT] {ex.sinavAdi} · {ex.uygulamaTarihi ? new Date(ex.uygulamaTarihi).toLocaleDateString('tr-TR') : ''} ({ex.participantCount || 0} Öğr.)
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })
                                  )}
                                </ScrollView>
                              </View>
                            )}
                          </View>
                        );
                      })()}

                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#312E81' }}>
                          🛡️ Öğrenci TYT'ye Girmemişse Kullanılacak Varsayılan TYT Taban Puanı:
                        </Text>
                        <TextInput
                          style={[styles.textInput, { width: 80, backgroundColor: '#FFFFFF', paddingVertical: 4 }]}
                          keyboardType="numeric"
                          value={String(editingExam.varsayilanTytPuani ?? 150)}
                          onChangeText={(t) =>
                            setEditingExam((p: any) => ({
                              ...p,
                              varsayilanTytPuani: parseFloat(t.replace(',', '.') || '0') || 0,
                            }))
                          }
                        />
                        {[100, 150, 180].map((val) => {
                          const isValSelected = Number(editingExam.varsayilanTytPuani ?? 150) === val;
                          return (
                            <TouchableOpacity
                              key={val}
                              onPress={() => setEditingExam((p: any) => ({ ...p, varsayilanTytPuani: val }))}
                              style={[
                                styles.smallActionBtn,
                                {
                                  backgroundColor: isValSelected ? '#312E81' : '#FFFFFF',
                                  borderColor: isValSelected ? '#312E81' : '#A5B4FC',
                                  paddingVertical: 4,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.smallActionBtnText,
                                  { color: isValSelected ? '#FFFFFF' : '#312E81', fontSize: 11 },
                                ]}
                              >
                                {val} Puan
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                )}
              </View>

              <Text style={styles.inputLabel}>Sınav Adı:</Text>
              <TextInput
                style={styles.textInput}
                value={editingExam.sinavAdi}
                onChangeText={(t) => setEditingExam((p: any) => ({ ...p, sinavAdi: t }))}
                placeholder="Örn: 1. Dönem Genel Deneme Sınavı"
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Uygulama Tarihi (YYYY-AA-GG):</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editingExam.uygulamaTarihi}
                    onChangeText={(t) => setEditingExam((p: any) => ({ ...p, uygulamaTarihi: t }))}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Kaç Yanlış 1 Doğruyu Götürür? (LGS: 3, TYT/AYT: 4, Götürmez: 0):</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="numeric"
                    value={String(editingExam.yanlisDogruyuGotururSayisi)}
                    onChangeText={(t) => setEditingExam((p: any) => ({ ...p, yanlisDogruyuGotururSayisi: parseFloat(t || '0') || 0 }))}
                  />
                </View>
              </View>

              {/* Kitapçık Sayısı / Türleri Seçimi */}
              <View style={{ marginTop: 10, marginBottom: 8, padding: 10, backgroundColor: '#F8FAFC', borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1' }}>
                <Text style={[styles.inputLabel, { marginBottom: 6 }]}>
                  📚 Sınavda Kullanılacak Kitapçık Türleri:
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {[
                    { label: 'Tek Kitapçık (Yalnızca A)', val: 'A' },
                    { label: '2 Kitapçık (A, B)', val: 'A,B' },
                    { label: '4 Kitapçık (A, B, C, D)', val: 'A,B,C,D' },
                  ].map((item) => {
                    const isSelected = (editingExam.kitapcikTurleri || 'A,B') === item.val;
                    return (
                      <TouchableOpacity
                        key={item.val}
                        style={[
                          styles.sortPill,
                          isSelected && styles.sortPillActive,
                          { paddingHorizontal: 12, paddingVertical: 6 }
                        ]}
                        onPress={() => {
                          setEditingExam((p: any) => ({ ...p, kitapcikTurleri: item.val }));
                        }}
                      >
                        <Text style={[styles.sortPillText, isSelected && { color: '#FFFFFF' }]}>
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Eşleştirilecek Optik Form Şablonu Seçimi */}
              <View style={{ marginTop: 10, marginBottom: 8, padding: 10, backgroundColor: '#EFF6FF', borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' }}>
                <Text style={[styles.inputLabel, { color: '#1E40AF', marginBottom: 4 }]}>
                  📋 Sınav İçin Varsayılan Optik Form Şablonu (Koordinat Haritası):
                </Text>
                <Text style={{ fontSize: 11, color: '#3B82F6', marginBottom: 8 }}>
                  Optik TXT dosyası okutulurken öğrenci no, ad soyad, şube ve ders cevaplarının hangi sütun koordinatlarından okunacağını belirler.
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {forms.map((f: any) => {
                    const isSelected = (editingExam.optikFormId || forms[0]?.id) === f.id;
                    return (
                      <TouchableOpacity
                        key={f.id}
                        style={[
                          styles.sortPill,
                          isSelected && { backgroundColor: '#2563EB', borderColor: '#1D4ED8' },
                          {
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            backgroundColor: isSelected ? '#2563EB' : '#FFFFFF',
                            borderWidth: 1,
                            borderColor: isSelected ? '#1D4ED8' : '#CBD5E1',
                          },
                        ]}
                        onPress={() => {
                          setEditingExam((p: any) => ({ ...p, optikFormId: f.id }));
                        }}
                      >
                        <Text
                          style={[
                            styles.sortPillText,
                            { color: isSelected ? '#FFFFFF' : '#1E293B', fontWeight: isSelected ? '800' : '600' },
                          ]}
                        >
                          {isSelected ? '☑️ ' : '⬜ '}
                          {f.formAdi} ({f.dersler?.length || 0} Ders)
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 8 }}>
                <Text style={styles.sectionHeading}>
                  🔑 Dersler, Katsayılar ve Kitapçık Cevap Anahtarları ({(editingExam.dersler || []).length} Ders ·{' '}
                  {(editingExam.dersler || []).reduce((acc: number, d: any) => acc + (Number(d.soruSayisi) || 0), 0)} Soru)
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' }]}
                    onPress={() => downloadAnswerKeyExcelTemplate(editingExam)}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#047857' }]}>
                      📥 Excel Şablonu İndir
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                    onPress={handleUploadAnswerKeyExcel}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                      📤 Excel'den Anahtar Yükle
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.smallActionBtn, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}
                    onPress={() => {
                      const list = [...(editingExam.dersler || [])];
                      list.push({
                        dersAdi: `Ders ${list.length + 1}`,
                        soruSayisi: 20,
                        katsayi: 1.0,
                        siraNo: list.length + 1,
                        cevapAnahtariA: 'ABCDABCDABCDABCDABCD',
                        cevapAnahtariB: 'BCDABCDABCDABCDABCDA',
                      });
                      setEditingExam((p: any) => ({ ...p, dersler: list }));
                    }}
                  >
                    <Text style={[styles.smallActionBtnText, { color: '#2563EB' }]}>+ Yeni Ders Ekle</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {pendingExcelKazanimlar.length > 0 && (
                <View style={{ backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#86EFAC', borderRadius: 8, padding: 8, marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D' }}>
                    ✅ Excel şablonundan {pendingExcelKazanimlar.length} sorunun konu/kazanım bilgisi de okundu. Sınavı kaydettiğinizde otomatik olarak kaydedilecektir.
                  </Text>
                </View>
              )}

              {/* ⚡ HIZLI VE TOPLU CEVAP ANAHTARI YAPIŞTIRIP DAĞITMA KUTULARI */}
              {(() => {
                const activeTurler = (editingExam.kitapcikTurleri || 'A,B')
                  .split(',')
                  .map((s: string) => s.trim().toUpperCase())
                  .filter(Boolean);
                if (activeTurler.length === 0) activeTurler.push('A');

                const totalExamQuestions = (editingExam.dersler || []).reduce(
                  (sum: number, d: any) => sum + (Number(d.soruSayisi) || 0),
                  0
                );

                const handleDistributeBulkKey = (bType: string) => {
                  const rawInput = bulkAnswerKeyInputs[bType] || '';
                  // Boşlukları, satır sonlarını ve tab karakterlerini temizle
                  const cleaned = rawInput.replace(/\s+/g, '').toUpperCase();
                  if (!cleaned) {
                    showAlert('Uyarı', `Lütfen ${bType} kitapçığı için yapıştırılacak cevap anahtarı metnini giriniz.`);
                    return;
                  }

                  let currentOffset = 0;
                  const newDersler = (editingExam.dersler || []).map((d: any) => {
                    const qCount = Number(d.soruSayisi) || 0;
                    const chunk = cleaned.slice(currentOffset, currentOffset + qCount);
                    currentOffset += qCount;
                    return {
                      ...d,
                      [`cevapAnahtari${bType}`]: chunk,
                    };
                  });

                  setEditingExam((p: any) => ({ ...p, dersler: newDersler }));

                  if (cleaned.length < totalExamQuestions) {
                    showAlert(
                      'Kısmi Dağıtıldı ⚠️',
                      `Yapıştırılan metin ${cleaned.length} karakter. Sınav toplam ${totalExamQuestions} soru olduğu için son ders(ler)e eksik karakter aktarıldı.`
                    );
                  } else if (cleaned.length > totalExamQuestions) {
                    showAlert(
                      'Dağıtıldı ✅',
                      `${totalExamQuestions} soru derslere tam dağıtıldı. Metindeki fazla kalan ${cleaned.length - totalExamQuestions} karakter göz ardı edildi.`
                    );
                  } else {
                    showAlert(
                      'Başarılı ✅',
                      `${bType} kitapçığı için ${cleaned.length} soruluk cevap anahtarı soru sayılarına göre derslere başarıyla dağıtıldı!`
                    );
                  }
                };

                return (
                  <View
                    style={{
                      backgroundColor: '#F8FAFC',
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: '#CBD5E1',
                      padding: 12,
                      marginBottom: 12,
                      marginTop: 4,
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                          ⚡ Toplu Cevap Anahtarı Yapıştır & Dağıt
                        </Text>
                        <View style={{ backgroundColor: '#EEF2FF', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#C7D2FE' }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#4338CA' }}>
                            Toplam: {totalExamQuestions} Soru
                          </Text>
                        </View>
                      </View>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>
                        Tüm sınav anahtarını tek seferde yapıştırın; otomatik boşlukları temizler ve derslerin soru sayılarına göre böler.
                      </Text>
                    </View>

                    <View style={{ gap: 8 }}>
                      {activeTurler.map((bType: string) => {
                        const currentInput = bulkAnswerKeyInputs[bType] || '';
                        const cleanLen = currentInput.replace(/\s+/g, '').length;
                        return (
                          <View
                            key={`bulk_${bType}`}
                            style={{
                              backgroundColor: '#FFFFFF',
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: '#E2E8F0',
                              padding: 8,
                              gap: 6,
                            }}
                          >
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155' }}>
                                📖 {bType} Kitapçığı Tüm Sınav Anahtarı
                              </Text>
                              <Text style={{ fontSize: 10, fontWeight: '700', color: cleanLen === totalExamQuestions && totalExamQuestions > 0 ? '#16A34A' : '#64748B' }}>
                                Karakter: {cleanLen} / {totalExamQuestions}
                              </Text>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                              <TextInput
                                style={[
                                  styles.textInput,
                                  {
                                    flex: 1,
                                    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                                    fontSize: 12,
                                    backgroundColor: '#F8FAFC',
                                    height: 38,
                                    paddingVertical: 6,
                                  },
                                ]}
                                value={currentInput}
                                autoCapitalize="characters"
                                placeholder={`Örn: ABCDABCD... (${totalExamQuestions} soru yapıştırın, boşluklar temizlenir)`}
                                onChangeText={(t) => {
                                  setBulkAnswerKeyInputs((prev) => ({
                                    ...prev,
                                    [bType]: t,
                                  }));
                                }}
                              />
                              <TouchableOpacity
                                style={{
                                  backgroundColor: '#4F46E5',
                                  paddingHorizontal: 14,
                                  paddingVertical: 9,
                                  borderRadius: 8,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                                onPress={() => handleDistributeBulkKey(bType)}
                              >
                                <Ionicons name="git-merge-outline" size={14} color="#FFFFFF" />
                                <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFFFFF' }}>
                                  Dağıt
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })()}

              {(editingExam.dersler || []).map((d: any, idx: number) => (
                <View
                  key={d.id || `exam-lesson-${idx}`}
                  // @ts-ignore
                  draggable={true}
                  // @ts-ignore
                  onDragStart={(e: any) => {
                    if (e?.dataTransfer) {
                      e.dataTransfer.setData('text/plain', String(idx));
                      e.dataTransfer.effectAllowed = 'move';
                    }
                    setDraggedLessonIdx(idx);
                  }}
                  // @ts-ignore
                  onDragOver={(e: any) => {
                    if (e?.preventDefault) e.preventDefault();
                  }}
                  // @ts-ignore
                  onDrop={(e: any) => {
                    if (e?.preventDefault) e.preventDefault();
                    const fromIdx =
                      draggedLessonIdx !== null
                        ? draggedLessonIdx
                        : parseInt(e?.dataTransfer?.getData('text/plain'), 10);
                    if (!isNaN(fromIdx) && fromIdx !== idx) {
                      moveExamLesson(fromIdx, idx);
                    }
                    setDraggedLessonIdx(null);
                  }}
                  style={[
                    styles.lessonKeyCard,
                    draggedLessonIdx === idx && { opacity: 0.5, borderColor: '#6366F1', borderWidth: 2 },
                  ]}
                >
                  {/* Kart Üst Sıralama & Yönetim Başlığı */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {/* Sürükle ve Sıra Rozeti */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: '#EEF2FF',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: '#C7D2FE',
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#4338CA', marginRight: 4 }}>
                          ⋮⋮ Ders Sırası:
                        </Text>
                        <TextInput
                          style={{
                            minWidth: 32,
                            paddingVertical: 1,
                            paddingHorizontal: 4,
                            fontSize: 12,
                            fontWeight: '800',
                            color: '#1E1B4B',
                            backgroundColor: '#FFFFFF',
                            borderWidth: 1,
                            borderColor: '#A5B4FC',
                            borderRadius: 4,
                            textAlign: 'center',
                          }}
                          keyboardType="numeric"
                          defaultValue={String(idx + 1)}
                          key={`sira-${idx}-${editingExam.dersler?.length}`}
                          onBlur={(e) => {
                            const val = parseInt((e.nativeEvent as any).text, 10);
                            if (!isNaN(val) && val >= 1 && val <= (editingExam.dersler || []).length) {
                              moveExamLesson(idx, val - 1);
                            }
                          }}
                          onSubmitEditing={(e) => {
                            const val = parseInt(e.nativeEvent.text, 10);
                            if (!isNaN(val) && val >= 1 && val <= (editingExam.dersler || []).length) {
                              moveExamLesson(idx, val - 1);
                            }
                          }}
                        />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#6366F1', marginLeft: 3 }}>
                          / {(editingExam.dersler || []).length}
                        </Text>
                      </View>

                      {/* Yukarı / Aşağı Taşıma Okları */}
                      <View style={{ flexDirection: 'row', gap: 4 }}>
                        <TouchableOpacity
                          disabled={idx === 0}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            backgroundColor: idx === 0 ? '#F8FAFC' : '#E0E7FF',
                            borderRadius: 5,
                            borderWidth: 1,
                            borderColor: idx === 0 ? '#E2E8F0' : '#C7D2FE',
                            opacity: idx === 0 ? 0.35 : 1,
                          }}
                          onPress={() => moveExamLesson(idx, idx - 1)}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#3730A3' }}>▲ Yukarı</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={idx === (editingExam.dersler || []).length - 1}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            backgroundColor: idx === (editingExam.dersler || []).length - 1 ? '#F8FAFC' : '#E0E7FF',
                            borderRadius: 5,
                            borderWidth: 1,
                            borderColor: idx === (editingExam.dersler || []).length - 1 ? '#E2E8F0' : '#C7D2FE',
                            opacity: idx === (editingExam.dersler || []).length - 1 ? 0.35 : 1,
                          }}
                          onPress={() => moveExamLesson(idx, idx + 1)}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#3730A3' }}>▼ Aşağı</Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        backgroundColor: '#FEF2F2',
                        borderRadius: 5,
                        borderWidth: 1,
                        borderColor: '#FECACA',
                      }}
                      onPress={() => {
                        const arr = editingExam.dersler
                          .filter((_: any, i: number) => i !== idx)
                          .map((item: any, i: number) => ({ ...item, siraNo: i + 1 }));
                        setEditingExam((p: any) => ({ ...p, dersler: arr }));
                      }}
                    >
                      <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 11 }}>🗑️ Dersi Sil</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <View style={{ flex: 2 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', marginBottom: 2 }}>Ders Adı</Text>
                      <TextInput
                        style={styles.textInput}
                        value={d.dersAdi}
                        placeholder="Ders Adı (Örn: Fizik)"
                        onChangeText={(t) => {
                          const arr = [...editingExam.dersler];
                          arr[idx] = { ...arr[idx], dersAdi: t };
                          setEditingExam((p: any) => ({ ...p, dersler: arr }));
                        }}
                      />
                    </View>
                    <View style={{ flex: 1.5 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', marginBottom: 2 }}>Ders Grubu (Opsiyonel)</Text>
                      <TextInput
                        style={styles.textInput}
                        value={d.dersGrubu || ''}
                        placeholder="Örn: Fen Bilimleri"
                        onChangeText={(t) => {
                          const arr = [...editingExam.dersler];
                          arr[idx] = { ...arr[idx], dersGrubu: t };
                          setEditingExam((p: any) => ({ ...p, dersler: arr }));
                        }}
                      />
                    </View>
                    <View style={{ width: 75 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', marginBottom: 2 }}>Soru Sayısı</Text>
                      <TextInput
                        style={styles.textInput}
                        keyboardType="numeric"
                        value={String(d.soruSayisi)}
                        placeholder="Soru"
                        onChangeText={(t) => {
                          const arr = [...editingExam.dersler];
                          arr[idx] = { ...arr[idx], soruSayisi: parseInt(t || '20', 10) || 20 };
                          setEditingExam((p: any) => ({ ...p, dersler: arr }));
                        }}
                      />
                    </View>
                    {(editingExam.sinavTuru || 'SERBEST').toUpperCase() !== 'SERBEST' && (
                      <View style={{ width: 75 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', marginBottom: 2 }}>Katsayı</Text>
                        <TextInput
                          style={styles.textInput}
                          keyboardType="numeric"
                          value={String(d.katsayi ?? 1)}
                          placeholder="Katsayı"
                          onChangeText={(t) => {
                            const arr = [...editingExam.dersler];
                            arr[idx] = { ...arr[idx], katsayi: parseFloat(t.replace(',', '.') || '1') || 1 };
                            setEditingExam((p: any) => ({ ...p, dersler: arr }));
                          }}
                        />
                      </View>
                    )}
                  </View>

                  {/* Aktif Kitapçık Türlerine Göre Cevap Anahtarı Girişleri */}
                  {(() => {
                    const activeTurler = (editingExam.kitapcikTurleri || 'A,B')
                      .split(',')
                      .map((s: string) => s.trim().toUpperCase())
                      .filter(Boolean);
                    if (activeTurler.length === 0) activeTurler.push('A');

                    return activeTurler.map((bType: string) => {
                      const propName = `cevapAnahtari${bType}`;
                      const currentVal = d[propName] || '';
                      const isMatch = currentVal.length === d.soruSayisi;

                      return (
                        <View key={bType} style={{ marginBottom: 6 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: isMatch ? '#047857' : '#DC2626' }}>
                              {bType} Kitapçığı Cevap Anahtarı ({currentVal.length}/{d.soruSayisi} Karakter): {isMatch ? '✅' : '⚠️ Eksik veya Fazla!'}
                            </Text>
                            {bType === 'A' && (
                              <Text style={{ fontSize: 10, color: '#64748B' }}>
                                (İptal: X, Herkese Doğru: H)
                              </Text>
                            )}
                          </View>
                          <TextInput
                            style={[
                              styles.textInput,
                              {
                                fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                                borderColor: isMatch ? '#CBD5E1' : '#FCA5A5',
                                backgroundColor: isMatch ? '#FFFFFF' : '#FEF2F2',
                              },
                            ]}
                            value={currentVal}
                            autoCapitalize="characters"
                            placeholder={`${d.soruSayisi} karakterlik ${bType} anahtarı giriniz...`}
                            onChangeText={(t) => {
                              const arr = [...editingExam.dersler];
                              arr[idx] = { ...arr[idx], [propName]: t.toUpperCase() };
                              setEditingExam((p: any) => ({ ...p, dersler: arr }));
                            }}
                          />
                        </View>
                      );
                    });
                  })()}
                </View>
              ))}

            </ScrollView>

            {/* SABİT FOOTER BUTON ÇUBUĞU */}
            <View style={[styles.modalBtnRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12, marginTop: 6 }]}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, { cursor: 'pointer' as any }]}
                onPress={() => setExamModalVisible(false)}
              >
                <Text style={styles.modalCancelBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { cursor: 'pointer' as any, minWidth: 220 }]}
                onPress={handleSaveExam}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>💾 Sınavı ve Anahtarları Kaydet</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL 3: KONU VE KAZANIM TANIMLAMA MODALI                             */}
      {/* ===================================================================== */}
      <Modal visible={kazanimModalVisible} transparent animationType="fade" onRequestClose={() => setKazanimModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { maxHeight: '92%' }]}>
            <View style={styles.modalTopBar}>
              <Text style={styles.modalLargeTitle}>📑 Soru Bazlı Konu ve Kazanım Eşleştirme ({kazanimExam?.sinavAdi})</Text>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setKazanimModalVisible(false)}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8, maxHeight: 40 }}>
              {[...(kazanimExam?.dersler || [])]
                .sort((a: any, b: any) => (a.siraNo || 0) - (b.siraNo || 0))
                .map((d: any) => (
                <TouchableOpacity
                  key={d.dersAdi}
                  style={[styles.classFilterChip, kazanimSelectedLesson === d.dersAdi && styles.classFilterChipActive]}
                  onPress={() => setKazanimSelectedLesson(d.dersAdi)}
                >
                  <Text style={[styles.classFilterText, kazanimSelectedLesson === d.dersAdi && { color: '#FFF' }]}>
                    {d.dersAdi} ({d.soruSayisi} Soru)
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <ScrollView style={{ flex: 1 }}>
              {/* Hızlı Toplu Yapıştırma Kutusu */}
              <View style={styles.fmtBox}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#4C1D95', marginBottom: 4 }}>
                  ⚡ Hızlı Toplu Konu Yapıştırma (Her satıra "SoruNo;Konu Adı;Kazanım" veya doğrudan "Konu Adı" yazabilirsiniz):
                </Text>
                <TextInput
                  style={[styles.textInput, { height: 70, textAlignVertical: 'top' }]}
                  multiline
                  value={bulkKazanimText}
                  onChangeText={setBulkKazanimText}
                  placeholder={'1;Vektörler ve Kuvvet;11.1.1 Bileşke vektörü hesaplar\n2;Bağıl Hareket;11.1.2 Bağıl hız problemlerini çözer'}
                />
                <TouchableOpacity style={[styles.primaryBtn, { marginTop: 6, alignSelf: 'flex-start' }]} onPress={handleApplyBulkKazanim}>
                  <Text style={styles.primaryBtnText}>⚡ Seçili Derse ({kazanimSelectedLesson}) Uygula</Text>
                </TouchableOpacity>
              </View>

              {kazanimItems
                .filter((x) => x.dersAdi === kazanimSelectedLesson)
                .map((item) => (
                  <View key={`${item.dersAdi}-${item.soruNo}`} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                    <Text style={{ width: 55, fontSize: 12, fontWeight: '700', color: '#334155' }}>
                      Soru #{item.soruNo}
                    </Text>
                    <TextInput
                      style={[styles.textInput, { flex: 1 }]}
                      placeholder="Konu Adı (Örn: Trigonometri)"
                      value={item.konuAdi}
                      onChangeText={(t) => {
                        setKazanimItems((prev) =>
                          prev.map((p) =>
                            p.dersAdi === item.dersAdi && p.soruNo === item.soruNo ? { ...p, konuAdi: t } : p
                          )
                        );
                      }}
                    />
                    <TextInput
                      style={[styles.textInput, { flex: 1 }]}
                      placeholder="Kazanım Açıklaması (Opsiyonel)"
                      value={item.kazanimAciklamasi}
                      onChangeText={(t) => {
                        setKazanimItems((prev) =>
                          prev.map((p) =>
                            p.dersAdi === item.dersAdi && p.soruNo === item.soruNo ? { ...p, kazanimAciklamasi: t } : p
                          )
                        );
                      }}
                    />
                  </View>
                ))}
            </ScrollView>

            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setKazanimModalVisible(false)}>
                <Text style={styles.modalCancelBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveKazanimlar} disabled={actionLoading}>
                <Text style={styles.primaryBtnText}>💾 Kazanımları Kaydet & Karneleri Güncelle</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL 4: OPTİK TXT / DAT OKUMA VE DEĞERLENDİRME                       */}
      {/* ===================================================================== */}
      <Modal visible={evalModalVisible} transparent animationType="fade" onRequestClose={() => setEvalModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalLargeCard, { width: Platform.OS === 'web' ? '90%' : '96%', maxWidth: Platform.OS === 'web' ? '90%' : 960, maxHeight: '94%' }]}>
            <View style={styles.modalTopBar}>
              <Text style={styles.modalLargeTitle}>🎯 Optik Okuyucu TXT / DAT Değerlendirme ({evalExam?.sinavAdi})</Text>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setEvalModalVisible(false)}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 10 }}>
              {/* KULLANILAN OPTİK FORM ŞABLONU SEÇİCİ */}
              <View
                style={{
                  backgroundColor: '#F0FDF4',
                  borderWidth: 1,
                  borderColor: '#BBF7D0',
                  borderRadius: 10,
                  padding: 10,
                  marginBottom: 10,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginBottom: 6,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#166534' }}>
                      📋 Çözümleme İçin Kullanılan Optik Şablon:
                    </Text>
                    {selectedFormForEval && (
                      <View
                        style={{
                          backgroundColor: '#DCFCE7',
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: '#86EFAC',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#15803D' }}>
                          {selectedFormForEval.formAdi}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ fontSize: 11, color: '#16A34A' }}>
                    TXT satırlarını bu şablonun koordinatlarına göre parçalar (seçimi değiştirebilirsiniz)
                  </Text>
                </View>

                {/* Şablon Seçim Butonları */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {forms.map((f: any) => {
                    const isSelected = (evalFormId || evalExam?.optikFormId || forms[0]?.id) === f.id;
                    return (
                      <TouchableOpacity
                        key={f.id}
                        onPress={() => {
                          setEvalFormId(f.id);
                          setEvalPreviewResults(null);
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          backgroundColor: isSelected ? '#16A34A' : '#FFFFFF',
                          borderWidth: 1,
                          borderColor: isSelected ? '#15803D' : '#CBD5E1',
                          borderRadius: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: isSelected ? '800' : '600',
                            color: isSelected ? '#FFFFFF' : '#1E293B',
                          }}
                        >
                          {isSelected ? '☑️ ' : '⬜ '}
                          {f.formAdi}
                        </Text>
                        <View
                          style={{
                            backgroundColor: isSelected ? 'rgba(255,255,255,0.25)' : '#F1F5F9',
                            paddingHorizontal: 5,
                            paddingVertical: 1,
                            borderRadius: 4,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 9.5,
                              fontWeight: '700',
                              color: isSelected ? '#FFFFFF' : '#64748B',
                            }}
                          >
                            {f.dersler?.length || 0} Ders
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Seçili Şablon Parametre Ayarları & Açılabilir Düzenleyici */}
                {selectedFormForEval && (
                  <View
                    style={{
                      marginTop: 8,
                      paddingTop: 6,
                      borderTopWidth: 1,
                      borderTopColor: '#DCFCE7',
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 200 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#166534' }}>
                          ⚙️ Form Parametreleri & Canlı Kesit:
                        </Text>
                        <View
                          style={{
                            backgroundColor: '#FEF3C7',
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 4,
                            borderWidth: 1,
                            borderColor: '#FCD34D',
                          }}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#92400E' }}>
                            {isEvalParamsOpen ? 'Düzenleniyor ✏️' : 'Canlı Ayarlanabilir'}
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        onPress={() => setIsEvalParamsOpen((prev) => !prev)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: isEvalParamsOpen ? '#DCFCE7' : '#FFFFFF',
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: '#86EFAC',
                          cursor: 'pointer' as any,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#15803D' }}>
                          {isEvalParamsOpen ? 'Parametre Panelini Kapat 🔼' : '⚙️ Parametreleri Düzenle & Test Et 🔽'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Parametre Özet Satırı */}
                    <View
                      style={{
                        marginTop: 5,
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#166534' }}>
                        <Text style={{ fontWeight: '700' }}>Öğr. No:</Text> Sütun {evalCustomParams?.numaraBaslangic ?? selectedFormForEval.numaraBaslangic} ({evalCustomParams?.numaraUzunluk ?? selectedFormForEval.numaraUzunluk} krk)
                      </Text>
                      <Text style={{ fontSize: 11, color: '#166534' }}>
                        <Text style={{ fontWeight: '700' }}>Ad Soyad:</Text> Sütun {evalCustomParams?.adSoyadBaslangic ?? selectedFormForEval.adSoyadBaslangic} ({evalCustomParams?.adSoyadUzunluk ?? selectedFormForEval.adSoyadUzunluk} krk)
                      </Text>
                      <Text style={{ fontSize: 11, color: '#166534' }}>
                        <Text style={{ fontWeight: '700' }}>Şube:</Text> Sütun {evalCustomParams?.sinifBaslangic ?? selectedFormForEval.sinifBaslangic} ({evalCustomParams?.sinifUzunluk ?? selectedFormForEval.sinifUzunluk} krk)
                      </Text>
                      <Text style={{ fontSize: 11, color: '#166534' }}>
                        <Text style={{ fontWeight: '700' }}>Kitapçık:</Text> Sütun {evalCustomParams?.kitapcikTuruBaslangic ?? selectedFormForEval.kitapcikTuruBaslangic ?? '-'}
                      </Text>
                      <Text style={{ fontSize: 11, color: '#166534' }}>
                        <Text style={{ fontWeight: '700' }}>Dersler:</Text>{' '}
                        {(evalCustomParams?.dersler || selectedFormForEval.dersler)?.map((d: any) => `${d.dersAdi} (${d.baslangicSutun})`).join(', ') || 'Tanımsız'}
                      </Text>
                    </View>

                    {/* Açılabilir Detaylı Parametre Düzenleme Kartı */}
                    {isEvalParamsOpen && evalCustomParams && (
                      <View
                        style={{
                          marginTop: 10,
                          backgroundColor: '#F8FAFC',
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: '#CBD5E1',
                          padding: 10,
                        }}
                      >
                        <Text style={{ fontSize: 11, color: '#475569', marginBottom: 8, lineHeight: 16 }}>
                          💡 <Text style={{ fontWeight: '700' }}>Canlı Ayar Rehberi:</Text> Parametreleri doğrudan kutucuktan veya <Text style={{ fontWeight: '700' }}>[-1] / [+1]</Text> butonlarıyla kaydırabilirsiniz. Alttaki <Text style={{ fontWeight: '700', color: '#16A34A' }}>[Kesit]</Text> kutucuğu TXT dosyanızın 1. satırından ne okunduğunu anında gösterir. Değerlendirmeyi deneyip beğendiğinizde <Text style={{ fontWeight: '700', color: '#15803D' }}>Parametreleri Şablona Kaydet</Text> butonuna basarak kalıcı hale getirebilirsiniz.
                        </Text>

                        {evalFirstLine ? (
                          <View style={{ marginBottom: 10, backgroundColor: '#FFFFFF', padding: 7, borderRadius: 6, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B' }}>
                              📄 TXT 1. Satırı Örneği (Canlı Kesit Referansı - {evalFirstLine.length} karakter, sağa kaydırılabilir):
                            </Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ marginTop: 2 }}>
                              <Text
                                style={[
                                  {
                                    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                                    fontSize: 11,
                                    color: '#0F172A',
                                  },
                                  { whiteSpace: 'pre' } as any,
                                ]}
                              >
                                {evalFirstLine}
                              </Text>
                            </ScrollView>
                          </View>
                        ) : null}

                        {/* Parametre Giriş Grid'i */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {/* 1. Numara */}
                          <View style={{ flex: 1, minWidth: 170, backgroundColor: '#FFFFFF', padding: 7, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E293B' }}>
                              👤 Öğrenci Numarası
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, numaraBaslangic: Math.max(0, (p.numaraBaslangic || 0) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.numaraBaslangic ?? 0)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, numaraBaslangic: parseColInput(t, 0) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, numaraBaslangic: (p.numaraBaslangic || 0) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>

                              <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, numaraUzunluk: Math.max(1, (p.numaraUzunluk || 5) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.numaraUzunluk ?? 5)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, numaraUzunluk: Math.max(1, parseColInput(t, 5)) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, numaraUzunluk: (p.numaraUzunluk || 5) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#64748B' }}>Kesit:</Text>
                              <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 10.5, fontWeight: '800', color: '#16A34A', backgroundColor: '#F0FDF4', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: '#BBF7D0' }}>
                                [{sliceEvalLine(evalCustomParams.numaraBaslangic, evalCustomParams.numaraUzunluk)}]
                              </Text>
                            </View>
                          </View>

                          {/* 2. Ad Soyad */}
                          <View style={{ flex: 1, minWidth: 170, backgroundColor: '#FFFFFF', padding: 7, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E293B' }}>
                              📛 Ad Soyad
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, adSoyadBaslangic: Math.max(0, (p.adSoyadBaslangic || 0) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.adSoyadBaslangic ?? 5)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, adSoyadBaslangic: parseColInput(t, 5) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, adSoyadBaslangic: (p.adSoyadBaslangic || 0) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>

                              <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, adSoyadUzunluk: Math.max(1, (p.adSoyadUzunluk || 20) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.adSoyadUzunluk ?? 20)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, adSoyadUzunluk: Math.max(1, parseColInput(t, 20)) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, adSoyadUzunluk: (p.adSoyadUzunluk || 20) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#64748B' }}>Kesit:</Text>
                              <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 10.5, fontWeight: '800', color: '#16A34A', backgroundColor: '#F0FDF4', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: '#BBF7D0' }}>
                                [{sliceEvalLine(evalCustomParams.adSoyadBaslangic, evalCustomParams.adSoyadUzunluk)}]
                              </Text>
                            </View>
                          </View>

                          {/* 3. Sınıf / Şube */}
                          <View style={{ flex: 1, minWidth: 170, backgroundColor: '#FFFFFF', padding: 7, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E293B' }}>
                              🏫 Sınıf / Şube
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, sinifBaslangic: Math.max(0, (p.sinifBaslangic || 0) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.sinifBaslangic ?? 25)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, sinifBaslangic: parseColInput(t, 25) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, sinifBaslangic: (p.sinifBaslangic || 0) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>

                              <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, sinifUzunluk: Math.max(0, (p.sinifUzunluk || 4) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.sinifUzunluk ?? 4)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, sinifUzunluk: parseColInput(t, 4) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, sinifUzunluk: (p.sinifUzunluk || 4) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#64748B' }}>Kesit:</Text>
                              <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 10.5, fontWeight: '800', color: '#16A34A', backgroundColor: '#F0FDF4', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: '#BBF7D0' }}>
                                [{sliceEvalLine(evalCustomParams.sinifBaslangic, evalCustomParams.sinifUzunluk)}]
                              </Text>
                            </View>
                          </View>

                          {/* 4. Kitapçık */}
                          <View style={{ flex: 1, minWidth: 170, backgroundColor: '#FFFFFF', padding: 7, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E293B' }}>
                              📖 Kitapçık Türü
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruBaslangic: Math.max(0, (p.kitapcikTuruBaslangic || 0) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.kitapcikTuruBaslangic ?? 29)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruBaslangic: parseColInput(t, 29) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruBaslangic: (p.kitapcikTuruBaslangic || 0) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>

                              <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Uzn:</Text>
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruUzunluk: Math.max(1, (p.kitapcikTuruUzunluk || 1) - 1) }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 22, fontSize: 11, paddingHorizontal: 2, paddingVertical: 0 }]}
                                keyboardType="numeric"
                                value={String(evalCustomParams.kitapcikTuruUzunluk ?? 1)}
                                onChangeText={(t) => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruUzunluk: Math.max(1, parseColInput(t, 1)) }))}
                              />
                              <TouchableOpacity
                                onPress={() => setEvalCustomParams((p: any) => ({ ...p, kitapcikTuruUzunluk: (p.kitapcikTuruUzunluk || 1) + 1 }))}
                                style={{ backgroundColor: '#F1F5F9', width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                              </TouchableOpacity>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#64748B' }}>Kesit:</Text>
                              <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 10.5, fontWeight: '800', color: '#16A34A', backgroundColor: '#F0FDF4', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: '#BBF7D0' }}>
                                [{sliceEvalLine(evalCustomParams.kitapcikTuruBaslangic, evalCustomParams.kitapcikTuruUzunluk)}]
                              </Text>
                            </View>
                          </View>
                        </View>

                        {/* Ders Sütunları Listesi */}
                        <View style={{ marginTop: 10 }}>
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#1E293B', marginBottom: 4 }}>
                            📚 Ders Sütunları ve Soru Sayıları
                          </Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            {(evalCustomParams.dersler || []).map((d: any, dIdx: number) => (
                              <View
                                key={dIdx}
                                style={{
                                  backgroundColor: '#FFFFFF',
                                  padding: 7,
                                  borderRadius: 7,
                                  borderWidth: 1,
                                  borderColor: '#E2E8F0',
                                  minWidth: 190,
                                  flex: 1,
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#0F172A' }}>
                                  {d.dersAdi}
                                </Text>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 }}>
                                  <Text style={{ fontSize: 10, color: '#64748B' }}>Başl:</Text>
                                  <TouchableOpacity
                                    onPress={() => {
                                      const arr = [...evalCustomParams.dersler];
                                      arr[dIdx] = { ...arr[dIdx], baslangicSutun: Math.max(0, (arr[dIdx].baslangicSutun || 0) - 1) };
                                      setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                                    }}
                                    style={{ backgroundColor: '#F1F5F9', width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 3, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                                  >
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>-</Text>
                                  </TouchableOpacity>
                                  <TextInput
                                    style={[styles.compactNumInput, { width: 32, textAlign: 'center', height: 22, fontSize: 10.5, paddingHorizontal: 1, paddingVertical: 0 }]}
                                    keyboardType="numeric"
                                    value={String(d.baslangicSutun ?? 0)}
                                    onChangeText={(t) => {
                                      const arr = [...evalCustomParams.dersler];
                                      arr[dIdx] = { ...arr[dIdx], baslangicSutun: parseColInput(t, 0) };
                                      setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                                    }}
                                  />
                                  <TouchableOpacity
                                    onPress={() => {
                                      const arr = [...evalCustomParams.dersler];
                                      arr[dIdx] = { ...arr[dIdx], baslangicSutun: (arr[dIdx].baslangicSutun || 0) + 1 };
                                      setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                                    }}
                                    style={{ backgroundColor: '#F1F5F9', width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 3, borderWidth: 1, borderColor: '#CBD5E1', cursor: 'pointer' as any }}
                                  >
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#334155', lineHeight: 14 }}>+</Text>
                                  </TouchableOpacity>

                                  <Text style={{ fontSize: 10, color: '#64748B', marginLeft: 4 }}>Soru:</Text>
                                  <TextInput
                                    style={[styles.compactNumInput, { width: 34, textAlign: 'center', height: 24, fontSize: 10.5 }]}
                                    keyboardType="numeric"
                                    value={String(d.karakterSayisi ?? 20)}
                                    onChangeText={(t) => {
                                      const arr = [...evalCustomParams.dersler];
                                      arr[dIdx] = { ...arr[dIdx], karakterSayisi: Math.max(1, parseColInput(t, 20)) };
                                      setEvalCustomParams((p: any) => ({ ...p, dersler: arr }));
                                    }}
                                  />
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                                  <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#64748B' }}>Kesit:</Text>
                                  <Text
                                    style={{
                                      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                                      fontSize: 10,
                                      fontWeight: '700',
                                      color: '#2563EB',
                                      backgroundColor: '#EFF6FF',
                                      paddingHorizontal: 4,
                                      borderRadius: 3,
                                      borderWidth: 1,
                                      borderColor: '#BFDBFE',
                                    }}
                                    numberOfLines={1}
                                  >
                                    [{sliceEvalLine(d.baslangicSutun, d.karakterSayisi)}]
                                  </Text>
                                </View>
                              </View>
                            ))}
                          </View>
                        </View>

                        {/* Parametre Aksiyon Butonları */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD', cursor: 'pointer' as any }]}
                            onPress={() => handleRunEvaluation(false)}
                            disabled={actionLoading}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#1D4ED8', fontWeight: '800' }]}>
                              🔎 Bu Parametrelerle Çözümle & Önizle
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC', cursor: 'pointer' as any }]}
                            onPress={handleSaveEvalCustomParams}
                            disabled={actionLoading}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#15803D', fontWeight: '800' }]}>
                              💾 Parametreleri Şablona Kaydet
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1', cursor: 'pointer' as any }]}
                            onPress={() => {
                              if (selectedFormForEval) {
                                setEvalCustomParams({
                                  id: selectedFormForEval.id,
                                  schoolId: selectedFormForEval.schoolId,
                                  formAdi: selectedFormForEval.formAdi,
                                  numaraBaslangic: selectedFormForEval.numaraBaslangic ?? 0,
                                  numaraUzunluk: selectedFormForEval.numaraUzunluk ?? 5,
                                  adSoyadBaslangic: selectedFormForEval.adSoyadBaslangic ?? 5,
                                  adSoyadUzunluk: selectedFormForEval.adSoyadUzunluk ?? 20,
                                  sinifBaslangic: selectedFormForEval.sinifBaslangic ?? 25,
                                  sinifUzunluk: selectedFormForEval.sinifUzunluk ?? 4,
                                  kitapcikTuruBaslangic: selectedFormForEval.kitapcikTuruBaslangic ?? 29,
                                  kitapcikTuruUzunluk: selectedFormForEval.kitapcikTuruUzunluk ?? 1,
                                  dersler: (selectedFormForEval.dersler || []).map((d: any, idx: number) => ({
                                    dersAdi: d.dersAdi,
                                    dersGrubu: d.dersGrubu || '',
                                    baslangicSutun: d.baslangicSutun ?? 0,
                                    karakterSayisi: d.karakterSayisi ?? 20,
                                    siraNo: d.siraNo || idx + 1,
                                  })),
                                });
                                showAlert('Sıfırlandı ↩️', 'Parametreler şablonun orijinal kayıtlı değerlerine geri döndürüldü.');
                              }
                            }}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#475569' }]}>
                              ↩️ Orijinal Değerlere Sıfırla
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </View>
                )}
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <TouchableOpacity style={styles.primaryBtn} onPress={handlePickOpticalTxtFile}>
                  <Text style={styles.primaryBtnText}>📂 Bilgisayardan / Cihazdan .TXT / .DAT Seç</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                  onPress={() => handleRunEvaluation(false)}
                  disabled={actionLoading}
                >
                  <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                    🔎 TXT Verisini Çözümle & Kontrol Et
                  </Text>
                </TouchableOpacity>
              </View>

              {/* DEĞERLENDİRME MODU SEÇİMİ (TÜMÜNÜ TEKRAR DEĞERLENDİR vs SADECE YENİ VERİLERİ DEĞERLENDİR) */}
              <View
                style={{
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  borderRadius: 10,
                  padding: 10,
                  marginBottom: 8,
                }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                  ⚙️ Değerlendirme Modu Seçimi:
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      minWidth: 240,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      padding: 8,
                      borderRadius: 8,
                      borderWidth: 1.5,
                      borderColor: evalMode === 'ALL' ? '#2563EB' : '#CBD5E1',
                      backgroundColor: evalMode === 'ALL' ? '#EFF6FF' : '#FFFFFF',
                    }}
                    onPress={() => {
                      setEvalMode('ALL');
                      if (evalPreviewResults !== null && evalTxtContent.trim()) {
                        handleRunEvaluation(false, undefined, undefined, undefined, 'ALL');
                      }
                    }}
                  >
                    <Text style={{ fontSize: 16 }}>{evalMode === 'ALL' ? '🔘' : '⚪'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: evalMode === 'ALL' ? '#1D4ED8' : '#0F172A' }}>
                        🔄 Tüm Verileri Tekrar Değerlendir
                      </Text>
                      <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 1 }}>
                        Sınavın mevcut sonuçlarını yenileyerek listedeki tüm öğrencileri baştan değerlendirir.
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={{
                      flex: 1,
                      minWidth: 240,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      padding: 8,
                      borderRadius: 8,
                      borderWidth: 1.5,
                      borderColor: evalMode === 'ONLY_NEW' ? '#16A34A' : '#CBD5E1',
                      backgroundColor: evalMode === 'ONLY_NEW' ? '#F0FDF4' : '#FFFFFF',
                    }}
                    onPress={() => {
                      setEvalMode('ONLY_NEW');
                      if (evalPreviewResults !== null && evalTxtContent.trim()) {
                        handleRunEvaluation(false, undefined, undefined, undefined, 'ONLY_NEW');
                      }
                    }}
                  >
                    <Text style={{ fontSize: 16 }}>{evalMode === 'ONLY_NEW' ? '🔘' : '⚪'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: evalMode === 'ONLY_NEW' ? '#15803D' : '#0F172A' }}>
                        ➕ Sadece Yeni Verileri Değerlendir
                      </Text>
                      <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 1 }}>
                        Daha önce değerlendirilmiş öğrencileri korur; sadece sonradan eklenen yeni öğrencileri değerlendirir.
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>

              {/* SADECE SEÇİLEN ŞUBELERİ DEĞERLENDİR FİLTRESİ (OKULDAKİ TÜM ŞUBELER - KADEMEYE GÖRE GRUPLU & AÇILIR/GİZLENİR) */}
              {(() => {
                // Okuldaki tüm öğrencileri (schoolStudents) ve varsa sunucudan dönen şube listesini birleştirerek
                // okulun tüm şubelerini sınıf seviyesine (kademeye) göre grupla
                const classCountMap = new Map<string, number>();

                const normalizeClassDisplay = (rawGrade?: any, rawSec?: any, fallback?: any): string => {
                  const g = String(rawGrade ?? '').trim();
                  const s = String(rawSec ?? '').trim().toUpperCase();
                  if (g && s) return `${g}-${s}`;
                  const fb = String(fallback ?? '').trim().toUpperCase();
                  if (!fb || fb === '-' || fb === 'ŞUBESİZ') return '';
                  const m = fb.match(/^(\d{1,2})\s*[-/\s]?\s*([A-ZÇĞİÖŞÜ0-9]+)$/i);
                  if (m) return `${m[1]}-${m[2].toUpperCase()}`;
                  return fb;
                };

                schoolStudents.forEach((st: any) => {
                  const cls = normalizeClassDisplay(
                    st.grade || st.sinif,
                    st.section || st.sube,
                    st.className
                  );
                  if (cls) {
                    classCountMap.set(cls, (classCountMap.get(cls) || 0) + 1);
                  }
                });

                evalAvailableClasses.forEach((item: any) => {
                  const rawName = typeof item === 'string' ? item : item?.sinif || '';
                  const cls = normalizeClassDisplay('', '', rawName);
                  const cnt = typeof item === 'object' && item !== null ? Number(item.count || 0) : 0;
                  if (cls && !classCountMap.has(cls)) {
                    classCountMap.set(cls, cnt);
                  }
                });

                const allSchoolClasses = Array.from(classCountMap.entries())
                  .map(([sinif, count]) => {
                    const gradeMatch = sinif.match(/^(\d{1,2})/);
                    const gradeKey = gradeMatch ? gradeMatch[1] : 'Diğer';
                    return { sinif, count, gradeKey };
                  })
                  .sort((a, b) => {
                    const gA = parseInt(a.gradeKey, 10);
                    const gB = parseInt(b.gradeKey, 10);
                    if (!isNaN(gA) && !isNaN(gB) && gA !== gB) return gA - gB;
                    return a.sinif.localeCompare(b.sinif, 'tr', { numeric: true });
                  });

                const gradeGroups = new Map<string, Array<{ sinif: string; count: number }>>();
                allSchoolClasses.forEach((item) => {
                  const list = gradeGroups.get(item.gradeKey) || [];
                  list.push({ sinif: item.sinif, count: item.count });
                  gradeGroups.set(item.gradeKey, list);
                });

                return (
                  <View style={styles.evalClassFilterBox}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 240 }}>
                        <Switch
                          value={evalFilterClassesEnabled}
                          onValueChange={(val) => {
                            setEvalFilterClassesEnabled(val);
                            if (val) {
                              setIsEvalClassPickerOpen(true);
                              if (schoolStudents.length === 0) {
                                fetchStudentsForSchool();
                              }
                            } else if (evalPreviewResults !== null && evalTxtContent.trim()) {
                              handleRunEvaluation(false, evalExcludedLines, []);
                            }
                          }}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                            🏫 Sadece Seçilen Şubeleri Değerlendir (Öğrenci Aramasını Seçili Şubelerle Sınırla)
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748B' }}>
                            Seçtiğiniz şubeler dışındaki öğrenciler (örn. sınava girmeyen alt sınıflar) eşleştirmeye alınmaz; bulamadıklarını listeden elle eşleştirebilirsiniz.
                          </Text>
                        </View>
                      </View>

                      {evalFilterClassesEnabled && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <TouchableOpacity
                            style={[
                              styles.smallActionBtn,
                              {
                                backgroundColor: '#EEF2FF',
                                borderColor: '#C7D2FE',
                                paddingVertical: 5,
                              },
                            ]}
                            onPress={() => setIsEvalClassPickerOpen((prev) => !prev)}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#3730A3' }}>
                              {isEvalClassPickerOpen ? '🔼 Şube Listesini Gizle' : '🔽 Şube Listesini Aç'} ({evalSelectedClasses.length} Şube Seçili)
                            </Text>
                          </TouchableOpacity>

                          {allSchoolClasses.length > 0 && (
                            <>
                              <TouchableOpacity
                                style={[styles.smallActionBtn, { backgroundColor: '#E0E7FF', paddingVertical: 5 }]}
                                onPress={() => setEvalSelectedClasses(allSchoolClasses.map((c) => c.sinif))}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#3730A3' }}>Tüm Okulu Seç</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.smallActionBtn, { backgroundColor: '#F1F5F9', paddingVertical: 5 }]}
                                onPress={() => setEvalSelectedClasses([])}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Temizle</Text>
                              </TouchableOpacity>
                            </>
                          )}

                          {evalSelectedClasses.length > 0 && evalTxtContent.trim().length > 0 && (
                            <TouchableOpacity
                              style={[styles.smallActionBtn, { backgroundColor: '#2563EB', borderColor: '#1D4ED8', paddingVertical: 5 }]}
                              onPress={() => handleRunEvaluation(false, evalExcludedLines, evalSelectedClasses)}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                                🔄 Seçili Şubelere Göre Yeniden Eşleştir
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>

                    {/* Kapalıyken Seçili Şubelerin Özeti */}
                    {evalFilterClassesEnabled && !isEvalClassPickerOpen && evalSelectedClasses.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#1E40AF' }}>Aktif Şubeler:</Text>
                        {evalSelectedClasses.map((cls) => (
                          <View
                            key={cls}
                            style={{
                              backgroundColor: '#DBEAFE',
                              borderWidth: 1,
                              borderColor: '#93C5FD',
                              borderRadius: 6,
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#1E3A8A' }}>{cls}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Açılır Sınıf Seviyesi (Kademe) Bazlı Gruplu Şube Seçim Paneli */}
                    {evalFilterClassesEnabled && isEvalClassPickerOpen && (
                      <View style={{ marginTop: 8 }}>
                        {allSchoolClasses.length === 0 ? (
                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE', alignSelf: 'flex-start' }]}
                            onPress={() => fetchStudentsForSchool()}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#4338CA' }}>
                              🔍 Okuldaki Şubeleri Yüklemek İçin Tıklayın
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={{ gap: 6 }}>
                            {Array.from(gradeGroups.entries()).map(([gradeKey, clsList]) => {
                              const groupClassNames = clsList.map((c) => c.sinif);
                              const selectedInGroupCount = groupClassNames.filter((s) =>
                                evalSelectedClasses.includes(s)
                              ).length;
                              const isAllGroupSelected =
                                groupClassNames.length > 0 && selectedInGroupCount === groupClassNames.length;
                              const isPartialGroupSelected =
                                selectedInGroupCount > 0 && selectedInGroupCount < groupClassNames.length;
                              const totalStudentsInGrade = clsList.reduce((acc, c) => acc + (c.count || 0), 0);

                              return (
                                <View
                                  key={gradeKey}
                                  style={{
                                    backgroundColor: '#FFFFFF',
                                    borderWidth: 1,
                                    borderColor: isAllGroupSelected
                                      ? '#60A5FA'
                                      : isPartialGroupSelected
                                      ? '#93C5FD'
                                      : '#E2E8F0',
                                    borderRadius: 8,
                                    padding: 7,
                                    flexDirection: 'row',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    gap: 6,
                                  }}
                                >
                                  {/* Sınıf Seviyesi (Kademe) Grup Checkbox Butonu */}
                                  <TouchableOpacity
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      backgroundColor: isAllGroupSelected
                                        ? '#1D4ED8'
                                        : isPartialGroupSelected
                                        ? '#DBEAFE'
                                        : '#F1F5F9',
                                      borderWidth: 1,
                                      borderColor: isAllGroupSelected
                                        ? '#1E40AF'
                                        : isPartialGroupSelected
                                        ? '#60A5FA'
                                        : '#CBD5E1',
                                      borderRadius: 6,
                                      paddingHorizontal: 9,
                                      paddingVertical: 5,
                                      minWidth: 165,
                                    }}
                                    onPress={() => {
                                      const next = isAllGroupSelected
                                        ? evalSelectedClasses.filter((x) => !groupClassNames.includes(x))
                                        : Array.from(new Set([...evalSelectedClasses, ...groupClassNames]));
                                      setEvalSelectedClasses(next);
                                      if (evalPreviewResults !== null && evalTxtContent.trim() && next.length > 0) {
                                        handleRunEvaluation(false, evalExcludedLines, next);
                                      }
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 11.5,
                                        fontWeight: '800',
                                        color: isAllGroupSelected
                                          ? '#FFFFFF'
                                          : isPartialGroupSelected
                                          ? '#1E40AF'
                                          : '#1E293B',
                                      }}
                                    >
                                      {isAllGroupSelected ? '☑️ ' : isPartialGroupSelected ? '▣ ' : '⬜ '}
                                      {gradeKey === 'Diğer' ? 'Diğer Şubeler' : `${gradeKey}. Sınıflar`} ({ totalStudentsInGrade } Öğr.)
                                    </Text>
                                  </TouchableOpacity>

                                  {/* Kademedeki Tekil Şubeler */}
                                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, flex: 1 }}>
                                    {clsList.map((item) => {
                                      const isSel = evalSelectedClasses.includes(item.sinif);
                                      return (
                                        <TouchableOpacity
                                          key={item.sinif}
                                          style={[
                                            styles.classFilterChip,
                                            {
                                              borderWidth: 1,
                                              borderColor: isSel ? '#2563EB' : '#CBD5E1',
                                              paddingVertical: 4,
                                              paddingHorizontal: 8,
                                            },
                                            isSel && styles.classFilterChipActive,
                                          ]}
                                          onPress={() => {
                                            const next = isSel
                                              ? evalSelectedClasses.filter((x) => x !== item.sinif)
                                              : [...evalSelectedClasses, item.sinif];
                                            setEvalSelectedClasses(next);
                                            if (evalPreviewResults !== null && evalTxtContent.trim() && next.length > 0) {
                                              handleRunEvaluation(false, evalExcludedLines, next);
                                            }
                                          }}
                                        >
                                          <Text style={[styles.classFilterText, isSel && { color: '#FFF' }]}>
                                            {isSel ? '☑️ ' : '⬜ '}
                                            {item.sinif} ({item.count} Öğr.)
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })}
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                );
              })()}

              {(() => {
                const rawTxtLines = evalTxtContent ? evalTxtContent.split(/\r?\n/) : [''];
                const nonEmptyCount = rawTxtLines.filter((x) => x.trim()).length;
                const maxLineLen = rawTxtLines.reduce((acc, ln) => Math.max(acc, ln.length), 0);
                const totalCols = Math.max(160, maxLineLen + 10);
                const startCol = txtRulerOneBased ? 1 : 0;

                let hundredsRow = '';
                let tensRow = '';
                let onesRow = '';
                for (let i = 0; i < totalCols; i++) {
                  const colNum = i + startCol;
                  hundredsRow += colNum >= 100 ? String(Math.floor(colNum / 100) % 10) : ' ';
                  tensRow += colNum >= 10 ? String(Math.floor(colNum / 10) % 10) : ' ';
                  onesRow += String(colNum % 10);
                }

                const monoFont =
                  Platform.OS === 'web'
                    ? 'Consolas, "Courier New", Courier, monospace'
                    : Platform.OS === 'ios'
                    ? 'Courier'
                    : 'monospace';
                const rowLineHeight = 18;
                const contentHeight = Math.max(evalPreviewResults ? 105 : 155, rawTxtLines.length * rowLineHeight + 12);

                return (
                  <View style={{ marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                      <Text style={[styles.inputLabel, { marginBottom: 0 }]}>
                        Optik Veri Satırları ({nonEmptyCount} Öğrenci Satırı · Maks. {maxLineLen} Sütun - Sağa & Aşağı Kaydırılabilir):
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={{ fontSize: 10.5, color: '#64748B', fontWeight: '700' }}>📏 Sütun Cetveli:</Text>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 5,
                            backgroundColor: txtRulerOneBased ? '#1D4ED8' : '#F1F5F9',
                            borderWidth: 1,
                            borderColor: txtRulerOneBased ? '#1D4ED8' : '#CBD5E1',
                          }}
                          onPress={() => setTxtRulerOneBased(true)}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: txtRulerOneBased ? '#FFFFFF' : '#475569' }}>
                            1'den Başlat (1,2,3..)
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 5,
                            backgroundColor: !txtRulerOneBased ? '#1D4ED8' : '#F1F5F9',
                            borderWidth: 1,
                            borderColor: !txtRulerOneBased ? '#1D4ED8' : '#CBD5E1',
                          }}
                          onPress={() => setTxtRulerOneBased(false)}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: !txtRulerOneBased ? '#FFFFFF' : '#475569' }}>
                            0'dan Başlat (0,1,2..)
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: '#CBD5E1',
                        borderRadius: 8,
                        backgroundColor: '#FFFFFF',
                        overflow: 'hidden',
                      }}
                    >
                      {/* EN ÜST SÜTUN NUMARALARI CETVELİ */}
                      <View
                        style={{
                          flexDirection: 'row',
                          backgroundColor: '#0F172A',
                          borderBottomWidth: 1,
                          borderBottomColor: '#334155',
                        }}
                      >
                        <View
                          style={{
                            width: 52,
                            justifyContent: 'center',
                            alignItems: 'center',
                            borderRightWidth: 1,
                            borderRightColor: '#334155',
                            backgroundColor: '#1E293B',
                            paddingVertical: 3,
                          }}
                        >
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#38BDF8' }}>SÜTUN →</Text>
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#94A3B8', marginTop: 1 }}>↓ SATIR</Text>
                        </View>

                        <ScrollView
                          ref={txtRulerScrollRef}
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          scrollEnabled={false}
                          style={{ flex: 1 }}
                        >
                          <View style={{ paddingHorizontal: 8, paddingVertical: 3, minWidth: 1400 }}>
                            {totalCols >= 100 && (
                              <Text
                                style={[
                                  {
                                    fontFamily: monoFont,
                                    fontSize: 11.5,
                                    lineHeight: 12,
                                    color: '#FBBF24',
                                    letterSpacing: 0,
                                  },
                                  { whiteSpace: 'pre' } as any,
                                ]}
                              >
                                {hundredsRow}
                              </Text>
                            )}
                            <Text
                              style={[
                                {
                                  fontFamily: monoFont,
                                  fontSize: 11.5,
                                  lineHeight: 12,
                                  color: '#38BDF8',
                                  letterSpacing: 0,
                                },
                                { whiteSpace: 'pre' } as any,
                              ]}
                            >
                              {tensRow}
                            </Text>
                            <Text
                              style={[
                                {
                                  fontFamily: monoFont,
                                  fontSize: 11.5,
                                  lineHeight: 13,
                                  color: '#F8FAFC',
                                  fontWeight: '700',
                                  letterSpacing: 0,
                                },
                                { whiteSpace: 'pre' } as any,
                              ]}
                            >
                              {onesRow}
                            </Text>
                          </View>
                        </ScrollView>
                      </View>

                      {/* SOL SATIR NUMARALARI + SAĞ OPTİK VERİ SATIRLARI */}
                      <ScrollView
                        nestedScrollEnabled={true}
                        style={{ maxHeight: evalPreviewResults ? 135 : 195 }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                          {/* Sol Satır Numarası Sütunu */}
                          <View
                            style={{
                              width: 52,
                              paddingVertical: 6,
                              backgroundColor: '#F1F5F9',
                              borderRightWidth: 1,
                              borderRightColor: '#CBD5E1',
                              minHeight: contentHeight,
                            }}
                          >
                            {rawTxtLines.map((_, lIdx) => {
                              const isExcluded = evalExcludedLines.includes(lIdx);
                              return (
                                <View
                                  key={lIdx}
                                  style={{
                                    height: rowLineHeight,
                                    justifyContent: 'center',
                                    alignItems: 'flex-end',
                                    paddingRight: 8,
                                    backgroundColor: isExcluded ? '#FEE2E2' : lIdx % 2 === 1 ? '#E2E8F0' : 'transparent',
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontFamily: monoFont,
                                      fontSize: 10.5,
                                      lineHeight: rowLineHeight,
                                      fontWeight: '700',
                                      color: isExcluded ? '#DC2626' : '#475569',
                                    }}
                                  >
                                    {lIdx + 1}
                                  </Text>
                                </View>
                              );
                            })}
                          </View>

                          {/* Sağ Yatay Kaydırılabilir Veri Satırları */}
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={true}
                            scrollEventThrottle={16}
                            onScroll={(e) => {
                              const x = e.nativeEvent.contentOffset.x;
                              txtRulerScrollRef.current?.scrollTo({ x, animated: false });
                            }}
                            style={{ flex: 1 }}
                          >
                            <TextInput
                              style={[
                                styles.textInput,
                                {
                                  minWidth: 1400,
                                  width: Math.max(1400, totalCols * 8),
                                  height: contentHeight,
                                  textAlignVertical: 'top',
                                  fontFamily: monoFont,
                                  fontSize: 11.5,
                                  lineHeight: rowLineHeight,
                                  paddingTop: 6,
                                  paddingBottom: 6,
                                  paddingHorizontal: 8,
                                  borderWidth: 0,
                                  letterSpacing: 0,
                                },
                                { whiteSpace: 'pre', outlineStyle: 'none' } as any,
                              ]}
                              multiline
                              // @ts-ignore
                              wrap="off"
                              value={evalTxtContent}
                              onChangeText={setEvalTxtContent}
                              placeholder="Optik okuyucudan alınan TXT/DAT satırlarını buraya yapıştırın veya yukarıdan dosya seçin..."
                            />
                          </ScrollView>
                        </View>
                      </ScrollView>
                    </View>
                  </View>
                );
              })()}

              {/* ÖN DEĞERLENDİRME, SORUNLU ÖĞRENCİ TESPİTİ, SATIR ÜZERİNDE DÜZELTME VE SİLME TABLOSU */}
              {evalPreviewResults && (
                <View style={styles.previewContainerBox}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <Text style={styles.sectionHeading}>
                      🔎 Ön Değerlendirme & Doğrulama ({evalPreviewResults.length} Öğrenci)
                    </Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      {evalPreviewResults.some((r) => r.hasMissingBooklet) && (
                        <>
                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}
                            onPress={() => handleBulkSetMissingBooklets('A')}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#15803D', fontWeight: '800' }]}>
                              📖 Kitapçıksızların Tümünü A Yap ({evalPreviewResults.filter((r) => r.hasMissingBooklet).length})
                            </Text>
                          </TouchableOpacity>

                          {(['B', 'C', 'D'] as const).map((bType) => (
                            <TouchableOpacity
                              key={bType}
                              style={[styles.smallActionBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', paddingHorizontal: 8 }]}
                              onPress={() => handleBulkSetMissingBooklets(bType)}
                            >
                              <Text style={[styles.smallActionBtnText, { color: '#166534', fontWeight: '700' }]}>
                                Tümünü {bType} Yap
                              </Text>
                            </TouchableOpacity>
                          ))}

                          <TouchableOpacity
                            style={[styles.smallActionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' }]}
                            onPress={() => handleBulkExcludePreviewRows('MISSING_BOOKLET')}
                          >
                            <Text style={[styles.smallActionBtnText, { color: '#DC2626' }]}>
                              🗑️ Kitapçıksızları Çıkar ({evalPreviewResults.filter((r) => r.hasMissingBooklet).length})
                            </Text>
                          </TouchableOpacity>
                        </>
                      )}

                      {evalPreviewResults.some((r) => !r.isMatchedInDb) && (
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}
                          onPress={() => handleBulkExcludePreviewRows('UNMATCHED')}
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#B45309' }]}>
                            🗑️ Eşleşmeyenleri Çıkar ({evalPreviewResults.filter((r) => !r.isMatchedInDb).length})
                          </Text>
                        </TouchableOpacity>
                      )}

                      {evalExcludedLines.length > 0 && (
                        <TouchableOpacity
                          style={[styles.smallActionBtn, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}
                          onPress={() => {
                            setEvalExcludedLines([]);
                            handleRunEvaluation(false, []);
                          }}
                        >
                          <Text style={[styles.smallActionBtnText, { color: '#334155' }]}>
                            ↩️ Silinenleri Geri Al ({evalExcludedLines.length})
                          </Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' }]}
                        onPress={() => handleRunEvaluation(false)}
                      >
                        <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                          🔄 Düzeltmelerle Yeniden Hesapla
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Hata / Durum Filtre Sekmeleri ve Arama */}
                  {(() => {
                    const missingBookletList = evalPreviewResults.filter((r) => r.hasMissingBooklet);
                    const unmatchedList = evalPreviewResults.filter((r) => !r.isMatchedInDb);
                    const nameMismatchList = evalPreviewResults.filter((r) => r.isNameMismatch);

                    const filteredPreviewRows = evalPreviewResults.filter((r) => {
                      if (evalSearchQuery.trim()) {
                        const q = evalSearchQuery.trim().toLowerCase();
                        const qNo0 = q.replace(/^0+/, '');
                        const rNo = String(r.ogrenciNo || '').toLowerCase();
                        const rNo0 = rNo.replace(/^0+/, '');
                        const matchNo = rNo.includes(q) || (qNo0.length > 0 && rNo0.includes(qNo0));
                        const matchName = String(r.adSoyad || '').toLowerCase().includes(q);
                        const matchClass = String(r.sinif || '').toLowerCase().includes(q);
                        const matchBooklet = String(r.kitapcikTuru || '').toLowerCase() === q;
                        if (!matchNo && !matchName && !matchClass && !matchBooklet) return false;
                      }
                      if (evalPreviewFilter === 'MISSING_BOOKLET') return r.hasMissingBooklet;
                      if (evalPreviewFilter === 'UNMATCHED') return !r.isMatchedInDb || recentlyMatchedLines.includes(r.lineIndex);
                      if (evalPreviewFilter === 'NAME_MISMATCH') return r.isNameMismatch;
                      return true;
                    });

                    const displayedPreviewRows = [...filteredPreviewRows].sort((a, b) => {
                      if (evalCardSort === 'TXT') {
                        return (Number(a.lineIndex) || 0) - (Number(b.lineIndex) || 0);
                      }
                      if (evalCardSort === 'NAME') {
                        return String(a.adSoyad || '').localeCompare(String(b.adSoyad || ''), 'tr');
                      }
                      if (evalCardSort === 'NO') {
                        const noA = parseInt(String(a.ogrenciNo || '0').replace(/\D/g, ''), 10) || 0;
                        const noB = parseInt(String(b.ogrenciNo || '0').replace(/\D/g, ''), 10) || 0;
                        return noA - noB;
                      }
                      if (evalCardSort === 'RANK') {
                        return (a.okulSirasi || 9999) - (b.okulSirasi || 9999);
                      }
                      return 0;
                    });

                    return (
                      <>
                        {/* Öğrenci Arama Çubuğu */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 10, marginVertical: 6 }}>
                          <Text style={{ fontSize: 13, marginRight: 6 }}>🔍</Text>
                          <TextInput
                            style={{ flex: 1, height: 36, fontSize: 13, color: '#0F172A' }}
                            placeholder="Öğrenci ara (Ad Soyad, Numara, Sınıf/Şube veya Kitapçık)..."
                            value={evalSearchQuery}
                            onChangeText={setEvalSearchQuery}
                          />
                          {evalSearchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setEvalSearchQuery('')}>
                              <Text style={{ fontSize: 12, color: '#94A3B8', fontWeight: '700' }}>✕ Temizle</Text>
                            </TouchableOpacity>
                          )}
                        </View>

                        {/* Filtre Sekmeleri */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4 }}>
                          <TouchableOpacity
                            style={[
                              styles.sortPill,
                              evalPreviewFilter === 'ALL' && styles.sortPillActive,
                            ]}
                            onPress={() => setEvalPreviewFilter('ALL')}
                          >
                            <Text style={[styles.sortPillText, evalPreviewFilter === 'ALL' && { color: '#FFF' }]}>
                              📋 Tümü ({evalPreviewResults.length})
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.sortPill,
                              { borderColor: '#FCA5A5', backgroundColor: evalPreviewFilter === 'MISSING_BOOKLET' ? '#DC2626' : '#FEF2F2' },
                            ]}
                            onPress={() => setEvalPreviewFilter('MISSING_BOOKLET')}
                          >
                            <Text
                              style={[
                                styles.sortPillText,
                                { color: evalPreviewFilter === 'MISSING_BOOKLET' ? '#FFF' : '#DC2626' },
                              ]}
                            >
                              🔴 Kitapçık İşaretlemeyenler ({missingBookletList.length})
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.sortPill,
                              { borderColor: '#FCD34D', backgroundColor: evalPreviewFilter === 'UNMATCHED' ? '#D97706' : '#FFFBEB' },
                            ]}
                            onPress={() => setEvalPreviewFilter('UNMATCHED')}
                          >
                            <Text
                              style={[
                                styles.sortPillText,
                                { color: evalPreviewFilter === 'UNMATCHED' ? '#FFF' : '#B45309' },
                              ]}
                            >
                              ⚠️ Numarası Eşleşmeyenler ({unmatchedList.length})
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.sortPill,
                              { borderColor: '#FDBA74', backgroundColor: evalPreviewFilter === 'NAME_MISMATCH' ? '#EA580C' : '#FFF7ED' },
                            ]}
                            onPress={() => setEvalPreviewFilter('NAME_MISMATCH')}
                          >
                            <Text
                              style={[
                                styles.sortPillText,
                                { color: evalPreviewFilter === 'NAME_MISMATCH' ? '#FFF' : '#C2410C' },
                              ]}
                            >
                              🟠 Ad-Soyad Uyuşmazlığı ({nameMismatchList.length})
                            </Text>
                          </TouchableOpacity>
                        </View>

                        {/* Sıralama Sekmeleri */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginVertical: 6, paddingVertical: 4, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Kart Sıralaması:</Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                            <TouchableOpacity
                              style={[styles.sortPill, evalCardSort === 'TXT' && styles.sortPillActive]}
                              onPress={() => setEvalCardSort('TXT')}
                            >
                              <Text style={[styles.sortPillText, evalCardSort === 'TXT' && { color: '#FFF' }]}>
                                📄 TXT Satır Sırası
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.sortPill, evalCardSort === 'NAME' && styles.sortPillActive]}
                              onPress={() => setEvalCardSort('NAME')}
                            >
                              <Text style={[styles.sortPillText, evalCardSort === 'NAME' && { color: '#FFF' }]}>
                                🔤 Ada Göre (A-Z)
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.sortPill, evalCardSort === 'NO' && styles.sortPillActive]}
                              onPress={() => setEvalCardSort('NO')}
                            >
                              <Text style={[styles.sortPillText, evalCardSort === 'NO' && { color: '#FFF' }]}>
                                🔢 Numaraya Göre
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.sortPill, evalCardSort === 'RANK' && styles.sortPillActive]}
                              onPress={() => setEvalCardSort('RANK')}
                            >
                              <Text style={[styles.sortPillText, evalCardSort === 'RANK' && { color: '#FFF' }]}>
                                🏆 Sınav Derecesine Göre
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        {displayedPreviewRows.length === 0 ? (
                          <Text style={{ padding: 12, color: '#64748B', fontSize: 12, textAlign: 'center' }}>
                            Bu filtrede sorunlu öğrenci kaydı bulunmuyor. ✅
                          </Text>
                        ) : (
                          <View style={{ maxHeight: 310 }}>
                            <ScrollView nestedScrollEnabled={true}>
                              {displayedPreviewRows.map((r) => {
                                const dupRowForCard = findDuplicatePreviewRow(r.lineIndex, r.ogrenciNo, r.studentId);
                                const hasIssue = r.hasMissingBooklet || !r.isMatchedInDb || r.isNameMismatch || Boolean(dupRowForCard);
                                const isSearchingThis = searchingStudentForLine === r.lineIndex;
                                return (
                                  <View
                                    key={r.lineIndex ?? r.id}
                                    style={[
                                      styles.previewRowCard,
                                      hasIssue && {
                                        backgroundColor: r.hasMissingBooklet || dupRowForCard ? '#FEF2F2' : '#FFFBEB',
                                        borderColor: r.hasMissingBooklet || dupRowForCard ? '#FCA5A5' : '#FCD34D',
                                      },
                                    ]}
                                  >
                                    {/* Durum Rozetleri ve Öneri */}
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#1E293B' }}>
                                          📄 TXT Satırı: #{Number(r.lineIndex ?? 0) + 1} · 🏆 Sınav Derecesi: #{r.okulSirasi ?? '-'}
                                        </Text>

                                        {r.isMatchedInDb ? (
                                          <View style={[styles.badge, { backgroundColor: '#DCFCE7' }]}>
                                            <Text style={[styles.badgeText, { color: '#15803D' }]}>✅ Sistemle Eşleşti</Text>
                                          </View>
                                        ) : (
                                          <View style={[styles.badge, { backgroundColor: '#FEF3C7' }]}>
                                            <Text style={[styles.badgeText, { color: '#B45309' }]}>
                                              ⚠️ Numara Sistemde Yok (TXT: "{r.rawOgrenciNo || 'Boş'}"
                                              {(() => {
                                                const txtCls = String(
                                                  r.rawSinif ||
                                                    (r.sinif && r.sinif !== '-' ? r.sinif : '') ||
                                                    sliceEvalLineRaw(evalCustomParams?.sinifBaslangic, evalCustomParams?.sinifUzunluk, r.orijinalSatir).trim()
                                                ).trim();
                                                return txtCls ? ` · Sınıf: "${txtCls}"` : '';
                                              })()}
                                              )
                                            </Text>
                                          </View>
                                        )}

                                        {dupRowForCard && (
                                          <View style={[styles.badge, { backgroundColor: '#FEE2E2' }]}>
                                            <Text style={[styles.badgeText, { color: '#DC2626' }]}>
                                              🔴 Mükerrer Öğrenci (#{Number(dupRowForCard.lineIndex ?? 0) + 1}. satır ile aynı!)
                                            </Text>
                                          </View>
                                        )}

                                        {r.isNameMismatch && (
                                          <View style={[styles.badge, { backgroundColor: '#FFEDD5' }]}>
                                            <Text style={[styles.badgeText, { color: '#C2410C' }]}>
                                              🟠 TXT Adı: "{r.rawAdSoyad}" ≠ Sistem: "{r.dbStudentName}"
                                            </Text>
                                          </View>
                                        )}

                                        {r.hasMissingBooklet && (
                                          <View style={[styles.badge, { backgroundColor: '#FEE2E2' }]}>
                                            <Text style={[styles.badgeText, { color: '#DC2626' }]}>
                                              🔴 Kitapçık Türü İşaretlenmemiş!
                                            </Text>
                                          </View>
                                        )}

                                        {/* Sistemden Öğrenci Seçme / Ada Göre Aratma Butonu */}
                                        <TouchableOpacity
                                          style={[
                                            styles.smallActionBtn,
                                            { backgroundColor: '#F0FDF4', borderColor: '#86EFAC', paddingVertical: 3 },
                                          ]}
                                          onPress={() => {
                                            if (isSearchingThis) {
                                              setSearchingStudentForLine(null);
                                            } else {
                                              setSearchingStudentForLine(r.lineIndex);
                                              setStudentSearchTerm(r.adSoyad || '');
                                              if (schoolStudents.length === 0) {
                                                fetchStudentsForSchool();
                                              }
                                            }
                                          }}
                                        >
                                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#15803D' }}>
                                            {isSearchingThis ? '✕ Aramayı Kapat' : '🔍 Sistemden Öğrenci Seç (Ada Göre Arat)'}
                                          </Text>
                                        </TouchableOpacity>

                                        {!r.isMatchedInDb && r.suggestedStudentNo && (
                                          <TouchableOpacity
                                            style={[styles.smallActionBtn, { backgroundColor: '#DBEAFE', paddingVertical: 3 }]}
                                            onPress={() => {
                                              handleAssignStudentToPreviewRow(r.lineIndex, {
                                                ogrenciNo: r.suggestedStudentNo,
                                                adSoyad: r.suggestedStudentName,
                                                sinif: r.suggestedStudentClass,
                                              });
                                            }}
                                          >
                                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#1E40AF' }}>
                                              💡 İsimden Eşleştir: {r.suggestedStudentNo} - {r.suggestedStudentName} ({r.suggestedStudentClass}) Uygula
                                            </Text>
                                          </TouchableOpacity>
                                        )}
                                      </View>

                                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#1D4ED8' }}>
                                        {r.toplamDogru}D · {r.toplamYanlis}Y · {r.toplamBos}B = {r.toplamNet} Net ({r.puan} Puan)
                                      </Text>
                                    </View>

                                    {/* Inline Sistem Öğrenci Arama ve Bağlama Kutusu */}
                                    {isSearchingThis && (
                                      <View
                                        style={{
                                          backgroundColor: '#F8FAFC',
                                          borderWidth: 1,
                                          borderColor: '#86EFAC',
                                          borderRadius: 8,
                                          padding: 8,
                                          marginBottom: 8,
                                        }}
                                      >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#166534', marginBottom: 4 }}>
                                          🔍 Sistemdeki Kayıtlı Öğrencilerden Seç ({schoolStudents.length > 0 ? `${schoolStudents.length} kayıtlı öğrenci` : 'yükleniyor...'}):
                                        </Text>
                                        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                                          <TextInput
                                            style={[styles.textInput, { flex: 1, height: 32, fontSize: 12 }]}
                                            placeholder="Öğrenci adı, soyadı veya numarası yazın..."
                                            value={studentSearchTerm}
                                            onChangeText={setStudentSearchTerm}
                                            autoFocus={true}
                                          />
                                          <TouchableOpacity
                                            style={[styles.smallActionBtn, { paddingVertical: 4 }]}
                                            onPress={() => setSearchingStudentForLine(null)}
                                          >
                                            <Text style={{ fontSize: 11, color: '#64748B' }}>✕ Kapat</Text>
                                          </TouchableOpacity>
                                        </View>

                                        {/* Eşleşen Sonuçlar */}
                                        {(() => {
                                          if (schoolStudents.length === 0) {
                                            return (
                                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                                                <ActivityIndicator size="small" color="#166534" />
                                                <Text style={{ fontSize: 11, color: '#166534', fontStyle: 'italic' }}>
                                                  Kayıtlı öğrenciler yükleniyor, lütfen bekleyin...
                                                </Text>
                                              </View>
                                            );
                                          }

                                          const normToken = (s: string) =>
                                            String(s || '')
                                              .toLocaleLowerCase('tr-TR')
                                              .replace(/i̇/g, 'i')
                                              .replace(/ı/g, 'i')
                                              .replace(/ğ/g, 'g')
                                              .replace(/ü/g, 'u')
                                              .replace(/ş/g, 's')
                                              .replace(/ö/g, 'o')
                                              .replace(/ç/g, 'c')
                                              .replace(/[^a-z0-9]/g, '');

                                          const term = studentSearchTerm.trim();
                                          const termNorm = normToken(term);
                                          const termDigits = term.replace(/^0+/, '').replace(/\D/g, '');

                                          const activeSelClassNorms =
                                            evalFilterClassesEnabled && evalSelectedClasses.length > 0
                                              ? new Set(evalSelectedClasses.map((c) => normToken(c)))
                                              : null;

                                          const filteredStudents = schoolStudents
                                            .filter((st: any) => {
                                              if (activeSelClassNorms) {
                                                const stCls1 = normToken(`${st.grade || st.sinif || ''}-${st.section || st.sube || ''}`);
                                                const stCls2 = normToken(st.className || '');
                                                if (!activeSelClassNorms.has(stCls1) && !activeSelClassNorms.has(stCls2)) {
                                                  return false;
                                                }
                                              }
                                              if (!term) return true;
                                              const sName = String(st.fullName || st.name || st.name_surname || st.adSoyad || '');
                                              const sNo = String(st.studentNumber || st.student_number || st.ogrenciNo || '');
                                              const sNoDigits = sNo.replace(/^0+/, '').replace(/\D/g, '');
                                              const sClass = `${st.grade || st.sinif || ''}${st.section || st.sube || ''} ${st.className || ''}`;

                                              const sNameNorm = normToken(sName);
                                              const sClassNorm = normToken(sClass);

                                              const matchesName = termNorm.length > 0 && sNameNorm.includes(termNorm);
                                              const matchesClass = termNorm.length > 0 && sClassNorm.includes(termNorm);
                                              const matchesNo =
                                                (termDigits.length > 0 && sNoDigits.includes(termDigits)) ||
                                                (termNorm.length > 0 && normToken(sNo).includes(termNorm));

                                              return matchesName || matchesClass || matchesNo;
                                            })
                                            .slice(0, 15);

                                          if (filteredStudents.length === 0) {
                                            return (
                                              <Text style={{ fontSize: 11, color: '#DC2626', marginTop: 6, fontStyle: 'italic' }}>
                                                "{studentSearchTerm}" ile eşleşen kayıtlı öğrenci bulunamadı.
                                              </Text>
                                            );
                                          }

                                          return (
                                            <View style={{ marginTop: 6, maxHeight: 150 }}>
                                              <ScrollView nestedScrollEnabled={true}>
                                                {filteredStudents.map((st: any) => {
                                                  const stNo = String(st.studentNumber || st.student_number || st.ogrenciNo || '').trim();
                                                  const stName = String(st.fullName || st.name || st.name_surname || st.adSoyad || '').trim();
                                                  const stClass = formatStudentClassForOptik(st) || 'Şubesiz';
                                                  const dupMatch = findDuplicatePreviewRow(r.lineIndex, stNo, st.id);

                                                  return (
                                                    <TouchableOpacity
                                                      key={st.id || `${stNo}_${stName}`}
                                                      style={{
                                                        paddingVertical: 5,
                                                        paddingHorizontal: 8,
                                                        borderBottomWidth: 1,
                                                        borderBottomColor: '#E2E8F0',
                                                        flexDirection: 'row',
                                                        justifyContent: 'space-between',
                                                        alignItems: 'center',
                                                        backgroundColor: dupMatch ? '#FFFBEB' : '#FFFFFF',
                                                      }}
                                                      onPress={() => {
                                                        handleAssignStudentToPreviewRow(r.lineIndex, {
                                                          ogrenciNo: stNo,
                                                          adSoyad: stName,
                                                          sinif: stClass !== 'Şubesiz' ? stClass : '',
                                                          studentId: st.id ? String(st.id) : undefined,
                                                        });
                                                      }}
                                                    >
                                                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flex: 1 }}>
                                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#0F172A' }}>
                                                          {stNo ? `${stNo} - ` : ''}{stName} ({stClass})
                                                        </Text>
                                                        {dupMatch && (
                                                          <View style={{ backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
                                                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#B45309' }}>
                                                              ⚠️ #{Number(dupMatch.lineIndex ?? 0) + 1}. satırda eşleşmiş
                                                            </Text>
                                                          </View>
                                                        )}
                                                      </View>
                                                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: dupMatch ? '#D97706' : '#15803D' }}>
                                                        {dupMatch ? 'Yine de Ata ⚠️' : 'Bu Öğrenciyi Ata ↵'}
                                                      </Text>
                                                    </TouchableOpacity>
                                                  );
                                                })}
                                              </ScrollView>
                                            </View>
                                          );
                                        })()}
                                      </View>
                                    )}

                                    {/* Satır Üzerinde Düzeltme Inputları (Öğr No, Ad Soyad, Sınıf, Kitapçık Seçici, Sil) */}
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                      <View style={{ width: 90 }}>
                                        <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>Öğrenci No</Text>
                                        <TextInput
                                          style={[styles.textInput, { paddingVertical: 4, fontSize: 12 }]}
                                          value={String(r.ogrenciNo || '')}
                                          onChangeText={(val) =>
                                            handleUpdatePreviewRowOverride(r.lineIndex, { ogrenciNo: val })
                                          }
                                        />
                                      </View>

                                      <View style={{ flex: 1, minWidth: 150 }}>
                                        <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>Ad Soyad</Text>
                                        <TextInput
                                          style={[styles.textInput, { paddingVertical: 4, fontSize: 12 }]}
                                          value={String(r.adSoyad || '')}
                                          onChangeText={(val) =>
                                            handleUpdatePreviewRowOverride(r.lineIndex, { adSoyad: val })
                                          }
                                        />
                                      </View>

                                      <View style={{ width: 76 }}>
                                        <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '700' }}>Sınıf/Şube</Text>
                                        <TextInput
                                          style={[styles.textInput, { paddingVertical: 4, fontSize: 12 }]}
                                          value={(() => {
                                            const cur = String(r.sinif || '').trim();
                                            if (!r.isMatchedInDb && (!cur || cur === '-')) {
                                              const txtFallback = String(
                                                r.rawSinif ||
                                                  sliceEvalLineRaw(
                                                    evalCustomParams?.sinifBaslangic,
                                                    evalCustomParams?.sinifUzunluk,
                                                    r.orijinalSatir
                                                  ).trim()
                                              ).trim();
                                              return txtFallback || cur;
                                            }
                                            return cur;
                                          })()}
                                          onChangeText={(val) =>
                                            handleUpdatePreviewRowOverride(r.lineIndex, { sinif: val })
                                          }
                                        />
                                      </View>

                                      <View>
                                        <Text style={{ fontSize: 10, color: r.hasMissingBooklet ? '#DC2626' : '#64748B', fontWeight: '700' }}>
                                          Kitapçık Türü
                                        </Text>
                                        <View style={{ flexDirection: 'row', gap: 4 }}>
                                          {['A', 'B', 'C', 'D'].map((bType) => {
                                            const isKitSel = r.kitapcikTuru === bType && !r.hasMissingBooklet;
                                            return (
                                              <TouchableOpacity
                                                key={bType}
                                                style={[
                                                  styles.bookletPickBtn,
                                                  isKitSel && styles.bookletPickBtnActive,
                                                  r.hasMissingBooklet && { borderColor: '#EF4444' },
                                                ]}
                                                onPress={() =>
                                                  handleUpdatePreviewRowOverride(r.lineIndex, { kitapcikTuru: bType })
                                                }
                                              >
                                                <Text
                                                  style={[
                                                    styles.bookletPickBtnText,
                                                    isKitSel && { color: '#FFFFFF' },
                                                  ]}
                                                >
                                                  {bType}
                                                </Text>
                                              </TouchableOpacity>
                                            );
                                          })}
                                        </View>
                                      </View>

                                      <TouchableOpacity
                                        style={[
                                          styles.smallActionBtn,
                                          { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', marginTop: 14 },
                                        ]}
                                        onPress={() => handleOpenStudentDetailModal(r)}
                                      >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                                          ✏️ Kodlamaları Gör & Düzenle
                                        </Text>
                                      </TouchableOpacity>

                                      <TouchableOpacity
                                        style={[
                                          styles.smallActionBtn,
                                          { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5', marginTop: 14 },
                                        ]}
                                        onPress={() => handleExcludePreviewLine(r.lineIndex)}
                                      >
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#DC2626' }}>
                                          🗑️ Sil / Hariç Tut
                                        </Text>
                                      </TouchableOpacity>
                                    </View>
                                  </View>
                                );
                              })}
                            </ScrollView>
                          </View>
                        )}
                      </>
                    );
                  })()}
                </View>
              )}

            </ScrollView>

            {/* SABİT FOOTER BUTON ÇUBUĞU */}
            <View style={[styles.modalBtnRow, { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12, marginTop: 6 }]}>
              <TouchableOpacity
                style={[styles.smallActionBtn, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', cursor: 'pointer' as any }]}
                onPress={() => handleRunEvaluation(false)}
                disabled={actionLoading}
              >
                <Text style={[styles.smallActionBtnText, { color: '#1D4ED8' }]}>
                  🔎 Önizle & Hataları Kontrol Et
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, { cursor: 'pointer' as any }]}
                onPress={() => handleRunEvaluation(true)}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    🎯 Değerlendir, Dereceleri ve Karneleri Kaydet
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {renderStudentReportModal()}
      {renderStudentDetailModal()}
      <MgtestBridgeModal
        visible={bridgeModalVisible}
        exam={bridgeExam}
        onClose={() => setBridgeModalVisible(false)}
        onBridgeUpdated={() => {
          loadInitialData();
          if (selectedExamId) loadExamAnalyticsAndResults(selectedExamId);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 8,
  },
  headerBanner: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 12,
  },
  headerBannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  headerBannerSub: {
    fontSize: 12,
    color: '#1D4ED8',
    marginTop: 4,
  },
  subTabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  subTabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  subTabBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  subTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  subTabTextActive: {
    color: '#FFFFFF',
  },
  topActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginVertical: 8,
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer' as any,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  smallActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    justifyContent: 'center',
    cursor: 'pointer' as any,
  },
  smallActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  emptyCardSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  examCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  examCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 10,
  },
  examTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  examMeta: {
    fontSize: 12,
    color: '#475569',
    marginTop: 3,
  },
  visibilityBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  visibilitySwitchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  visibilityLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  scoreBadge: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  scoreBadgeLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#E9D5FF',
  },
  scoreBadgeValue: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  studentSummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  statMiniBox: {
    flex: 1,
    minWidth: 90,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  statMiniVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  statMiniLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
    marginTop: 2,
  },
  rankingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 6,
  },
  rankChip: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  rankChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  lessonChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  lessonNetChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  lessonNetName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  lessonNetDetail: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
  },
  openReportBtn: {
    marginTop: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  openReportBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  examSelectorChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    marginRight: 8,
  },
  examSelectorChipActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1E40AF',
  },
  examSelectorChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  analyticsSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  analyticsSwitchBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  analyticsSwitchBtnActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  analyticsSwitchText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    marginBottom: 12,
  },
  classFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    marginRight: 6,
  },
  classFilterChipActive: {
    backgroundColor: '#2563EB',
  },
  classFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rankBadgeBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
    minWidth: 58,
  },
  rankBadgeNum: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  rankBadgeSub: {
    fontSize: 10,
    color: '#64748B',
  },
  resultStudentName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  resultStudentStats: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  karneBtn: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  karneBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  progressTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  classCompareRow: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kazanimRowCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
    gap: 8,
  },
  kazanimTopicTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  kazanimDescText: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
  },
  kazanimCountsText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 3,
  },
  questionStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalLargeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    width: '96%',
    maxWidth: 880,
  },
  modalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 10,
  },
  modalLargeTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalLargeSub: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  closeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  reportLessonBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  reportLessonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginBottom: 6,
  },
  reportLessonTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  reportLessonStats: {
    fontSize: 12,
    color: '#475569',
  },
  qCell: {
    width: 28,
    borderRadius: 6,
    paddingVertical: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qCellNum: {
    fontSize: 9,
    color: '#64748B',
  },
  qCellAns: {
    fontSize: 11,
    fontWeight: '800',
  },
  qCellKey: {
    fontSize: 9,
    color: '#94A3B8',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 8,
    marginBottom: 4,
  },
  textInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  fmtBox: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 10,
    padding: 10,
    marginVertical: 8,
  },
  coordGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  coordItem: {
    flex: 1,
    minWidth: 155,
    backgroundColor: '#F8FAFC',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  compactNumInput: {
    width: 68,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    textAlign: 'center',
  },
  coordTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  lessonKeyCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  modalCancelBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    justifyContent: 'center',
    cursor: 'pointer' as any,
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  sortToolbarBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    cursor: 'pointer' as any,
  },
  sortPillActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1E40AF',
  },
  sortPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  exportActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 6,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tableHeaderRowTop: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderTopWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#CBD5E1',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    overflow: 'hidden',
  },
  tCell: {
    paddingVertical: 8,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#CBD5E1',
  },
  tHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E293B',
  },
  tHeaderSubText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tLessonGroupHeader: {
    backgroundColor: '#EFF6FF',
    borderRightWidth: 1,
    borderRightColor: '#CBD5E1',
    justifyContent: 'space-between',
  },
  tLessonGroupTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#1E3A8A',
    paddingHorizontal: 4,
  },
  tLessonSubRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  tSubCell: {
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  tSubHeaderText: {
    fontSize: 10,
    fontWeight: '800',
  },
  tableDataRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    alignItems: 'center',
  },
  tDataCell: {
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#F1F5F9',
  },
  deleteRowMiniBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evalClassFilterBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  previewContainerBox: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
  },
  previewRowCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  bookletPickBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookletPickBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  bookletPickBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
});

