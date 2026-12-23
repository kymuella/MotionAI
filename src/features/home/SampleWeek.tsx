import { useRef, useState, type CSSProperties } from 'react';
import './sample-week.css';

const minutesPerStep = 15;
const defaultDuration = 60;
const original = { day: 1, start: 16 * 60, capacity: 120 };
const catchUpSlots = [
  { day: 2, start: 12 * 60 + 30, capacity: 90 },
  { day: 3, start: 9 * 60, capacity: 120 },
];
const days = [
  { short: 'Mon', full: 'Monday', date: 16 },
  { short: 'Tue', full: 'Tuesday', date: 17 },
  { short: 'Wed', full: 'Wednesday', date: 18 },
  { short: 'Thu', full: 'Thursday', date: 19 },
  { short: 'Fri', full: 'Friday', date: 20 },
  { short: 'Sat', full: 'Saturday', date: 21 },
  { short: 'Sun', full: 'Sunday', date: 22 },
];
type ExampleEvent = {
  day: number;
  start: number;
  end?: number;
  title: string;
  tone: 'class' | 'work' | 'exam' | 'study' | 'missed';
};

const events: ExampleEvent[] = [
  { day: 0, start: 9 * 60, end: 10 * 60, title: 'Chemistry lecture', tone: 'class' },
  { day: 1, start: 10 * 60, end: 11 * 60, title: 'Biology lecture', tone: 'class' },
  { day: 2, start: 11 * 60, end: 12 * 60, title: 'History seminar', tone: 'class' },
  { day: 2, start: 14 * 60, end: 18 * 60, title: 'Work shift', tone: 'work' },
  { day: 3, start: 13 * 60, title: 'Biology midterm', tone: 'exam' },
  { day: 4, start: 10 * 60, end: 12 * 60, title: 'Chemistry lab', tone: 'class' },
  { day: 5, start: 12 * 60, end: 16 * 60, title: 'Work shift', tone: 'work' },
];

function clock(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return (hours % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hours < 12 ? ' AM' : ' PM');
}

function timeRange(start: number, end?: number) {
  if (end === undefined) return clock(start);
  const starts = clock(start);
  const ends = clock(end);
  return (starts.slice(-2) === ends.slice(-2) ? starts.slice(0, -3) : starts) + '–' + ends;
}

function suggestedSlot(duration: number) {
  return catchUpSlots.find(slot => duration <= slot.capacity);
}

export function SampleWeek() {
  const [day, setDay] = useState(original.day);
  const [duration, setDuration] = useState(defaultDuration);
  const [missedDuration, setMissedDuration] = useState<number>();
  const [accepted, setAccepted] = useState<(typeof catchUpSlots)[number]>();
  const controlsHeading = useRef<HTMLHeadingElement>(null);

  const replacement = missedDuration === undefined || accepted ? undefined : suggestedSlot(duration);
  const current = accepted ?? replacement ?? original;
  const maximum = accepted?.capacity ?? original.capacity;
  const first = Math.max(0, Math.min(day - (day === original.day && missedDuration === undefined ? 0 : 1), days.length - 3));
  const visibleDays = days.slice(first, first + 3);

  function resize(next: number) {
    if (next < minutesPerStep || next > maximum) return;
    setDuration(next);
    if (replacement) {
      const nextSlot = suggestedSlot(next);
      if (nextSlot && nextSlot.day !== replacement.day) setDay(nextSlot.day);
    }
  }

  function markMissed() {
    const next = suggestedSlot(duration);
    if (!next) return;
    setMissedDuration(duration);
    setDay(next.day);
  }

  function reset() {
    setDay(original.day);
    setDuration(defaultDuration);
    setMissedDuration(undefined);
    setAccepted(undefined);
  }

  function openStudy(dayIndex: number) {
    setDay(dayIndex);
    controlsHeading.current?.focus();
  }

  return <section id="sample-week" className="week-preview sample-week" aria-labelledby="sample-week-title">
    <header className="week-heading">
      <div>
        <span className="sample-label">Interactive example</span>
        <h2 id="sample-week-title">November 16–22</h2>
      </div>
      <button type="button" className="demo-reset" onClick={reset}>Reset demo</button>
    </header>
    <div className="week-picker" role="group" aria-label="Choose a day in the example week">
      {days.map((item, index) => <button key={item.date} type="button" aria-pressed={day === index}
        aria-label={item.full + ', November ' + item.date} onClick={() => setDay(index)}>
        <span>{item.short}</span><strong>{item.date}</strong>
      </button>)}
    </div>
    <div className="week-grid" aria-label="Example calendar">
      {visibleDays.map((item, offset) => {
        const dayIndex = first + offset;
        const daily = events.filter(event => event.day === dayIndex);
        if (dayIndex === original.day && missedDuration !== undefined) {
          daily.push({ day: original.day, start: original.start, end: original.start + missedDuration, title: 'Study for biology', tone: 'missed' });
        }
        if (dayIndex === current.day) {
          daily.push({ day: current.day, start: current.start, end: current.start + duration, title: replacement ? 'Suggested study' : 'Study for biology', tone: 'study' });
        }
        daily.sort((a, b) => a.start - b.start);
        return <section className="week-day" key={item.date} aria-label={item.full + ' schedule'}>
          <div className={'day-label' + (dayIndex === day ? ' day-label-selected' : '')}>{item.short} <strong>{item.date}</strong></div>
          <ul className="day-events">
            {daily.map(event => event.tone === 'study' ? <li key={event.title}>
              <button className={'calendar-event event-study study-button' + (replacement ? ' study-proposed' : '')} type="button"
                style={{ '--study-size': (32 + duration / 3) + 'px' } as CSSProperties} onClick={() => openStudy(dayIndex)}>
                <strong>{event.title}</strong><span>{timeRange(event.start, event.end)}</span>
              </button>
            </li> : <li className={'calendar-event event-' + event.tone} key={event.title}>
              <strong>{event.title}</strong><span>{timeRange(event.start, event.end)}{event.tone === 'missed' ? ' · Missed' : ''}</span>
            </li>)}
            {!daily.length && <li className="day-empty">No events</li>}
          </ul>
        </section>;
      })}
    </div>
    <div className="study-controls">
      <div className="study-control-row">
        <h3 ref={controlsHeading} tabIndex={-1}>Study for biology</h3>
        <div className="duration-controls" role="group" aria-label="Study session duration">
          <button type="button" aria-label="Shorten by 15 minutes" disabled={duration <= minutesPerStep} onClick={() => resize(duration - minutesPerStep)}>−</button>
          <output aria-label="Duration">{duration} min</output>
          <button type="button" aria-label="Extend by 15 minutes" disabled={duration >= maximum} onClick={() => resize(duration + minutesPerStep)}>+</button>
        </div>
      </div>
      <p className="study-status" role="status">
        {accepted ? 'Rescheduled for ' + days[accepted.day].full + ' at ' + clock(accepted.start) + '. Your other commitments stay in place.'
          : replacement ? (replacement.day === 2
            ? 'Suggested for Wednesday at 12:30 PM, before your work shift.'
            : 'Wednesday has a 90-minute opening. Thursday at 9:00 AM fits before your midterm.')
          : 'Change the duration or mark this session missed to see what Motion suggests.'}
      </p>
      {missedDuration === undefined && <button type="button" className="demo-action" onClick={markMissed}>Mark as missed</button>}
      {replacement && <button type="button" className="demo-action" onClick={() => setAccepted(replacement)}>Accept suggestion</button>}
    </div>
  </section>;
}
