import { enrichDraft } from './syllabusGuide';
import { createHash, randomUUID } from 'node:crypto';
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
  'gi',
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
          '',
        )
        .replace(/[()[\]]/g, ''),
    );
  let name = header
    .find((line) => /^(?:course\s+)?(?:title|name)\s*:/i.test(line))
    ?.replace(/^[^:]+:/, '')
    .trim();
  let code: string | undefined;
  for (const value of [...header, filename.replace(/\.(?:pdf|docx)$/i, '').replace(/_/g, ' ')]) {
    if (/prerequisite|corequisite|textbook|instructor|telephone|@|https?:/i.test(value)) continue;
    const matches = [...value.replace(fixedYear, '').matchAll(new RegExp(coursePattern, 'gi'))].filter(
      (m) => !excluded.test(m[1]) && (!/^20\d\d$/.test(m[2]) || /^[A-Z]{2,9}$/.test(m[1])),
    );
    if (!matches.length) continue;
    const m = matches[0];
    code = (m[1] + ' ' + m[2]).toUpperCase();
    const candidates = [
      clean(value.replace(m[0], '')).replace(/^[“"]|[”"]$/g, ''),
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
            !coursePattern.test(t.replace(/\b(?:1[0-9]|20)\d{2}\b/g, '')) &&
            !/\b(?:instructor|grading|professor|evaluation|university|semester|department|faculty|school|course description|assignments?|lectures?|office hours|term|email|assessments?)\b|@|%|^https/i.test(
              t,
            ),
        );
    break;
  }
  return {
    courseCode: code ?? null,
    courseName: name
      ? clean(name)
          .replace(/^[A-Z]{2,12}\s+\d[A-Z]\w{1,5}\b/i, '')
          .replace(/^[\s:–—-]+/, '')
          .slice(0, 100) || null
      : null,
  };
}
type Item = SyllabusDraft['assessments'][number];
// Treat a recognizable grading breakdown as a roster. Link schedule rows
// to that roster rather than turning every dated sentence into another task.
function gradingRows(rows: PdfRow[], year: string | undefined, warnings: Set<string>): Item[] | undefined {
  const raw = rows.map((r) => r.text.trim()),
    lines = raw.map(strip);
  const output: Item[] = [];
  const datedLabels = lines.flatMap((line, j) =>
    line.length <= 220 && /(?:\bdue\b|week of)/i.test(line) && line.includes('%') ? [j] : [],
  );
  const add = (title: string, date: string | null, weight: number | null, ...indices: number[]) => {
    const evidence = [...new Set(indices)]
      .map((i) => rowEvidence(rows[i]))
      .map((e) => ({ ...e, text: e.text.slice(0, 480) }));
    output.push({ title: title.slice(0, 150), dueDate: date, weightPercent: weight, evidence });
  };
  const isDate = (s: string) => s?.match(datePattern)?.length === 1 && !strip(s.replace(datePattern, ''));
  const breakdown = /^(?:[•▪●*-]\s*|\d+[.)]\s+)(.{2,90}?)\s*[:,–—-]\s*(\d+(?:\.\d+)?)\s*%/;
  const listed = raw.flatMap((line, i) => {
    const m = line.match(breakdown);
    return m && !policy.test(line) && +m[2] <= 100 ? [{ i, title: strip(m[1]), weight: +m[2] }] : [];
  });
  // Repeated marking options are alternatives, never additive.
  const options = lines.findIndex((l) => /option\s+A\b.*option\s+B\b/i.test(l));
  if (options >= 0) {
    const categories = [];
    for (let i = options + 1; i < Math.min(options + 18, rows.length); i++) {
      const cells = raw[i].split(/\t+/);
      if (cells.length < 3 || !cells[1].includes('%') || !cells[2].includes('%')) break;
      categories.push({ i, cells });
    }
    if (categories.length >= 2 && categories.some((c) => task.test(c.cells[0]))) {
      warnings.add(
        'Alternative grading schemes found. Check the two options before entering weights. A dropped score cannot be predicted.',
      );
      for (const { i, cells } of categories) {
        const name = strip(cells[0].split('(')[0]);
        const base = name.toLowerCase().replace(/s$/, '');
        const each = cells[1].match(/(\d+(?:\.\d+)?)%\s*each/i);
        const count = output.length;
        let due = -1;
        for (const [j, line] of raw.entries()) {
          const parts = line.split(/\t+/);
          if (/release/i.test(line) && /due/i.test(line)) due = parts.findIndex((x) => /due/i.test(x));
          if (
            parts.length < 2 ||
            parts[0].replace(/\s*#?\d+$/, '').toLowerCase() !== base ||
            !/[0-9]$/.test(parts[0])
          )
            continue;
          const date = dueDate(parts[due > 0 ? due : 1] || '', year);
          if (date) add(parts[0], date, each ? +each[1] : null, i, j);
        }
        if (count === output.length) add(name, null, null, i);
      }
      return output;
    }
  }
  const table = lines.findIndex(
    (l) => /assessment|evaluation|component/i.test(l) && /due date/i.test(l) && /weight/i.test(l),
  );
  if (
    table >= 0 &&
    lines.slice(table + 1, table + 25).some((l, k) => isDate(l) && /^[-–⁃]/.test(raw[table + k + 2] || ''))
  ) {
    // Some PDF tables have dates just above the corresponding indented task.
    for (let i = table + 1; i < rows.length; i++) {
      if (/^\d+$/.test(lines[i])) continue;
      if (isDate(lines[i]) && /^[-–⁃]/.test(raw[i + 1] || '')) {
        const title = strip(lines[i + 1].replace(weightPattern, ''));
        add(title, dueDate(lines[i], year), null, i, i + 1);
        i++;
        continue;
      }
      const cells = raw[i].split(/\t+/),
        weight = cells.at(-1)?.match(/^(\d+(?:\.\d+)?)%$/);
      if (!weight) break;
      if (isDate(lines[i + 1]) && /^[-–⁃]/.test(raw[i + 2] || '')) {
        const start = output.length,
          group = i;
        while (isDate(lines[i + 1]) && /^[-–⁃]/.test(raw[i + 2] || '')) {
          const w = lines[i + 2].match(/(\d+(?:\.\d+)?)%$/);
          add(
            strip(lines[i + 2].replace(weightPattern, '')),
            dueDate(lines[i + 1], year),
            w ? +w[1] : null,
            group,
            i + 1,
            i + 2,
          );
          i += 2;
        }
        const children = output.slice(start);
        if (children.some((c) => c.weightPercent === null)) {
          const shared = children.findIndex((c) => c.weightPercent !== null);
          if (shared > 0 && children.slice(0, shared).every((c) => c.weightPercent === null)) {
            warnings.add(
              'The first ' +
                (shared + 1) +
                ' milestones may share ' +
                children[shared].weightPercent +
                '%. Confirm how the marks are split.',
            );
            children[shared].weightPercent = null;
          }
          warnings.add(
            cells[0] +
              ' is worth ' +
              weight[1] +
              '% overall. Check shared weights for the milestones. The total is not counted twice.',
          );
        }
      } else add(cells[0], dueDate(cells.slice(1, -1).join(' '), year), +weight[1], i);
    }
    if (output.length >= 2) return output;
    output.length = 0;
  }
  if (
    listed.length >= 2 &&
    listed.length <= 150 &&
    listed.some((l) => task.test(l.title) || /quiz|exercise|project/i.test(l.title))
  ) {
    const key = (s: string) =>
      s
        .toLowerCase()
        .replace(/\([^)]*\)/g, '')
        .replace(/[^a-z0-9]/g, '');
    for (const [k, { i, title, weight }] of listed.entries()) {
      const next = Math.min(listed[k + 1]?.i ?? rows.length, i + 12);
      const detail = lines.slice(i, next).join(' ');
      const continued =
        /^(?:and\s+)?(?:\(?\d+%\/|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d)/i.test(
          lines[i + 1] || '',
        );
      const head = lines.slice(i, continued ? i + 2 : i + 1).join(' ');
      const dates = [...head.matchAll(datePattern)].map((m) =>
        notFixed.test(head) ? null : dueDate(m[0], year),
      );
      const refs = continued ? [i, i + 1] : [i];
      if (dates.length > 1 && !/\b(?:release[d]?|opens?|available from)\b/i.test(head)) {
        const unit = head.match(/(?:x\s*|\()(\d+(?:\.\d+)?)\s*%\s*(?:\/|each|\))/i);
        const per = unit && Math.abs(+unit[1] * dates.length - weight) < 0.01 ? +unit[1] : null;
        const allDates = [...new Set(detail.match(datePattern))];
        const conflict = allDates.length > dates.length;
        if (conflict)
          warnings.add(
            'Conflicting dates for ' +
              title +
              ' (' +
              allDates.join(', ') +
              '). Confirm the first deadline before including it.',
          );
        if (!per)
          warnings.add(title + ' weighs ' + weight + '% in total. Individual weights are not specified.');
        dates.forEach((date, j) =>
          add(
            title.replace(/ies$/, 'y').replace(/ses$/, 'se') + ' ' + (j + 1),
            conflict && j === 0 ? null : date,
            per,
            ...refs,
          ),
        );
        continue;
      }
      if (/ongoing/i.test(head)) {
        const limit = detail.match(/at least [^.]{1,110}before [^.]{1,32}/i);
        if (limit) warnings.add(title + ' are ongoing. ' + limit[0] + '.');
        add(title, null, weight, i);
        continue;
      }
      let date = dueDate(head, year);
      if (!date && !dates.length && !notFixed.test(head)) {
        for (const j of datedLabels) {
          if (j === i) continue;
          const line = lines[j];
          const label = line.split(/[:%]/)[0].replace(/\s+\d+$/, '');
          const stem = (s: string) => key(s.replace(/\blibrary\b/gi, ''));
          if (stem(title) !== stem(label) || !line.includes(weight + '%')) continue;
          if (refs.length < 4) refs.push(j);
          if (/week of/i.test(line)) {
            warnings.add(title + ' has a tutorial week but no exact date.');
            break;
          }
          const match = dueDate(line, year);
          if (date && match && date !== match) {
            date = null;
            warnings.add(title + ' has conflicting deadlines.');
            break;
          }
          date ??= match;
        }
      }
      add(title, date, weight, ...refs);
    }
    return output;
  }
  const grid = raw.flatMap((l, i) => {
    const m = l.match(/^([^\t%]{2,80})\t+\s*(\d+(?:\.\d+)?)\s*%$/);
    return m && task.test(m[1]) ? [{ i, title: strip(m[1]), weight: +m[2] }] : [];
  });
  if (grid.length >= 3 && grid.reduce((v, r) => v + r.weight, 0) === 100) {
    for (const { i, title, weight } of grid) {
      const base = title
        .toLowerCase()
        .replace(/ test$/, '')
        .replace(/s$/, '');
      const j = lines.findIndex(
        (l) =>
          l.length < 350 &&
          !policy.test(l) &&
          l.toLowerCase().includes(base) &&
          !!l.match(datePattern) &&
          /tentative|due|scheduled for/i.test(l),
      );
      if (j >= 0 && notFixed.test(lines[j]))
        warnings.add(
          title +
            ' has a tentative date (' +
            lines[j].match(datePattern)![0] +
            '). Confirm before including it.',
        );
      add(title, j < 0 ? null : dueDate(lines[j], year), weight, i, ...(j >= 0 ? [j] : []));
    }
    return output;
  }
}

export function interpretRows(rows: PdfRow[], filename: string): SyllabusDraft {
  const lines = rows.map((r) => strip(r.text));
  const years = new Set([...lines.slice(0, 32).join('\n').matchAll(fixedYear)].map((m) => m[1] || m[2]));
  const year = years.size === 1 ? [...years][0] : undefined;
  const warnings = new Set<string>();
  const course = identity(lines, filename);
  const fileCode = filename.match(/^(?:[A-Z]{2,12}[ _-]+)?(\d[A-Z][A-Z0-9]\d)\b/i)?.[1]?.toUpperCase();
  if (fileCode && course.courseCode && !course.courseCode.endsWith(fileCode)) {
    warnings.add(
      'The file name says ' +
        fileCode +
        ' but the document says ' +
        course.courseCode +
        '. Enter the correct course code before saving.',
    );
    course.courseCode = null;
  }
  const roster = gradingRows(rows, year, warnings);
  if (roster) {
    if (roster.length > 150)
      warnings.add('Showing the first 150 items. Check the remaining deadlines separately.');
    return { ...course, assessments: roster.slice(0, 150), warnings: [...warnings] };
  }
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
          ' ',
        )
        .replace(/\b(?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/gi, ' ')
        .replace(/\b\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?/gi, ' ')
        .replace(/[()[\]|:]/g, ' ')
        .replace(/\s+[-–—]+\s*$/g, ''),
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
          'Repeated titles with different dates or weights need review. Add separate rows if needed.',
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
  return { ...course, assessments: [...results.values()], warnings: [...warnings] };
}
// Short-lived, bounded preview reuse. Bind validation to the exact document,
// semester, and revision. Confirmation always revalidates edited fields.
const previews = new Map<string, { draft: SyllabusDraft; timer: ReturnType<typeof setTimeout> }>();
export async function readDraft(input: SyllabusImport, s: StudentContext, confirm = false) {
  const key = createHash('sha256')
    .update(JSON.stringify([s.profile.id, s.semester, s.revision, s.profile.timezone, input.filename]))
    .update(input.pdfBase64)
    .digest('hex');
  const hit = previews.get(key);
  if (hit) {
    if (confirm) {
      clearTimeout(hit.timer);
      previews.delete(key);
    }
    return structuredClone(hit.draft);
  }

  const layout = await extractPdfLayout(input, { allowImageOnly: true });
  const draft = interpretRows(layout.rows, input.filename);
  if (layout.text.replace(/\s/g, '').length < 20)
    draft.warnings = [
      'This PDF appears to be scanned. Enter the details manually or choose a searchable PDF.',
    ];
  else {
    try {
      enrichDraft(layout, input.filename, s, draft);
    } catch {
      draft.warnings.push('Extra course details could not be read. Check the source before saving.');
    }
  }
  if (!confirm) {
    if (previews.size >= 4) {
      const oldest = previews.keys().next().value!;
      clearTimeout(previews.get(oldest)!.timer);
      previews.delete(oldest);
    }
    clearTimeout(previews.get(key)?.timer);
    previews.set(key, {
      draft: structuredClone(draft),
      timer: setTimeout(() => previews.delete(key), 180000).unref(),
    });
  }
  return draft;
}
export async function localPreview(input: SyllabusImport, s: StudentContext): Promise<SyllabusResult> {
  const draft = await readDraft(input, s);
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
      : [],
  );
  return { course, source: 'local', warnings: draft.warnings, assessments, draft };
}
