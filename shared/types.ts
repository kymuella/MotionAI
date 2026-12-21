export type ID = string;
export type LocalDate = string; // YYYY-MM-DD in StudentProfile.timezone
export type Timestamp = string; // ISO 8601 with offset
export interface StudentProfile { id: ID; name: string; timezone: string; semesterStart: LocalDate; semesterEnd: LocalDate; preferredSessionMinutes: number; studyPreference: 'morning' | 'afternoon' | 'evening' }
export const courseIcons = ['auto','book','math','code','atom','idea','briefcase','flask','leaf','heart','globe','music','palette','cap','progress','bolt','scale','languages'] as const;
export type CourseIconId = (typeof courseIcons)[number];
export interface Course { id: ID; icon?: CourseIconId; code: string; name: string; color: string; difficulty: number; confidence: number; currentGrade: number; targetGrade: number }
export interface Assessment { id: ID; courseId: ID; title: string; dueDate: LocalDate; start?: Timestamp; end?: Timestamp; weightPercent: number; gradePercent: number | null }
export interface AcademicGoal { id: ID; courseId: ID; targetGrade: number; weeklyMinutes: number }
export interface Availability { id: ID; weekday: number; startTime: string; endTime: string } // Monday=1, Sunday=7; HH:mm
export interface Commitment { id: ID; title: string; start: Timestamp; end: Timestamp }
interface SessionBase { id: ID; courseId: ID; assessmentId?: ID; date: LocalDate; durationMinutes: number; status: 'planned' | 'completed' | 'missed'; title: string; manual?:boolean }
export type StudySession = SessionBase & ({ mode: 'timed'; start: Timestamp; end: Timestamp } | { mode: 'flexible' });
export interface StudyLog { id: ID; sessionId: ID; date: LocalDate; actualMinutes: number; status: 'completed' | 'missed'; confidence?: number }
export interface DailyCheckIn { id: ID; date: LocalDate; confidence: Record<ID, number>; note: string }
export interface DailyBriefing { id: ID; date: LocalDate; text: string; plannedMinutes: number; completedMinutes: number }
export interface ScheduleChange { id: ID; sessionId: ID; before: StudySession | null; after: StudySession | null; reason: string }
export interface ScheduleChangeProposal { id: ID; sourceRevision: number; reason: string; changes: ScheduleChange[]; severity: 'minor' | 'major'; status: 'pending' | 'applied'; unscheduledMinutes: number }
export interface AcademicProgress { completedMinutes: number; plannedMinutes: number; completedSessions: number; averageGrade: number }
export interface StudentContext extends WorkspaceContext { revision: number; today: LocalDate; currentTime?:Timestamp; profile: StudentProfile; courses: Course[]; assessments: Assessment[]; goals: AcademicGoal[]; availability: Availability[]; commitments: Commitment[]; sessions: StudySession[]; logs: StudyLog[]; checkIns: DailyCheckIn[]; proposals: ScheduleChangeProposal[] }
export interface Schedule { sessions: StudySession[]; commitments: Commitment[]; assessments: Assessment[] }
export interface StudyReport { sessionId: ID; actualMinutes: number; status: 'completed' | 'missed'; confidence?: number }
export interface CheckInInput { date: LocalDate; confidence: Record<ID, number>; note: string; reports: StudyReport[] }
export interface CheckInResult { checkIn: DailyCheckIn; proposal: ScheduleChangeProposal }
export type SyllabusReview = {
  semesterId: ID; requestId: string; existingCourseId?: ID;
  course: Pick<Course, 'name'|'code'|'color'|'icon'>;
  assessments: Pick<Assessment, 'title'|'dueDate'|'weightPercent'>[];
};
// Existing clients get the original AI preview. Only an explicitly reviewed submission writes data.
export type SyllabusImport = { filename: string; pdfBase64: string } & (
  { mode?: 'local'|'ai' } | { mode: 'confirm'; review: SyllabusReview }
);
export interface SourceEvidence { page: number; text: string; box?: {x:number;y:number;width:number;height:number}; heading?:string; method: 'row'|'table'|'paragraph'|'manual'; locator?:string }
export interface SyllabusDraft { guide?: SyllabusGuide; courseName: string | null; courseCode: string | null; assessments: { title: string; dueDate: LocalDate | null; weightPercent: number | null; evidence?: SourceEvidence[] }[]; warnings: string[] }
// Preview drafts retain incomplete rows. Confirmations return only the records added to the course.
export interface SyllabusResult { course: Course; assessments: Assessment[]; source: 'mock' | 'ai' | 'local' | 'confirmed'; warnings: string[]; draft?: SyllabusDraft }
export interface Semester { id: string; label: string; start: LocalDate; end: LocalDate }
export interface CourseDocument { guide?: SyllabusGuide; id: string; courseId: string; title: string; filename: string; size: number; uploadedAt: Timestamp }
export interface WorkspaceContext { semester: Semester; documents: CourseDocument[]; eventNotes?:Record<string,string> }

export interface WorkspacePreferences {
  theme?: 'original'|'light'|'dark';
  sounds?: boolean;
  companion?: boolean;
  spokenReplies?: boolean;
  replyVoice?: string;
  replySpeed?: number;
  calendarView?: 'Day'|'Week'|'Month'|'Agenda';
}
export interface Removal {
  kind:'course'|'semester'|'all';
  id:string;
  revision:number;
}
export interface WorkspaceContext {
  preferences?: WorkspacePreferences;
  deletionRequest?: Removal & {nonce:string};
}

// Reference material from the source, separate from confirmed planner records.
export interface SyllabusGuide {
  sections: { title: string; lines: string[] }[];
  pending: { title: string; weightPercent: number | null; source?: string }[];
}
