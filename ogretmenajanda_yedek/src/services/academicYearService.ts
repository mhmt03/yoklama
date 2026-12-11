import { apiRequest } from './apiClient';

export interface AcademicYearItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  isLocked: boolean;
  startDate?: string | null;
  endDate?: string | null;
  studentCount?: number;
  classCount?: number;
}

export interface TransitionClassMapping {
  sourceClass: string;
  sourceGrade: string;
  sourceSection: string;
  targetGrade: string;
  targetSection: string;
  targetClass: string;
  isGraduating: boolean;
  studentCount: number;
  students: {
    id: string;
    studentNumber: string;
    fullName: string;
    grade: string;
    section: string;
  }[];
}

export interface YearTransitionPreview {
  sourceYear: string;
  targetYear: string;
  totalActiveStudents: number;
  promoteCount: number;
  graduateCount: number;
  sourceClassCount: number;
  teacherCount: number;
  scheduleCount: number;
  dutyCount: number;
  yearlyPlanCount: number;
  classMappings: TransitionClassMapping[];
}

export interface YearTransitionPayload {
  sourceYear?: string;
  targetYear: string;
  promoteStudents: boolean;
  graduateFinalGrade: boolean;
  graduatingGrades?: string[];
  copyClasses: boolean;
  copyDuties: boolean;
  copyYearlyPlans: boolean;
  copySchedules: boolean;
  lockSourceYear: boolean;
  activateTargetYear: boolean;
  excludedStudentIds?: string[];
  repeatingStudentIds?: string[];
}

export interface AlumniItem {
  id: string;
  studentNumber: string;
  fullName: string;
  photoPath?: string | null;
  graduationYear?: string | null;
  graduatedClass?: string | null;
  universityName?: string | null;
  departmentName?: string | null;
  alumniPhone?: string | null;
  alumniEmail?: string | null;
  alumniNotes?: string | null;
  parentName?: string | null;
  parentPhone?: string | null;
}

export interface AlumniListResponse {
  totalCount: number;
  graduationYears: string[];
  universities: string[];
  departments: string[];
  graduatedClasses: string[];
  alumni: AlumniItem[];
}

export async function fetchAcademicYears(schoolId: string) {
  return apiRequest<{ activeAcademicYear: string; years: AcademicYearItem[] }>(
    `schools/${schoolId}/academic-years`,
    'GET'
  );
}

export async function createAcademicYear(
  schoolId: string,
  payload: { code: string; name?: string; setActive?: boolean }
) {
  return apiRequest<any>(`schools/${schoolId}/academic-years`, 'POST', payload);
}

export async function activateAcademicYear(schoolId: string, yearCode: string) {
  return apiRequest<{ message: string; activeAcademicYear: string }>(
    `schools/${schoolId}/academic-years/${encodeURIComponent(yearCode)}/activate`,
    'PUT'
  );
}

export async function toggleLockAcademicYear(
  schoolId: string,
  yearCode: string,
  isLocked: boolean
) {
  return apiRequest<{ message: string; isLocked: boolean }>(
    `schools/${schoolId}/academic-years/${encodeURIComponent(yearCode)}/lock`,
    'PUT',
    { isLocked }
  );
}

export async function fetchTransitionPreview(
  schoolId: string,
  sourceYear?: string,
  targetYear?: string
) {
  const params: string[] = [];
  if (sourceYear) params.push(`sourceYear=${encodeURIComponent(sourceYear)}`);
  if (targetYear) params.push(`targetYear=${encodeURIComponent(targetYear)}`);
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  return apiRequest<YearTransitionPreview>(
    `schools/${schoolId}/academic-years/transition-preview${qs}`,
    'GET'
  );
}

export async function executeYearTransition(
  schoolId: string,
  payload: YearTransitionPayload
) {
  return apiRequest<{
    message: string;
    sourceYear: string;
    targetYear: string;
    promotedCount: number;
    graduatedCount: number;
    repeatedCount: number;
    createdClassesCount: number;
    copiedDuties: number;
    copiedPlans: number;
    copiedSchedules: number;
  }>(`schools/${schoolId}/academic-years/transition`, 'POST', payload);
}

export async function fetchAlumniList(
  schoolId: string,
  filters?: {
    graduationYear?: string;
    university?: string;
    department?: string;
    graduatedClass?: string;
    search?: string;
  }
) {
  const params: string[] = [];
  if (filters?.graduationYear) params.push(`graduationYear=${encodeURIComponent(filters.graduationYear)}`);
  if (filters?.university) params.push(`university=${encodeURIComponent(filters.university)}`);
  if (filters?.department) params.push(`department=${encodeURIComponent(filters.department)}`);
  if (filters?.graduatedClass) params.push(`graduatedClass=${encodeURIComponent(filters.graduatedClass)}`);
  if (filters?.search) params.push(`search=${encodeURIComponent(filters.search)}`);
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  return apiRequest<AlumniListResponse>(`schools/${schoolId}/alumni${qs}`, 'GET');
}

export async function updateAlumniRecord(
  schoolId: string,
  studentId: string,
  payload: {
    graduationYear?: string;
    graduatedClass?: string;
    universityName?: string;
    departmentName?: string;
    alumniPhone?: string;
    alumniEmail?: string;
    alumniNotes?: string;
    status?: string;
  }
) {
  return apiRequest<{ message: string }>(
    `schools/${schoolId}/alumni/${studentId}`,
    'PUT',
    payload
  );
}
