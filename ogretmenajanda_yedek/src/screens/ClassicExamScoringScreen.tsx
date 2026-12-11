import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  ActivityIndicator,
  Modal,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as XLSX from 'xlsx';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getActiveTeacherName } from '../utils/roleService';
import { getActiveUserSession } from '../services/apiClient';
import { getClasses } from '../database/operations/classOperations';
import { getStudentsByClass } from '../database/operations/studentOperations';
import { getActiveSchool, School } from '../database/operations/schoolOperations';
import { getCourses, getWeeklySchedule } from '../database/operations/scheduleOperations';
import { getSchoolTeacherAssignments } from '../database/operations/schoolCodeOperations';
import { saveAndShareWorkbook } from '../utils/excelService';
import {
  getClassicExamConfig,
  saveClassicExamConfig,
  getClassicExamScores,
  saveClassicExamStudentScores,
  pullClassicExamsFromServer,
  getAllSavedClassicExamConfigs,
  deleteClassicExamConfig,
  deleteAllClassicExamConfigs,
  CLASSIC_EXAM_TYPE_OPTIONS,
  ClassicExamSlotType,
  SavedClassicExamSummary,
  buildStandardExamTitle,
  getExamTypeLabel,
} from '../database/operations/classicExamOperations';
import { ClassItem, Student } from '../types';
import {
  buildTransferRows,
  generateWindowsKeyboardRobotBat,
  generateEOkulBookmarkletCode,
  downloadTextFileOnWeb,
  TransferMode,
  ZeroScoreBehavior,
  AdvanceKeyType,
} from '../utils/eOkulKeyboardTransfer';

export const ClassicExamScoringScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const [activeSchool, setActiveSchool] = useState<School | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  // Öğretmenin Girdiği Dersler Listesi (Dropdown için)
  const [teacherCourses, setTeacherCourses] = useState<string[]>([]);
  const [classCoursesMap, setClassCoursesMap] = useState<Record<number, string[]>>({});
  const [courseDropdownVisible, setCourseDropdownVisible] = useState<boolean>(false);
  const [customCourseInput, setCustomCourseInput] = useState<string>('');

  // Dönem (1. Dönem / 2. Dönem), Sınav Türü (1. Yazılı, 2. Yazılı vb.) ve Ders Adı
  const [selectedTerm, setSelectedTerm] = useState<number>(1);
  const [selectedExamType, setSelectedExamType] = useState<ClassicExamSlotType>('exam1');
  const [examTitle, setExamTitle] = useState<string>(buildStandardExamTitle(1, 'exam1'));
  const [courseName, setCourseName] = useState<string>('');

  // Öğretmenin Daha Önce Kaydettiği Tüm Sınavlar Listesi
  const [savedExams, setSavedExams] = useState<SavedClassicExamSummary[]>([]);
  const [savedExamsModalVisible, setSavedExamsModalVisible] = useState<boolean>(false);

  // Soru Sayısı ve Tavan Puanları (Varsayılan: 10 Soru, Her Biri 10 Puan)
  const DEFAULT_QUESTION_COUNT = 10;
  const getDefaultMaxScores = () => [10, 10, 10, 10, 10, 10, 10, 10, 10, 10];

  const [questionCount, setQuestionCount] = useState<number>(DEFAULT_QUESTION_COUNT);
  const [questionCountInput, setQuestionCountInput] = useState<string>(String(DEFAULT_QUESTION_COUNT));
  const [questionMaxScores, setQuestionMaxScores] = useState<number[]>(getDefaultMaxScores);

  // Öğrenciler ve Not Giriş Matrisi: { [studentId]: { [qIndex]: score } }
  const [students, setStudents] = useState<Student[]>([]);
  const [studentScores, setStudentScores] = useState<Record<number, Record<number, number>>>({});
  const [absentStudentIds, setAbsentStudentIds] = useState<Record<number, boolean>>({});
  const [loadingStudents, setLoadingStudents] = useState<boolean>(false);
  const [savingDatabase, setSavingDatabase] = useState<boolean>(false);

  // Öğrenci & Veli Paylaşım İzinleri (Öğretmen Karar Verir)
  const [isSharedWithStudent, setIsSharedWithStudent] = useState<boolean>(false);
  const [isSharedWithParent, setIsSharedWithParent] = useState<boolean>(false);

  // Her şubenin kendi soru sayısı, puanlama cetveli ve notlarını bağımsız tutan önbellek
  const classDraftsRef = useRef<
    Record<
      string,
      {
        questionCount: number;
        questionMaxScores: number[];
        studentScores: Record<number, Record<number, number>>;
        isSharedWithStudent: boolean;
        isSharedWithParent: boolean;
      }
    >
  >({});
  const loadedClassKeyRef = useRef<string | null>(null);
  const getDraftKey = (clsId: number, course: string, title: string) =>
    `${clsId}__${course.trim()}__${title.trim()}`;

  // Soru/Puan Şablonunu Başka Şubelere Kopyalama Modalı
  const [copyModalVisible, setCopyModalVisible] = useState<boolean>(false);
  const [targetClassIds, setTargetClassIds] = useState<number[]>([]);

  // Rapor Alma Modalı (Excel / PDF & Şube Seçimi)
  const [reportModalVisible, setReportModalVisible] = useState<boolean>(false);
  const [reportType, setReportType] = useState<'excel' | 'pdf'>('excel');
  const [reportSelectedClassIds, setReportSelectedClassIds] = useState<number[]>([]);
  const [generatingReport, setGeneratingReport] = useState<boolean>(false);

  // Web-only: e-Okul / Dış Sistem Klavye Robotu & Otomatik Aktarım Modalı
  const [eOkulModalVisible, setEOkulModalVisible] = useState<boolean>(false);
  const [eOkulInfoVisible, setEOkulInfoVisible] = useState<boolean>(false);
  const [eOkulMode, setEOkulMode] = useState<TransferMode>('questions_only');
  const [eOkulZeroBehavior, setEOkulZeroBehavior] = useState<ZeroScoreBehavior>('write_zero');
  const [eOkulCellKey, setEOkulCellKey] = useState<AdvanceKeyType>('TAB');
  const [eOkulRowEndKey, setEOkulRowEndKey] = useState<AdvanceKeyType>('TAB');
  const [eOkulExtraTabs, setEOkulExtraTabs] = useState<number>(0);
  const [eOkulDelayMs, setEOkulDelayMs] = useState<number>(150);
  const [eOkulRangeStart, setEOkulRangeStart] = useState<string>('1');
  const [eOkulRangeEnd, setEOkulRangeEnd] = useState<string>('');
  const [eOkulCopyFeedback, setEOkulCopyFeedback] = useState<string | null>(null);

  // Hızlı Öğrenci Bul & Puan Gir Alanı State'leri
  const [quickNoInput, setQuickNoInput] = useState<string>('');
  const [quickNameInput, setQuickNameInput] = useState<string>('');
  const [quickMatchedStudent, setQuickMatchedStudent] = useState<Student | null>(null);
  const [quickSuggestions, setQuickSuggestions] = useState<Student[]>([]);
  const [quickScores, setQuickScores] = useState<Record<number, string>>({});
  const [quickAbsent, setQuickAbsent] = useState<boolean>(false);
  const [quickFeedback, setQuickFeedback] = useState<string | null>(null);
  const [serverSyncTick, setServerSyncTick] = useState<number>(0);
  const leftVertScrollRef = useRef<ScrollView>(null);
  const rightVertScrollRef = useRef<ScrollView>(null);
  const isSyncingVertRef = useRef<'L' | 'R' | null>(null);

  // Kayıtlı sınavlar listesini yenile
  const refreshSavedExamsList = async (schoolIdParam?: number) => {
    try {
      const list = await getAllSavedClassicExamConfigs(schoolIdParam ?? activeSchool?.id);
      setSavedExams(list);
      return list;
    } catch {
      return [];
    }
  };

  // Başlangıçta okul, sınıflar, öğretmenin girdiği dersler ve kayıtlı sınavları çek
  useEffect(() => {
    (async () => {
      const sch = await getActiveSchool();
      setActiveSchool(sch);
      const cls = await getClasses();
      setClasses(cls);
      const firstClassId = cls.length > 0 ? cls[0].id : null;
      if (firstClassId) {
        setSelectedClassId(firstClassId);
        setReportSelectedClassIds([firstClassId]);
      }

      // Öğretmenin girdiği dersleri topla (Haftalık ders programı + öğretmen atamaları + ders havuzu + kayıtlı sınavlar)
      const uniqueCoursesSet = new Set<string>();
      const byClassMap: Record<number, string[]> = {};
      const addCourse = (name?: string | null, cId?: number | null) => {
        const clean = (name || '').trim();
        if (!clean) return;
        uniqueCoursesSet.add(clean);
        if (cId) {
          if (!byClassMap[cId]) byClassMap[cId] = [];
          if (!byClassMap[cId].includes(clean)) byClassMap[cId].push(clean);
        }
      };

      try {
        const weekly = await getWeeklySchedule();
        weekly.forEach((slot) => {
          if (slot.course_name) {
            addCourse(slot.course_name, slot.class_id);
          }
        });
      } catch {}

      try {
        const teacherName = await getActiveTeacherName();
        if (sch?.id) {
          const assignments = await getSchoolTeacherAssignments(sch.id, teacherName || undefined);
          assignments.forEach((a) => {
            if (a.course_name) addCourse(a.course_name, a.class_id);
          });
        }
      } catch {}

      try {
        const session = await getActiveUserSession();
        if (session?.assignedLessons && Array.isArray(session.assignedLessons)) {
          session.assignedLessons.forEach((l: string) => addCourse(l));
        }
      } catch {}

      try {
        const allCourses = await getCourses();
        allCourses.forEach((c) => addCourse(c.name));
      } catch {}

      const synced = await pullClassicExamsFromServer(sch?.id, sch?.code);
      const savedList = await refreshSavedExamsList(sch?.id);
      if (synced > 0) {
        setServerSyncTick((t) => t + 1);
      }
      savedList.forEach((ex) => addCourse(ex.courseName, ex.classId));

      const finalCourses = Array.from(uniqueCoursesSet);
      setTeacherCourses(finalCourses);
      setClassCoursesMap(byClassMap);

      // Varsayılan ders adı: Önce ilk şubede girdiği ders, yoksa öğretmenin ilk dersi
      if (firstClassId && byClassMap[firstClassId] && byClassMap[firstClassId].length > 0) {
        setCourseName(byClassMap[firstClassId][0]);
      } else if (finalCourses.length > 0) {
        setCourseName(finalCourses[0]);
      } else {
        setCourseName('Matematik');
      }
    })();
  }, []);

  // Dönem veya Sınav Türü değiştirildiğinde aktif taslağı koru ve standart başlığı güncelle
  const handleSelectTerm = (newTerm: number) => {
    if (newTerm === selectedTerm) return;
    if (selectedClassId && courseName) {
      const prevKey = getDraftKey(selectedClassId, courseName, examTitle);
      classDraftsRef.current[prevKey] = {
        questionCount,
        questionMaxScores: [...questionMaxScores],
        studentScores,
        isSharedWithStudent,
        isSharedWithParent,
      };
    }
    const nextTitle = buildStandardExamTitle(newTerm, selectedExamType);
    setSelectedTerm(newTerm);
    setExamTitle(nextTitle);
  };

  const handleSelectExamType = (newType: ClassicExamSlotType) => {
    if (newType === selectedExamType) return;
    if (selectedClassId && courseName) {
      const prevKey = getDraftKey(selectedClassId, courseName, examTitle);
      classDraftsRef.current[prevKey] = {
        questionCount,
        questionMaxScores: [...questionMaxScores],
        studentScores,
        isSharedWithStudent,
        isSharedWithParent,
      };
    }
    const nextTitle = buildStandardExamTitle(selectedTerm, newType);
    setSelectedExamType(newType);
    setExamTitle(nextTitle);
  };

  // Kayıtlı bir sınavı seçip ekrana yükle (görüntüleme ve düzenleme için)
  const handleLoadSavedExam = (item: SavedClassicExamSummary) => {
    if (selectedClassId && courseName) {
      const prevKey = getDraftKey(selectedClassId, courseName, examTitle);
      classDraftsRef.current[prevKey] = {
        questionCount,
        questionMaxScores: [...questionMaxScores],
        studentScores,
        isSharedWithStudent,
        isSharedWithParent,
      };
    }
    // Hedef sınavın veritabanındaki güncel halini çekmesi için önbelleği temizle
    const targetKey = getDraftKey(item.classId, item.courseName, item.examTitle);
    delete classDraftsRef.current[targetKey];

    setSelectedClassId(item.classId);
    setCourseName(item.courseName);
    setSelectedTerm(item.term || 1);
    setSelectedExamType((item.examType as ClassicExamSlotType) || 'exam1');
    setExamTitle(item.examTitle);
    setSavedExamsModalVisible(false);
  };

  // Kayıtlı bir sınavı tamamen sil (notlar ve dönem çizelgesindeki karşılığıyla birlikte)
  const handleDeleteSavedExam = (item: SavedClassicExamSummary) => {
    const confirmDelete = async () => {
      try {
        await deleteClassicExamConfig(item.id);
        const key = getDraftKey(item.classId, item.courseName, item.examTitle);
        delete classDraftsRef.current[key];

        // Eğer silinen sınav şu an ekranda açık olan sınavsa ekranı sıfırla
        if (
          selectedClassId === item.classId &&
          courseName.trim() === item.courseName.trim() &&
          examTitle.trim() === item.examTitle.trim()
        ) {
          const stdMax = getDefaultMaxScores();
          setQuestionCount(DEFAULT_QUESTION_COUNT);
          setQuestionCountInput(String(DEFAULT_QUESTION_COUNT));
          setQuestionMaxScores(stdMax);
          setStudentScores({});
          setIsSharedWithStudent(false);
          setIsSharedWithParent(false);
          classDraftsRef.current[key] = {
            questionCount: DEFAULT_QUESTION_COUNT,
            questionMaxScores: [...stdMax],
            studentScores: {},
            isSharedWithStudent: false,
            isSharedWithParent: false,
          };
        }

        await refreshSavedExamsList();
        Alert.alert('Silindi', `${item.className} - ${item.courseName} (${item.examTitle}) sınav kaydı tamamen silindi.`);
      } catch (e: any) {
        Alert.alert('Hata', 'Sınav silinirken hata oluştu: ' + e?.message);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`${item.className} - ${item.courseName} (${item.examTitle}) sınav kaydını ve öğrenci puanlarını tamamen silmek istediğinize emin misiniz?`)) {
        confirmDelete();
      }
    } else {
      Alert.alert(
        'Sınav Kaydını Sil',
        `${item.className} - ${item.courseName} (${item.examTitle}) sınav kaydını ve öğrenci puanlarını tamamen silmek istediğinize emin misiniz?`,
        [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Tamamen Sil', style: 'destructive', onPress: confirmDelete },
        ]
      );
    }
  };

  // Tüm kayıtlı sınavları topluca sil (Yeni eğitim öğretim yılına geçerken temizlik için)
  const handleDeleteAllSavedExams = () => {
    if (savedExams.length === 0) return;

    const confirmDeleteAll = async () => {
      try {
        const deletedCount = await deleteAllClassicExamConfigs(activeSchool?.id);
        classDraftsRef.current = {};
        const stdMax = getDefaultMaxScores();
        setQuestionCount(DEFAULT_QUESTION_COUNT);
        setQuestionCountInput(String(DEFAULT_QUESTION_COUNT));
        setQuestionMaxScores(stdMax);
        setStudentScores({});
        setIsSharedWithStudent(false);
        setIsSharedWithParent(false);
        await refreshSavedExamsList();
        setSavedExamsModalVisible(false);
        Alert.alert('Temizlendi', `${deletedCount} adet kayıtlı sınav ve tüm puanları veritabanından tamamen silindi.`);
      } catch (e: any) {
        Alert.alert('Hata', 'Toplu silme sırasında hata oluştu: ' + e?.message);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Kayıtlı olan TÜM (${savedExams.length} adet) sınavı ve puanlarını veritabanından kalıcı olarak silmek istediğinize emin misiniz?`)) {
        confirmDeleteAll();
      }
    } else {
      Alert.alert(
        'Tüm Sınavları Temizle',
        `Kayıtlı olan TÜM (${savedExams.length} adet) sınavı ve puanlarını veritabanından kalıcı olarak silmek istediğinize emin misiniz? (Yeni eğitim yılına geçerken yer açmak için kullanılır)`,
        [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Tümünü Sil', style: 'destructive', onPress: confirmDeleteAll },
        ]
      );
    }
  };

  // Aktif şube üzerinde yapılan soru sayısı, puanlama veya not değişikliklerini sadece o şubenin taslağına kaydet
  useEffect(() => {
    if (!selectedClassId || loadingStudents) return;
    const key = getDraftKey(selectedClassId, courseName, examTitle);
    if (loadedClassKeyRef.current !== key) return;
    classDraftsRef.current[key] = {
      questionCount,
      questionMaxScores: [...questionMaxScores],
      studentScores,
      isSharedWithStudent,
      isSharedWithParent,
    };
  }, [
    selectedClassId,
    courseName,
    examTitle,
    questionCount,
    questionMaxScores,
    studentScores,
    isSharedWithStudent,
    isSharedWithParent,
    loadingStudents,
  ]);

  // Seçilen sınıf veya sınav başlığı/ders değiştiğinde kayıtlı sınav ayarlarını ve notları veritabanından çek
  useEffect(() => {
    if (!selectedClassId) return;

    let isMounted = true;
    setLoadingStudents(true);
    const currentKey = getDraftKey(selectedClassId, courseName, examTitle);

    (async () => {
      try {
        const stList = await getStudentsByClass(selectedClassId);
        if (!isMounted) return;
        setStudents(stList);

        // 1. Önce bu oturumda bu şube için bellekte (taslakta) veri var mı kontrol et
        const existingDraft = classDraftsRef.current[currentKey];
        if (existingDraft) {
          setQuestionCount(existingDraft.questionCount);
          setQuestionCountInput(String(existingDraft.questionCount));
          setQuestionMaxScores([...existingDraft.questionMaxScores]);
          setStudentScores(existingDraft.studentScores || {});
          setIsSharedWithStudent(existingDraft.isSharedWithStudent);
          setIsSharedWithParent(existingDraft.isSharedWithParent);
          loadedClassKeyRef.current = currentKey;
          return;
        }

        // 2. Veritabanında bu sınıf + ders + sınav başlığı için kayıtlı config var mı?
        const cfg = await getClassicExamConfig(selectedClassId, courseName, examTitle);
        if (!isMounted) return;

        if (cfg) {
          let loadedQCount = DEFAULT_QUESTION_COUNT;
          let loadedMaxScores = getDefaultMaxScores();
          try {
            const parsedMax = JSON.parse(cfg.questionMaxScoresJson);
            if (Array.isArray(parsedMax) && parsedMax.length > 0) {
              loadedQCount = cfg.questionCount;
              loadedMaxScores = parsedMax;
            }
          } catch {}

          const savedScores = cfg.id ? (await getClassicExamScores(cfg.id)) || {} : {};
          if (!isMounted) return;

          setQuestionCount(loadedQCount);
          setQuestionCountInput(String(loadedQCount));
          setQuestionMaxScores(loadedMaxScores);
          setIsSharedWithStudent(cfg.isSharedWithStudent);
          setIsSharedWithParent(cfg.isSharedWithParent);
          setStudentScores(savedScores);

          classDraftsRef.current[currentKey] = {
            questionCount: loadedQCount,
            questionMaxScores: [...loadedMaxScores],
            studentScores: savedScores,
            isSharedWithStudent: cfg.isSharedWithStudent,
            isSharedWithParent: cfg.isSharedWithParent,
          };
          loadedClassKeyRef.current = currentKey;
        } else {
          // 3. Şablon aktarımı veya kaydı olmayan şubeler standart 10 soru / 10'ar puan (10/10) ile başlar
          const stdMax = getDefaultMaxScores();
          setQuestionCount(DEFAULT_QUESTION_COUNT);
          setQuestionCountInput(String(DEFAULT_QUESTION_COUNT));
          setQuestionMaxScores(stdMax);
          setStudentScores({});
          setIsSharedWithStudent(false);
          setIsSharedWithParent(false);

          classDraftsRef.current[currentKey] = {
            questionCount: DEFAULT_QUESTION_COUNT,
            questionMaxScores: [...stdMax],
            studentScores: {},
            isSharedWithStudent: false,
            isSharedWithParent: false,
          };
          loadedClassKeyRef.current = currentKey;
        }
      } catch (e) {
        // console.warn('Sınav verisi çekilirken hata:', e);
      } finally {
        if (isMounted) setLoadingStudents(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [selectedClassId, courseName, examTitle, serverSyncTick]);

  // Soru Sayısını Güncelleme (1 ile 40 arasında)
  const updateQuestionCount = (newCount: number) => {
    const clamped = Math.max(1, Math.min(newCount, 40));
    setQuestionCount(clamped);
    setQuestionCountInput(String(clamped));
    setQuestionMaxScores((prev) => {
      const next = [...prev];
      if (clamped > prev.length) {
        for (let i = prev.length; i < clamped; i++) {
          next.push(10);
        }
      } else {
        next.length = clamped;
      }
      return next;
    });
  };

  // Soru Sayısı Manuel Metin Girişi
  const handleQuestionCountInputBlur = () => {
    const parsed = parseInt(questionCountInput, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 40) {
      updateQuestionCount(parsed);
    } else {
      setQuestionCountInput(String(questionCount));
    }
  };

  // Bir sorunun tavan puanını güncelle
  const handleMaxScoreChange = (qIndex: number, valStr: string) => {
    const num = parseInt(valStr, 10) || 0;
    setQuestionMaxScores((prev) => {
      const next = [...prev];
      next[qIndex] = Math.max(0, num);
      return next;
    });
  };

  // Bir öğrencinin belirli bir soru puanını güncelle
  const handleScoreChange = (studentId: number, qIndex: number, valStr: string) => {
    const num = valStr.trim() === '' ? 0 : parseInt(valStr, 10) || 0;
    const maxScore = questionMaxScores[qIndex] || 10;
    const clamped = Math.min(Math.max(0, num), maxScore);

    setStudentScores((prev) => {
      const currStudent = { ...(prev[studentId] || {}) };
      currStudent[qIndex] = clamped;
      return {
        ...prev,
        [studentId]: currStudent,
      };
    });
  };

  // Aktif sınıftaki tüm öğrencilerin tüm soru kutucuklarını tavan puanıyla doldur (Girmedi işaretliler hariç)
  const handleFillAllMaxScores = () => {
    if (students.length === 0) return;
    setStudentScores((prev) => {
      const filled: Record<number, Record<number, number>> = { ...prev };
      students.forEach((st) => {
        if (absentStudentIds[st.id]) return;
        const row: Record<number, number> = {};
        for (let q = 0; q < questionCount; q++) {
          row[q] = questionMaxScores[q] ?? 10;
        }
        filled[st.id] = row;
      });
      return filled;
    });
  };

  // Öğrenci "Girmedi" (G) kutucuğunu aç/kapat
  const handleToggleAbsentStudent = (studentId: number) => {
    setAbsentStudentIds((prev) => ({
      ...prev,
      [studentId]: !prev[studentId],
    }));
  };

  // Eşleşen öğrencinin mevcut girilmiş notlarını ve Girmedi durumunu hızlı kutulara doldur
  const loadQuickFieldsForStudent = (st: Student | null) => {
    if (!st) {
      setQuickScores({});
      setQuickAbsent(false);
      return;
    }
    setQuickAbsent(!!absentStudentIds[st.id]);
    const existing = studentScores[st.id];
    const nextScores: Record<number, string> = {};
    if (existing) {
      for (let q = 0; q < questionCount; q++) {
        if (existing[q] !== undefined) {
          nextScores[q] = String(existing[q]);
        }
      }
    }
    setQuickScores(nextScores);
  };

  // Hızlı Öğrenci Bul & Puan Gir: Numaraya göre arama
  const handleQuickNoChange = (txt: string) => {
    setQuickNoInput(txt);
    setQuickFeedback(null);
    const clean = txt.trim();
    if (!clean) {
      setQuickMatchedStudent(null);
      setQuickSuggestions([]);
      setQuickNameInput('');
      loadQuickFieldsForStudent(null);
      return;
    }
    const exact = students.find((s) => String(s.student_number || '').trim() === clean);
    const matches = students.filter((s) => String(s.student_number || '').trim().startsWith(clean));
    const chosen = exact || (matches.length === 1 ? matches[0] : matches[0] || null);
    setQuickMatchedStudent(chosen);
    setQuickSuggestions(matches.length > 1 ? matches.slice(0, 5) : []);
    if (chosen) {
      setQuickNameInput(`${chosen.first_name} ${chosen.last_name}`.trim());
      loadQuickFieldsForStudent(chosen);
    } else {
      setQuickNameInput('');
      loadQuickFieldsForStudent(null);
    }
  };

  // Hızlı Öğrenci Bul & Puan Gir: Ad Soyada göre arama
  const handleQuickNameChange = (txt: string) => {
    setQuickNameInput(txt);
    setQuickFeedback(null);
    const q = txt.trim().toLocaleLowerCase('tr-TR');
    if (!q) {
      setQuickMatchedStudent(null);
      setQuickSuggestions([]);
      setQuickNoInput('');
      loadQuickFieldsForStudent(null);
      return;
    }
    const matches = students.filter((s) =>
      `${s.first_name} ${s.last_name}`.toLocaleLowerCase('tr-TR').includes(q)
    );
    const chosen = matches[0] || null;
    setQuickMatchedStudent(chosen);
    setQuickSuggestions(matches.length > 1 ? matches.slice(0, 5) : []);
    if (chosen) {
      setQuickNoInput(String(chosen.student_number || ''));
      loadQuickFieldsForStudent(chosen);
    } else {
      setQuickNoInput('');
      loadQuickFieldsForStudent(null);
    }
  };

  // Öneri çipinden öğrenci seç
  const handlePickQuickSuggestion = (st: Student) => {
    setQuickMatchedStudent(st);
    setQuickNoInput(String(st.student_number || ''));
    setQuickNameInput(`${st.first_name} ${st.last_name}`.trim());
    setQuickSuggestions([]);
    setQuickFeedback(null);
    loadQuickFieldsForStudent(st);
  };

  // Hızlı giriş kutucuklarından birini güncelle
  const handleQuickScoreChange = (qIdx: number, valStr: string) => {
    if (valStr.trim() === '') {
      setQuickScores((prev) => ({ ...prev, [qIdx]: '' }));
      return;
    }
    const num = parseInt(valStr, 10);
    if (isNaN(num)) return;
    const maxScore = questionMaxScores[qIdx] || 10;
    const clamped = Math.min(Math.max(0, num), maxScore);
    setQuickScores((prev) => ({ ...prev, [qIdx]: String(clamped) }));
  };

  // Hızlı girilen değerleri yukarıdaki eşleşen öğrenciye aktar
  const handleApplyQuickEntry = () => {
    if (!quickMatchedStudent) {
      Alert.alert('Öğrenci Bulunamadı', 'Lütfen geçerli bir okul numarası veya ad soyad giriniz.');
      return;
    }
    const targetId = quickMatchedStudent.id;
    const targetLabel = `${quickMatchedStudent.student_number || ''} ${quickMatchedStudent.first_name} ${quickMatchedStudent.last_name}`.trim();

    if (quickAbsent) {
      setAbsentStudentIds((prev) => ({ ...prev, [targetId]: true }));
    } else {
      setAbsentStudentIds((prev) => ({ ...prev, [targetId]: false }));
      setStudentScores((prev) => {
        const nextRow: Record<number, number> = { ...(prev[targetId] || {}) };
        for (let q = 0; q < questionCount; q++) {
          const raw = quickScores[q];
          if (raw !== undefined && raw.trim() !== '') {
            const maxScore = questionMaxScores[q] || 10;
            nextRow[q] = Math.min(Math.max(0, parseInt(raw, 10) || 0), maxScore);
          } else {
            nextRow[q] = 0;
          }
        }
        return { ...prev, [targetId]: nextRow };
      });
    }

    setQuickNoInput('');
    setQuickNameInput('');
    setQuickMatchedStudent(null);
    setQuickSuggestions([]);
    setQuickScores({});
    setQuickAbsent(false);
    setQuickFeedback(`✅ ${targetLabel} güncellendi`);
  };

  // Öğrencinin Toplam Puanını Hesapla
  const getStudentTotal = (studentId: number): number => {
    const s = studentScores[studentId];
    if (!s) return 0;
    let total = 0;
    for (let i = 0; i < questionCount; i++) {
      total += s[i] || 0;
    }
    return total;
  };

  // Sınav Toplam Tavan Puanı
  const totalExamMax = useMemo(() => {
    return questionMaxScores.reduce((acc, curr) => acc + (curr || 0), 0);
  }, [questionMaxScores]);

  // Soru Bazında İstatistikler (Soru Ortalaması ve Başarı Yüzdesi)
  const questionAnalytics = useMemo(() => {
    if (students.length === 0) return [];
    const stats = [];

    for (let q = 0; q < questionCount; q++) {
      const max = questionMaxScores[q] || 10;
      let totalObtained = 0;
      students.forEach((st) => {
        const sc = studentScores[st.id]?.[q] || 0;
        totalObtained += sc;
      });

      const avg = totalObtained / students.length;
      const successRate = max > 0 ? (avg / max) * 100 : 0;

      stats.push({
        qNum: q + 1,
        maxScore: max,
        avgScore: Number(avg.toFixed(1)),
        successRate: Number(successRate.toFixed(1)),
      });
    }

    return stats;
  }, [students, questionCount, questionMaxScores, studentScores]);

  // Sınıf Genel Ortalaması
  const classGeneralAverage = useMemo(() => {
    if (students.length === 0) return 0;
    let sum = 0;
    students.forEach((st) => {
      sum += getStudentTotal(st.id);
    });
    return Number((sum / students.length).toFixed(1));
  }, [students, studentScores, questionCount]);

  // VERİTABANINA KAYDET (Öğretmen, Öğrenci & Veli Görünürlük Tercihleriyle)
  const handleSaveToDatabase = async () => {
    if (!selectedClassId) {
      Alert.alert('Uyarı', 'Lütfen bir sınıf seçiniz.');
      return;
    }
    if (!courseName.trim()) {
      Alert.alert('Uyarı', 'Lütfen listeden bir ders seçiniz.');
      return;
    }

    setSavingDatabase(true);
    try {
      // 1. Sınav Ayarlarını Kaydet / Güncelle
      const configId = await saveClassicExamConfig({
        schoolId: activeSchool?.id,
        classId: selectedClassId,
        courseName,
        examTitle,
        term: selectedTerm,
        examType: selectedExamType,
        questionCount,
        questionMaxScoresJson: JSON.stringify(questionMaxScores),
        isSharedWithStudent,
        isSharedWithParent,
      });

      // 2. Öğrenci Puanlarını Kaydet, Dönemlik Not Durumu ve Portal Senkronizasyonu Yap
      await saveClassicExamStudentScores(configId, studentScores, {
        schoolId: activeSchool?.id,
        schoolCode: activeSchool?.code,
        classId: selectedClassId,
        className: classes.find((c) => c.id === selectedClassId)?.name,
        courseName,
        examTitle,
        term: selectedTerm,
        examType: selectedExamType,
        questionCount,
        questionMaxScores,
        isSharedWithStudent,
        isSharedWithParent,
        absentStudentIds,
        students: students.map((s) => ({
          id: s.id,
          studentNumber: s.student_number,
          fullName: `${s.first_name} ${s.last_name}`.trim(),
        })),
      });

      await refreshSavedExamsList();

      Alert.alert(
        'Başarılı',
        `${courseName} (${selectedTerm}. Dönem - ${getExamTypeLabel(selectedExamType)}) notları ve soru dağılımı başarıyla kaydedildi.${
          isSharedWithStudent || isSharedWithParent
            ? '\n\nNotlar ve soru puan dağılımı öğrenci / veli görüntülemesine AÇILDI.'
            : '\n\nNotlar yalnızca öğretmen panelinde saklanmaktadır (öğrenci/veli kapalı).'
        }`
      );
    } catch (e: any) {
      Alert.alert('Hata', 'Kayıt sırasında hata oluştu: ' + (e?.message || e));
    } finally {
      setSavingDatabase(false);
    }
  };

  // Soru Sayısı ve Puanlama Şablonunu Başka Şubelere Kopyala
  const handleCopyTemplateToClasses = async () => {
    if (targetClassIds.length === 0) {
      Alert.alert('Uyarı', 'Lütfen en az bir hedef şube seçiniz.');
      return;
    }

    try {
      for (const targetId of targetClassIds) {
        await saveClassicExamConfig({
          schoolId: activeSchool?.id,
          classId: targetId,
          courseName,
          examTitle,
          term: selectedTerm,
          examType: selectedExamType,
          questionCount,
          questionMaxScoresJson: JSON.stringify(questionMaxScores),
          isSharedWithStudent,
          isSharedWithParent,
        });

        // Hedef şubenin bellek içi taslağını da yalnızca kopyalanan şubeler için güncelle
        const targetKey = getDraftKey(targetId, courseName, examTitle);
        const existingTargetDraft = classDraftsRef.current[targetKey];
        classDraftsRef.current[targetKey] = {
          questionCount,
          questionMaxScores: [...questionMaxScores],
          studentScores: existingTargetDraft?.studentScores || {},
          isSharedWithStudent,
          isSharedWithParent,
        };
      }
      await refreshSavedExamsList();
      setCopyModalVisible(false);
      setTargetClassIds([]);
      Alert.alert('Kopyalandı', 'Soru sayı ve puanlama şablonu seçilen şubelere başarıyla aktarıldı.');
    } catch (e: any) {
      Alert.alert('Hata', 'Şablon aktarılırken hata: ' + e?.message);
    }
  };

  // Yardımcı: Bir şubenin soru sayısı, puan cetveli ve öğrenci puanlarını getir (Şablon aktarılmamışsa 10/10 döner)
  const resolveClassExamData = async (clsId: number) => {
    if (clsId === selectedClassId) {
      return {
        qCount: questionCount,
        qMaxList: [...questionMaxScores],
        sScores: studentScores,
      };
    }

    const draftKey = getDraftKey(clsId, courseName, examTitle);
    const memDraft = classDraftsRef.current[draftKey];
    if (memDraft) {
      return {
        qCount: memDraft.questionCount,
        qMaxList: [...memDraft.questionMaxScores],
        sScores: memDraft.studentScores || {},
      };
    }

    const cfg = await getClassicExamConfig(clsId, courseName, examTitle);
    let qCount = DEFAULT_QUESTION_COUNT;
    let qMaxList = getDefaultMaxScores();
    let sScores: Record<number, Record<number, number>> = {};

    if (cfg) {
      try {
        const parsed = JSON.parse(cfg.questionMaxScoresJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          qCount = cfg.questionCount;
          qMaxList = parsed;
        }
      } catch {}
      if (cfg.id) {
        sScores = (await getClassicExamScores(cfg.id)) || {};
      }
    }

    return { qCount, qMaxList, sScores };
  };

  // RAPOR OLUŞTURMA (TEK VEYA ÇOKLU ŞUBE SEÇİMLİ - EXCEL VEYA PDF)
  const handleExecuteReport = async () => {
    if (reportSelectedClassIds.length === 0) {
      Alert.alert('Uyarı', 'Lütfen raporunu almak istediğiniz en az bir şube seçiniz.');
      return;
    }

    setGeneratingReport(true);
    try {
      const schoolName = activeSchool?.name || 'Okul Müdürlüğü';
      const dateStr = new Date().toLocaleDateString('tr-TR');

      if (reportType === 'excel') {
        const wb = XLSX.utils.book_new();

        for (const clsId of reportSelectedClassIds) {
          const curCls = classes.find((c) => c.id === clsId);
          const classNameText = curCls?.name || `Şube_${clsId}`;
          const clsStudents = await getStudentsByClass(clsId);

          // Bu sınıfın kendi sınav config ve puanlarını çek (şablon kopyalanmadıysa 10/10)
          const { qCount, qMaxList, sScores } = await resolveClassExamData(clsId);

          const curTotalMax = qMaxList.reduce((acc, curr) => acc + (curr || 0), 0);

          const rows: (string | number)[][] = [];
          rows.push([`🏫 ${schoolName.toUpperCase()}`]);
          rows.push([`DERS: ${courseName.toUpperCase()}`, `SINAV: ${examTitle}`]);
          rows.push([`SINIF: ${classNameText}`, `TARİH: ${dateStr}`, `ÖĞRENCİ SAYISI: ${clsStudents.length}`]);
          rows.push([]);

          // Tablo Başlıkları
          const headerRow: (string | number)[] = ['Sıra No', 'Öğrenci No', 'Adı Soyadı'];
          for (let i = 1; i <= qCount; i++) {
            headerRow.push(`Soru ${i}`);
          }
          headerRow.push('TOPLAM');
          rows.push(headerRow);

          // Tavan Puanlar
          const maxRow: (string | number)[] = ['—', '—', 'SORU PUAN DEĞERİ (MAX)'];
          for (let i = 0; i < qCount; i++) {
            maxRow.push(qMaxList[i] || 10);
          }
          maxRow.push(curTotalMax);
          rows.push(maxRow);

          // Öğrenci Satırları
          let totalClassSum = 0;
          clsStudents.forEach((st, idx) => {
            let stTotal = 0;
            const stRow: (string | number)[] = [
              idx + 1,
              st.student_number || '—',
              `${st.first_name} ${st.last_name}`.trim(),
            ];
            for (let q = 0; q < qCount; q++) {
              const sc = sScores[st.id]?.[q] || 0;
              stRow.push(sc);
              stTotal += sc;
            }
            stRow.push(stTotal);
            rows.push(stRow);
            totalClassSum += stTotal;
          });

          // Analiz Bölümü
          rows.push([]);
          rows.push([`═══════════════════════════════════════════════════════════════`]);
          rows.push([`📊 SINAV VE SORU BAŞARI ANALİZİ`]);
          const clsAvg = clsStudents.length > 0 ? Number((totalClassSum / clsStudents.length).toFixed(1)) : 0;
          rows.push([`Sınıf Genel Ortalaması:`, `${clsAvg} / ${curTotalMax} Puan`]);
          rows.push([]);

          const aHeader: (string | number)[] = ['Analiz Parametresi'];
          for (let i = 1; i <= qCount; i++) aHeader.push(`Soru ${i}`);
          rows.push(aHeader);

          const aAvg: (string | number)[] = ['Soru Sınıf Ortalaması'];
          const aRate: (string | number)[] = ['Soru Başarı Oranı (%)'];

          for (let q = 0; q < qCount; q++) {
            const max = qMaxList[q] || 10;
            let sumQ = 0;
            clsStudents.forEach((st) => {
              sumQ += sScores[st.id]?.[q] || 0;
            });
            const qAvg = clsStudents.length > 0 ? sumQ / clsStudents.length : 0;
            const qRate = max > 0 ? (qAvg / max) * 100 : 0;
            aAvg.push(Number(qAvg.toFixed(1)));
            aRate.push(`%${Number(qRate.toFixed(1))}`);
          }
          rows.push(aAvg);
          rows.push(aRate);

          const ws = XLSX.utils.aoa_to_sheet(rows);
          ws['!cols'] = [{ wch: 8 }, { wch: 12 }, { wch: 28 }];
          for (let i = 0; i < qCount; i++) ws['!cols'].push({ wch: 10 });
          ws['!cols'].push({ wch: 14 });

          const safeSheetName = classNameText.replace(/[:\\/?*\[\]]/g, '_').slice(0, 31);
          XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
        }

        const fileName = `Klasik_Sinav_Analiz_${courseName}_${Date.now()}.xlsx`;
        await saveAndShareWorkbook(wb, fileName);
        setReportModalVisible(false);
      } else {
        // PDF ÇIKTISI (Görsel & Detaylı Yazılı Analizi + Her Şube Ayrı Sayfada)
        let multiClassHtml = '';
        const teacherName = await getActiveTeacherName();

        for (let clsIdx = 0; clsIdx < reportSelectedClassIds.length; clsIdx++) {
          const clsId = reportSelectedClassIds[clsIdx];
          const isLastClass = clsIdx === reportSelectedClassIds.length - 1;
          const curCls = classes.find((c) => c.id === clsId);
          const classNameText = curCls?.name || `Şube_${clsId}`;
          const clsStudents = await getStudentsByClass(clsId);

          const { qCount, qMaxList, sScores } = await resolveClassExamData(clsId);

          const curTotalMax = qMaxList.reduce((acc, curr) => acc + (curr || 0), 0);
          let totalClassSum = 0;
          const studentTotalsList: number[] = [];

          const studentRowsHtml = clsStudents.map((st, idx) => {
            let stTotal = 0;
            const scoresTd = Array.from({ length: qCount }).map((_, q) => {
              const sc = Number(sScores[st.id]?.[q] || 0);
              const qMax = Number(qMaxList[q] || 10);
              stTotal += sc;
              const qPct = qMax > 0 ? (sc / qMax) * 100 : 0;
              const cellColor = sc === qMax && qMax > 0
                ? 'color: #15803D; font-weight: 800; background: #F0FDF4;'
                : sc === 0
                  ? 'color: #DC2626; font-weight: 700; background: #FEF2F2;'
                  : qPct >= 70
                    ? 'color: #1E293B; font-weight: 700;'
                    : 'color: #475569;';
              return `<td style="text-align: center; ${cellColor}">${sc}</td>`;
            }).join('');
            totalClassSum += stTotal;
            studentTotalsList.push(stTotal);

            const normalizedScore100 = curTotalMax > 0 ? (stTotal / curTotalMax) * 100 : stTotal;
            const isPassed = normalizedScore100 >= 50;
            const statusBadge = isPassed
              ? `<span style="display:inline-block; padding: 2px 7px; border-radius: 99px; font-size: 9.5px; font-weight: 800; background: #DCFCE7; color: #166534; border: 1px solid #86EFAC;">✓ Başarılı</span>`
              : `<span style="display:inline-block; padding: 2px 7px; border-radius: 99px; font-size: 9.5px; font-weight: 800; background: #FEE2E2; color: #991B1B; border: 1px solid #FCA5A5;">✗ Geliştirilmeli</span>`;

            return `
              <tr style="background: ${idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
                <td style="text-align: center; font-weight: 700; color: #475569;">${idx + 1}</td>
                <td style="text-align: center; font-weight: 700; color: #1E293B;">${st.student_number || '—'}</td>
                <td style="font-weight: 700; text-align: left; color: #0F172A;">${st.first_name} ${st.last_name}</td>
                ${scoresTd}
                <td style="text-align: center; font-weight: 900; font-size: 11.5px; background: #EEF2FF; color: #3730A3;">${stTotal}</td>
                <td style="text-align: center;">${statusBadge}</td>
              </tr>
            `;
          }).join('');

          const nStudents = clsStudents.length;
          const clsAvg = nStudents > 0 ? Number((totalClassSum / nStudents).toFixed(1)) : 0;
          const overallSuccessPct = curTotalMax > 0 ? Number(((clsAvg / curTotalMax) * 100).toFixed(1)) : 0;
          const maxStudentScore = nStudents > 0 ? Math.max(...studentTotalsList) : 0;
          const minStudentScore = nStudents > 0 ? Math.min(...studentTotalsList) : 0;

          // Standart Sapma
          let varianceSum = 0;
          studentTotalsList.forEach((sc) => {
            varianceSum += Math.pow(sc - clsAvg, 2);
          });
          const stdDev = nStudents > 0 ? Number(Math.sqrt(varianceSum / nStudents).toFixed(1)) : 0;

          // Geçen / Kalan Öğrenci Sayısı (100'lük karşılığı >= 50)
          const passThreshold = curTotalMax > 0 ? curTotalMax * 0.5 : 50;
          const passedStudentsCount = studentTotalsList.filter((sc) => sc >= passThreshold).length;
          const failedStudentsCount = nStudents - passedStudentsCount;
          const passRatePct = nStudents > 0 ? Number(((passedStudentsCount / nStudents) * 100).toFixed(1)) : 0;

          // Puan Dağılım Histogramı (MEB 5'li Derece Aralığı)
          const distBuckets = [
            { label: '85 - 100 (Pekiyi)', min: 85, max: 1000, count: 0, color: '#16A34A', bg: '#DCFCE7' },
            { label: '70 - 84 (İyi)', min: 70, max: 84.99, count: 0, color: '#0284C7', bg: '#E0F2FE' },
            { label: '55 - 69 (Orta)', min: 55, max: 69.99, count: 0, color: '#4F46E5', bg: '#E0E7FF' },
            { label: '45 - 54 (Geçer)', min: 45, max: 54.99, count: 0, color: '#D97706', bg: '#FEF3C7' },
            { label: '0 - 44 (Başarısız)', min: 0, max: 44.99, count: 0, color: '#DC2626', bg: '#FEE2E2' },
          ];
          studentTotalsList.forEach((rawSc) => {
            const norm = curTotalMax > 0 ? (rawSc / curTotalMax) * 100 : rawSc;
            const bucket = distBuckets.find((b) => norm >= b.min && norm <= b.max) || distBuckets[distBuckets.length - 1];
            bucket.count += 1;
          });

          const distHistogramHtml = distBuckets.map((b) => {
            const pct = nStudents > 0 ? Number(((b.count / nStudents) * 100).toFixed(1)) : 0;
            return `
              <div style="margin-bottom: 6px;">
                <div style="display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; margin-bottom: 2px; color: #1E293B;">
                  <span>${b.label}</span>
                  <span style="color: ${b.color}; font-weight: 800;">${b.count} Öğr. (%${pct})</span>
                </div>
                <div style="width: 100%; height: 10px; background: #F1F5F9; border-radius: 99px; overflow: hidden; border: 1px solid #E2E8F0;">
                  <div style="width: ${Math.max(pct, b.count > 0 ? 4 : 0)}%; height: 100%; background: ${b.color}; border-radius: 99px;"></div>
                </div>
              </div>
            `;
          }).join('');

          // Soru Bazlı Detaylı İstatistikler
          const questionStats = Array.from({ length: qCount }).map((_, q) => {
            const max = Number(qMaxList[q] || 10);
            let sumQ = 0;
            let fullCount = 0;
            let zeroCount = 0;
            clsStudents.forEach((st) => {
              const sc = Number(sScores[st.id]?.[q] || 0);
              sumQ += sc;
              if (max > 0 && sc >= max) fullCount += 1;
              if (sc <= 0) zeroCount += 1;
            });
            const avg = nStudents > 0 ? Number((sumQ / nStudents).toFixed(1)) : 0;
            const rate = max > 0 ? Number(((avg / max) * 100).toFixed(0)) : 0;
            const difficultyLabel = rate >= 70 ? 'Kolay / Yüksek Başarı' : rate >= 45 ? 'Orta Düzey' : 'Zor / Telafi Gerekli';
            const barColor = rate >= 70 ? '#16A34A' : rate >= 45 ? '#D97706' : '#DC2626';
            const badgeBg = rate >= 70 ? '#DCFCE7' : rate >= 45 ? '#FEF3C7' : '#FEE2E2';
            return { qNo: q + 1, max, avg, rate, fullCount, zeroCount, difficultyLabel, barColor, badgeBg };
          });

          const sortedByRate = [...questionStats].sort((a, b) => b.rate - a.rate);
          const easiestQ = sortedByRate[0] || { qNo: 1, rate: 0, avg: 0, max: 10 };
          const hardestQ = sortedByRate[sortedByRate.length - 1] || { qNo: 1, rate: 0, avg: 0, max: 10 };

          // Soru Bazlı Görsel Yatay Bar Grafiği HTML
          const questionBarsHtml = questionStats.map((qs) => `
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 5px; font-size: 9.5px;">
              <div style="width: 54px; font-weight: 800; color: #1E1B4B;">S${qs.qNo} <span style="font-weight: 600; color: #64748B;">(${qs.max}p)</span></div>
              <div style="flex: 1; height: 10px; background: #F1F5F9; border-radius: 99px; overflow: hidden; border: 1px solid #E2E8F0;">
                <div style="width: ${Math.min(100, Math.max(qs.rate, qs.avg > 0 ? 4 : 0))}%; height: 100%; background: ${qs.barColor}; border-radius: 99px;"></div>
              </div>
              <div style="width: 78px; text-align: right; font-weight: 800; color: ${qs.barColor};">%${qs.rate} <span style="color:#475569; font-weight:600;">(${qs.avg}p)</span></div>
              <div style="width: 92px; text-align: center; background: ${qs.badgeBg}; color: ${qs.barColor}; padding: 1px 5px; border-radius: 4px; font-weight: 800; font-size: 8.5px;">
                ${qs.difficultyLabel}
              </div>
            </div>
          `).join('');

          // Soru Başarı Analizleri Tablo Satırları
          const qAvgTd = questionStats.map((qs) => `<td style="text-align: center; font-weight: bold;">${qs.avg}</td>`).join('');
          const qRateTd = questionStats.map((qs) => `<td style="text-align: center; font-weight: 800; color: ${qs.barColor};">%${qs.rate}</td>`).join('');
          const qFullTd = questionStats.map((qs) => `<td style="text-align: center; font-size: 9.5px; color: #15803D; font-weight: 700;">${qs.fullCount}</td>`).join('');
          const qZeroTd = questionStats.map((qs) => `<td style="text-align: center; font-size: 9.5px; color: #B91C1C; font-weight: 700;">${qs.zeroCount}</td>`).join('');

          multiClassHtml += `
            <div class="page-break-card" style="page-break-after: ${isLastClass ? 'auto' : 'always'}; break-after: ${isLastClass ? 'auto' : 'page'}; padding-bottom: 10px;">
              <!-- Resmî Üst Başlık -->
              <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 2.5px solid #1E1B4B; padding-bottom: 8px; margin-bottom: 10px;">
                <div style="width: 140px; font-size: 9.5px; color: #475569; font-weight: 700;">
                  Tarih: ${dateStr}<br/>
                  Şube: <span style="color: #4F46E5; font-weight: 900; font-size: 11px;">${classNameText}</span>
                </div>
                <div style="text-align: center; flex: 1;">
                  <div style="font-size: 10.5px; font-weight: 800; letter-spacing: 1px; color: #334155;">T.C. MİLLÎ EĞİTİM BAKANLIĞI</div>
                  <div style="font-size: 14.5px; font-weight: 900; color: #0F172A; margin-top: 2px;">${schoolName.toUpperCase()}</div>
                  <div style="font-size: 12px; font-weight: 800; color: #4338CA; margin-top: 2px;">
                    ${courseName.toUpperCase()} DERSİ — ${examTitle.toUpperCase()} NOT ÇİZELGESİ VE DETAYLI YAZILI ANALİZ RAPORU
                  </div>
                </div>
                <div style="width: 140px; text-align: right; font-size: 9.5px; color: #475569; font-weight: 700;">
                  Öğretmen: <span style="color:#0F172A; font-weight:800;">${teacherName || 'Ders Öğretmeni'}</span><br/>
                  Öğrenci Sayısı: <span style="color:#0F172A; font-weight:800;">${nStudents}</span>
                </div>
              </div>

              <!-- 5'li Görsel KPI Özet Kartları -->
              <div style="display: flex; gap: 8px; margin-bottom: 10px;">
                <div style="flex: 1; background: #EEF2FF; border: 1px solid #C7D2FE; border-radius: 8px; padding: 7px 10px;">
                  <div style="font-size: 9px; font-weight: 800; color: #4338CA; text-transform: uppercase;">📊 Sınıf Ortalaması</div>
                  <div style="font-size: 15px; font-weight: 900; color: #1E1B4B; margin-top: 2px;">${clsAvg} <span style="font-size: 10.5px; font-weight: 700; color: #4F46E5;">/ ${curTotalMax} (%${overallSuccessPct})</span></div>
                  <div style="font-size: 9px; color: #475569; margin-top: 1px;">Standart Sapma: <b>±${stdDev}</b></div>
                </div>

                <div style="flex: 1; background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 8px; padding: 7px 10px;">
                  <div style="font-size: 9px; font-weight: 800; color: #15803D; text-transform: uppercase;">✅ Geçme Başarısı (≥50)</div>
                  <div style="font-size: 15px; font-weight: 900; color: #14532D; margin-top: 2px;">%${passRatePct} <span style="font-size: 10.5px; font-weight: 700; color: #16A34A;">(${passedStudentsCount}/${nStudents} Öğr.)</span></div>
                  <div style="font-size: 9px; color: #166534; margin-top: 1px;">Başarılı: <b>${passedStudentsCount}</b> • Kalan: <b>${failedStudentsCount}</b></div>
                </div>

                <div style="flex: 1; background: #F0F9FF; border: 1px solid #BAE6FD; border-radius: 8px; padding: 7px 10px;">
                  <div style="font-size: 9px; font-weight: 800; color: #0369A1; text-transform: uppercase;">🏆 Puan Aralığı (Min - Max)</div>
                  <div style="font-size: 15px; font-weight: 900; color: #0C4A6E; margin-top: 2px;">${maxStudentScore} <span style="font-size: 10.5px; font-weight: 700; color: #0284C7;">En Yüksek</span></div>
                  <div style="font-size: 9px; color: #0369A1; margin-top: 1px;">En Düşük Puan: <b>${minStudentScore}</b></div>
                </div>

                <div style="flex: 1; background: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 8px; padding: 7px 10px;">
                  <div style="font-size: 9px; font-weight: 800; color: #047857; text-transform: uppercase;">🌟 En Başarılı Soru</div>
                  <div style="font-size: 14px; font-weight: 900; color: #064E3B; margin-top: 2px;">${easiestQ.qNo}. Soru <span style="font-size: 10.5px; color: #059669;">(%${easiestQ.rate})</span></div>
                  <div style="font-size: 9px; color: #047857; margin-top: 1px;">Ortalama: <b>${easiestQ.avg} / ${easiestQ.max}p</b></div>
                </div>

                <div style="flex: 1; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px; padding: 7px 10px;">
                  <div style="font-size: 9px; font-weight: 800; color: #B91C1C; text-transform: uppercase;">⚠️ En Zorlanılan Soru</div>
                  <div style="font-size: 14px; font-weight: 900; color: #7F1D1D; margin-top: 2px;">${hardestQ.qNo}. Soru <span style="font-size: 10.5px; color: #DC2626;">(%${hardestQ.rate})</span></div>
                  <div style="font-size: 9px; color: #B91C1C; margin-top: 1px;">Ortalama: <b>${hardestQ.avg} / ${hardestQ.max}p</b></div>
                </div>
              </div>

              <!-- Görsel Analiz Grafikleri: Sol = Puan Dağılımı, Sağ = Soru Başarı Grafiği -->
              <div style="display: flex; gap: 10px; margin-bottom: 10px;">
                <div style="width: 36%; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px;">
                  <div style="font-size: 10.5px; font-weight: 800; color: #1E1B4B; margin-bottom: 6px; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px;">
                    📈 PUAN DAĞILIM GRAFİĞİ (MEB 5'Lİ ÖLÇEK)
                  </div>
                  ${distHistogramHtml}
                </div>

                <div style="flex: 1; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px;">
                  <div style="font-size: 10.5px; font-weight: 800; color: #1E1B4B; margin-bottom: 6px; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px;">
                    🎯 SORU BAZLI BAŞARI VE GÜÇLÜK DÜZEYİ GRAFİĞİ
                  </div>
                  <div style="display: grid; grid-template-columns: ${qCount > 6 ? '1fr 1fr' : '1fr'}; column-gap: 14px;">
                    ${questionBarsHtml}
                  </div>
                </div>
              </div>

              <!-- Öğrenci Puan Çizelgesi ve Soru Analiz Tablosu -->
              <table style="width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 8px;">
                <thead>
                  <tr style="background-color: #EDE9FE; color: #312E81;">
                    <th style="border: 1px solid #64748B; padding: 4px; width: 28px;">No</th>
                    <th style="border: 1px solid #64748B; padding: 4px; width: 52px;">Öğr No</th>
                    <th style="border: 1px solid #64748B; padding: 4px; text-align: left;">Adı Soyadı</th>
                    ${Array.from({ length: qCount }).map((_, q) => `<th style="border: 1px solid #64748B; padding: 4px; width: 32px;">S${q + 1}</th>`).join('')}
                    <th style="border: 1px solid #64748B; padding: 4px; width: 55px; background: #DDD6FE;">TOPLAM</th>
                    <th style="border: 1px solid #64748B; padding: 4px; width: 78px;">DURUM</th>
                  </tr>
                  <tr style="background: #F1F5F9; font-weight: 800; color: #475569;">
                    <td style="border: 1px solid #64748B; padding: 3px; text-align: center;">—</td>
                    <td style="border: 1px solid #64748B; padding: 3px; text-align: center;">—</td>
                    <td style="border: 1px solid #64748B; padding: 3px;">SORU TAM PUANI (MAX)</td>
                    ${Array.from({ length: qCount }).map((_, q) => `<td style="border: 1px solid #64748B; padding: 3px; text-align: center;">${qMaxList[q] || 10}</td>`).join('')}
                    <td style="border: 1px solid #64748B; padding: 3px; text-align: center; font-weight: 900;">${curTotalMax}</td>
                    <td style="border: 1px solid #64748B; padding: 3px; text-align: center;">100 Ölçek</td>
                  </tr>
                </thead>
                <tbody>
                  ${studentRowsHtml}
                </tbody>
                <tfoot>
                  <tr style="background: #EEF2FF; font-weight: 800;">
                    <td colspan="3" style="border: 1px solid #64748B; padding: 4px; text-align: right; color: #1E1B4B;">Soru Sınıf Ortalaması (Puan)</td>
                    ${qAvgTd}
                    <td style="border: 1px solid #64748B; padding: 4px; text-align: center; font-weight: 900; color: #3730A3;">${clsAvg}</td>
                    <td style="border: 1px solid #64748B; padding: 4px; text-align: center; color: #3730A3;">Ort. Puan</td>
                  </tr>
                  <tr style="background: #F0FDF4; font-weight: 800;">
                    <td colspan="3" style="border: 1px solid #64748B; padding: 4px; text-align: right; color: #15803D;">Soru Başarı Oranı (%)</td>
                    ${qRateTd}
                    <td style="border: 1px solid #64748B; padding: 4px; text-align: center; font-weight: 900; color: #15803D;">%${overallSuccessPct}</td>
                    <td style="border: 1px solid #64748B; padding: 4px; text-align: center; color: #15803D;">Başarı %</td>
                  </tr>
                  <tr style="background: #F8FAFC;">
                    <td colspan="3" style="border: 1px solid #64748B; padding: 3px; text-align: right; font-weight: 700; color: #15803D; font-size: 9px;">Tam Puan Alan Öğrenci Sayısı</td>
                    ${qFullTd}
                    <td colspan="2" style="border: 1px solid #64748B; padding: 3px; text-align: center; font-size: 9px; color: #15803D; font-weight: 700;">Geçen: ${passedStudentsCount} Öğr.</td>
                  </tr>
                  <tr style="background: #FEF2F2;">
                    <td colspan="3" style="border: 1px solid #64748B; padding: 3px; text-align: right; font-weight: 700; color: #B91C1C; font-size: 9px;">Boş / 0 Puan Alan Öğrenci Sayısı</td>
                    ${qZeroTd}
                    <td colspan="2" style="border: 1px solid #64748B; padding: 3px; text-align: center; font-size: 9px; color: #B91C1C; font-weight: 700;">Kalan: ${failedStudentsCount} Öğr.</td>
                  </tr>
                </tfoot>
              </table>

              <!-- Pedagojik Değerlendirme & İmza Bloğu -->
              <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 8px; gap: 16px;">
                <div style="flex: 1; background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 6px; padding: 6px 10px; font-size: 9.5px; color: #334155; line-height: 1.4;">
                  <b style="color: #1E1B4B;">📋 Pedagojik Yazılı Analiz Özeti:</b> <b>${classNameText}</b> şubesinde sınava katılan <b>${nStudents}</b> öğrencinin genel yazılı ortalaması <b>${clsAvg}</b> (%${overallSuccessPct}) olarak gerçekleşmiştir. Sınıfın <b>%${passRatePct}</b>'i (${passedStudentsCount} öğrenci) geçer puan barajını aşmıştır. Kazanım başarısının en yüksek olduğu soru <b>${easiestQ.qNo}. Soru (%${easiestQ.rate})</b> iken, konu tekrarı ve telafi çalışması önerilen en güç soru <b>${hardestQ.qNo}. Soru (%${hardestQ.rate})</b> olmuştur.
                </div>

                <div style="display: flex; gap: 28px; padding-right: 12px;">
                  <div style="text-align: center; width: 140px;">
                    <div style="font-weight: 800; font-size: 10.5px; color: #0F172A;">${teacherName || 'Ders Öğretmeni'}</div>
                    <div style="font-size: 9px; color: #64748B;">Ders Öğretmeni</div>
                    <div style="margin-top: 22px; border-top: 1px dashed #64748B; font-size: 9px; padding-top: 2px;">İmza</div>
                  </div>
                  <div style="text-align: center; width: 140px;">
                    <div style="font-weight: 800; font-size: 10.5px; color: #0F172A;">Okul Müdürü</div>
                    <div style="font-size: 9px; color: #64748B;">Onay</div>
                    <div style="margin-top: 22px; border-top: 1px dashed #64748B; font-size: 9px; padding-top: 2px;">Mühür / İmza</div>
                  </div>
                </div>
              </div>
            </div>
          `;
        }

        const fullPdfHtml = `<!DOCTYPE html>
        <html lang="tr">
        <head>
          <meta charset="UTF-8">
          <title>Klasik Sınav Analiz Raporu - ${courseName}</title>
          <style>
            @page { size: A4 landscape; margin: 8mm 10mm; }
            * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; padding: 8px; margin: 0; }
            table td, table th { border: 1px solid #475569; padding: 3px 5px; }
            .page-break-card { page-break-inside: avoid; }
            @media print {
              .no-print { display: none !important; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; background: #FFF7ED; border: 1px solid #FDBA74; padding: 8px 14px; border-radius: 8px;">
            <div style="font-size: 12px; font-weight: 700; color: #9A3412;">
              📄 Seçilen ${reportSelectedClassIds.length} şube için görsel yazılı analiz raporu hazırlandı. Her şube ayrı sayfada basılır.
            </div>
            <button onclick="window.print()" style="background: #EA580C; color: #fff; padding: 8px 18px; font-weight: 800; border: none; border-radius: 6px; cursor: pointer;">
              🖨️ Yazdır / PDF Olarak Kaydet
            </button>
          </div>
          ${multiClassHtml}
        </body>
        </html>`;

        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.open) {
          const pWin = window.open('', '_blank');
          if (pWin) {
            pWin.document.open();
            pWin.document.write(fullPdfHtml);
            pWin.document.close();
            pWin.focus();
            setTimeout(() => {
              try { pWin.print(); } catch {}
            }, 500);
          }
        } else {
          // Mobil (Android / iOS) ortamda HTML Analiz Raporunu dosya olarak kaydet ve paylaş/yazdır
          const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
          const safeCourse = courseName.replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]/g, '_');
          const htmlPath = `${baseDir}Yazili_Analiz_Raporu_${safeCourse}_${Date.now()}.html`;
          await FileSystem.writeAsStringAsync(htmlPath, fullPdfHtml, { encoding: FileSystem.EncodingType.UTF8 });
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(htmlPath, {
              mimeType: 'text/html',
              dialogTitle: 'Klasik Sınav Görsel Analiz Raporu (PDF/HTML)',
            });
          } else {
            Alert.alert('Rapor Hazır', `Rapor oluşturuldu: ${htmlPath}`);
          }
        }
        setReportModalVisible(false);
      }
    } catch (e: any) {
      Alert.alert('Hata', 'Rapor oluşturulamadı: ' + e?.message);
    } finally {
      setGeneratingReport(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* HEADER (Sabit Kompakt Üst Bar) */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            📝 Klasik Sınav & Not Girişi
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Soru puanlama, analiz ve görünürlük
          </Text>
        </View>

        {/* Aksiyon Butonları: (Web) e-Okul Aktar, Rapor Al & Veritabanına Kaydet */}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          {Platform.OS === 'web' && (
            <TouchableOpacity
              style={[styles.reportOpenBtn, { backgroundColor: '#6D28D9' }]}
              onPress={() => {
                setEOkulCopyFeedback(null);
                setEOkulModalVisible(true);
              }}
            >
              <Ionicons name="flash" size={14} color="#FFFFFF" />
              <Text style={styles.reportOpenBtnText}>e-Okul Aktar</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.reportOpenBtn}
            onPress={() => setReportModalVisible(true)}
          >
            <Ionicons name="document-text-outline" size={14} color="#FFFFFF" />
            <Text style={styles.reportOpenBtnText}>Rapor Al</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.saveDbBtn}
            disabled={savingDatabase}
            onPress={handleSaveToDatabase}
          >
            {savingDatabase ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="cloud-upload" size={14} color="#FFFFFF" />
                <Text style={styles.saveDbBtnText}>Kaydet</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* DİKEY SCROLLABLE ANA GÖVDE */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={true}
        keyboardShouldPersistTaps="handled"
      >
        {/* 0. DAHA ÖNCE GİRİLEN KAYITLI SINAVLAR HIZLI ERİŞİM BARI */}
        <View style={styles.savedExamsBannerCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 160 }}>
              <Ionicons name="folder-open" size={16} color="#4338CA" />
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E1B4B' }}>
                Daha Önce Girilen Sınavlar ({savedExams.length})
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {(() => {
                const activeSaved = savedExams.find(
                  (x) =>
                    x.classId === selectedClassId &&
                    x.courseName.trim() === courseName.trim() &&
                    x.examTitle.trim() === examTitle.trim()
                );
                if (!activeSaved) return null;
                return (
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: '#DC2626',
                      paddingHorizontal: 9,
                      paddingVertical: 6,
                      borderRadius: 8,
                    }}
                    onPress={() => handleDeleteSavedExam(activeSaved)}
                  >
                    <Ionicons name="trash-outline" size={13} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                      Bu Sınavı Sil
                    </Text>
                  </TouchableOpacity>
                );
              })()}
              <TouchableOpacity
                style={styles.savedExamsModalOpenBtn}
                onPress={() => {
                  refreshSavedExamsList();
                  setSavedExamsModalVisible(true);
                }}
              >
                <Ionicons name="list" size={13} color="#FFFFFF" />
                <Text style={styles.savedExamsModalOpenBtnText}>Tümünü Gör / Sil</Text>
              </TouchableOpacity>
            </View>
          </View>

          {savedExams.length === 0 ? (
            <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>
              Henüz kaydedilmiş bir sınavınız bulunmuyor. Notları girip "Kaydet" butonuna bastığınızda burada listelenir.
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={true}
              contentContainerStyle={{ gap: 8, marginTop: 8, paddingBottom: 2 }}
            >
              {savedExams.map((item) => {
                const isCurrent =
                  selectedClassId === item.classId &&
                  courseName.trim() === item.courseName.trim() &&
                  examTitle.trim() === item.examTitle.trim();
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.savedExamMiniCard,
                      isCurrent && styles.savedExamMiniCardActive,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}
                        onPress={() => handleLoadSavedExam(item)}
                      >
                        <View style={[styles.savedExamClassBadge, isCurrent && { backgroundColor: '#4F46E5' }]}>
                          <Text style={[styles.savedExamClassBadgeText, isCurrent && { color: '#FFFFFF' }]}>
                            {item.className}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: isCurrent ? '#4338CA' : '#64748B' }}>
                          Ort: {item.averageScore}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={{
                          padding: 4,
                          borderRadius: 6,
                          backgroundColor: '#FEF2F2',
                          borderWidth: 1,
                          borderColor: '#FECACA',
                        }}
                        onPress={() => handleDeleteSavedExam(item)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Ionicons name="trash-outline" size={13} color="#DC2626" />
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity onPress={() => handleLoadSavedExam(item)}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F172A', marginTop: 4 }} numberOfLines={1}>
                        {item.courseName}
                      </Text>
                      <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#475569', marginTop: 1 }} numberOfLines={1}>
                        {item.term || 1}. Dönem • {getExamTypeLabel(item.examType)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* 1. AYARLAR KARTI: Sınıf, Ders, Dönem ve Sınav Seçimi */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            <Text style={styles.cardTitle}>1. Sınav ve Sınıf Tanımları</Text>
            <TouchableOpacity
              style={styles.copyTemplateBtn}
              onPress={() => {
                setTargetClassIds([]);
                setCopyModalVisible(true);
              }}
            >
              <Ionicons name="copy-outline" size={13} color="#4F46E5" />
              <Text style={styles.copyTemplateBtnText}>Şablonu Başka Şubelere Aktar</Text>
            </TouchableOpacity>
          </View>

          {/* Sınıf Seçimi */}
          <Text style={styles.fieldLabel}>Aktif Şube Seçin:</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={true}
            contentContainerStyle={{ gap: 6, marginBottom: 10, paddingVertical: 2 }}
          >
            {classes.map((c) => {
              const isSelected = selectedClassId === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.classChip, isSelected && styles.classChipActive]}
                  onPress={() => {
                    if (selectedClassId && selectedClassId !== c.id) {
                      const prevKey = getDraftKey(selectedClassId, courseName, examTitle);
                      classDraftsRef.current[prevKey] = {
                        questionCount,
                        questionMaxScores: [...questionMaxScores],
                        studentScores,
                        isSharedWithStudent,
                        isSharedWithParent,
                      };
                    }
                    setSelectedClassId(c.id);
                    // Seçilen şubede öğretmenin girdiği spesifik ders varsa ve mevcut ders o şubede yoksa otomatik o derse geç
                    const clsCourses = classCoursesMap[c.id];
                    if (clsCourses && clsCourses.length > 0 && !clsCourses.includes(courseName)) {
                      setCourseName(clsCourses[0]);
                    }
                  }}
                >
                  <Text style={[styles.classChipText, isSelected && styles.classChipTextActive]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Ders Adı (Dropdown) & Dönem Seçimi */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
            <View style={{ flex: 1.2, minWidth: 160 }}>
              <Text style={styles.fieldLabel}>Ders Adı (Girdiğiniz Dersler):</Text>
              <TouchableOpacity
                style={styles.dropdownButton}
                onPress={() => setCourseDropdownVisible(true)}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="book-outline" size={15} color="#4F46E5" />
                  <Text style={styles.dropdownButtonText} numberOfLines={1}>
                    {courseName || 'Ders Seçiniz'}
                  </Text>
                </View>
                <Ionicons name="chevron-down" size={16} color="#475569" />
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1, minWidth: 140 }}>
              <Text style={styles.fieldLabel}>Dönem Seçimi:</Text>
              <View style={styles.termToggleRow}>
                {[1, 2].map((t) => {
                  const isTermActive = selectedTerm === t;
                  return (
                    <TouchableOpacity
                      key={t}
                      style={[styles.termToggleBtn, isTermActive && styles.termToggleBtnActive]}
                      onPress={() => handleSelectTerm(t)}
                    >
                      <Text style={[styles.termToggleBtnText, isTermActive && styles.termToggleBtnTextActive]}>
                        {t}. Dönem
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Hangi Sınav (1. Yazılı, 2. Yazılı, 3. Yazılı, Performans) Seçimi */}
          <View style={{ marginBottom: 10 }}>
            <Text style={styles.fieldLabel}>Sınav Seçimi ({examTitle}):</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={true}
              contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
            >
              {CLASSIC_EXAM_TYPE_OPTIONS.map((opt) => {
                const isActive = selectedExamType === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.examTypeChip, isActive && styles.examTypeChipActive]}
                    onPress={() => handleSelectExamType(opt.key)}
                  >
                    <Ionicons
                      name={isActive ? 'radio-button-on' : 'radio-button-off'}
                      size={13}
                      color={isActive ? '#FFFFFF' : '#64748B'}
                    />
                    <Text style={[styles.examTypeChipText, isActive && styles.examTypeChipTextActive]}>
                      {opt.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* SORU SAYISI SEÇİCİ (+ / - BUTONLARI VE ELLE GİRİŞ) */}
          <View style={styles.qCountRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>
                Soru Sayısı ({classes.find((c) => c.id === selectedClassId)?.name || 'Aktif Şube'}):
              </Text>
              <Text style={{ fontSize: 11, color: '#64748B' }}>
                Bu şubeye özgüdür (Şablon aktarılmayan şubeler standart 10 soru / 10'ar puanla başlar)
              </Text>
            </View>

            <View style={styles.stepperContainer}>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => updateQuestionCount(questionCount - 1)}
                disabled={questionCount <= 1}
              >
                <Ionicons name="remove" size={18} color={questionCount <= 1 ? '#CBD5E1' : '#1E293B'} />
              </TouchableOpacity>

              <TextInput
                style={styles.stepperInput}
                keyboardType="numeric"
                value={questionCountInput}
                onChangeText={setQuestionCountInput}
                onBlur={handleQuestionCountInputBlur}
                maxLength={2}
              />

              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => updateQuestionCount(questionCount + 1)}
                disabled={questionCount >= 40}
              >
                <Ionicons name="add" size={18} color={questionCount >= 40 ? '#CBD5E1' : '#1E293B'} />
              </TouchableOpacity>
            </View>
          </View>

          {/* ÖĞRENCİ VE VELİ GÖRÜNÜRLÜK ANAHTARLARI */}
          <View style={styles.visibilityCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <Ionicons name="eye" size={16} color="#4338CA" />
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#312E81' }}>
                Öğrenci & Veli Not Görünürlük İzinleri
              </Text>
            </View>
            <Text style={{ fontSize: 11, color: '#475569', marginBottom: 10 }}>
              Girdiğiniz soru puanları ve sınav toplamını öğrenci veya velinin kendi panelinde görüp göremeyeceğine siz karar verirsiniz:
            </Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
              <View style={styles.switchRow}>
                <Switch
                  value={isSharedWithStudent}
                  onValueChange={setIsSharedWithStudent}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={isSharedWithStudent ? '#4F46E5' : '#F8FAFC'}
                />
                <Text style={styles.switchLabel}>Öğrenci Görebilsin</Text>
              </View>

              <View style={styles.switchRow}>
                <Switch
                  value={isSharedWithParent}
                  onValueChange={setIsSharedWithParent}
                  trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                  thumbColor={isSharedWithParent ? '#16A34A' : '#F8FAFC'}
                />
                <Text style={styles.switchLabel}>Veli Görebilsin</Text>
              </View>
            </View>
          </View>
        </View>

        {/* 2. SORU TAVAN PUANLARI (HEADER DEĞERLERİ) */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            <Text style={styles.cardTitle}>2. Soru Puan Değerleri (Tavanlar)</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity
                onPress={handleFillAllMaxScores}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: '#ECFDF5',
                  borderWidth: 1,
                  borderColor: '#6EE7B7',
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                }}
                activeOpacity={0.75}
              >
                <Ionicons name="checkmark-done-outline" size={13} color="#047857" />
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#047857' }}>
                  Herkes 100 Alsın
                </Text>
              </TouchableOpacity>
              <View style={styles.totalMaxBadge}>
                <Text style={styles.totalMaxBadgeText}>Toplam Tavan: {totalExamMax} Puan</Text>
              </View>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={true}
            contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
          >
            {Array.from({ length: questionCount }).map((_, idx) => (
              <View key={idx} style={styles.qScoreColBox}>
                <Text style={styles.qNumLabel}>{idx + 1}. Soru</Text>
                <TextInput
                  style={styles.qMaxInput}
                  keyboardType="numeric"
                  value={String(questionMaxScores[idx] || '')}
                  onChangeText={(val) => handleMaxScoreChange(idx, val)}
                  maxLength={3}
                />
                <Text style={styles.qUnitText}>Puan</Text>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* 3. ÖĞRENCİ PUAN GİRİŞİ TABLOSU */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={styles.cardTitle}>3. Öğrenci Not Girişi ({students.length} Öğrenci)</Text>
            <Text style={{ fontSize: 11.5, color: '#64748B' }}>
              Sınıf Ort: <Text style={{ fontWeight: '800', color: '#4F46E5' }}>{classGeneralAverage}</Text>
            </Text>
          </View>

          {loadingStudents ? (
            <ActivityIndicator size="small" color="#4F46E5" style={{ padding: 24 }} />
          ) : students.length === 0 ? (
            <Text style={{ textAlign: 'center', color: '#94A3B8', padding: 20 }}>
              Seçilen sınıfta öğrenci bulunamadı.
            </Text>
          ) : (
            <View style={{ flexDirection: 'row', height: Platform.OS === 'web' ? 540 : 480, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, overflow: 'hidden' }}>
              {/* SABİT SOL SÜTUN: No + Adı Soyadı */}
              <View style={{ width: 185, backgroundColor: '#FFFFFF', borderRightWidth: 2, borderRightColor: '#CBD5E1', zIndex: 10 }}>
                <View style={[styles.tableHeaderRow, { height: 38 }]}>
                  <Text style={[styles.thCell, { width: 45, textAlign: 'center' }]}>No</Text>
                  <Text style={[styles.thCell, { width: 140 }]}>Adı Soyadı</Text>
                </View>
                <View style={[styles.tableMaxRow, { height: 28 }]}>
                  <Text style={[styles.maxCell, { width: 45, textAlign: 'center' }]}>—</Text>
                  <Text style={[styles.maxCell, { width: 140, fontWeight: '700' }]}>Tavan Puan</Text>
                </View>
                <ScrollView
                  ref={leftVertScrollRef}
                  style={{ flex: 1 }}
                  showsVerticalScrollIndicator={false}
                  scrollEventThrottle={16}
                  onScroll={(e) => {
                    if (isSyncingVertRef.current === 'R') return;
                    isSyncingVertRef.current = 'L';
                    rightVertScrollRef.current?.scrollTo({ y: e.nativeEvent.contentOffset.y, animated: false });
                    setTimeout(() => { if (isSyncingVertRef.current === 'L') isSyncingVertRef.current = null; }, 20);
                  }}
                >
                  {students.map((st, idx) => {
                    const isAbsent = !!absentStudentIds[st.id];
                    return (
                      <View
                        key={st.id}
                        style={[
                          styles.tableRow,
                          { height: 48 },
                          idx % 2 === 1 && { backgroundColor: '#F8FAFC' },
                          isAbsent && { backgroundColor: '#FEF2F2' },
                        ]}
                      >
                        <Text style={[styles.tdCell, { width: 45, textAlign: 'center' }]}>
                          {st.student_number || idx + 1}
                        </Text>
                        <Text
                          style={[
                            styles.tdCell,
                            { width: 140, fontWeight: '700' },
                            isAbsent && { color: '#991B1B', textDecorationLine: 'line-through' },
                          ]}
                          numberOfLines={1}
                        >
                          {st.first_name} {st.last_name}
                        </Text>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>

              {/* SAĞ YATAY KAYDIRILABİLİR ALAN: Klasik yatay scroll tutamacı altta her zaman görünür */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={true}
                style={{ flex: 1, minWidth: 0 }}
                contentContainerStyle={{ flexDirection: 'column', minHeight: '100%' }}
              >
                <View style={{ flex: 1 }}>
                  <View style={[styles.tableHeaderRow, { height: 38 }]}>
                    <Text style={[styles.thCell, { width: 58, textAlign: 'center', color: '#B91C1C' }]}>Girmedi</Text>
                    {Array.from({ length: questionCount }).map((_, qIdx) => (
                      <Text key={qIdx} style={[styles.thCell, { width: 55, textAlign: 'center' }]}>
                        S{qIdx + 1}
                      </Text>
                    ))}
                    <Text style={[styles.thCell, { width: 75, textAlign: 'center', backgroundColor: '#EDE9FE', color: '#4338CA' }]}>
                      TOPLAM
                    </Text>
                  </View>

                  <View style={[styles.tableMaxRow, { height: 28 }]}>
                    <Text style={[styles.maxCell, { width: 58, textAlign: 'center' }]}>G</Text>
                    {Array.from({ length: questionCount }).map((_, qIdx) => (
                      <Text key={qIdx} style={[styles.maxCell, { width: 55, textAlign: 'center' }]}>
                        /{questionMaxScores[qIdx] || 10}
                      </Text>
                    ))}
                    <Text style={[styles.maxCell, { width: 75, textAlign: 'center', fontWeight: '800' }]}>
                      /{totalExamMax}
                    </Text>
                  </View>

                  <ScrollView
                    ref={rightVertScrollRef}
                    style={{ flex: 1 }}
                    showsVerticalScrollIndicator={true}
                    nestedScrollEnabled={true}
                    keyboardShouldPersistTaps="handled"
                    scrollEventThrottle={16}
                    onScroll={(e) => {
                      if (isSyncingVertRef.current === 'L') return;
                      isSyncingVertRef.current = 'R';
                      leftVertScrollRef.current?.scrollTo({ y: e.nativeEvent.contentOffset.y, animated: false });
                      setTimeout(() => { if (isSyncingVertRef.current === 'R') isSyncingVertRef.current = null; }, 20);
                    }}
                  >
                    {students.map((st, idx) => {
                      const isAbsent = !!absentStudentIds[st.id];
                      const total = getStudentTotal(st.id);
                      return (
                        <View
                          key={st.id}
                          style={[
                            styles.tableRow,
                            { height: 48 },
                            idx % 2 === 1 && { backgroundColor: '#F8FAFC' },
                            isAbsent && { backgroundColor: '#FEF2F2' },
                          ]}
                        >
                          {/* Girmedi (G) Kutucuğu */}
                          <TouchableOpacity
                            onPress={() => handleToggleAbsentStudent(st.id)}
                            style={{
                              width: 58,
                              alignItems: 'center',
                              justifyContent: 'center',
                              paddingVertical: 4,
                            }}
                            accessibilityLabel={`${st.first_name} ${st.last_name} Girmedi`}
                          >
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 2,
                                paddingHorizontal: 6,
                                paddingVertical: 3,
                                borderRadius: 6,
                                backgroundColor: isAbsent ? '#DC2626' : '#F1F5F9',
                                borderWidth: 1,
                                borderColor: isAbsent ? '#B91C1C' : '#CBD5E1',
                              }}
                            >
                              <Ionicons
                                name={isAbsent ? 'checkbox' : 'square-outline'}
                                size={14}
                                color={isAbsent ? '#FFFFFF' : '#64748B'}
                              />
                              {isAbsent && (
                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#FFFFFF' }}>G</Text>
                              )}
                            </View>
                          </TouchableOpacity>

                          {/* Her soru için kutucuk */}
                          {Array.from({ length: questionCount }).map((_, qIdx) => {
                            const val = studentScores[st.id]?.[qIdx];
                            return (
                              <View key={qIdx} style={{ width: 55, alignItems: 'center', justifyContent: 'center' }}>
                                <TextInput
                                  style={[
                                    styles.scoreInput,
                                    isAbsent && { backgroundColor: '#FEE2E2', borderColor: '#FECACA', color: '#94A3B8' },
                                  ]}
                                  keyboardType="numeric"
                                  editable={!isAbsent}
                                  value={isAbsent ? '' : val !== undefined ? String(val) : ''}
                                  onChangeText={(txt) => handleScoreChange(st.id, qIdx, txt)}
                                  placeholder={isAbsent ? 'G' : '0'}
                                  placeholderTextColor={isAbsent ? '#EF4444' : '#CBD5E1'}
                                  maxLength={3}
                                />
                              </View>
                            );
                          })}

                          {/* Öğrenci Toplam Puanı */}
                          <View style={[styles.totalCellWrap, { width: 75 }, isAbsent && { backgroundColor: '#FEE2E2' }]}>
                            <Text style={[styles.totalCellText, isAbsent && { color: '#DC2626' }]}>
                              {isAbsent ? 'G' : total}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              </ScrollView>
            </View>
          )}
        </View>

        {/* 3.5 HIZLI ÖĞRENCİ BUL & PUAN GİR ALANI */}
        {students.length > 0 && (
          <View style={[styles.card, { borderColor: '#C7D2FE', backgroundColor: '#F8FAFF' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="flash-outline" size={16} color="#4F46E5" />
                <Text style={[styles.cardTitle, { color: '#312E81' }]}>
                  Hızlı Öğrenci Bul & Puan Aktar
                </Text>
              </View>
              {quickFeedback ? (
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#047857' }}>{quickFeedback}</Text>
              ) : quickMatchedStudent ? (
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#4338CA' }}>
                  Eşleşen: {quickMatchedStudent.student_number} — {quickMatchedStudent.first_name} {quickMatchedStudent.last_name}
                </Text>
              ) : (
                <Text style={{ fontSize: 10.5, color: '#64748B' }}>
                  No veya Ad Soyad yazıp puanları girin, en sondaki butona basın
                </Text>
              )}
            </View>

            {/* Çoklu Eşleşme Önerileri */}
            {quickSuggestions.length > 1 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                {quickSuggestions.map((s) => {
                  const isSel = quickMatchedStudent?.id === s.id;
                  return (
                    <TouchableOpacity
                      key={s.id}
                      onPress={() => handlePickQuickSuggestion(s)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        backgroundColor: isSel ? '#4F46E5' : '#EEF2FF',
                        borderWidth: 1,
                        borderColor: isSel ? '#4F46E5' : '#C7D2FE',
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: isSel ? '#FFFFFF' : '#3730A3' }}>
                        {s.student_number} - {s.first_name} {s.last_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <ScrollView horizontal showsHorizontalScrollIndicator={true} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}>
                {/* Okul No */}
                <View style={{ width: 64 }}>
                  <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#475569', marginBottom: 2 }}>Okul No</Text>
                  <TextInput
                    style={[styles.scoreInput, { width: 64, backgroundColor: '#FFFFFF' }]}
                    keyboardType="numeric"
                    placeholder="No"
                    placeholderTextColor="#94A3B8"
                    value={quickNoInput}
                    onChangeText={handleQuickNoChange}
                  />
                </View>

                {/* Adı Soyadı */}
                <View style={{ width: 150 }}>
                  <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#475569', marginBottom: 2 }}>Adı Soyadı</Text>
                  <TextInput
                    style={[styles.scoreInput, { width: 150, textAlign: 'left', paddingHorizontal: 8, backgroundColor: '#FFFFFF' }]}
                    placeholder="Ad veya Soyad..."
                    placeholderTextColor="#94A3B8"
                    value={quickNameInput}
                    onChangeText={handleQuickNameChange}
                  />
                </View>

                {/* Girmedi */}
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#B91C1C', marginBottom: 2 }}>G</Text>
                  <TouchableOpacity
                    onPress={() => setQuickAbsent((v) => !v)}
                    style={{
                      width: 36,
                      height: 32,
                      borderRadius: 6,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: quickAbsent ? '#DC2626' : '#F1F5F9',
                      borderWidth: 1,
                      borderColor: quickAbsent ? '#B91C1C' : '#CBD5E1',
                    }}
                  >
                    <Ionicons
                      name={quickAbsent ? 'checkbox' : 'square-outline'}
                      size={15}
                      color={quickAbsent ? '#FFFFFF' : '#64748B'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Soru Kutucukları */}
                {Array.from({ length: questionCount }).map((_, qIdx) => (
                  <View key={qIdx} style={{ width: 50, alignItems: 'center' }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#475569', marginBottom: 2 }}>
                      S{qIdx + 1} (/{questionMaxScores[qIdx] || 10})
                    </Text>
                    <TextInput
                      style={[
                        styles.scoreInput,
                        { width: 50, backgroundColor: quickAbsent ? '#FEE2E2' : '#FFFFFF' },
                      ]}
                      keyboardType="numeric"
                      editable={!quickAbsent}
                      placeholder={quickAbsent ? 'G' : '0'}
                      placeholderTextColor={quickAbsent ? '#EF4444' : '#CBD5E1'}
                      value={quickAbsent ? '' : (quickScores[qIdx] ?? '')}
                      onChangeText={(val) => handleQuickScoreChange(qIdx, val)}
                      maxLength={3}
                    />
                  </View>
                ))}

                {/* En Sondaki Mini Aktar Butonu */}
                <View style={{ alignItems: 'center', marginLeft: 4 }}>
                  <Text style={{ fontSize: 9.5, fontWeight: '700', color: 'transparent', marginBottom: 2 }}>İşlem</Text>
                  <TouchableOpacity
                    onPress={handleApplyQuickEntry}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: quickMatchedStudent ? '#16A34A' : '#94A3B8',
                      paddingHorizontal: 12,
                      height: 32,
                      borderRadius: 8,
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                      Aktar
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </View>
        )}

        {/* 4. SORU VE SINAV BAŞARI ANALİZİ KARTI */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>4. Soru Başarı Analizleri (%)</Text>
          <Text style={{ fontSize: 11.5, color: '#64748B', marginBottom: 10 }}>
            Her sorunun sınıf genelinde ortalama puanı ve başarı oranı
          </Text>

          <View style={{ gap: 8 }}>
            {questionAnalytics.map((qa) => {
              const isHigh = qa.successRate >= 70;
              const isLow = qa.successRate <= 40;
              const barColor = isHigh ? '#10B981' : isLow ? '#EF4444' : '#F59E0B';

              return (
                <View key={qa.qNum} style={styles.analysisRow}>
                  <View style={{ width: 60 }}>
                    <Text style={styles.analysisQNum}>{qa.qNum}. Soru</Text>
                    <Text style={styles.analysisMax}>({qa.maxScore} P)</Text>
                  </View>

                  <View style={{ flex: 1, paddingHorizontal: 8 }}>
                    <View style={styles.progressBarWrap}>
                      <View style={[styles.progressBarFill, { width: `${Math.min(qa.successRate, 100)}%`, backgroundColor: barColor }]} />
                    </View>
                    <Text style={styles.analysisAvgText}>
                      Ort: {qa.avgScore} Puan
                    </Text>
                  </View>

                  <View style={[styles.rateBadge, { backgroundColor: isHigh ? '#DCFCE7' : isLow ? '#FEE2E2' : '#FEF3C7' }]}>
                    <Text style={[styles.rateBadgeText, { color: isHigh ? '#15803D' : isLow ? '#DC2626' : '#D97706' }]}>
                      %{qa.successRate}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* MODAL 1: SORU & PUANLAMA ŞABLONUNU BAŞKA ŞUBELERE KOPYALAMA */}
      <Modal visible={copyModalVisible} animationType="slide" transparent onRequestClose={() => setCopyModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Soru Şablonunu Aktar</Text>
                <Text style={styles.modalSub}>
                  {questionCount} soru ve toplam {totalExamMax} puanlık şablonu hangi şubelere aktarmak istiyorsunuz?
                </Text>
              </View>
              <TouchableOpacity onPress={() => setCopyModalVisible(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 280, marginVertical: 10 }}>
              {classes
                .filter((c) => c.id !== selectedClassId)
                .map((c) => {
                  const isChecked = targetClassIds.includes(c.id);
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.modalClassItem, isChecked && styles.modalClassItemActive]}
                      onPress={() => {
                        setTargetClassIds((prev) =>
                          isChecked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        );
                      }}
                    >
                      <Ionicons
                        name={isChecked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={isChecked ? '#4F46E5' : '#94A3B8'}
                      />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', flex: 1 }}>
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setCopyModalVisible(false)}>
                <Text style={styles.modalCancelBtnText}>İptal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleCopyTemplateToClasses}>
                <Text style={styles.modalConfirmBtnText}>Seçilen Şubelere Aktar ({targetClassIds.length})</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: RAPOR ALMA SEÇİMİ (EXCEL / PDF VE ŞUBE SEÇİMİ) */}
      <Modal visible={reportModalVisible} animationType="slide" transparent onRequestClose={() => setReportModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Klasik Sınav Raporu İndir</Text>
                <Text style={styles.modalSub}>Format ve dahil edilecek şubeleri seçin</Text>
              </View>
              <TouchableOpacity onPress={() => setReportModalVisible(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Format Seçimi: Excel vs PDF */}
            <View style={styles.formatSelectorRow}>
              <TouchableOpacity
                style={[styles.formatBtn, reportType === 'excel' && styles.formatBtnActive]}
                onPress={() => setReportType('excel')}
              >
                <Ionicons name="document" size={16} color={reportType === 'excel' ? '#FFFFFF' : '#15803D'} />
                <Text style={[styles.formatBtnText, reportType === 'excel' && styles.formatBtnTextActive]}>
                  📊 Excel (.xlsx)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.formatBtn, reportType === 'pdf' && styles.formatBtnActivePdf]}
                onPress={() => setReportType('pdf')}
              >
                <Ionicons name="print" size={16} color={reportType === 'pdf' ? '#FFFFFF' : '#EA580C'} />
                <Text style={[styles.formatBtnText, reportType === 'pdf' && styles.formatBtnTextActive]}>
                  📄 PDF / Yazdır
                </Text>
              </TouchableOpacity>
            </View>

            {/* Dahil Edilecek Şubeler */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>Rapora Dahil Edilecek Şubeler:</Text>
              <TouchableOpacity
                onPress={() => {
                  if (reportSelectedClassIds.length === classes.length) {
                    setReportSelectedClassIds([]);
                  } else {
                    setReportSelectedClassIds(classes.map((c) => c.id));
                  }
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#4F46E5' }}>
                  {reportSelectedClassIds.length === classes.length ? 'Temizle' : 'Tümünü Seç'}
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 220 }}>
              {classes.map((c) => {
                const isChecked = reportSelectedClassIds.includes(c.id);
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.modalClassItem, isChecked && styles.modalClassItemActive]}
                    onPress={() => {
                      setReportSelectedClassIds((prev) =>
                        isChecked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                      );
                    }}
                  >
                    <Ionicons
                      name={isChecked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={isChecked ? '#4F46E5' : '#94A3B8'}
                    />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', flex: 1 }}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setReportModalVisible(false)}>
                <Text style={styles.modalCancelBtnText}>Kapat</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, reportType === 'pdf' && { backgroundColor: '#EA580C' }]}
                disabled={generatingReport}
                onPress={handleExecuteReport}
              >
                {generatingReport ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmBtnText}>
                    {reportType === 'excel' ? 'Excel Dosyasını Oluştur' : 'PDF Raporunu Aç'} ({reportSelectedClassIds.length})
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 3: DERS ADI SEÇİMİ (ÖĞRETMENİN KENDİ GİRDİĞİ DERSLER LİSTESİ DROPDOWN) */}
      <Modal
        visible={courseDropdownVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setCourseDropdownVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Ders Seçimi</Text>
                <Text style={styles.modalSub}>
                  Ders programınızda tanımlı girdiğiniz derslerden birini seçin:
                </Text>
              </View>
              <TouchableOpacity onPress={() => setCourseDropdownVisible(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 300, marginVertical: 10 }}>
              {teacherCourses.length === 0 ? (
                <Text style={{ fontSize: 12, color: '#64748B', paddingVertical: 12, textAlign: 'center' }}>
                  Henüz ders programınızda tanımlı bir ders bulunamadı. Aşağıdan ders adı ekleyebilirsiniz.
                </Text>
              ) : (
                teacherCourses.map((cName) => {
                  const isSelected = courseName.trim().toLowerCase() === cName.trim().toLowerCase();
                  const isTaughtInCurrentClass =
                    selectedClassId !== null &&
                    (classCoursesMap[selectedClassId] || []).some(
                      (x) => x.trim().toLowerCase() === cName.trim().toLowerCase()
                    );
                  return (
                    <TouchableOpacity
                      key={cName}
                      style={[styles.modalClassItem, isSelected && styles.modalClassItemActive]}
                      onPress={() => {
                        if (selectedClassId && courseName && courseName !== cName) {
                          const prevKey = getDraftKey(selectedClassId, courseName, examTitle);
                          classDraftsRef.current[prevKey] = {
                            questionCount,
                            questionMaxScores: [...questionMaxScores],
                            studentScores,
                            isSharedWithStudent,
                            isSharedWithParent,
                          };
                        }
                        setCourseName(cName);
                        setCourseDropdownVisible(false);
                      }}
                    >
                      <Ionicons
                        name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                        size={19}
                        color={isSelected ? '#4F46E5' : '#94A3B8'}
                      />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', flex: 1 }}>
                        {cName}
                      </Text>
                      {isTaughtInCurrentClass && (
                        <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#15803D' }}>
                            Bu Şubenin Dersi
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>

            {/* Listede olmayan yeni bir ders ekleme alanı */}
            <View style={{ borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 6 }}>
                Listede olmayan farklı bir ders ekle:
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  placeholder="Ders adı yazın..."
                  placeholderTextColor="#94A3B8"
                  value={customCourseInput}
                  onChangeText={setCustomCourseInput}
                />
                <TouchableOpacity
                  style={styles.modalConfirmBtn}
                  onPress={() => {
                    const clean = customCourseInput.trim();
                    if (!clean) return;
                    if (!teacherCourses.includes(clean)) {
                      setTeacherCourses((prev) => [...prev, clean]);
                    }
                    setCourseName(clean);
                    setCustomCourseInput('');
                    setCourseDropdownVisible(false);
                  }}
                >
                  <Text style={styles.modalConfirmBtnText}>Seç</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL 4: DAHA ÖNCE GİRİLEN TÜM SINAVLARIM LİSTESİ (GÖRÜNTÜLE / DÜZENLE / SİL) */}
      <Modal
        visible={savedExamsModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSavedExamsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 580 }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>📋 Daha Önce Girilen Sınavlarım ({savedExams.length})</Text>
                <Text style={styles.modalSub}>
                  Kaydettiğiniz tüm sınavları görebilir, istediğiniz sınava dokunarak notları veya soru puanlarını düzeltebilirsiniz.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSavedExamsModalVisible(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 380, marginVertical: 10 }}>
              {savedExams.length === 0 ? (
                <View style={{ padding: 24, alignItems: 'center' }}>
                  <Ionicons name="document-text-outline" size={42} color="#94A3B8" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#475569', marginTop: 8 }}>
                    Henüz Kayıtlı Sınav Bulunmuyor
                  </Text>
                  <Text style={{ fontSize: 11.5, color: '#64748B', textAlign: 'center', marginTop: 4 }}>
                    Sınav notlarını girip üstteki "Kaydet" butonuna bastığınızda tüm sınavlarınız burada listelenecektir.
                  </Text>
                </View>
              ) : (
                savedExams.map((item) => {
                  const isCurrent =
                    selectedClassId === item.classId &&
                    courseName.trim() === item.courseName.trim() &&
                    examTitle.trim() === item.examTitle.trim();

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.savedExamListRow,
                        isCurrent && { borderColor: '#4F46E5', backgroundColor: '#EEF2FF' },
                      ]}
                    >
                      <TouchableOpacity
                        style={{ flex: 1 }}
                        onPress={() => handleLoadSavedExam(item)}
                        activeOpacity={0.75}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <View style={styles.savedExamClassBadge}>
                            <Text style={styles.savedExamClassBadgeText}>{item.className}</Text>
                          </View>
                          <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }}>
                            {item.courseName}
                          </Text>
                          <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#334155' }}>
                              {item.term || 1}. Dönem • {getExamTypeLabel(item.examType)}
                            </Text>
                          </View>
                        </View>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                          <Text style={{ fontSize: 11, color: '#475569', fontWeight: '600' }}>
                            📝 {item.questionCount} Soru ({item.totalMaxScore} Puan)
                          </Text>
                          <Text style={{ fontSize: 11, color: '#4F46E5', fontWeight: '800' }}>
                            📊 Sınıf Ort: {item.averageScore}
                          </Text>
                          <Text style={{ fontSize: 10.5, color: item.isSharedWithStudent || item.isSharedWithParent ? '#15803D' : '#64748B', fontWeight: '700' }}>
                            {item.isSharedWithStudent && item.isSharedWithParent
                              ? '👁️ Öğrenci & Veliye Açık'
                              : item.isSharedWithStudent
                              ? '👁️ Öğrenciye Açık'
                              : item.isSharedWithParent
                              ? '👁️ Veliye Açık'
                              : '🔒 Sadece Öğretmen'}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                          style={styles.savedExamEditBtn}
                          onPress={() => handleLoadSavedExam(item)}
                        >
                          <Ionicons name="create-outline" size={14} color="#FFFFFF" />
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                            Düzenle
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.savedExamDeleteBtn}
                          onPress={() => handleDeleteSavedExam(item)}
                        >
                          <Ionicons name="trash-outline" size={14} color="#DC2626" />
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#DC2626' }}>
                            Sil
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {savedExams.length > 0 ? (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#FEF2F2',
                    borderWidth: 1,
                    borderColor: '#FECACA',
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                  }}
                  onPress={handleDeleteAllSavedExams}
                >
                  <Ionicons name="trash" size={14} color="#DC2626" />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#DC2626' }}>
                    Tüm Sınavları Temizle ({savedExams.length})
                  </Text>
                </TouchableOpacity>
              ) : (
                <View />
              )}
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setSavedExamsModalVisible(false)}>
                <Text style={styles.modalCancelBtnText}>Kapat</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* WEB-ONLY: E-OKUL / DIŞ SİSTEM KLAVYE ROBOTU & OTOMATİK AKTARIM MODALI */}
      {Platform.OS === 'web' && (
        <Modal
          visible={eOkulModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setEOkulModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { maxWidth: 520, maxHeight: '90%' }]}>
              {/* Modal Başlık + (i) Bilgi Butonu + Kapat */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="flash" size={18} color="#6D28D9" />
                  <Text style={[styles.modalTitle, { marginBottom: 0 }]}>
                    e-Okul / Dış Sistem Otomatik Aktarım
                  </Text>
                  <TouchableOpacity
                    onPress={() => setEOkulInfoVisible((v) => !v)}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: eOkulInfoVisible ? '#6D28D9' : '#EDE9FE',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: '#C4B5FD',
                    }}
                    accessibilityLabel="Nasıl Çalışır?"
                  >
                    <Text style={{ fontSize: 11, fontWeight: '900', color: eOkulInfoVisible ? '#FFFFFF' : '#6D28D9' }}>
                      i
                    </Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => setEOkulModalVisible(false)}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </TouchableOpacity>
              </View>

              {/* (i) Butonuna Basılınca Açılan Minik Fontlu Kullanım Rehberi */}
              {eOkulInfoVisible && (
                <View
                  style={{
                    backgroundColor: '#F5F3FF',
                    borderWidth: 1,
                    borderColor: '#DDD6FE',
                    borderRadius: 10,
                    padding: 9,
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ fontSize: 10.5, lineHeight: 15, color: '#4C1D95', fontWeight: '600' }}>
                    <Text style={{ fontWeight: '800' }}>Nasıl Kullanılır? (2 Pratik Yöntem):{"\n"}</Text>
                    <Text style={{ fontWeight: '800' }}>1) Windows Klavye Robotu (.bat — Önerilen):{"\n"}</Text>
                    • Aşağıdan aktarım türünü seçip <Text style={{ fontWeight: '800' }}>"Klavye Robotunu İndir"</Text> butonuna basın ve inen dosyayı çalıştırın (kurulum gerektirmez).{"\n"}
                    • e-Okul (veya hedef program) ekranına geçip <Text style={{ fontWeight: '800' }}>1. öğrencinin ilk kutucuğuna fareyle tıklayın</Text>.{"\n"}
                    • Hazır olduğunuzda klavyeden <Text style={{ fontWeight: '800' }}>Ctrl + F8</Text> tuşlarına basın. Robot tüm sayıları ve geçiş tuşlarını sırayla otomatik girer (<Text style={{ fontWeight: '800' }}>ESC</Text> ile anında durur).{"\n"}
                    <Text style={{ fontWeight: '800' }}>2) Tarayıcı Yer İmi / Tek Tıkla Doldur:{"\n"}</Text>
                    • Yer İmi kodunu kopyalayıp tarayıcınızın yer imlerine ekleyin; e-Okul'da ilk kutuya tıklayıp yer imine bastığınızda sayfadaki tüm kutuları 1 saniyede doldurur.
                  </Text>
                </View>
              )}

              <ScrollView style={{ maxHeight: 430 }} showsVerticalScrollIndicator={true}>
                {(() => {
                  const transferOpts = {
                    mode: eOkulMode,
                    zeroBehavior: eOkulZeroBehavior,
                    cellAdvanceKey: eOkulCellKey,
                    rowEndAdvanceKey: eOkulRowEndKey,
                    extraRowEndTabs: eOkulExtraTabs,
                    delayMs: eOkulDelayMs,
                  };
                  const allRows = buildTransferRows(
                    students,
                    studentScores,
                    questionCount,
                    getStudentTotal,
                    transferOpts,
                    absentStudentIds
                  );
                  const totalStudentCount = allRows.length;
                  const parsedStart = Math.max(1, Math.min(totalStudentCount || 1, parseInt(eOkulRangeStart, 10) || 1));
                  const parsedEndRaw = parseInt(eOkulRangeEnd, 10);
                  const parsedEnd = !isNaN(parsedEndRaw) && parsedEndRaw >= parsedStart
                    ? Math.min(totalStudentCount, parsedEndRaw)
                    : totalStudentCount;
                  const rows = allRows.slice(parsedStart - 1, parsedEnd);
                  const totalCells = rows.reduce((acc, r) => acc + r.values.length, 0);
                  const activeClsName = classes.find((c) => c.id === selectedClassId)?.name || 'Şube';
                  const rangeChunks: { label: string; s: number; e: number }[] = [];
                  for (let s = 1; s <= totalStudentCount; s += 5) {
                    rangeChunks.push({ label: `${s}-${Math.min(totalStudentCount, s + 4)}`, s, e: Math.min(totalStudentCount, s + 4) });
                  }

                  return (
                    <View style={{ gap: 10 }}>
                      {/* Özet Bilgi */}
                      <View
                        style={{
                          backgroundColor: '#EEF2FF',
                          borderRadius: 10,
                          padding: 10,
                          borderWidth: 1,
                          borderColor: '#C7D2FE',
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 6,
                        }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#3730A3' }}>
                          {activeClsName} • {courseName || 'Ders'} ({examTitle})
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#4338CA' }}>
                          {parsedStart}–{parsedEnd}. sıra ({rows.length}/{totalStudentCount} Öğrenci • {totalCells} Kutucuk)
                        </Text>
                      </View>

                      {/* Öğrenci Aralığı Seçimi (e-Okul ORA-01460 / Parça Parça Aktarım) */}
                      <View
                        style={{
                          backgroundColor: '#FFFBEB',
                          borderRadius: 10,
                          padding: 10,
                          borderWidth: 1,
                          borderColor: '#FDE68A',
                          gap: 6,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400E' }}>
                            Öğrenci Aralığı (Sıra No — parça parça aktarım için):
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <TextInput
                              value={eOkulRangeStart}
                              onChangeText={(t) => setEOkulRangeStart(t.replace(/\D/g, ''))}
                              keyboardType="numeric"
                              placeholder="1"
                              style={{
                                width: 42,
                                height: 26,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: '#F59E0B',
                                backgroundColor: '#FFFFFF',
                                textAlign: 'center',
                                fontSize: 11,
                                fontWeight: '800',
                                color: '#1E293B',
                              }}
                            />
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400E' }}>–</Text>
                            <TextInput
                              value={eOkulRangeEnd}
                              onChangeText={(t) => setEOkulRangeEnd(t.replace(/\D/g, ''))}
                              keyboardType="numeric"
                              placeholder={String(totalStudentCount)}
                              style={{
                                width: 42,
                                height: 26,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: '#F59E0B',
                                backgroundColor: '#FFFFFF',
                                textAlign: 'center',
                                fontSize: 11,
                                fontWeight: '800',
                                color: '#1E293B',
                              }}
                            />
                          </View>
                        </View>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                          <TouchableOpacity
                            onPress={() => {
                              setEOkulRangeStart('1');
                              setEOkulRangeEnd('');
                            }}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 6,
                              backgroundColor: parsedStart === 1 && parsedEnd === totalStudentCount ? '#D97706' : '#FEF3C7',
                              borderWidth: 1,
                              borderColor: '#F59E0B',
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '800', color: parsedStart === 1 && parsedEnd === totalStudentCount ? '#FFF' : '#92400E' }}>
                              Tümü ({totalStudentCount})
                            </Text>
                          </TouchableOpacity>
                          {rangeChunks.map((ch) => {
                            const active = parsedStart === ch.s && parsedEnd === ch.e;
                            return (
                              <TouchableOpacity
                                key={ch.label}
                                onPress={() => {
                                  setEOkulRangeStart(String(ch.s));
                                  setEOkulRangeEnd(String(ch.e));
                                }}
                                style={{
                                  paddingHorizontal: 8,
                                  paddingVertical: 4,
                                  borderRadius: 6,
                                  backgroundColor: active ? '#D97706' : '#FEF3C7',
                                  borderWidth: 1,
                                  borderColor: '#F59E0B',
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: '800', color: active ? '#FFF' : '#92400E' }}>
                                  {ch.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {/* 1. Aktarım Türü */}
                      <View>
                        <Text style={styles.fieldLabel}>1. Aktarılacak Veri Seçimi:</Text>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                          {[
                            { id: 'questions_only' as TransferMode, label: 'Sadece Soru Puanları' },
                            { id: 'grade_only' as TransferMode, label: 'Sadece Sınav Notu' },
                            { id: 'both' as TransferMode, label: 'Hem Puanlar Hem Not' },
                          ].map((opt) => {
                            const active = eOkulMode === opt.id;
                            return (
                              <TouchableOpacity
                                key={opt.id}
                                onPress={() => {
                                  setEOkulMode(opt.id);
                                  if (opt.id === 'grade_only') {
                                    setEOkulRowEndKey('DOWN');
                                    setEOkulExtraTabs(0);
                                  } else {
                                    setEOkulRowEndKey('TAB');
                                  }
                                }}
                                style={{
                                  paddingHorizontal: 10,
                                  paddingVertical: 7,
                                  borderRadius: 8,
                                  backgroundColor: active ? '#6D28D9' : '#F1F5F9',
                                  borderWidth: 1,
                                  borderColor: active ? '#6D28D9' : '#CBD5E1',
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFFFFF' : '#334155' }}>
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {/* 2. Puanı 0 / Girmedi Olanlar */}
                      <View>
                        <Text style={styles.fieldLabel}>2. Boş / 0 Puan Davranışı:</Text>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                          {[
                            { id: 'write_zero' as ZeroScoreBehavior, label: '0 Yaz' },
                            { id: 'skip_empty' as ZeroScoreBehavior, label: 'Boş Bırak & Geç' },
                            { id: 'write_g' as ZeroScoreBehavior, label: 'G Yaz (Girmedi)' },
                          ].map((opt) => {
                            const active = eOkulZeroBehavior === opt.id;
                            return (
                              <TouchableOpacity
                                key={opt.id}
                                onPress={() => setEOkulZeroBehavior(opt.id)}
                                style={{
                                  paddingHorizontal: 10,
                                  paddingVertical: 6,
                                  borderRadius: 8,
                                  backgroundColor: active ? '#0F766E' : '#F1F5F9',
                                  borderWidth: 1,
                                  borderColor: active ? '#0F766E' : '#CBD5E1',
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : '#334155' }}>
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {/* 3. Tuş Kombinasyonu & Bekleme Süresi */}
                      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                        {eOkulMode !== 'grade_only' && (
                          <View style={{ flex: 1, minWidth: 150 }}>
                            <Text style={styles.fieldLabel}>Sorular Arası Geçiş Tuşu:</Text>
                            <View style={{ flexDirection: 'row', gap: 4 }}>
                              {(['TAB', 'ENTER', 'DOWN'] as AdvanceKeyType[]).map((k) => (
                                <TouchableOpacity
                                  key={k}
                                  onPress={() => setEOkulCellKey(k)}
                                  style={{
                                    flex: 1,
                                    paddingVertical: 6,
                                    borderRadius: 7,
                                    alignItems: 'center',
                                    backgroundColor: eOkulCellKey === k ? '#4F46E5' : '#F1F5F9',
                                    borderWidth: 1,
                                    borderColor: eOkulCellKey === k ? '#4F46E5' : '#CBD5E1',
                                  }}
                                >
                                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: eOkulCellKey === k ? '#FFF' : '#334155' }}>
                                    {k === 'DOWN' ? '↓ Aşağı' : k}
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </View>
                        )}

                        <View style={{ flex: 1, minWidth: 150 }}>
                          <Text style={styles.fieldLabel}>Sonraki Öğrenciye Geçiş:</Text>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {(['TAB', 'DOWN', 'ENTER'] as AdvanceKeyType[]).map((k) => (
                              <TouchableOpacity
                                key={k}
                                onPress={() => setEOkulRowEndKey(k)}
                                style={{
                                  flex: 1,
                                  paddingVertical: 6,
                                  borderRadius: 7,
                                  alignItems: 'center',
                                  backgroundColor: eOkulRowEndKey === k ? '#4F46E5' : '#F1F5F9',
                                  borderWidth: 1,
                                  borderColor: eOkulRowEndKey === k ? '#4F46E5' : '#CBD5E1',
                                }}
                              >
                                <Text style={{ fontSize: 10.5, fontWeight: '800', color: eOkulRowEndKey === k ? '#FFF' : '#334155' }}>
                                  {k === 'DOWN' ? '↓ Aşağı' : k}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                        <View style={{ flex: 1, minWidth: 190 }}>
                          <Text style={styles.fieldLabel}>Sıradaki Öğrenciye Geçiş TAB Sayısı (Dropdown atlamak için):</Text>
                          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                            {[1, 2, 3, 4, 5].map((totalTabs) => {
                              const extraVal = totalTabs - 1;
                              const isActive = eOkulExtraTabs === extraVal;
                              return (
                                <TouchableOpacity
                                  key={totalTabs}
                                  onPress={() => setEOkulExtraTabs(extraVal)}
                                  style={{
                                    flex: 1,
                                    paddingVertical: 6,
                                    borderRadius: 7,
                                    alignItems: 'center',
                                    backgroundColor: isActive ? '#4F46E5' : '#F1F5F9',
                                    borderWidth: 1,
                                    borderColor: isActive ? '#4F46E5' : '#CBD5E1',
                                  }}
                                >
                                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: isActive ? '#FFF' : '#334155' }}>
                                    {totalTabs}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                            <TextInput
                              value={String(eOkulExtraTabs + 1)}
                              onChangeText={(txt) => {
                                const parsed = parseInt(txt.replace(/\D/g, ''), 10);
                                if (!isNaN(parsed) && parsed >= 1 && parsed <= 16) {
                                  setEOkulExtraTabs(parsed - 1);
                                } else if (txt === '') {
                                  setEOkulExtraTabs(0);
                                }
                              }}
                              keyboardType="numeric"
                              maxLength={2}
                              style={{
                                width: 38,
                                height: 29,
                                borderRadius: 7,
                                borderWidth: 1,
                                borderColor: '#CBD5E1',
                                backgroundColor: '#FFFFFF',
                                textAlign: 'center',
                                fontSize: 11,
                                fontWeight: '800',
                                color: '#1E293B',
                              }}
                            />
                          </View>
                        </View>

                        <View style={{ flex: 1, minWidth: 150 }}>
                          <Text style={styles.fieldLabel}>Adım Bekleme Süresi:</Text>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {[80, 150, 350, 1000].map((ms) => (
                              <TouchableOpacity
                                key={ms}
                                onPress={() => setEOkulDelayMs(ms)}
                                style={{
                                  flex: 1,
                                  paddingVertical: 6,
                                  borderRadius: 7,
                                  alignItems: 'center',
                                  backgroundColor: eOkulDelayMs === ms ? '#4F46E5' : '#F1F5F9',
                                  borderWidth: 1,
                                  borderColor: eOkulDelayMs === ms ? '#4F46E5' : '#CBD5E1',
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: '800', color: eOkulDelayMs === ms ? '#FFF' : '#334155' }}>
                                  {ms >= 1000 ? '1 sn' : `${ms}ms`}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      </View>

                      {/* Aksiyon Butonları */}
                      <View style={{ gap: 8, marginTop: 4 }}>
                        <TouchableOpacity
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            backgroundColor: '#6D28D9',
                            paddingVertical: 11,
                            borderRadius: 10,
                          }}
                          onPress={() => {
                            if (rows.length === 0) {
                              Alert.alert('Uyarı', 'Aktarılacak öğrenci bulunamadı.');
                              return;
                            }
                            const batContent = generateWindowsKeyboardRobotBat(
                              `${activeClsName} - ${courseName || 'Sinav'} (${examTitle})`,
                              rows,
                              transferOpts
                            );
                            const safeName = `${activeClsName}_${courseName || 'sinav'}_klavye_robotu.bat`
                              .replace(/[^a-zA-Z0-9._-]/g, '_');
                            downloadTextFileOnWeb(safeName, batContent);
                            setEOkulCopyFeedback(
                              '✅ Klavye robotu (.bat) indirildi! Çalıştırın, e-Okulda ilk kutuya tıklayın ve Ctrl + F8 tuşlarına basın.'
                            );
                          }}
                        >
                          <Ionicons name="hardware-chip-outline" size={17} color="#FFFFFF" />
                          <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
                            🤖 Windows Klavye Robotunu İndir (.bat — Ctrl + F8 ile Başlat)
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                            backgroundColor: '#0F766E',
                            paddingVertical: 10,
                            borderRadius: 10,
                          }}
                          onPress={async () => {
                            if (rows.length === 0) {
                              Alert.alert('Uyarı', 'Aktarılacak öğrenci bulunamadı.');
                              return;
                            }
                            const bm = generateEOkulBookmarkletCode(rows);
                            try {
                              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                await navigator.clipboard.writeText(bm);
                              }
                              setEOkulCopyFeedback(
                                '✅ Tarayıcı Yer İmi (Bookmarklet) kodu panoya kopyalandı! Yer imi URL alanına yapıştırıp e-Okulda tıklayabilirsiniz.'
                              );
                            } catch {
                              setEOkulCopyFeedback('⚠️ Pano izni verilemedi.');
                            }
                          }}
                        >
                          <Ionicons name="bookmark-outline" size={16} color="#FFFFFF" />
                          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>
                            🔖 Tarayıcı Yer İmi (Tek Tıkla Doldur) Kodunu Kopyala
                          </Text>
                        </TouchableOpacity>

                        {eOkulCopyFeedback && (
                          <View
                            style={{
                              backgroundColor: '#ECFDF5',
                              borderWidth: 1,
                              borderColor: '#6EE7B7',
                              borderRadius: 8,
                              padding: 8,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#065F46' }}>
                              {eOkulCopyFeedback}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })()}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  backBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    flexShrink: 0,
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  reportOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EA580C',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  reportOpenBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  saveDbBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#16A34A',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  saveDbBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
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
  },
  copyTemplateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  copyTemplateBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  classChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  classChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  classChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  classChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  qCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    marginTop: 4,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    overflow: 'hidden',
  },
  stepperBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperInput: {
    width: 44,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    paddingVertical: 4,
  },
  visibilityCard: {
    marginTop: 12,
    padding: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  totalMaxBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  totalMaxBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4338CA',
  },
  qScoreColBox: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 6,
    minWidth: 62,
  },
  qNumLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 3,
  },
  qMaxInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    width: 48,
    paddingVertical: 3,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  qUnitText: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginTop: 2,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  thCell: {
    paddingVertical: 8,
    paddingHorizontal: 4,
    fontSize: 11,
    fontWeight: '800',
    color: '#334155',
  },
  tableMaxRow: {
    flexDirection: 'row',
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  maxCell: {
    paddingVertical: 5,
    paddingHorizontal: 4,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingVertical: 3,
  },
  tdCell: {
    paddingHorizontal: 4,
    fontSize: 11.5,
    color: '#1E293B',
  },
  scoreInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    width: 44,
    paddingVertical: 3,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  totalCellWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
    paddingVertical: 5,
    borderRadius: 4,
  },
  totalCellText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#4338CA',
  },
  analysisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  analysisQNum: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  analysisMax: {
    fontSize: 10,
    color: '#94A3B8',
  },
  progressBarWrap: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  analysisAvgText: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  rateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    minWidth: 46,
    alignItems: 'center',
  },
  rateBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 10,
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
    lineHeight: 16,
  },
  modalClassItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 6,
  },
  modalClassItemActive: {
    borderColor: '#818CF8',
    backgroundColor: '#EEF2FF',
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  modalCancelBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  modalConfirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#4F46E5',
  },
  modalConfirmBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  formatSelectorRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  formatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
  },
  formatBtnActive: {
    backgroundColor: '#16A34A',
    borderColor: '#16A34A',
  },
  formatBtnActivePdf: {
    backgroundColor: '#EA580C',
    borderColor: '#EA580C',
  },
  formatBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#166534',
  },
  formatBtnTextActive: {
    color: '#FFFFFF',
  },
  savedExamsBannerCard: {
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#C7D2FE',
  },
  savedExamsModalOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  savedExamsModalOpenBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  savedExamMiniCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    minWidth: 145,
    maxWidth: 190,
  },
  savedExamMiniCardActive: {
    borderColor: '#4F46E5',
    backgroundColor: '#F5F3FF',
  },
  savedExamClassBadge: {
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  savedExamClassBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#3730A3',
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 38,
  },
  dropdownButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
  },
  termToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  termToggleBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termToggleBtnActive: {
    backgroundColor: '#4F46E5',
  },
  termToggleBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  termToggleBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  examTypeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  examTypeChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  examTypeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  examTypeChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  savedExamListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    marginBottom: 8,
  },
  savedExamEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  savedExamDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
});
