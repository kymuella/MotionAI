import { useState, type CSSProperties, type ReactNode } from 'react';
import type { StudentContext, Course, Assessment } from '../../../shared/types';
import { greetingAt, longDate } from '../../../shared/displayTime';
import { Icon } from './Icon';
import { Landscape } from './Landscape';
import { eventDraft } from './CalendarEventEditor';
import {
  add,
  byDate,
  count,
  courseIcon,
  dateLabel,
  duration,
  entriesFor,
  logged,
  remainingTarget,
  semesterDate,
  time,
  weekOf,
  type Entry,
  type Screen,
} from './workspace';

export function tint(course?: Course) {
  return { '--course': course?.color || '#89879b' } as CSSProperties;
}
export function CourseIcon({ course }: { course?: Course }) {
  return (
    <span className="course-icon" style={tint(course)}>
      <Icon size={21} name={course ? courseIcon(course) : 'briefcase'} />
    </span>
  );
}

export function EntryRow({ entry, s, open, day }: { entry: Entry; day: string } & Pick<Screen, 's' | 'open'>) {
  const { kind, item, start } = entry;
  const course = 'courseId' in item ? s.courses.find((c) => c.id === item.courseId) : undefined;
  const note = s.eventNotes?.[kind + ':' + item.id];
  const canLog = entry.kind === 'study' && entry.item.status === 'planned' && day <= s.today;
  const label =
    entry.kind === 'study'
      ? entry.item.title
      : entry.kind === 'assessment'
        ? item.title + ' · ' + entry.item.weightPercent + '%'
        : 'Commitment';
  const details = () => open({ kind: 'event', draft: eventDraft(s, kind, item.id, day) });
  return (
    <div className="entry" data-motion-id={day + kind + item.id} data-motion-version={JSON.stringify(item)}>
      <button
        className="row-link"
        onClick={details}
        aria-label={'Details and notes for ' + (course?.code || '') + ' ' + item.title}
      >
        <span className="when">
          {start ? time(start, s.profile.timezone) : kind === 'assessment' ? 'Due' : 'Flexible'}
          <small>
            {entry.kind === 'study'
              ? duration(entry.item.durationMinutes)
              : 'end' in item && item.end
                ? time(item.end, s.profile.timezone)
                : 'All day'}
          </small>
        </span>
        <CourseIcon course={course} />
        <span className="row-description">
          <strong>{course?.name || item.title}</strong>
          <small>{label}</small>
          {note && (
            <small className="truncate" title={note}>
              {note}
            </small>
          )}
        </span>
      </button>
      {canLog ? (
        <button className="compact" onClick={() => open({ kind: 'log', id: item.id })}>
          Log study
        </button>
      ) : entry.kind === 'study' && entry.item.status !== 'planned' ? (
        <span className={'badge ' + entry.item.status}>{entry.item.status}</span>
      ) : (
        <button className="plain icon-only" aria-label={'Edit ' + item.title} onClick={details}>
          <Icon name="right" />
        </button>
      )}
    </div>
  );
}

function Schedule({ s, open, go }: Screen) {
  const [chosen, setChosen] = useState<string>();
  const date = chosen || semesterDate(s);
  const week = entriesFor(s, weekOf(date));
  const rows = week.find((d) => d.day === date)!.entries;
  const outside = date < s.semester.start || date > s.semester.end;
  const adding = !outside && date >= s.today;
  const past = s.sessions.filter((x) => x.status === 'planned' && x.date < s.today).length;
  return (
    <section className="card day-card">
      <div className="section-heading">
        <h2>
          {date === s.today
            ? 'Today’s schedule'
            : dateLabel(date, { weekday: 'long', month: 'short', day: 'numeric' })}
        </h2>
        <button className="text-button" onClick={() => go('Calendar', date)}>
          Open calendar <Icon name="arrow" size={16} />
        </button>
      </div>
      <div className="week-strip">
        {week.map(({ day, entries }) => (
          <button
            key={day}
            className="plain"
            aria-label={longDate(day)}
            aria-pressed={date === day}
            aria-current={day === s.today ? 'date' : undefined}
            onClick={() => setChosen(day)}
          >
            {dateLabel(day, { weekday: 'short' })}
            <b>{Number(day.slice(-2))}</b>
            <span>
              {entries.slice(0, 3).map(({ item, kind }) => (
                <i
                  key={kind + item.id}
                  style={tint('courseId' in item ? s.courses.find((c) => c.id === item.courseId) : undefined)}
                />
              ))}
            </span>
          </button>
        ))}
      </div>
      {rows.map((entry) => (
        <EntryRow key={entry.kind + entry.item.id} {...{ s, open, day: date, entry }} />
      ))}
      {!rows.length && (
        <div className="empty">
          <Icon name="calendar" size={28} />
          <h3>{outside ? 'Outside this semester' : 'Nothing scheduled'}</h3>
          <p>
            {outside
              ? 'Choose a date within your semester.'
              : adding
                ? 'Add an event or leave this day open.'
                : 'There are no events for this day.'}
          </p>
        </div>
      )}
      <div className="row-actions">
        {adding && (
          <button
            className="text-button"
            onClick={() => open({ kind: 'event', draft: eventDraft(s, 'commitment', undefined, date) })}
          >
            <Icon name="plus" size={16} /> Add event
          </button>
        )}
        {past > 0 && (
          <button className="text-button" onClick={() => open({ kind: 'log' })}>
            {past} unreported
          </button>
        )}
        {s.courses.length > 0 && (
          <button className="text-button push" onClick={() => open({ kind: 'plan' })}>
            Plan study time <Icon name="spark" size={16} />
          </button>
        )}
      </div>
    </section>
  );
}

function DeadlineList({ s, open, go }: Screen) {
  const [expanded, show] = useState(false);
  const items = s.assessments.filter((a) => a.gradePercent === null).sort(byDate);
  const next = items.filter((a) => a.dueDate >= s.today);
  const past = items.filter((a) => a.dueDate < s.today).reverse();
  const visible = [...next, ...past];
  function row(a: Assessment) {
    const c = s.courses.find((x) => x.id === a.courseId);
    const passed = a.dueDate < s.today;
    const tag = a.dueDate === s.today ? 'Today' : a.dueDate === add(s.today, 1) ? 'Tomorrow' : null;
    return (
      <div key={a.id} className="deadline-row">
        <button
          className="row-link"
          onClick={() => open({ kind: 'event', draft: eventDraft(s, 'assessment', a.id, a.dueDate) })}
        >
          <span className={'date-tile' + (tag ? ' urgent' : '')}>
            {dateLabel(a.dueDate, { month: 'short' })}
            <b>{Number(a.dueDate.slice(-2))}</b>
          </span>
          <span className="row-description">
            <strong>{a.title}</strong>
            <small>
              <i style={tint(c)} className="dot" />
              {c?.code}
              {a.start ? ' · ' + time(a.start, s.profile.timezone) : ''}
            </small>
          </span>
        </button>
        {passed ? (
          <button className="compact" onClick={() => open({ kind: 'grade', id: a.id })}>
            Add grade
          </button>
        ) : (
          <div className="weight">
            {tag && <small>{tag}</small>}
            {a.weightPercent}%
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="card deadlines">
      <div className="section-heading">
        <h2>{next.length || !past.length ? 'Upcoming deadlines' : 'Grades to record'}</h2>
        {visible.length > 4 && (
          <button className="text-button" aria-expanded={expanded} onClick={() => show(!expanded)}>
            {expanded ? 'Show less' : 'View all (' + visible.length + ')'}
          </button>
        )}
      </div>
      {visible.length === 0 && (
        <div className="empty">
          <p>No pending assessments.</p>
          <button className="text-button" onClick={() => go('Courses')}>
            Manage courses <Icon name="right" />
          </button>
        </div>
      )}
      {(expanded ? next : next.slice(0, 4)).map(row)}
      {next.length > 0 && past.length > 0 && (expanded || next.length < 4) && (
        <h3 className="overline">Awaiting grades</h3>
      )}
      {(expanded ? past : past.slice(0, Math.max(0, 4 - next.length))).map(row)}
    </section>
  );
}

export function WeeklyActivity({ s, go, full = false }: Screen & { full?: boolean }) {
  const [offset, setOffset] = useState(0);
  const week = weekOf(add(semesterDate(s), offset * 7));
  const stats = week.map((day) => {
    const done = logged(s, [day]);
    const plan = s.sessions
      .filter((x) => x.date === day && x.date >= s.today && x.status === 'planned')
      .reduce((total, x) => total + x.durationMinutes, 0);
    return { day, done, plan };
  });
  const max = Math.max(60, ...stats.map((d) => d.done + d.plan));
  const done = logged(s, week);
  const planned = stats.reduce((n, d) => n + d.plan, 0);
  const goal = s.goals.reduce((n, g) => n + g.weeklyMinutes, 0);
  const available = s.availability.reduce((sum, a) => {
    const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
    return sum + minutes(a.endTime) - minutes(a.startTime);
  }, 0);
  return (
    <section className="card activity">
      <div className="section-heading">
        <h2>{full || s.today !== semesterDate(s) ? 'Study activity' : 'This week'}</h2>
        {full ? (
          <div className="row-actions">
            <button
              className="plain icon-only"
              aria-label="Previous week"
              onClick={() => setOffset(offset - 1)}
            >
              <Icon name="left" />
            </button>
            <button className="text-button" onClick={() => setOffset(0)}>
              {dateLabel(week[0])} – {dateLabel(week[6])}
            </button>
            <button className="plain icon-only" aria-label="Next week" onClick={() => setOffset(offset + 1)}>
              <Icon name="right" />
            </button>
          </div>
        ) : (
          <button className="text-button" onClick={() => go('Progress')}>
            Progress <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
      <div className="activity-body">
        <div className="activity-total">
          <strong>{duration(done)}</strong>
          <small>{goal ? 'Studied · ' + duration(goal) + ' goal' : 'Studied'}</small>
          <small className="legend">
            <i />
            {duration(planned)} planned
          </small>
        </div>
        <div className="chart" aria-label="Study time by day">
          {stats.map(({ day, done, plan }) => {
            const detail = longDate(day) + ' · ' + duration(done) + ' logged · ' + duration(plan) + ' planned';
            return (
              <button
                className="plain"
                key={day}
                title={detail}
                aria-label={detail + ' · Open calendar'}
                onClick={() => go('Calendar', day)}
              >
                <span>
                  <i style={{ height: (100 * plan) / max + '%' }} />
                  <b style={{ height: (100 * done) / max + '%' }} />
                </span>
                {dateLabel(day, { weekday: 'narrow' })}
              </button>
            );
          })}
        </div>
      </div>
      {goal > available && s.today <= s.semester.end && (
        <div className="warning capacity">
          Your weekly targets exceed your study hours by {duration(goal - available)}, before accounting for
          commitments.
          <button className="text-button" onClick={() => go('Settings')}>
            Adjust availability <Icon name="arrow" size={14} />
          </button>
        </div>
      )}
      {full && (
        <div className="goal-list">
          {s.courses.map((c) => {
            const sessions = s.sessions.filter((x) => x.courseId === c.id);
            const ids = new Set(sessions.map((x) => x.id));
            const minutes = s.logs
              .filter((l) => ids.has(l.sessionId) && week.includes(l.date))
              .reduce((n, l) => n + l.actualMinutes, 0);
            const target = s.goals.find((g) => g.courseId === c.id)?.weeklyMinutes || 0;
            return (
              <div key={c.id} style={tint(c)}>
                <div className="section-heading">
                  <strong>{c.name}</strong>
                  <small>
                    {duration(minutes)}
                    {target ? ' / ' + duration(target) : ' · No weekly target'}
                  </small>
                </div>
                <div className="meter">
                  <i style={{ width: (target ? Math.min(100, (minutes / target) * 100) : 0) + '%' }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Results({ s, go }: Screen) {
  return (
    <section className="card">
      <div className="section-heading">
        <h2>Course overview</h2>
        <button className="text-button" onClick={() => go('Courses')}>
          All courses <Icon name="arrow" size={16} />
        </button>
      </div>
      {s.courses.map((c) => {
        const grades = s.assessments.filter((a) => a.courseId === c.id && a.gradePercent !== null);
        const grade = grades.length || c.currentGrade ? c.currentGrade + '%' : '—';
        return (
          <button className="result row-link" key={c.id} onClick={() => go('Courses', c.id)} style={tint(c)}>
            <CourseIcon course={c} />
            <span className="row-description">
              <strong>{c.name}</strong>
              <small>
                {c.code} · {count(grades.length, 'grade')} recorded
              </small>
            </span>
            <span className="score">
              <b>{grade}</b>
              <small>Target {c.targetGrade}%</small>
              <span className="meter">
                <i style={{ width: c.currentGrade + '%' }} />
              </span>
            </span>
            <Icon name="right" size={16} />
          </button>
        );
      })}
      <p className="quiet footnote">
        Current grades reflect recorded work. Select a course to see the breakdown.
      </p>
    </section>
  );
}

function Summary({ s, go }: Screen) {
  const total = s.assessments.length,
    done = s.assessments.filter((a) => a.gradePercent !== null).length;
  const stats = [
    [duration(logged(s)), 'Studied'],
    [s.logs.filter((l) => l.status === 'completed').length, 'Sessions'],
    [done + ' / ' + total, 'Graded'],
  ];
  return (
    <section className="card">
      <div className="section-heading">
        <h2>Semester summary</h2>
        <button className="text-button" onClick={() => go('Progress')}>
          Progress <Icon name="arrow" size={16} />
        </button>
      </div>
      <div className="term-stats">
        {stats.map(([v, k]) => (
          <div key={k}>
            <strong>{v}</strong>
            <small>{k}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Today(props: Screen & { sessionControls: ReactNode }) {
  const { s, open, go, sessionControls } = props;
  const empty = !s.courses.length,
    ended = s.today > s.semester.end,
    future = s.today < s.semester.start;
  const tasks = s.sessions.filter((x) => x.date === s.today && x.status === 'planned');
  const minutes = tasks.reduce((n, x) => n + x.durationMinutes, 0);
  const setup = !ended && (!s.sessions.length || empty);
  const name = s.profile.name.trim().split(/\s+/)[0];
  const summary = ended
    ? s.semester.label + ' ended on ' + longDate(s.semester.end) + '.'
    : empty
      ? 'Add your first course to start planning ' + s.semester.label + '.'
      : future
        ? s.semester.label + ' starts on ' + longDate(s.semester.start) + '.'
        : minutes
          ? count(tasks.length, 'study session') + ' left today · ' + duration(minutes) + ' planned'
          : setup
            ? 'Choose your study hours and preview your schedule.'
            : 'No more study sessions planned for today.';
  return (
    <>
      <section className="hero">
        <Landscape />
        <div className="hero-copy">
          <div className="date-label">
            <Icon name="calendar" size={16} />
            {dateLabel(s.today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </div>
          <h1>
            {greetingAt(s.currentTime, s.profile.timezone)}
            {name ? ', ' + name : ''}
          </h1>
          <p>{summary}</p>
          <div className="row-actions">
            {ended ? (
              <>
                <button onClick={() => open({ kind: 'semester' })}>
                  <Icon name="plus" />
                  New semester
                </button>
                <button className="secondary" onClick={() => go('Progress')}>
                  View progress
                </button>
              </>
            ) : empty ? (
              <>
                <button onClick={() => go('Import')}>
                  <Icon name="upload" />
                  Import syllabus
                </button>
                <button className="secondary" onClick={() => go('Courses', 'new')}>
                  Add manually
                </button>
              </>
            ) : setup || future ? (
              <>
                <button onClick={() => open({ kind: 'plan' })}>
                  <Icon name="spark" />
                  Preview study plan
                </button>
                <button className="secondary" onClick={() => go('Settings')}>
                  Availability
                </button>
              </>
            ) : (
              <>
                {sessionControls}
                <button className="secondary" onClick={() => open({ kind: 'checkin' })}>
                  <Icon name="checkin" size={17} />
                  Daily check-in
                </button>
              </>
            )}
          </div>
        </div>
      </section>
      <div className="dashboard">
        <div className="stack">
          {setup && (
            <section className="card setup">
              <div className="section-heading">
                <h2>Set up your semester</h2>
                <small>{s.semester.label}</small>
              </div>
              {[
                {
                  label: 'Add courses and assessments',
                  detail: empty
                    ? 'Enter a course or import a PDF or DOCX syllabus.'
                    : count(s.courses.length, 'course') + ' added',
                  done: !empty,
                  act: () => go('Courses', empty ? 'new' : undefined),
                },
                {
                  label: 'Choose your availability',
                  detail: count(s.availability.length, 'study window') + ' each week',
                  done: !!s.availability.length,
                  act: () => go('Settings'),
                },
                {
                  label: 'Preview your study plan',
                  detail: 'Review changes before adding sessions.',
                  done: false,
                  act: () => open({ kind: 'plan' }),
                },
              ].map((step, i) => (
                <button key={i} className="row-link" onClick={step.act}>
                  <span className="step">{step.done ? <Icon name="check" /> : i + 1}</span>
                  <span className="row-description">
                    <strong>{step.label}</strong>
                    <small>{step.detail}</small>
                  </span>
                  <Icon name="right" />
                </button>
              ))}
            </section>
          )}
          {ended && !empty ? (
            <Results {...props} />
          ) : (
            (!setup || s.commitments.length > 0 || s.assessments.length > 0) && <Schedule {...props} />
          )}
        </div>
        <div className="stack">
          {ended ? <Summary {...props} /> : <WeeklyActivity {...props} />}
          <DeadlineList {...props} />
        </div>
      </div>
    </>
  );
}

export function Progress(props: Screen) {
  const { s, open, go } = props;
  const [all, setAll] = useState(false);
  const history = s.logs
    .slice()
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Progress</h1>
          <p>
            {s.semester.label} · {duration(logged(s))} studied
          </p>
        </div>
        <div className="row-actions">
          <button className="secondary" onClick={() => open({ kind: 'log' })}>
            Log study
          </button>
          <button onClick={() => open({ kind: 'grade' })}>
            <Icon name="plus" />
            Record grade
          </button>
        </div>
      </div>
      <div className="dashboard">
        <div className="stack">
          <WeeklyActivity {...props} full />
          <section className="card">
            <div className="section-heading">
              <h2>Study history</h2>
              <small>{count(history.length, 'report')}</small>
            </div>
            {!history.length && <p>Your study reports will appear here.</p>}
            {history.slice(0, all ? undefined : 5).map((l) => {
              const x = s.sessions.find((x) => x.id === l.sessionId),
                c = s.courses.find((c) => c.id === x?.courseId);
              return (
                <div key={l.id} className="line">
                  <CourseIcon course={c} />
                  <div className="row-description">
                    <strong>{x?.title || 'Study session'}</strong>
                    <small>
                      {c?.code} · Logged {dateLabel(l.date)}
                      {l.confidence ? ' · Confidence ' + l.confidence + '/5' : ''}
                    </small>
                  </div>
                  <strong>{l.status === 'missed' ? 'Missed' : duration(l.actualMinutes)}</strong>
                </div>
              );
            })}
            {history.length > 5 && (
              <button className="text-button" onClick={() => setAll(!all)}>
                {all ? 'Show less' : 'View all reports'}
              </button>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="card">
            <h2>Grade targets</h2>
            {!s.courses.length && (
              <button className="text-button" onClick={() => go('Courses', 'new')}>
                Add your first course
              </button>
            )}
            {s.courses.map((c) => {
              const goal = s.goals.find((g) => g.courseId === c.id);
              const hasGrade =
                c.currentGrade || s.assessments.some((a) => a.courseId === c.id && a.gradePercent !== null);
              return (
                <div className="target-row" key={c.id} style={tint(c)}>
                  <div className="section-heading">
                    <strong>
                      <i className="dot" />
                      {c.name}
                    </strong>
                    {goal && (
                      <button className="text-button" onClick={() => open({ kind: 'goal', id: goal.id })}>
                        Edit goal
                      </button>
                    )}
                  </div>
                  <small>
                    {hasGrade ? c.currentGrade + '% current' : 'No grades yet'} · {c.targetGrade}% target
                  </small>
                  <div className="meter">
                    <i style={{ width: c.currentGrade + '%' }} />
                    <b style={{ left: c.targetGrade + '%' }} />
                  </div>
                  <small>
                    {remainingTarget(s, c) || 'Weekly study target · ' + duration(goal?.weeklyMinutes || 0)}
                  </small>
                </div>
              );
            })}
          </section>
          <DeadlineList {...props} />
        </div>
      </div>
      {s.checkIns.length > 0 && (
        <section className="card">
          <h2>Daily check-ins</h2>
          {s.checkIns
            .slice()
            .reverse()
            .map((x) => (
              <div key={x.id} className="line">
                <strong>{dateLabel(x.date)}</strong>
                <div className="row-description">
                  {x.note || 'Check-in recorded'}
                  <small>
                    {Object.entries(x.confidence)
                      .map(([id, v]) => s.courses.find((c) => c.id === id)?.code + ' ' + v + '/5')
                      .join(' · ')}
                  </small>
                </div>
              </div>
            ))}
        </section>
      )}
    </>
  );
}
