import { useEffect, useState, useRef, type ReactNode } from 'react';
import { HourlyCalendar } from './HourlyCalendar';
import { LiveClock } from './LiveClock';
import { services } from '../../api';
import { saveCalendarPlacement } from './saveCalendarPlacement';
import { eventDraft, type EventDraft } from './CalendarEventEditor';
import { useAdaptiveMotion } from './useAdaptiveMotion';
import { EntryRow, tint } from './Dashboard';
import { Icon } from './Icon';
import { add, dateLabel, entriesFor, semesterDate, time, weekOf, type Screen, type Save } from './workspace';
import { longDate } from '../../../shared/displayTime';

const views = ['Day', 'Week', 'Month', 'Agenda'] as const;
type View = (typeof views)[number];
export function Planner({
  s,
  sessionControls,
  save,
  open,
  busy,
  initial,
}: Screen & { sessionControls: ReactNode; save: Save; initial: string }) {
  const root = useRef<HTMLElement>(null);
  const viewKey = window.matchMedia('(max-width: 740px)').matches
    ? 'motion-mobile-view'
    : 'motion-calendar-view';
  const [view, setView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem(viewKey);
      if (views.includes(saved as View)) return saved as View;
    } catch {}
    return viewKey === 'motion-mobile-view' ? 'Agenda' : 'Week';
  });
  useEffect(()=>{
    if(s.preferences?.calendarView)setView(s.preferences.calendarView);
  },[s.preferences?.calendarView]);
  function chooseView(next: View) {
    void save(()=>services.updateWorkspace({calendarView:next})).catch(()=>setView(view));
    setView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {}
  }
  const [date, setDate] = useState(initial);
  const previousToday = useRef(s.today);
  useEffect(() => {
    const before = previousToday.current;
    setDate((current) => (current === before ? s.today : current));
    previousToday.current = s.today;
  }, [s.today]);
  const week = weekOf(date);
  const first = weekOf(date.slice(0, 7) + '-01')[0];
  const days =
    view === 'Day'
      ? [date]
      : view === 'Month'
        ? Array.from({ length: 42 }, (_, i) => add(first, i))
        : view === 'Agenda'
          ? Array.from({ length: 7 }, (_, i) => add(date, i))
          : week;
  useAdaptiveMotion(root, JSON.stringify([s.sessions, s.assessments, s.commitments]), view + date);
  function move(n: number) {
    if (view === 'Month') {
      const next = new Date(date + 'T12:00Z');
      next.setUTCMonth(next.getUTCMonth() + n, 1);
      setDate(next.toISOString().slice(0, 10));
    } else setDate(add(date, n * (view === 'Day' ? 1 : 7)));
  }
  const edit = (draft: EventDraft) => open({ kind: 'event', draft });
  const showDay = (day: string) => {
    setDate(day);
    setView('Day');
  };
  const groups = entriesFor(s, days);
  const flexible = groups.flatMap((g) =>
    g.entries.filter((e) => e.kind === 'study' && !e.start).map((entry) => ({ entry, day: g.day }))
  );
  const ended = s.today > s.semester.end;
  const target = date >= semesterDate(s) && date <= s.semester.end ? date : semesterDate(s);
  return (
    <section ref={root}>
      <div className="page-heading">
        <div>
          <h1>Calendar</h1>
          {s.currentTime ? (
            <LiveClock timezone={s.profile.timezone} serverTime={s.currentTime} />
          ) : (
            <small>
              {longDate(s.today)} · {s.profile.timezone}
            </small>
          )}
        </div>
        <div className="row-actions">
          {s.today >= s.semester.start && sessionControls}
          <button className="secondary" onClick={() => open({ kind: 'connections' })}>
            <Icon name="link" size={16} />
            Connect or export
          </button>
          {!ended && (
            <button disabled={busy} onClick={() => edit(eventDraft(s, 'commitment', undefined, target))}>
              <Icon name="plus" />
              Add event
            </button>
          )}
        </div>
      </div>
      <div className="card calendar-panel">
        <div className="calendar-tools">
          <div className="row-actions">
            <button aria-label="Previous dates" className="icon-only secondary" onClick={() => move(-1)}>
              <Icon name="left" />
            </button>
            <button className="secondary" onClick={() => setDate(s.today)}>
              Today
            </button>
            <button aria-label="Next dates" className="icon-only secondary" onClick={() => move(1)}>
              <Icon name="right" />
            </button>
            <h2>{dateLabel(date, { month: 'long', year: 'numeric' })}</h2>
          </div>
          <div className="segments">
            {views.map((v) => (
              <button className="plain" aria-pressed={view === v} onClick={() => chooseView(v)} key={v}>
                {v}
              </button>
            ))}
          </div>
        </div>
        {view === 'Agenda' ? (
          <div className="agenda">
            {groups.map(({ day, entries }) => (
              <section key={day}>
                <button className="plain agenda-day" onClick={() => showDay(day)}>
                  {dateLabel(day, { weekday: 'long', month: 'short', day: 'numeric' })}
                  {day === s.today ? ' · Today' : ''}
                  <Icon name="right" size={16} />
                </button>
                {entries.map((entry) => (
                  <EntryRow {...{ entry, s, day, open }} key={entry.kind + entry.item.id} />
                ))}
                {!entries.length && (
                  <p>{day < s.semester.start || day > s.semester.end ? 'Outside semester' : 'No events'}</p>
                )}
              </section>
            ))}
          </div>
        ) : view === 'Month' ? (
          <div className="month-scroll">
            <div className="month-grid">
              {week.map((day) => (
                <b key={day}>{dateLabel(day, { weekday: 'short' })}</b>
              ))}
              {groups.map(({ day, entries }) => (
                <div
                  className={
                    'month-cell ' +
                    (day === s.today ? 'current' : '') +
                    (day.slice(0, 7) !== date.slice(0, 7) ? ' adjacent' : '')
                  }
                  key={day}
                >
                  <button className="plain" aria-label={'View ' + longDate(day)} onClick={() => showDay(day)}>
                    {Number(day.slice(-2))}
                  </button>
                  {entries.slice(0, 3).map(({ kind, item, start }) => {
                    const c = 'courseId' in item ? s.courses.find((c) => c.id === item.courseId) : undefined;
                    const title =
                      (start ? time(start, s.profile.timezone) + ' · ' : '') +
                      (c ? c.code + ' · ' : '') +
                      item.title;
                    return (
                      <button
                        key={kind + item.id}
                        style={tint(c)}
                        className="plain month-entry"
                        title={title}
                        onClick={() => edit(eventDraft(s, kind, item.id, day))}
                      >
                        {title}
                      </button>
                    );
                  })}
                  {entries.length > 3 && (
                    <button className="text-button" onClick={() => showDay(day)}>
                      +{entries.length - 3} more
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {flexible.length > 0 && (
              <details className="flexible">
                <summary>Flexible study ({flexible.length})</summary>
                {flexible.map(({ day, entry }) => (
                  <div key={entry.item.id}>
                    <small>{dateLabel(day)}</small>
                    <EntryRow {...{ entry, s, day, open }} />
                  </div>
                ))}
              </details>
            )}
            <HourlyCalendar
              s={s}
              days={days}
              onEdit={edit}
              onPlace={(draft) =>
                void save(() => saveCalendarPlacement(s, draft, services), 'Calendar updated.').catch(() => {})
              }
              saving={busy}
            />
          </>
        )}
      </div>
    </section>
  );
}
