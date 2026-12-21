export interface StudentContext {
  semester: { start: string; end: string };
  profile: { timezone: string };
  courses: { code: string; details?: CourseDetails }[];
}
export interface SyllabusImport {
  filename: string;
  useSemesterYear?: boolean;
}
export type ID = string;
export type LocalDate = string; // YYYY-MM-DD in StudentProfile.timezone
export type Timestamp = string; // ISO 8601 with offset
export interface SourceEvidence {
  page: number;
  text: string;
  box?: { x: number; y: number; width: number; height: number };
  heading?: string;
  method: 'row' | 'table' | 'paragraph' | 'manual';
  locator?: string;
}
export interface GradingRule {
  kind: 'standard' | 'bestOf' | 'dropLowest' | 'redistribution';
  label: string;
  /** Normalized family or title pattern matching underlying assessments (e.g. "assignment", "midterm", "final exam") */
  matchPattern: string;
  weightPercent: number;
  count?: number;
  of?: number;
  dropCount?: number;
  perItemWeight?: number;
  condition?: string;
  targetPattern?: string;
}
export interface GradingScheme {
  id: string;
  label: string;
  rules: GradingRule[];
  totalWeightPercent: number;
}
export interface GradingPolicy {
  mode: 'weighted' | 'schemes' | 'passFail' | 'informational';
  selection?: 'highest' | 'studentChoice';
  schemes?: GradingScheme[];
  executable: boolean;
  limitationNote?: string;
  evidence?: SourceEvidence[];
}
export interface CourseDetails {
  term?: string | null;
  section?: string;
  crossListedCodes?: string[];
  instructors?: string[];
  contacts?: string[];
  people?: CourseContact[];
  location?: string | null;
  delivery?: string | null;
  gradingMode?: 'weighted' | 'passFail' | 'informational';
  gradingPolicy?: GradingPolicy;
  evidence?: SourceEvidence[];
}
export interface WorkloadInputs {
  activity?: 'reading' | 'problems' | 'essay' | 'project' | 'exam' | 'assignment';
  complexity?: 'light' | 'standard' | 'demanding';
  quantity?: number;
  source?: string;
  minutesPerPage?: number;
  releaseDate?: LocalDate;
  finishDaysEarly?: number;
  pacing?: 'early' | 'even' | 'late';
  useHistory?: boolean;
}
export interface RemainingCorrection {
  minutes: number;
  afterLogId?: ID;
}
export interface ExtractionQuality {
  score?: number;
  status: 'confident' | 'uncertain' | 'conflicting' | 'missing' | 'selection';
  reasons: string[];
}
export type DeadlineStatus = 'stated' | 'tentative' | 'unknown' | 'unannounced' | 'ambiguous' | 'conflicting';
export interface DraftAssessment {
  title: string;
  dueDate: LocalDate | null;
  releaseDate?: LocalDate | null;
  weightPercent: number | null;
  start?: Timestamp;
  end?: Timestamp;
  evidence?: SourceEvidence[];
  quality?: ExtractionQuality;
  aggregate?: boolean;
  submission?: string;
  include?: boolean;
  existingId?: string;
  replace?: boolean;
  dateOptions?: LocalDate[];
  weightOptions?: number[];
  deadlineStatus?: DeadlineStatus;
  parentTitle?: string;
  informational?: boolean;
  optional?: boolean;
  flexible?: FlexibleAssessment;
}
export type ActivityKind =
  | 'lecture'
  | 'tutorial'
  | 'lab'
  | 'seminar'
  | 'workshop'
  | 'class'
  | 'officeHours'
  | 'review'
  | 'help'
  | 'reading'
  | 'preparation'
  | 'assessment';
export interface ActivitySchedule {
  startDate: LocalDate;
  endDate: LocalDate;
  weekdays: number[];
  startTime: string;
  endTime: string;
  intervalWeeks?: number;
}
export interface ActivityPatch {
  delivery?: string;
  title?: string;
  schedule?: ActivitySchedule;
  location?: string;
  cancelled?: boolean;
  kind?: ActivityKind;
  optional?: boolean;
  confirmed?: boolean;
  section?: string;
  person?: string;
  contactId?: ID | null;
  appointmentOnly?: boolean;
  dueDate?: LocalDate | null;
  weightPercent?: number | null;
  aggregate?: boolean;
  submission?: string;
}
export interface AcademicActivity {
  timetableSources?: string[];
  delivery?: string;
  remainingCorrection?: RemainingCorrection;
  workload?: WorkloadInputs;
  estimatedStudyMinutes?: number;
  id: ID;
  courseId: ID;
  kind: ActivityKind;
  title: string;
  optional: boolean;
  confirmed: boolean;
  section?: string;
  location?: string;
  person?: string;
  contactId?: ID | null;
  appointmentOnly?: boolean;
  schedule?: ActivitySchedule;
  evidence?: SourceEvidence[];
  quality?: ExtractionQuality;
  dueDate?: LocalDate | null;
  start?: Timestamp;
  end?: Timestamp;
  weightPercent?: number | null;
  aggregate?: boolean;
  informational?: boolean;
  optionalAssessment?: boolean;
  parentTitle?: string;
  deadlineStatus?: DeadlineStatus;
  submission?: string;
  relatedAssessmentId?: ID;
  groupId?: ID;
  flexible?: FlexibleAssessment;
  completions?: LocalDate[];
  exceptions?: { date: LocalDate; patch: ActivityPatch }[];
  changes?: { from: LocalDate; patch: ActivityPatch }[];
}
export interface AcademicException {
  id: ID;
  courseId?: ID;
  title: string;
  startDate: LocalDate;
  endDate: LocalDate;
  evidence?: SourceEvidence[];
  kind?: 'cancellation' | 'week' | 'break';
}
export interface DraftActivity extends Omit<AcademicActivity, 'id' | 'courseId'> {
  id?: string;
  include?: boolean;
  existingId?: string;
  replace?: boolean;
}
export interface AcademicDocumentFact {
  kind:
    | 'requirement'
    | 'rubric'
    | 'reading'
    | 'resource'
    | 'policy'
    | 'choice'
    | 'cancellation'
    | 'opportunity'
    | 'grading'
    | 'topic';
  text: string;
  evidence: SourceEvidence[];
  include?: boolean;
  label?: string;
  week?: number;
  completeness?: 'partial';
}
export interface SyllabusDraft {
  courseCodeOptions?: { value: string; label: string; evidence?: SourceEvidence[] }[];
  knowledge?: AcademicDocumentFact[];
  courseName: string | null;
  courseCode: string | null;
  details?: CourseDetails;
  assessments: DraftAssessment[];
  activities?: DraftActivity[];
  exceptions?: Omit<AcademicException, 'id' | 'courseId'>[];
  suggestedWeeks?: {
    date: LocalDate;
    startDate: LocalDate;
    endDate: LocalDate;
    evidence: SourceEvidence[];
  }[];
  warnings: string[];
}
// Preview only. Legacy assessments contains complete rows; draft retains incomplete rows for review.
export interface CourseContact {
  id: ID;
  name?: string;
  role?: 'instructor' | 'ta' | 'other';
  email?: string;
  office?: string;
  other?: string;
  evidence?: SourceEvidence[];
}
export interface FlexibleAssessment {
  count?: number;
  itemWeight?: number;
  cadence?: 'weekly';
  opens?: LocalDate;
  closes?: LocalDate;
  milestone?: { count: number; before: LocalDate };
  notes?: string;
}
