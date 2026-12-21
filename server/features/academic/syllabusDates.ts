import { calendarWeekday } from './interpretationUtils';
import type { StudentContext } from './interpretationTypes';

const months =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
export const datePattern = new RegExp(
  `\\b(?:${months})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${months})\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b`,
  'i',
);
export const unannounced =
  /\b(?:TBA|TBD|to be (?:announced|determined|scheduled)|registrar|exam(?:ination)? period)\b/i;
export const weekdayPatterns = [
  /\bmon(?:day)?s?\b/i,
  /\btue(?:s(?:day)?)?s?\b/i,
  /\bwed(?:nesday)?s?\b/i,
  /\bthu(?:r(?:s(?:day)?)?)?s?\b/i,
  /\bfri(?:day)?s?\b/i,
  /\bsat(?:urday)?s?\b/i,
  /\bsun(?:day)?s?\b/i,
];
const validDate = (date: string) => {
  const epoch = Date.parse(date);
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === date;
};
const iso = (year: number, month: number, day: number) =>
  [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');

export function syllabusDates(
  text: string,
  documentTerm: string | null,
  state: StudentContext,
  useSemesterYear = false,
) {
  const dates: string[] = [],
    options: string[] = [],
    reasons: string[] = [];
  const years = [
    ...new Set([...String(documentTerm || '').matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => Number(m[0]))),
  ];
  if (years.length === 1 && /(?:19|20)\d{2}\s*[-–/]\s*\d{2}\b/.test(documentTerm || ''))
    years.push(years[0] + 1);
  const semesterYears = [
    ...new Set([Number(state.semester.start.slice(0, 4)), Number(state.semester.end.slice(0, 4))]),
  ];
  const inTerm = (date: string) => date >= state.semester.start && date <= state.semester.end;
  const yearFor = (month: number, day: number, stated?: number) => {
    if (stated !== undefined) return stated;
    const candidates = (years.length ? years : useSemesterYear ? semesterYears : []).filter((y) =>
      validDate(iso(y, month, day)),
    );
    const matching = candidates.filter((y) => inTerm(iso(y, month, day)));
    const year = matching.length === 1 ? matching[0] : years.length === 1 ? candidates[0] : undefined;
    reasons.push(
      year === undefined
        ? 'Year is unresolved.'
        : years.length
          ? 'Year comes from the document term.'
          : 'Year comes from the term selected for this review.',
    );
    return year;
  };
  const add = (month: number, day: number, year?: number, weekday?: number) => {
    year = yearFor(month, day, year);
    if (year === undefined) return;
    const date = iso(year, month, day);
    if (!validDate(date)) {
      reasons.push('Invalid calendar date.');
      return;
    }
    if (weekday && calendarWeekday(date) !== weekday) {
      options.push(date);
      reasons.push('The stated weekday does not match the calendar date.');
      return;
    }
    dates.push(date);
  };
  if (!datePattern.test(text)) return { dates, options, reasons };
  const normalized = text
    .replace(/\b\d+(?:\.\d+)?\s*(?:%|percent\b)/gi, ' ')
    .replace(/Sept\b/gi, 'Sep')
    .replace(/(\d)\s+(st|nd|rd|th)\b/gi, '$1$2')
    .replace(/[–—]/g, '-')
    .replace(/\b([A-Za-z]{3,9}) (\d{1,2})\s*-\s*(\d{1,2})\b/g, '$1 $2 to $3');
  const prose = normalized.replace(
    /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g,
    (_match, a: string, b: string, c?: string) => {
      const first = Number(a),
        second = Number(b);
      const contextualYears = years.length ? years : useSemesterYear ? semesterYears : [];
      const year =
        c?.length === 4
          ? Number(c)
          : c
            ? contextualYears.find((value) => String(value).endsWith(c))
            : undefined;
      if (c && year === undefined) {
        reasons.push('The two-digit year does not match confirmed term context.');
        return ' | ';
      }
      if (first > 12 || second > 12 || first === second)
        add(first > 12 ? second : first, first > 12 ? first : second, year);
      else {
        reasons.push('Numeric date order needs manual selection.');
        for (const [month, day] of [
          [first, second],
          [second, first],
        ]) {
          const resolved = yearFor(month, day, year);
          if (resolved !== undefined && validDate(iso(resolved, month, day)))
            options.push(iso(resolved, month, day));
        }
      }
      return ' | ';
    },
  );

  // Only recognize explicit dates. Do not resolve relative prose against today's date.
  const pattern = new RegExp(
    String.raw`\b(?:(\d{4})-(\d{2})-(\d{2})|(?:(${months})\.?\s+(\d{1,2})(?:st|nd|rd|th)?|(\d{1,2})(?:st|nd|rd|th)?\s+(${months})\.?)(?:\s+to\s+(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s+((?:19|20)\d{2}))?)\b`,
    'gi',
  );
  for (const m of prose.matchAll(pattern)) {
    const previous =
      prose.slice(Math.max(0, m.index - 15), m.index).match(/(\p{L}+)\.?\s*,?\s*$/u)?.[1] || '';
    const weekday = weekdayPatterns.findIndex((pattern) => pattern.test(previous)) + 1;
    const month = m[2]
      ? Number(m[2])
      : 1 +
        'jan feb mar apr may jun jul aug sep oct nov dec'
          .split(' ')
          .indexOf((m[4] || m[7]).slice(0, 3).toLowerCase());
    const year = Number(m[1] || m[9]) || undefined;
    add(month, Number(m[3] || m[5] || m[6]), year, weekday);
    if (m[8]) add(month, Number(m[8]), year);
  }
  return { dates: [...new Set(dates)], options: [...new Set(options)], reasons: [...new Set(reasons)] };
}
