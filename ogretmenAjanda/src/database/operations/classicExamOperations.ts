import { getDB } from '../db';
import { apiRequest } from '../../services/apiClient';
import { getGradesByStudentAndTerm, saveStudentGrades } from './gradeOperations';

export type ClassicExamSlotType = 'exam1' | 'exam2' | 'exam3' | 'perf1' | 'perf2' | 'perf3' | 'quiz';

export const CLASSIC_EXAM_TYPE_OPTIONS: Array<{
  key: ClassicExamSlotType;
  label: string;
  shortLabel: string;
}> = [
  { key: 'exam1', label: '1. Yazılı Sınavı', shortLabel: '1. Yazılı' },
  { key: 'exam2', label: '2. Yazılı Sınavı', shortLabel: '2. Yazılı' },
  { key: 'exam3', label: '3. Yazılı Sınavı', shortLabel: '3. Yazılı' },
  { key: 'perf1', label: '1. Performans', shortLabel: '1. Performans' },
  { key: 'perf2', label: '2. Performans', shortLabel: '2. Performans' },
];

export function getExamTypeLabel(examType?: string): string {
  const found = CLASSIC_EXAM_TYPE_OPTIONS.find((o) => o.key === examType);
  return found ? found.label : '1. Yazılı Sınavı';
}

export function buildStandardExamTitle(term: number, examType: string): string {
  return `${term}. Dönem ${getExamTypeLabel(examType)}`;
}

export interface ClassicExamConfig {
  id?: number;
  schoolId?: number;
  classId: number;
  courseName: string;
  examTitle: string;
  term?: number;
  examType?: ClassicExamSlotType | string;
  questionCount: number;
  questionMaxScoresJson: string; // JSON array of numbers e.g. "[10, 15, 10...]"
  isSharedWithStudent: boolean; // Öğrenci görebilir mi
  isSharedWithParent: boolean;  // Veli görebilir mi
  updatedAt?: string;
}

export interface SavedClassicExamSummary extends ClassicExamConfig {
  id: number;
  className: string;
  studentCount: number;
  scoredStudentCount: number;
  averageScore: number;
  totalMaxScore: number;
}

export interface ClassicExamStudentScore {
  id?: number;
  examConfigId?: number;
  studentId: number;
  scoresJson: string; // JSON array or object e.g. "[10, 8, 15...]"
  totalScore: number;
  updatedAt?: string;
}

/**
 * Tabloları ve yeni sütunları garantiye al
 */
export async function ensureClassicExamTables(): Promise<void> {
  const db = await getDB();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS classic_exam_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_id INTEGER,
      class_id INTEGER NOT NULL,
      course_name TEXT NOT NULL,
      exam_title TEXT NOT NULL,
      term INTEGER DEFAULT 1,
      exam_type TEXT DEFAULT 'exam1',
      question_count INTEGER NOT NULL,
      question_max_scores TEXT NOT NULL,
      is_shared_with_student INTEGER DEFAULT 0,
      is_shared_with_parent INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(class_id, course_name, exam_title)
    );

    CREATE TABLE IF NOT EXISTS classic_exam_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_config_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      scores_json TEXT NOT NULL,
      total_score REAL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (exam_config_id) REFERENCES classic_exam_configs(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE(exam_config_id, student_id)
    );
  `);

  // Eski tablolarda exam_type sütunu yoksa ekle
  try {
    await db.execAsync(`ALTER TABLE classic_exam_configs ADD COLUMN exam_type TEXT DEFAULT 'exam1'`);
  } catch {
    // Sütun zaten mevcut
  }
}

/**
 * Sınav başlığından dönem ve sınav türünü tahmin et (eski kayıtlar için geri uyumluluk)
 */
export function inferTermAndExamTypeFromTitle(
  examTitle: string,
  dbTerm?: number,
  dbExamType?: string
): { term: number; examType: ClassicExamSlotType } {
  let term = dbTerm === 2 ? 2 : 1;
  if (!dbTerm && examTitle.includes('2. Dönem')) {
    term = 2;
  }

  if (
    dbExamType &&
    ['exam1', 'exam2', 'exam3', 'perf1', 'perf2', 'perf3', 'quiz'].includes(dbExamType)
  ) {
    return { term, examType: dbExamType as ClassicExamSlotType };
  }

  const lower = (examTitle || '').toLowerCase();
  if (lower.includes('3. yazılı') || lower.includes('3.yazılı')) return { term, examType: 'exam3' };
  if (lower.includes('2. yazılı') || lower.includes('2.yazılı')) return { term, examType: 'exam2' };
  if (lower.includes('2. performans') || lower.includes('2.performans')) return { term, examType: 'perf2' };
  if (lower.includes('1. performans') || lower.includes('1.performans') || lower.includes('performans')) {
    return { term, examType: 'perf1' };
  }
  return { term, examType: 'exam1' };
}

/**
 * Belirli bir sınıf, ders ve sınav için config getir
 */
export async function getClassicExamConfig(
  classId: number,
  courseName: string,
  examTitle: string
): Promise<ClassicExamConfig | null> {
  await ensureClassicExamTables();
  const db = await getDB();
  const row = await db.getFirstAsync<any>(
    `SELECT * FROM classic_exam_configs 
     WHERE class_id = ? AND course_name = ? AND exam_title = ?`,
    classId,
    courseName.trim(),
    examTitle.trim()
  );
  if (!row) return null;
  const inferred = inferTermAndExamTypeFromTitle(row.exam_title, row.term, row.exam_type);
  return {
    id: row.id,
    schoolId: row.school_id,
    classId: row.class_id,
    courseName: row.course_name,
    examTitle: row.exam_title,
    term: inferred.term,
    examType: inferred.examType,
    questionCount: row.question_count,
    questionMaxScoresJson: row.question_max_scores,
    isSharedWithStudent: !!row.is_shared_with_student,
    isSharedWithParent: !!row.is_shared_with_parent,
    updatedAt: row.updated_at,
  };
}

/**
 * Öğretmenin daha önce kaydettiği tüm sınavları özet istatistikleriyle listele
 */
export async function getAllSavedClassicExamConfigs(
  schoolId?: number
): Promise<SavedClassicExamSummary[]> {
  await ensureClassicExamTables();
  const db = await getDB();

  const query = `
    SELECT 
      cfg.*,
      COALESCE(c.name, 'Şube #' || cfg.class_id) as class_name,
      (SELECT COUNT(*) FROM students st WHERE st.class_id = cfg.class_id) as class_student_count,
      (SELECT COUNT(*) FROM classic_exam_scores sc WHERE sc.exam_config_id = cfg.id) as scored_count,
      (SELECT AVG(sc.total_score) FROM classic_exam_scores sc WHERE sc.exam_config_id = cfg.id) as avg_score
    FROM classic_exam_configs cfg
    LEFT JOIN classes c ON c.id = cfg.class_id
    WHERE (? IS NULL OR cfg.school_id = ? OR c.school_id = ? OR cfg.school_id IS NULL)
    ORDER BY cfg.updated_at DESC, cfg.id DESC
  `;

  const sId = schoolId ?? null;
  const rows = await db.getAllAsync<any>(query, sId, sId, sId);

  return rows.map((row) => {
    const inferred = inferTermAndExamTypeFromTitle(row.exam_title, row.term, row.exam_type);
    let totalMax = 100;
    try {
      const parsed = JSON.parse(row.question_max_scores);
      if (Array.isArray(parsed)) {
        totalMax = parsed
          .slice(0, row.question_count || parsed.length)
          .reduce((acc: number, v: any) => acc + (Number(v) || 0), 0);
      }
    } catch {}

    return {
      id: row.id,
      schoolId: row.school_id,
      classId: row.class_id,
      className: row.class_name || `Şube #${row.class_id}`,
      courseName: row.course_name,
      examTitle: row.exam_title,
      term: inferred.term,
      examType: inferred.examType,
      questionCount: row.question_count,
      questionMaxScoresJson: row.question_max_scores,
      isSharedWithStudent: !!row.is_shared_with_student,
      isSharedWithParent: !!row.is_shared_with_parent,
      updatedAt: row.updated_at,
      studentCount: Number(row.class_student_count || 0),
      scoredStudentCount: Number(row.scored_count || 0),
      averageScore: row.avg_score !== null && row.avg_score !== undefined ? Number(Number(row.avg_score).toFixed(1)) : 0,
      totalMaxScore: totalMax,
    };
  });
}

/**
 * Kayıtlı bir sınavı, soru puanlarını ve dönemlik not çizelgesindeki (student_grades) karşılığını tamamen sil
 */
export async function deleteClassicExamConfig(configId: number): Promise<void> {
  await ensureClassicExamTables();
  const db = await getDB();

  const row = await db.getFirstAsync<any>(
    `SELECT * FROM classic_exam_configs WHERE id = ?`,
    configId
  );

  if (row) {
    const inferred = inferTermAndExamTypeFromTitle(row.exam_title, row.term, row.exam_type);
    if (['exam1', 'exam2', 'exam3', 'perf1', 'perf2', 'perf3'].includes(inferred.examType)) {
      try {
        await db.runAsync(
          `UPDATE student_grades SET ${inferred.examType} = NULL, updated_at = CURRENT_TIMESTAMP WHERE class_id = ? AND term = ?`,
          row.class_id,
          inferred.term
        );
      } catch {}
    }

    try {
      const clsRow = await db.getFirstAsync<{ name: string }>(
        `SELECT name FROM classes WHERE id = ?`,
        row.class_id
      );
      if (clsRow?.name) {
        const qs = `className=${encodeURIComponent(clsRow.name)}&courseName=${encodeURIComponent(row.course_name)}&examTitle=${encodeURIComponent(row.exam_title)}`;
        await apiRequest(`sync/classic-exam?${qs}`, 'DELETE');
      }
    } catch {
      // Çevrimdışıysa sunucu silme hatası yerel akışı kesmesin
    }
  }

  await db.runAsync(`DELETE FROM classic_exam_scores WHERE exam_config_id = ?`, configId);
  await db.runAsync(`DELETE FROM classic_exam_configs WHERE id = ?`, configId);
}

/**
 * Tüm kayıtlı sınavları ve puanlarını topluca sil (Yeni eğitim öğretim yılına geçerken temizlik için)
 */
export async function deleteAllClassicExamConfigs(schoolId?: number): Promise<number> {
  await ensureClassicExamTables();
  const list = await getAllSavedClassicExamConfigs(schoolId);
  for (const item of list) {
    await deleteClassicExamConfig(item.id);
  }
  return list.length;
}

/**
 * Sınav config ve soru tavan puanlarını kaydet
 */
export async function saveClassicExamConfig(
  config: ClassicExamConfig
): Promise<number> {
  await ensureClassicExamTables();
  const db = await getDB();

  const inferred = inferTermAndExamTypeFromTitle(config.examTitle, config.term, config.examType);

  await db.runAsync(
    `INSERT INTO classic_exam_configs 
      (school_id, class_id, course_name, exam_title, term, exam_type, question_count, question_max_scores, is_shared_with_student, is_shared_with_parent, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(class_id, course_name, exam_title) DO UPDATE SET
      term = excluded.term,
      exam_type = excluded.exam_type,
      question_count = excluded.question_count,
      question_max_scores = excluded.question_max_scores,
      is_shared_with_student = excluded.is_shared_with_student,
      is_shared_with_parent = excluded.is_shared_with_parent,
      updated_at = CURRENT_TIMESTAMP`,
    config.schoolId || null,
    config.classId,
    config.courseName.trim(),
    config.examTitle.trim(),
    inferred.term,
    inferred.examType,
    config.questionCount,
    config.questionMaxScoresJson,
    config.isSharedWithStudent ? 1 : 0,
    config.isSharedWithParent ? 1 : 0
  );

  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM classic_exam_configs WHERE class_id = ? AND course_name = ? AND exam_title = ?`,
    config.classId,
    config.courseName.trim(),
    config.examTitle.trim()
  );
  return row?.id || 0;
}

/**
 * Bir sınava ait tüm öğrenci soru puanlarını getir
 */
export async function getClassicExamScores(
  examConfigId: number
): Promise<Record<number, Record<number, number>>> {
  await ensureClassicExamTables();
  const db = await getDB();
  const rows = await db.getAllAsync<any>(
    `SELECT student_id, scores_json FROM classic_exam_scores WHERE exam_config_id = ?`,
    examConfigId
  );

  const result: Record<number, Record<number, number>> = {};
  rows.forEach((r) => {
    try {
      const parsed = JSON.parse(r.scores_json);
      result[r.student_id] = parsed;
    } catch {
      result[r.student_id] = {};
    }
  });
  return result;
}

/**
 * Öğrenci notlarını kaydet, yerel not çizelgesi (student_grades) ile eşleştir
 * ve paylaşıldıysa sunucuya / öğrenci-veli portalına soru dağılımıyla birlikte senkronize et
 */
export async function saveClassicExamStudentScores(
  examConfigId: number,
  scoresByStudent: Record<number, Record<number, number>>,
  options: {
    schoolId?: number;
    schoolCode?: string;
    classId?: number;
    className?: string;
    courseName: string;
    examTitle: string;
    term?: number;
    examType?: ClassicExamSlotType | string;
    questionCount?: number;
    questionMaxScores?: number[];
    isSharedWithStudent: boolean;
    isSharedWithParent: boolean;
    absentStudentIds?: Record<number, boolean>;
    students: { id: number; studentNumber?: string; fullName?: string }[];
  }
): Promise<void> {
  await ensureClassicExamTables();
  const db = await getDB();

  const inferred = inferTermAndExamTypeFromTitle(
    options.examTitle,
    options.term,
    options.examType
  );
  const term = inferred.term;
  const examType = inferred.examType;
  const examTypeLabel = getExamTypeLabel(examType);

  // Soru sayısı ve tavan puanlarını hazırla
  const qCount = options.questionCount || options.questionMaxScores?.length || 10;
  const qMaxList = options.questionMaxScores || Array.from({ length: qCount }, () => 10);
  const maxTotal = qMaxList.slice(0, qCount).reduce((acc, v) => acc + (Number(v) || 0), 0);

  // 1. Yerel veritabanına ve Dönemlik Not Çizelgesine (student_grades) kaydet
  for (const st of options.students) {
    const studentScoreMap = scoresByStudent[st.id] || {};
    let total = 0;
    for (let q = 0; q < qCount; q++) {
      total += Number(studentScoreMap[q]) || 0;
    }

    const json = JSON.stringify(studentScoreMap);

    await db.runAsync(
      `INSERT INTO classic_exam_scores (exam_config_id, student_id, scores_json, total_score, updated_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(exam_config_id, student_id) DO UPDATE SET
         scores_json = excluded.scores_json,
         total_score = excluded.total_score,
         updated_at = CURRENT_TIMESTAMP`,
      examConfigId,
      st.id,
      json,
      total
    );

    // 1.b Öğrenci detay kartındaki Dönemlik Not Durumu (student_grades) tablosunu da güncelle
    if (
      options.classId &&
      ['exam1', 'exam2', 'exam3', 'perf1', 'perf2', 'perf3'].includes(examType)
    ) {
      try {
        const existingGrades = await getGradesByStudentAndTerm(st.id, term);
        await saveStudentGrades(st.id, options.classId, term, {
          exam1: existingGrades?.exam1 ?? null,
          exam2: existingGrades?.exam2 ?? null,
          exam3: existingGrades?.exam3 ?? null,
          perf1: existingGrades?.perf1 ?? null,
          perf2: existingGrades?.perf2 ?? null,
          perf3: existingGrades?.perf3 ?? null,
          [examType]: total,
        });
      } catch {
        // student_grades güncelleme hatası ana kaydı kesmesin
      }
    }

    // 2. Veli / Öğrenci Portal Senkronizasyonu (Sunucuya Push)
    try {
      if (st.studentNumber) {
        const breakdownParts: string[] = [];
        for (let q = 0; q < qCount; q++) {
          const sc = Number(studentScoreMap[q]) || 0;
          const mx = Number(qMaxList[q]) || 10;
          breakdownParts.push(`S${q + 1}: ${sc}/${mx}`);
        }
        const breakdownStr = breakdownParts.join(' • ');
        const contentStr = `📚 Ders: ${options.courseName.trim()} | 📅 ${term}. Dönem - ${examTypeLabel}\n🎯 Puan: ${total} / ${maxTotal}\n📊 Soru Dağılımı: ${breakdownStr}`;

        await apiRequest('sync/evaluation', 'POST', {
          externalKey: `classic_exam_${options.schoolCode || options.schoolId || 1}_${options.classId || 0}_${options.courseName.trim()}_${term}_${examType}_${st.studentNumber.trim()}`,
          schoolCode: options.schoolCode || undefined,
          studentNumber: st.studentNumber.trim(),
          type: 'CLASSIC_EXAM',
          title: `${options.courseName.trim()} • ${term}. Dönem ${examTypeLabel}`,
          content: contentStr,
          score: total,
          isSharedWithStudent: options.isSharedWithStudent,
          isSharedWithParent: options.isSharedWithParent,
          targetAudience:
            options.isSharedWithStudent && options.isSharedWithParent
              ? 'BOTH'
              : options.isSharedWithStudent
              ? 'STUDENT'
              : options.isSharedWithParent
              ? 'PARENT'
              : 'NONE',
        });
      }
    } catch {
      // Çevrimdışıysa sunucu hatası yerel akışı kesmesin
    }
  }

  // 3. Klasik Sınav Tam Yedeğini (Ayar + Tüm Soru Puanları) Sunucuya Push Et
  try {
    let resolvedClassName = options.className?.trim() || '';
    if (!resolvedClassName && options.classId) {
      const clsRow = await db.getFirstAsync<{ name: string }>(
        `SELECT name FROM classes WHERE id = ?`,
        options.classId
      );
      resolvedClassName = clsRow?.name?.trim() || '';
    }

    if (resolvedClassName) {
      const serverScores = options.students
        .filter((st) => !!st.studentNumber?.trim())
        .map((st) => {
          const studentScoreMap = scoresByStudent[st.id] || {};
          let total = 0;
          for (let q = 0; q < qCount; q++) {
            total += Number(studentScoreMap[q]) || 0;
          }
          return {
            studentNumber: st.studentNumber!.trim(),
            studentName: st.fullName || '',
            scoresJson: JSON.stringify(studentScoreMap),
            totalScore: total,
            isAbsent: !!options.absentStudentIds?.[st.id],
          };
        });

      await apiRequest('sync/classic-exam', 'POST', {
        schoolCode: options.schoolCode || undefined,
        className: resolvedClassName,
        courseName: options.courseName.trim(),
        examTitle: options.examTitle.trim(),
        term,
        examType,
        questionCount: qCount,
        questionMaxScoresJson: JSON.stringify(qMaxList.slice(0, qCount)),
        isSharedWithStudent: options.isSharedWithStudent,
        isSharedWithParent: options.isSharedWithParent,
        scores: serverScores,
      });
    }
  } catch {
    // Çevrimdışıysa sunucu hatası yerel akışı kesmesin
  }
}

/**
 * Sunucuda kayıtlı klasik sınavları çekip yerel SQLite ile senkronize et
 */
export async function pullClassicExamsFromServer(
  schoolId?: number,
  schoolCode?: string
): Promise<number> {
  await ensureClassicExamTables();
  const db = await getDB();

  try {
    const qs = schoolCode ? `?schoolCode=${encodeURIComponent(schoolCode)}` : '';
    const resp = await apiRequest<any[]>(`sync/classic-exams${qs}`, 'GET');
    const serverExams = resp?.success && Array.isArray(resp.data) ? resp.data : [];
    if (serverExams.length === 0) return 0;

    const localClasses = await db.getAllAsync<{ id: number; name: string; school_id: number | null }>(
      `SELECT id, name, school_id FROM classes`
    );

    const normalizeCls = (v: string) => v.trim().replace(/[\s\-\/]+/g, '').toLowerCase();

    let syncedCount = 0;
    for (const ex of serverExams) {
      const targetName = normalizeCls(String(ex.className || ''));
      if (!targetName) continue;

      const matchedClass =
        localClasses.find(
          (c) =>
            normalizeCls(c.name) === targetName &&
            (!schoolId || !c.school_id || c.school_id === schoolId)
        ) || localClasses.find((c) => normalizeCls(c.name) === targetName);

      if (!matchedClass) continue;

      const cfgId = await saveClassicExamConfig({
        schoolId: schoolId ?? matchedClass.school_id ?? undefined,
        classId: matchedClass.id,
        courseName: String(ex.courseName || ''),
        examTitle: String(ex.examTitle || ''),
        term: Number(ex.term || 1),
        examType: ex.examType || 'exam1',
        questionCount: Number(ex.questionCount || 10),
        questionMaxScoresJson: String(ex.questionMaxScoresJson || '[]'),
        isSharedWithStudent: !!ex.isSharedWithStudent,
        isSharedWithParent: !!ex.isSharedWithParent,
      });

      if (cfgId && Array.isArray(ex.scores)) {
        const localStudents = await db.getAllAsync<{ id: number; student_number: string }>(
          `SELECT id, student_number FROM students WHERE class_id = ?`,
          matchedClass.id
        );
        const byNo = new Map<string, number>();
        for (const st of localStudents) {
          if (st.student_number) {
            byNo.set(String(st.student_number).trim(), st.id);
          }
        }

        for (const sc of ex.scores) {
          const stId = byNo.get(String(sc.studentNumber || '').trim());
          if (!stId) continue;

          await db.runAsync(
            `INSERT INTO classic_exam_scores (exam_config_id, student_id, scores_json, total_score, updated_at)
             VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(exam_config_id, student_id) DO UPDATE SET
               scores_json = excluded.scores_json,
               total_score = excluded.total_score,
               updated_at = CURRENT_TIMESTAMP`,
            cfgId,
            stId,
            String(sc.scoresJson || '{}'),
            Number(sc.totalScore || 0)
          );

          // Sunucudan çekilen klasik sınav sonucunu dönemlik not çizelgesine (student_grades) de işle
          const inferred = inferTermAndExamTypeFromTitle(
            String(ex.examTitle || ''),
            Number(ex.term || 1),
            ex.examType || 'exam1'
          );
          if (['exam1', 'exam2', 'exam3', 'perf1', 'perf2', 'perf3'].includes(inferred.examType)) {
            try {
              const existingGrades = await getGradesByStudentAndTerm(stId, inferred.term);
              await saveStudentGrades(stId, matchedClass.id, inferred.term, {
                exam1: existingGrades?.exam1 ?? null,
                exam2: existingGrades?.exam2 ?? null,
                exam3: existingGrades?.exam3 ?? null,
                perf1: existingGrades?.perf1 ?? null,
                perf2: existingGrades?.perf2 ?? null,
                perf3: existingGrades?.perf3 ?? null,
                [inferred.examType]: Number(sc.totalScore || 0),
              });
            } catch {}
          }
        }
      }
      syncedCount++;
    }

    return syncedCount;
  } catch {
    return 0;
  }
}

/**
 * Öğrenci / Veli Portalı için yerel SQLite'ta paylaşıma açılmış klasik sınav sonuçlarını ve soru dağılımını getirir
 */
export async function getSharedClassicExamsForStudent(
  studentNumber: string,
  viewerRole: 'student' | 'parent' = 'student'
): Promise<any[]> {
  if (!studentNumber || !studentNumber.trim()) return [];
  try {
    await ensureClassicExamTables();
    const db = await getDB();
    const cleanNo = studentNumber.trim();

    const shareColumn =
      viewerRole === 'parent' ? 'cfg.is_shared_with_parent = 1' : 'cfg.is_shared_with_student = 1';

    const rows = await db.getAllAsync<any>(
      `SELECT 
         sc.id as score_id,
         sc.scores_json,
         sc.total_score,
         sc.updated_at as score_updated_at,
         cfg.id as config_id,
         cfg.course_name,
         cfg.exam_title,
         cfg.term,
         cfg.exam_type,
         cfg.question_count,
         cfg.question_max_scores,
         cfg.is_shared_with_student,
         cfg.is_shared_with_parent
       FROM classic_exam_scores sc
       INNER JOIN classic_exam_configs cfg ON cfg.id = sc.exam_config_id
       INNER JOIN students st ON st.id = sc.student_id
       WHERE TRIM(st.student_number) = ? AND ${shareColumn}
       ORDER BY sc.updated_at DESC, cfg.id DESC`,
      cleanNo
    );

    return rows.map((r) => {
      const inferred = inferTermAndExamTypeFromTitle(r.exam_title, r.term, r.exam_type);
      const qCount = Number(r.question_count) || 10;
      let maxList: number[] = Array.from({ length: qCount }, () => 10);
      try {
        const parsedMax = JSON.parse(r.question_max_scores);
        if (Array.isArray(parsedMax) && parsedMax.length > 0) {
          maxList = parsedMax;
        }
      } catch {}

      let scoreMap: Record<number, number> = {};
      try {
        const parsedScores = JSON.parse(r.scores_json);
        if (parsedScores && typeof parsedScores === 'object') {
          scoreMap = parsedScores;
        }
      } catch {}

      const questionBreakdown: Array<{ qNo: number; score: number; maxScore: number }> = [];
      const breakdownParts: string[] = [];
      let maxTotal = 0;

      for (let q = 0; q < qCount; q++) {
        const sc = Number(scoreMap[q]) || 0;
        const mx = Number(maxList[q]) || 10;
        maxTotal += mx;
        questionBreakdown.push({ qNo: q + 1, score: sc, maxScore: mx });
        breakdownParts.push(`S${q + 1}: ${sc}/${mx}`);
      }

      const examTypeLabel = getExamTypeLabel(inferred.examType);
      const title = `${r.course_name} • ${inferred.term}. Dönem ${examTypeLabel}`;
      const content = `📚 Ders: ${r.course_name} | 📅 ${inferred.term}. Dönem - ${examTypeLabel}\n🎯 Puan: ${r.total_score} / ${maxTotal}\n📊 Soru Dağılımı: ${breakdownParts.join(' • ')}`;

      return {
        id: `local_classic_exam_${r.config_id}_${cleanNo}`,
        type: 'CLASSIC_EXAM',
        title,
        courseName: r.course_name,
        term: inferred.term,
        examType: inferred.examType,
        examTypeLabel,
        content,
        score: Number(r.total_score) || 0,
        maxTotal,
        questionBreakdown,
        teacherName: 'Ders Öğretmeni',
        createdAt: r.score_updated_at || new Date().toISOString(),
      };
    });
  } catch {
    return [];
  }
}
