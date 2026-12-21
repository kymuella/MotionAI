import type { StudentContext, SyllabusDraft, SyllabusGuide } from '../../../shared/types';
import { interpretSyllabus } from './syllabusInterpreter';
import { academicTitleKey as key } from './interpretationUtils';
import type { PdfLayout } from './pdfLayout';

// The two readers share the same layout. Keep explicit grading-table matches
// authoritative and treat policy, meeting and tentative dates as reference only.
export function enrichDraft(
  layout: PdfLayout,
  filename: string,
  state: StudentContext,
  draft: SyllabusDraft,
) {
  const lite = interpretSyllabus(layout, state, { filename });
  const details = lite.details;
  if (
    !draft.courseCode &&
    !draft.warnings.some((w) => /course code/i.test(w)) &&
    !lite.courseCodeOptions?.length
  )
    draft.courseCode = lite.courseCode;
  draft.courseName ||= lite.courseName;
  const guide: SyllabusGuide = { sections: [], pending: [] };
  function section(title: string, items: (string | undefined | null)[]) {
    const lines = [
      ...new Set(
        items.filter((v): v is string => !!v).map((v) => v.replace(/\s+/g, ' ').trim().slice(0, 400)),
      ),
    ].slice(0, 60);
    if (lines.length) guide.sections.push({ title, lines });
  }
  section('Course details', [
    details?.term,
    details?.section,
    details?.delivery,
    details?.location,
    ...(details?.crossListedCodes || []),
  ]);
  section(
    'Teaching team',
    (details?.people || []).map((c) => [c.name, c.email, c.office].filter(Boolean).join(' · ')),
  );
  const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  section(
    'Classes and office hours',
    (lite.activities || [])
      .filter((a) => a.schedule || a.appointmentOnly)
      .map((a) => {
        const t = a.schedule;
        return [
          a.kind === 'officeHours' ? 'Office hours' : a.kind[0].toUpperCase() + a.kind.slice(1),
          a.section,
          a.person,
          t ? daysFor(t.weekdays) + ' ' + t.startTime + '–' + t.endTime : 'By appointment',
          a.location,
        ]
          .filter(Boolean)
          .join(' · ');
      }),
  );
  function daysFor(ds: number[]) {
    return ds.map((d) => days[d]).join(', ');
  }
  section(
    'Breaks and exceptions',
    (lite.exceptions || []).map((x) =>
      [x.title, x.startDate, x.endDate !== x.startDate ? x.endDate : null].filter(Boolean).join(' · '),
    ),
  );
  const policy = details?.gradingPolicy;
  for (const scheme of policy?.schemes || [])
    section(
      scheme.label + (policy?.selection === 'highest' ? ' · best result applies' : ''),
      scheme.rules.map((r) => r.label),
    );
  section(
    'Grading breakdown',
    lite.assessments
      .filter((a) => a.aggregate && a.weightPercent !== null)
      .map((a) => a.title + ' · ' + a.weightPercent + '% total'),
  );
  const original = draft.assessments.slice();
  const extras: string[] = [];
  for (const a of lite.assessments) {
    const evidence = a.evidence || [],
      source = evidence.map((e) => e.text).join(' ');
    const same = original.filter((r) => key(r.title) === key(a.title));
    if (same.some((r) => r.dueDate === a.dueDate)) continue;
    if (a.aggregate || a.informational || a.optional || a.include === false) continue;
    const explicit =
      a.dueDate &&
      a.deadlineStatus === 'stated' &&
      /\b(?:due|deadline|submit by)\b/i.test(source) &&
      !/\b(?:week of|tentative|provisional|released?|TBA|TBD)\b/i.test(source);
    // Repeated, dated submissions and newly identified deliverables. Never
    // reinstate a suppressed date, an alternative weight or an existing milestone.
    if (
      explicit &&
      draft.assessments.length < 150 &&
      a.title.length <= 150 &&
      !draft.warnings.some((w) => /conflict/i.test(w)) &&
      !same.some((r) => !r.dueDate) &&
      !draft.assessments.some(
        (r) =>
          r.dueDate === a.dueDate && (r.weightPercent === a.weightPercent || key(r.title) === key(a.title)),
      ) &&
      (!original.length ||
        same.length ||
        /\b(?:lab|assignment|phase|project|quiz|milestone|reflection)\s*#?\d+/i.test(a.title))
    ) {
      draft.assessments.push({
        title: a.title,
        dueDate: a.dueDate,
        weightPercent: a.weightPercent,
        evidence,
      });
    } else if (!same.length && source) extras.push(source);
  }
  section('Other assessment references', extras);
  section(
    'Course notes',
    (lite.knowledge || []).filter((k) => k.kind !== 'grading').map((k) => k.text),
  );
  section('Review notes', draft.warnings);
  guide.pending = draft.assessments
    .filter((a) => !a.dueDate)
    .map((a) => ({
      title: a.title,
      weightPercent: a.weightPercent,
      source: a.evidence?.[0]?.text.slice(0, 300),
    }));
  draft.guide = guide;
}
