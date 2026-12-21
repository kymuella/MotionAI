import type { SourceEvidence } from './interpretationTypes';
// Local wall-clock conversion uses the profile's IANA zone, including DST.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function localParts(time: number, timezone: string) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timezone, formatter);
  }
  const parts = formatter.formatToParts(time);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export function instant(date: string, minutes: number, zone: string) {
  const target = Date.parse(`${date}T00:00:00Z`) + minutes * 60000;
  let value = target;
  for (let i = 0; i < 4; i++) {
    const p = localParts(value, zone);
    const actual = Date.parse(`${p.date}T00:00:00Z`) + p.minutes * 60000;
    if (actual === target) return value;
    value += target - actual;
  }
  throw new Error('Time falls in a daylight-saving clock gap.');
}

const dayMs = 86400000;
export const calendarDay = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
export const calendarWeekday = (date: string) => ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
export function deliveryLabel(value?: string | null) {
  const key = value
    ?.trim()
    .toLowerCase()
    .replace(/[.\s&_-]+/g, ' ')
    ?.trim();
  if (!key) return '';
  if (/^(?:in person|face to face|on campus|onsite|on site)$/.test(key)) return 'In person';
  if (/asynchronous/.test(key) && !/\b(?:hybrid|mixed)\b/.test(key)) return 'Online, asynchronous';
  if (/synchronous/.test(key) && !/\b(?:hybrid|mixed)\b/.test(key)) return 'Online, synchronous';
  if (/^(?:online|remote|virtual)$/.test(key)) return 'Online';
  if (/^(?:hybrid|blended|mixed)$/.test(key)) return 'Hybrid';
  return value?.trim().replace(/\s+/g, ' ') || '';
}
export const academicTitleKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/examination/g, 'exam')
    .replace(/[^a-z0-9]/g, '');
const evidenceKey = (e: SourceEvidence) => JSON.stringify([e.page, e.locator, e.box?.x, e.box?.y, e.text]);
export const uniqueSourceEvidence = (entries: SourceEvidence[]) => [
  ...new Map(entries.map((e) => [evidenceKey(e), e])).values(),
];
