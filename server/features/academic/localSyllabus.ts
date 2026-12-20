import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { SyllabusDraft, SyllabusImport, SyllabusResult, StudentContext } from '../../../shared/types';
import { extractPdfLayout, columnsFromHeader, rowEvidence, tableCellRole, type PdfRow } from './pdfLayout';

const months =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const monthNames = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const shortYear = '(?:,?\\s+((?:19|20)\\d{2}))?';
const datePattern = new RegExp(
  '\\b(?:(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})|(' +
    months +
    ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?' +
    shortYear +
    '|(\\d{1,2})(?:st|nd|rd|th)?\\s+(' +
    months +
    ')\\.?(?!\\s+\\d{1,2}\\b)' +
    shortYear +
    '|(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?)\\b',
  'gi'
);
const notFixed =
  /\b(?:TBA|TBD|tentative|provisional|registrar|to be (?:announced|determined)|exam period|subject to change)\b/i;
const fixedYear =
  /\b(?:Fall|Winter|Summer|Spring|Autumn)(?:\s+term)?[\s,–:_-]*(20\d\d)\b|\b(20\d\d)[\s,–:_-]+(?:Fall|Winter|Summer|Spring|Autumn)\b/gi;
const weightPattern = /(\d+(?:[.,]\d+)?)\s*(?:%|per\s*cent\b)/gi;
const task =
  /\b(?:mid[- ]?terms?|quizzes|quiz|assignments?|finals?|exam(?:inations?)?s?|tests?|projects?|labs?|laborator(?:y|ies)|essays?|papers?|reports?|reflections?|presentations?|participation|problem sets?|discussion|homework|portfolio|proposal|pitch|case stud(?:y|ies)|attendance|deliverable|practicum|worksheet|tutorials?|research|submission|practical|reading response|group work|exercise|seminar)\b/i;
const policy =
  /\b(?:late submissions?|late penalties|deduct(?:ed|ion)?|penalt(?:y|ies)|per day|must (?:achieve|pass|score|obtain)|minimum grade|academic integrity|plagiarism|passing grade|previous year|office hours|bonus marks?|accommodation)\b/i;

function dueDate(text: string, year?: string) {
  // Prefer the labelled deadline to a release date. Keep ranges and ambiguous numeric dates unresolved.
  const where = text.split(/\b(?:due(?:\s+date)?|deadline|submit by)\b/i);
  if (where.length > 2 || notFixed.test(text)) return null;
  if (where.length === 1 && /\b(?:opens?|posted|released?|available from)\b/i.test(text)) return null;
  const value = where.at(-1)!.replace(weightPattern, ' ');
  const found = [...value.matchAll(datePattern)];
  if (
    found.length !== 1 ||
    notFixed.test(value) ||
    /\d\s*(?:[-–—]|to)\s*\d{1,2}\b/.test(value.replace(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/g, ''))
  )
    return null;
  const [
    ,
    isoYear,
    isoMonth,
    isoDay,
    monthFirst,
    dayAfter,
    yearAfter,
    dayFirst,
    monthAfter,
    yearLast,
    first,
    second,
    numericYear,
  ] = found[0];
  const y = isoYear || yearAfter || yearLast || numericYear || year;
  if (!y || y.length !== 4) return null;
  if (first && +first <= 12 && +second <= 12 && +first !== +second) return null;
  const month =
    isoMonth ||
    (first
      ? +first > 12
        ? second
        : first
      : String(1 + monthNames.indexOf((monthFirst || monthAfter).toLowerCase().slice(0, 3))));
  const day = isoDay || dayAfter || dayFirst || (+first > 12 ? first : second);
  const iso = [y, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  if (!z.iso.date().safeParse(iso).success) return null;
  const weekday = value.match(/\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/i);
  if (
    weekday &&
    ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(iso).getUTCDay()] !== weekday[1].toLowerCase()
  )
    return null;
  return iso;
}
const strip = (value: string) =>
  value
    .replace(/^[\s,|:;·•*–—-]+|[\s,|:;·•*–—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const coursePattern = /\b([A-Z][A-Z&]{1,13})[\s-]*(\d[A-Z\d]{2,6})\b/i;
const excluded =
  /^(?:term|fall|winter|summer|spring|autumn|week|year|room|page|exam|test|assignment|project|course|lecture|syllabus|grade|section|phone|updated|copyright|january|february|march|april|may|june|july|august|september|october|november|december)$/i;
function identity(lines: string[], filename: string) {
  const header = lines.slice(0, 24).filter((line) => line.length <= 320);
  const clean = (text: string) =>
    strip(
      text
        .replace(fixedYear, '')
        .replace(
          /\b(?:course (?:outline|syllabus|title|name|code)|syllabus|section\s+[A-Z0-9]+)\b\s*:?/gi,
          ''
        )
        .replace(/[()[\]]/g, '')
    );
  let name = header
    .find((line) => /^(?:course\s+)?(?:title|name)\s*:/i.test(line))
    ?.replace(/^[^:]+:/, '')
    .trim();
  let code: string | undefined;
  for (const value of [...header, filename.replace(/\.pdf$/i, '').replace(/_/g, ' ')]) {
    if (/prerequisite|corequisite|textbook|instructor|telephone|@|https?:/i.test(value)) continue;
    const matches = [...value.replace(fixedYear, '').matchAll(new RegExp(coursePattern, 'gi'))].filter(
      (m) => !excluded.test(m[1]) && (!/^20\d\d$/.test(m[2]) || /^[A-Z]{2,9}$/.test(m[1]))
    );
    if (!matches.length) continue;
    const m = matches[0];
    code = (m[1] + ' ' + m[2]).toUpperCase();
    const candidates = [
      clean(value.replace(m[0], '')),
      header[header.indexOf(value) + 1],
      header[header.indexOf(value) - 1],
    ];
    if (!name && header.includes(value))
      name = candidates
        .filter(Boolean)
        .map(clean)
        .find(
          (t) =>
            t.length > 2 &&
            t.length <= 100 &&
            /[a-z]/i.test(t) &&
            !coursePattern.test(t) &&
            !/\b(?:instructor|grading|professor|evaluation|university|semester|department|faculty|school|course description|assignments?|lectures?|office hours|term|email|assessments?)\b|@|%|^https/i.test(
              t
            )
        );
    break;
  }
  return {
    courseCode: code ?? null,
    courseName: name
      ? clean(name)
          .replace(coursePattern, '')
          .replace(/^[\s:–—-]+/, '')
          .slice(0, 100) || null
      : null,
  };
}
type Item = SyllabusDraft['assessments'][number];
export function interpretRows(rows: PdfRow[], filename: string): SyllabusDraft {
  const lines = rows.map((r) => strip(r.text));
  const years = new Set([...lines.slice(0, 32).join('\n').matchAll(fixedYear)].map((m) => m[1] || m[2]));
  const year = years.size === 1 ? [...years][0] : undefined;
  const warnings = new Set<string>();
  const results = new Map<string, Item>();
  const conflicts = new Set<string>();
  for (const [index, row] of rows.entries()) {
    if (row.furniture || columnsFromHeader(row)) continue;
    const text = lines[index];
    if (
      !text ||
      text.length > 500 ||
      policy.test(text) ||
      /^(?:grand )?total\b|^(?:grade|mark)\s*[:=]/i.test(text)
    )
      continue;
    const column = (role: string) =>
      row.cells
        .filter((c) => tableCellRole(row, c) === role)
        .map((c) => c.text)
        .join(' ')
        .trim();
    const titleCell = column('title'),
      weightCell = column('weight');
    const when = column('date') || column('scheduleDate');
    const releaseOnly = !!column('releaseDate') && !when;
    const rawWeight =
      weightCell && /^\d+(?:[.,]\d+)?$/.test(weightCell) ? weightCell + '%' : weightCell || text;
    const weights = [...rawWeight.matchAll(weightPattern)].map((m) => Number(m[1].replace(',', '.')));
    const hasDate = !!text.match(datePattern);
    if (!hasDate && !weights.length && !notFixed.test(text)) continue;
    if (
      !task.test(text) &&
      !titleCell &&
      (!weights.length || (!hasDate && !/grading|evaluation|assessment/i.test(row.heading || '')))
    )
      continue;
    if (/\b(?:drop the lowest|best of|either|whichever is higher)\b/i.test(text) || weights.length > 1) {
      warnings.add('A grading rule or weight breakdown needs manual review. Check the original PDF.');
    }
    const title = strip(
      (titleCell || text)
        .replace(datePattern, ' ')
        .replace(weightPattern, ' ')
        .replace(
          /\b(?:due(?: date)?|deadline|weight(?:ing)?|worth|released?|opens?|posted|submit by|TBA|TBD|tentative|on|at|by|is|will be|each|of (?:the )?final grade)\b/gi,
          ' '
        )
        .replace(/\b(?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/gi, ' ')
        .replace(/\b\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?/gi, ' ')
        .replace(/[()[\]|:]/g, ' ')
        .replace(/\s+[-–—]+\s*$/g, '')
    );
    if (!title || title.length > 150 || /^(?:total|week \d+|weight|assessments?|course grade)$/i.test(title))
      continue;
    const key = title.toLowerCase().replace(/[\W_]/g, '');
    if (!key) continue;
    const date = releaseOnly || notFixed.test(text) ? null : dueDate(when || text, year);
    const weight =
      weights.length === 1 && weights[0] <= 100 && !/\b(?:each|apiece)\b/i.test(text) ? weights[0] : null;
    const evidence = rowEvidence(row);
    evidence.text = evidence.text.slice(0, 480);
    const prior = results.get(key);
    if (prior) {
      const clash =
        (date && prior.dueDate && date !== prior.dueDate) ||
        (weight !== null && prior.weightPercent !== null && weight !== prior.weightPercent);
      if (clash || conflicts.has(key)) {
        conflicts.add(key);
        prior.dueDate = null;
        prior.weightPercent = null;
        warnings.add(
          'Repeated titles with different dates or weights need review. Add separate rows if needed.'
        );
      } else {
        prior.dueDate ??= date;
        prior.weightPercent ??= weight;
      }
      if (prior.evidence!.length < 4 && !prior.evidence!.some((e) => e.text === evidence.text))
        prior.evidence!.push(evidence);
    } else results.set(key, { title, dueDate: date, weightPercent: weight, evidence: [evidence] });
    if (results.size >= 150) {
      warnings.add('Review limited to 150 items. Check the rest of the PDF separately.');
      break;
    }
  }
  if (lines.some((line) => /\b(?:[a-z]+)\s+term\b/i.test(line)) && years.size > 1)
    warnings.add('Multiple term years were detected. Check dates against the PDF.');
  if (!results.size) warnings.add('No graded items were detected. Add any that appear in your syllabus.');
  return { ...identity(lines, filename), assessments: [...results.values()], warnings: [...warnings] };
}
export async function localPreview(input: SyllabusImport, s: StudentContext): Promise<SyllabusResult> {
  const layout = await extractPdfLayout(input, { allowImageOnly: true });
  const draft = interpretRows(layout.rows, input.filename);
  if (layout.text.replace(/\s/g, '').length < 20)
    draft.warnings = [
      'This PDF appears to be scanned. Enter the details manually or choose a searchable PDF.',
    ];
  const colors = ['#7964e4', '#348b78', '#cf8043', '#4685cb', '#c36b98'];
  const course = {
    id: randomUUID(),
    code: draft.courseCode || '',
    name: draft.courseName || '',
    color: colors[s.courses.length % colors.length],
    confidence: 3,
    difficulty: 3,
    targetGrade: 85,
    currentGrade: 0,
  };
  const assessments = draft.assessments.flatMap((a) =>
    a.dueDate !== null && a.weightPercent !== null
      ? [
          {
            id: randomUUID(),
            courseId: course.id,
            title: a.title,
            dueDate: a.dueDate,
            weightPercent: a.weightPercent,
            gradePercent: null,
          },
        ]
      : []
  );
  return { course, source: 'local', warnings: draft.warnings, assessments, draft };
}
