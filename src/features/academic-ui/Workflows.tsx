import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react';
import { services } from '../../api';
import type { StudyReport, StudySession, StudentContext, ScheduleChangeProposal } from '../../../shared/types';
import { longDate, readableDates } from '../../../shared/displayTime';
import { Icon, type IconName } from './Icon';
import { eventDraft } from './CalendarEventEditor';
import {
  add,
  weekOf,
  byDate,
  count,
  dateLabel,
  duration,
  orderedSessions,
  semesterDate,
  time,
  type Dialog,
  type Screen,
  type Save,
} from './workspace';

export function Modal({
  title,
  children,
  close,
  busy = false,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial]')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'modal' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="section-heading modal-top">
        <h2>{title}</h2>
        <button className="plain icon-only" disabled={busy} onClick={close} aria-label="Close">
          <Icon name="close" size={21} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function QuickActions({ s, open, go, ask }: Screen & { ask: () => void }) {
  const [query, setQuery] = useState('');
  const [index, select] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  type Command = [IconName, string, () => void, string?];
  const ended = s.today > s.semester.end;
  const actions: Command[] = [
    ['spark', 'Ask Motion', ask],
    ['clock', 'Log study', () => open({ kind: 'log' })],
    ['checkin', 'Daily check-in', () => open({ kind: 'checkin' })],
    ['cap', 'Record a grade', () => open({ kind: 'grade' })],
    ['upload', 'Import a syllabus', () => go('Import')],
    ['courses', 'Add a course manually', () => go('Courses', 'new')],
    ['file', 'Course documents', () => go('Documents')],
    ['link', 'Connect or export calendars', () => open({ kind: 'connections' })],
    ['settings', 'Edit study hours and settings', () => go('Settings')],
    ['progress', 'View progress', () => go('Progress')],
    ['calendar', 'Open calendar', () => go('Calendar')],
    ['plus', 'Start a new semester', () => open({ kind: 'semester' })],
  ];
  if (!ended)
    actions.splice(
      1,
      0,
      [
        'plus',
        'Add an event or work shift',
        () => open({ kind: 'event', draft: eventDraft(s, 'commitment', undefined, semesterDate(s)) }),
      ],
      ['bolt', 'Preview study plan', () => open({ kind: 'plan' })]
    );
  if (s.proposals.at(-1)?.status === 'pending')
    actions.unshift(['spark', 'Review suggested changes', () => open({ kind: 'review' })]);
  if (query.trim()) {
    for (const c of s.courses)
      actions.push(['book', c.code + ' · ' + c.name, () => go('Courses', c.id), 'Course']);
    for (const a of s.assessments)
      actions.push([
        'flag',
        (s.courses.find((c) => c.id === a.courseId)?.code || '') + ' · ' + a.title,
        () => open({ kind: 'event', draft: eventDraft(s, 'assessment', a.id, a.dueDate) }),
        dateLabel(a.dueDate),
      ]);
    for (const x of s.commitments)
      actions.push([
        'briefcase',
        x.title,
        () => open({ kind: 'event', draft: eventDraft(s, 'commitment', x.id) }),
        time(x.start, s.profile.timezone),
      ]);
    for (const x of s.sessions)
      actions.push([
        'clock',
        (s.courses.find((c) => c.id === x.courseId)?.code || '') + ' · ' + x.title,
        () => open({ kind: 'event', draft: eventDraft(s, 'study', x.id, x.date) }),
        dateLabel(x.date),
      ]);
  }
  const results = actions
    .filter(([, text, , meta]) =>
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((part) => (text + ' ' + (meta || '')).toLowerCase().includes(part))
    )
    .slice(0, 50);
  return (
    <>
      <div className="search-box">
        <Icon name="search" />
        <input
          data-initial
          role="combobox"
          aria-expanded
          aria-controls="quick-list"
          aria-activedescendant={results[index] ? 'choice-' + index : undefined}
          aria-label="Search actions, courses and events"
          placeholder="Find an action, course or event"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            select(0);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              results[index]?.[2]();
              return;
            }
            if (!results.length || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
            select(next);
            list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
          }}
        />
      </div>
      <div className="quick-list" id="quick-list" role="listbox" aria-label="Results" ref={list}>
        {results.map(([icon, label, run, meta], i) => (
          <button
            key={i}
            className="plain"
            id={'choice-' + i}
            role="option"
            aria-selected={i === index}
            onClick={run}
          >
            <Icon name={icon} />
            {label}
            <small className="push">{meta}</small>
          </button>
        ))}
        {!results.length && <p>No results. Try a course code or event title.</p>}
      </div>
    </>
  );
}

type FormProps = Screen & { save: Save; close: () => void };
function StudyReportForm({
  s,
  checkin,
  id,
  save,
  close,
  open,
  go,
  busy,
  finish,
}: FormProps & { checkin: boolean; id?: string; finish: () => void }) {
  const available = s.sessions
    .filter((x) => x.date <= s.today && x.status === 'planned')
    .sort((a, b) => b.date.localeCompare(a.date) || orderedSessions(a, b));
  const [selected, setSelected] = useState(
    id || available.find((x) => x.date < s.today)?.id || available[0]?.id || ''
  );
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [date] = useState(s.today);
  const rows = checkin ? available.filter((x) => x.date === date) : available.filter((x) => x.id === selected);
  const course = (x: StudySession) => s.courses.find((c) => c.id === x.courseId);
  if (!checkin && !available.length)
    return (
      <>
        <p>No study sessions to report. You can log a planned session from today or an earlier date.</p>
        <button onClick={() => go('Calendar')}>Open calendar</button>
      </>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const reports: StudyReport[] = [];
    for (const x of rows) {
      const status = data.get('status-' + x.id);
      if (status === 'completed' || status === 'missed')
        reports.push({
          sessionId: x.id,
          status,
          actualMinutes: status === 'missed' ? 0 : Number(data.get('time-' + x.id)),
        });
    }
    const confidence = Object.fromEntries(
      s.courses.filter((c) => data.get('rating-' + c.id)).map((c) => [c.id, Number(data.get('rating-' + c.id))])
    );
    let review = false;
    try {
      if (checkin) {
        await save(async () => {
          const result = await services.submitCheckIn({
            date,
            reports,
            note: String(data.get('note') || '').trim(),
            confidence,
          });
          review = result.proposal.status === 'pending';
        }, 'Check-in saved.');
        finish();
      } else if (reports.length === 1) {
        const courseId = rows[0].courseId;
        await save(
          () => services.logStudySession({ ...reports[0], confidence: confidence[courseId] }),
          'Study report saved.'
        );
      } else return;
      if (review) open({ kind: 'review' });
      else close();
    } catch {
      /* The dialog shows the shared save error. */
    }
  }
  const courses = checkin ? s.courses : s.courses.filter((c) => c.id === rows[0]?.courseId);
  return (
    <form onSubmit={submit}>
      {checkin ? (
        <p>
          {longDate(date)} · Leave sessions open if you’re still working. Reported results go into your study
          history.
        </p>
      ) : (
        <label>
          Study session
          <select data-initial value={selected} onChange={(e) => setSelected(e.target.value)} required>
            {!rows.length && <option value="">Choose an unreported session</option>}
            {available.map((x) => (
              <option key={x.id} value={x.id}>
                {dateLabel(x.date)} · {course(x)?.code} · {x.title}
                {x.mode === 'timed' ? ' · ' + time(x.start, s.profile.timezone) : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {rows.map((x) => {
        const status = statuses[x.id] ?? (checkin ? 'open' : 'completed');
        return (
          <fieldset className="report" key={x.id}>
            <legend>
              {course(x)?.name} · {duration(x.durationMinutes)} planned
            </legend>
            {checkin && (
              <p>
                {x.title} · {x.mode === 'timed' ? time(x.start, s.profile.timezone) : 'Flexible'}
              </p>
            )}
            <div className="form-grid">
              <label>
                Result
                <select
                  name={'status-' + x.id}
                  value={status}
                  onChange={(e) => setStatuses({ ...statuses, [x.id]: e.target.value })}
                >
                  {checkin && <option value="open">Leave open</option>}
                  <option value="completed">Completed</option>
                  <option value="missed">Missed</option>
                </select>
              </label>
              {status === 'completed' && (
                <label>
                  Minutes studied
                  <input
                    name={'time-' + x.id}
                    type="number"
                    defaultValue={x.durationMinutes}
                    required
                    min="1"
                    max="10080"
                  />
                </label>
              )}
            </div>
          </fieldset>
        );
      })}
      {checkin && !rows.length && (
        <p>No unreported sessions today. You can still update confidence or add a note.</p>
      )}
      {!!courses.length && (
        <details open={!checkin}>
          <summary>Confidence · optional</summary>
          {courses.map((c) => (
            <label key={c.id}>
              {c.name}
              <select name={'rating-' + c.id} defaultValue="">
                <option value="">Keep current ({c.confidence}/5)</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}/5{n === 1 ? ' · Need help' : n === 5 ? ' · Very confident' : ''}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </details>
      )}
      {checkin && (
        <label>
          Note · optional
          <textarea name="note" maxLength={2000} placeholder="What went well? What needs more time?" />
        </label>
      )}
      {!checkin && rows.length === 1 && (
        <p>Study reports are saved to your history. Use Daily check-in to review changes to your study plan.</p>
      )}
      <button disabled={busy || (!checkin && !rows.length) || date !== s.today}>
        {checkin ? 'Save check-in' : 'Save study report'}
      </button>
      {date !== s.today && <p role="alert">The day changed. Please reopen this form.</p>}
    </form>
  );
}

function GradeForm({ s, go, save, close, id, busy }: FormProps & { id?: string }) {
  const [selected, choose] = useState(id || '');
  const item = s.assessments.find((a) => a.id === selected);
  if (!s.assessments.length)
    return (
      <>
        <p>Add an assessment to start tracking grades.</p>
        <button onClick={() => go('Courses')}>Go to courses</button>
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!item) return;
        const gradePercent = Number(new FormData(e.currentTarget).get('grade'));
        void save(() => services.recordGrade({ assessmentId: item.id, gradePercent }), 'Grade saved.')
          .then(close)
          .catch(() => {});
      }}
    >
      <label>
        Assessment
        <select required value={selected} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose an assessment</option>
          {s.assessments
            .slice()
            .sort((a, b) => Number(a.gradePercent !== null) - Number(b.gradePercent !== null) || byDate(a, b))
            .map((a) => (
              <option key={a.id} value={a.id}>
                {s.courses.find((c) => c.id === a.courseId)?.code} · {a.title} · {dateLabel(a.dueDate)}
                {a.gradePercent !== null ? ' · ' + a.gradePercent + '%' : ''}
              </option>
            ))}
        </select>
      </label>
      {item && (
        <>
          <p>{item.weightPercent}% of the course grade</p>
          <label key={item.id}>
            Grade (%)
            <input
              data-initial
              required
              type="number"
              name="grade"
              min="0"
              max="100"
              step="any"
              defaultValue={item.gradePercent ?? ''}
            />
          </label>
        </>
      )}
      <button disabled={!item || busy}>Save grade</button>
    </form>
  );
}

function StudyPlan({ s, save, open, go, close, busy, review }: FormProps & { review: boolean }) {
  const [filter, filterBy] = useState('All');
  const proposal = s.proposals.at(-1);
  const ended = s.today > s.semester.end;
  const stale = proposal?.sourceRevision !== s.revision;
  function generate() {
    void save(
      () =>
        s.sessions.length
          ? services.previewScheduleChanges({
              reason: 'Update the study plan using current deadlines, goals and availability',
            })
          : services.generateSemesterPlan({ start: s.semester.start, end: s.semester.end }),
      'Preview ready.'
    )
      .then(() => open({ kind: 'review' }))
      .catch(() => {});
  }
  if (!review || !proposal) {
    if (ended)
      return (
        <>
          <p>This semester has ended. Your study history is still available in Progress.</p>
          <button onClick={() => open({ kind: 'semester' })}>New semester</button>
        </>
      );
    if (!s.courses.length)
      return (
        <>
          <p>Add a course to start planning.</p>
          <button onClick={() => go('Courses', 'new')}>Add course</button>
        </>
      );
    if (!s.availability.length)
      return (
        <>
          <p>Choose when you’re free to study before generating a plan.</p>
          <button onClick={() => go('Settings')}>Set availability</button>
        </>
      );
    return (
      <>
        <p>
          Motion uses your goals, deadlines, confidence and availability to plan study time around fixed events.
        </p>
        <div className="summary-line">
          {count(s.courses.length, 'course')} · {duration(s.goals.reduce((n, g) => n + g.weeklyMinutes, 0))}{' '}
          weekly goal · {duration(s.profile.preferredSessionMinutes)} sessions
        </div>
        <p>Review the proposed schedule before applying it. A new preview replaces any pending suggestion.</p>
        <div className="row-actions">
          <button disabled={busy} onClick={generate}>
            Generate preview
          </button>
          {proposal?.status === 'pending' && (
            <button className="secondary" onClick={() => open({ kind: 'review' })}>
              Existing preview
            </button>
          )}
        </div>
      </>
    );
  }
  function describe(x: StudySession) {
    return (
      dateLabel(x.date) +
      ' · ' +
      (x.mode === 'timed' ? time(x.start, s.profile.timezone) : 'Flexible') +
      ' · ' +
      duration(x.durationMinutes)
    );
  }
  function approve(p: ScheduleChangeProposal) {
    void save(() => services.applyScheduleChanges({ proposalId: p.id, approved: true }), 'Study plan updated.')
      .then(() => go('Calendar'))
      .catch(() => {});
  }
  const changes = proposal.changes;
  type Change = (typeof changes)[number];
  const kind = (c: Change) => (!c.before ? 'Added' : !c.after ? 'Removed' : 'Updated');
  const when = (c: Change) => (c.after || c.before)!;
  const weeks = new Map<string, Change[]>();
  const totals = new Map<string, number>();
  const shown = changes
    .filter((c) => filter === 'All' || kind(c) === filter)
    .sort((a, b) => orderedSessions(when(a), when(b)));
  for (const change of shown) {
    const start = weekOf(when(change).date)[0];
    if (!weeks.has(start)) weeks.set(start, []);
    weeks.get(start)!.push(change);
  }
  for (const change of changes) totals.set(kind(change), (totals.get(kind(change)) || 0) + 1);
  const reason = proposal.reason.startsWith('Evening check-in')
    ? 'Your check-in is saved. Motion used the reported study time, confidence and availability to update the plan.'
    : readableDates(proposal.reason, s.profile.timezone);
  return (
    <>
      <p>{reason}</p>
      {proposal.status === 'applied' ? (
        <p>This update has been applied.</p>
      ) : (
        stale && (
          <p className="warning">Your planner has changed. Generate a new preview before applying changes.</p>
        )
      )}
      {!changes.length ? (
        <p className="summary-line">No changes to your schedule.</p>
      ) : (
        <div className="segments review-filters">
          {['All', 'Added', 'Updated', 'Removed'].map((label) => {
            const n = label === 'All' ? changes.length : totals.get(label);
            return n ? (
              <button
                key={label}
                className="plain"
                aria-pressed={filter === label}
                onClick={() => filterBy(label)}
              >
                {label} ({n})
              </button>
            ) : null;
          })}
        </div>
      )}
      {proposal.unscheduledMinutes > 0 && (
        <p className="warning">
          {duration(proposal.unscheduledMinutes)} couldn’t fit. Check your availability and study goals.
        </p>
      )}
      <div key={filter} className="change-list">
        {Array.from(weeks, ([start, items]) => (
          <details key={start} open={weeks.size === 1}>
            <summary>
              {dateLabel(start)} – {dateLabel(add(start, 6))}
              <small>{count(items.length, 'change')}</small>
            </summary>
            {items.map((c) => {
              const x = when(c);
              return (
                <div className="change-item" key={c.id}>
                  <strong>
                    {s.courses.find((course) => course.id === x.courseId)?.code} · {x.title}
                  </strong>
                  <small>
                    {c.before ? describe(c.before) : 'New'} → {c.after ? describe(c.after) : 'Removed'}
                  </small>
                </div>
              );
            })}
          </details>
        ))}
      </div>
      {filter !== 'All' && (
        <p>
          Showing {shown.length} of {changes.length}. Approval applies the entire plan.
        </p>
      )}
      <div className="row-actions">
        <button className="secondary" disabled={busy} onClick={close}>
          {changes.length ? 'Close' : 'Done'}
        </button>
        {proposal.status === 'pending' &&
          (stale ? (
            <button disabled={busy || ended} onClick={generate}>
              Regenerate plan
            </button>
          ) : (
            changes.length > 0 && (
              <button disabled={busy} onClick={() => approve(proposal)}>
                Approve {count(changes.length, 'change')}
              </button>
            )
          ))}
      </div>
    </>
  );
}

const titles = {
  quick: 'Quick actions',
  grade: 'Record grade',
  checkin: 'Daily check-in',
  log: 'Log study',
  goal: 'Study goal',
  plan: 'Study plan',
  review: 'Review study plan',
  semester: 'New semester',
};
export function Workflows({
  dialog,
  ask,
  finish,
  create,
  fail,
  ...props
}: FormProps & {
  dialog: Exclude<Dialog, { kind: 'event' }>;
  ask: () => void;
  finish: () => void;
  create: (value: { label: string; start: string; end: string }) => void;
  fail?: string;
}) {
  const { s, save, close, busy } = props;
  const goal = dialog.kind === 'goal' ? s.goals.find((g) => g.id === dialog.id) : undefined;
  if (dialog.kind === 'connections') return null;
  return (
    <Modal
      key={dialog.kind === 'review' ? s.proposals.at(-1)?.id : dialog.kind}
      title={titles[dialog.kind]}
      close={close}
      busy={busy}
      wide={dialog.kind === 'review'}
    >
      {dialog.kind === 'quick' && <QuickActions {...props} ask={ask} />}
      {dialog.kind === 'grade' && <GradeForm {...props} id={dialog.id} />}
      {(dialog.kind === 'checkin' || dialog.kind === 'log') && (
        <StudyReportForm
          {...props}
          finish={finish}
          checkin={dialog.kind === 'checkin'}
          id={dialog.kind === 'log' ? dialog.id : undefined}
        />
      )}
      {(dialog.kind === 'plan' || dialog.kind === 'review') && (
        <StudyPlan {...props} review={dialog.kind === 'review'} />
      )}
      {goal && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void save(
              () =>
                services.updateAcademicGoal({
                  goalId: goal.id,
                  targetGrade: Number(data.get('grade')),
                  weeklyMinutes: Number(data.get('minutes')),
                }),
              'Study goal saved.'
            )
              .then(close)
              .catch(() => {});
          }}
        >
          <h3>{s.courses.find((c) => c.id === goal.courseId)?.name}</h3>
          <div className="form-grid">
            <label>
              Target grade (%)
              <input
                data-initial
                name="grade"
                required
                type="number"
                min="0"
                max="100"
                step="any"
                defaultValue={goal.targetGrade}
              />
            </label>
            <label>
              Minutes per week
              <input
                name="minutes"
                required
                type="number"
                min="0"
                max="10080"
                defaultValue={goal.weeklyMinutes}
              />
            </label>
          </div>
          <button disabled={busy}>Save goal</button>
        </form>
      )}
      {dialog.kind === 'semester' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            create({
              label: String(data.get('label')).trim(),
              start: String(data.get('start')),
              end: String(data.get('end')),
            });
          }}
        >
          <p>Start with a blank calendar. Your other semesters will stay available.</p>
          <label>
            Semester name
            <input data-initial name="label" required maxLength={80} placeholder="Winter 2027" />
          </label>
          <div className="form-grid">
            <label>
              First day
              <input name="start" type="date" required />
            </label>
            <label>
              Last day
              <input name="end" type="date" required />
            </label>
          </div>
          <button disabled={busy}>Create semester</button>
        </form>
      )}
      {fail && (
        <p className="error" role="alert">
          {fail}
        </p>
      )}
    </Modal>
  );
}
