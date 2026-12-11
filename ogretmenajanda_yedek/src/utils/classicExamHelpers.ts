export interface ClassicExamQuestionScore {
  qNo: number;
  score: number;
  maxScore: number;
}

export function isClassicExamEvaluation(e: any): boolean {
  if (!e) return false;
  const t = String(e.type || '').toUpperCase();
  if (t === 'CLASSIC_EXAM' || t === 'EXAM') return true;
  if (t === 'QUIZ' && String(e.content || '').includes('📊 Soru Dağılımı:')) {
    return true;
  }
  return false;
}

export function getClassicExamTypeLabel(examType?: string, fallbackTitle?: string): string {
  switch (examType) {
    case 'exam1':
      return '1. Yazılı';
    case 'exam2':
      return '2. Yazılı';
    case 'exam3':
      return '3. Yazılı';
    case 'perf1':
      return '1. Performans';
    case 'perf2':
      return '2. Performans';
    case 'perf3':
      return '3. Performans';
    default:
      return fallbackTitle || 'Yazılı';
  }
}

export function parseClassicExamQuestionBreakdown(
  scoresJson?: string | null,
  questionMaxScoresJson?: string | null,
  questionCount?: number | null
): { breakdown: ClassicExamQuestionScore[]; maxTotal: number } {
  const qCount = Number(questionCount) > 0 ? Number(questionCount) : 10;
  let maxList: number[] = Array.from({ length: qCount }, () => 10);
  if (questionMaxScoresJson) {
    try {
      const parsed = JSON.parse(questionMaxScoresJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        maxList = parsed.map((v) => Number(v) || 10);
      }
    } catch {}
  }

  let scoreMap: Record<string, number> = {};
  if (scoresJson) {
    try {
      const parsed = JSON.parse(scoresJson);
      if (parsed && typeof parsed === 'object') {
        scoreMap = parsed;
      }
    } catch {}
  }

  const count = Math.max(qCount, maxList.length);
  const breakdown: ClassicExamQuestionScore[] = [];
  let maxTotal = 0;

  for (let i = 0; i < count; i++) {
    const sc = Number(scoreMap[i] ?? scoreMap[String(i)]) || 0;
    const mx = Number(maxList[i]) || 10;
    maxTotal += mx;
    breakdown.push({ qNo: i + 1, score: sc, maxScore: mx });
  }

  return { breakdown, maxTotal };
}

export function parseClassicExamContentBreakdown(content?: string | null): {
  breakdown: ClassicExamQuestionScore[];
  maxTotal: number;
} {
  if (!content) return { breakdown: [], maxTotal: 0 };

  let maxTotal = 0;
  const totalMatch = content.match(/Puan:\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/i);
  if (totalMatch && totalMatch[2]) {
    maxTotal = Number(totalMatch[2].replace(',', '.')) || 0;
  }

  const breakdown: ClassicExamQuestionScore[] = [];
  const lineMatch = content.match(/Soru Dağılımı:\s*(.+)/i);
  if (lineMatch && lineMatch[1]) {
    const parts = lineMatch[1].split('•');
    for (const part of parts) {
      const m = part.trim().match(/S(\d+)\s*:\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/i);
      if (m) {
        breakdown.push({
          qNo: Number(m[1]),
          score: Number(m[2].replace(',', '.')) || 0,
          maxScore: Number(m[3].replace(',', '.')) || 0,
        });
      }
    }
  }

  return { breakdown, maxTotal };
}

