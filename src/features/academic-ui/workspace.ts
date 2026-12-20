import type { StudentContext, Course, Assessment, StudySession } from '../../../shared/types';
import type { EventDraft } from './CalendarEventEditor';
import type { IconName } from './Icon';
import { zonedParts } from './calendarLayout';

export const pages = ['Today', 'Calendar', 'Courses', 'Progress', 'Settings'] as const;
export type Page = (typeof pages)[number] | 'Import' | 'Documents';
export type Dialog =
  | { kind: 'quick' | 'semester' | 'connections' | 'plan' | 'review' | 'checkin' }
  | { kind: 'log' | 'grade'; id?: string }
  | { kind: 'goal'; id: string }
  | { kind: 'event'; draft: EventDraft };
export type Actions = {
  go: (page: Page, selection?: string) => void;
  open: (dialog: Dialog) => void;
  busy: boolean;
};
export type Screen = Actions & { s: StudentContext };
export type Save = (work: () => Promise<unknown>, success?: string) => Promise<void>;
export function dateLabel(
  date: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00Z'));
}
export function add(date: string, n: number) {
  const d = new Date(date + 'T12:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekOf(date: string) {
  const offset = (new Date(date + 'T12:00Z').getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => add(date, i - offset));
}
export function semesterDate(s: StudentContext) {
  return s.today < s.semester.start ? s.semester.start : s.today > s.semester.end ? s.semester.end : s.today;
}
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return h ? h + 'h' + (m ? ' ' + m + 'm' : '') : m + ' min';
}
export function time(timestamp: string, zone: string) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(
    new Date(timestamp)
  );
}
export function count(n: number, label: string) {
  return n + ' ' + label + (n === 1 ? '' : 's');
}
export function courseIcon(course?: Course): IconName {
  if (course?.icon && course.icon !== 'auto') return course.icon;
  const description = course?.code + ' ' + course?.name;
  if (/math|calc|algebra/i.test(description)) return 'math';
  if (/computer|\bcs|programm|software/i.test(description)) return 'code';
  if (/chem/i.test(description)) return 'flask';
  if (/phys/i.test(description)) return 'atom';
  if (/bio|ecolo/i.test(description)) return 'leaf';
  if (/econ|financ/i.test(description)) return 'progress';
  if (/music/i.test(description)) return 'music';
  if (/law|justice/i.test(description)) return 'scale';
  if (/psych|phil/i.test(description)) return 'idea';
  return 'book';
}
export function byDate(a: Assessment, b: Assessment) {
  return a.dueDate.localeCompare(b.dueDate) || b.weightPercent - a.weightPercent;
}
export function orderedSessions(a: StudySession, b: StudySession) {
  return (
    a.date.localeCompare(b.date) ||
    (a.mode === 'timed' ? Date.parse(a.start) : Infinity) -
      (b.mode === 'timed' ? Date.parse(b.start) : Infinity)
  );
}
export function entriesFor(s: StudentContext, days: string[]) {
  const zone = s.profile.timezone;
  const appointments = s.commitments.map((item) => ({
    item,
    start: zonedParts(item.start, zone).date,
    end: zonedParts(new Date(Date.parse(item.end) - 1).toISOString(), zone).date,
  }));
  return days.map((day) => {
    const entries = [
      ...s.sessions
        .filter((x) => x.date === day)
        .map((item) => ({
          kind: 'study' as const,
          item,
          start: item.mode === 'timed' ? item.start : undefined,
        })),
      ...s.assessments
        .filter((x) => x.dueDate === day)
        .map((item) => ({ kind: 'assessment' as const, item, start: item.start })),
      ...appointments
        .filter((x) => x.start <= day && x.end >= day)
        .map(({ item }) => ({ kind: 'commitment' as const, item, start: item.start })),
    ].sort((a, b) => (a.start ? Date.parse(a.start) : Infinity) - (b.start ? Date.parse(b.start) : Infinity));
    return { day, entries };
  });
}
export type Entry = ReturnType<typeof entriesFor>[number]['entries'][number];
export function logged(s: StudentContext, days?: string[]) {
  return s.logs.filter((l) => !days || days.includes(l.date)).reduce((total, l) => total + l.actualMinutes, 0);
}
export function remainingTarget(s: StudentContext, course: Course) {
  const assessments = s.assessments.filter((a) => a.courseId === course.id);
  if (Math.abs(100 - assessments.reduce((n, a) => n + a.weightPercent, 0)) > 0.00001) return;
  const left = assessments.reduce((n, a) => n + (a.gradePercent === null ? a.weightPercent : 0), 0);
  if (left <= 0 || left >= 100) return;
  const earned = assessments.reduce((n, a) => n + (a.gradePercent ?? 0) * a.weightPercent, 0);
  const needed = (100 * course.targetGrade - earned) / left;
  if (needed > 100) return 'Target above the maximum remaining score';
  if (needed <= 0) return 'Target already secured';
  return Math.ceil(needed * 10) / 10 + '% needed on remaining work';
}
