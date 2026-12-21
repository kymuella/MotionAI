import { SyllabusGuide } from './SyllabusGuide';
import {askRemoval} from './Account';
import { useState,useEffect } from 'react';
import type { StudentContext, Course, Assessment } from '../../../shared/types';
import { services } from '../../api';
export type EditorProps = {
  s: StudentContext;
  save: (work: () => Promise<unknown>) => Promise<void>;
  dirty: (value: boolean) => void;
};
import { Icon } from './Icon';
import { CoursePicker } from './CoursePicker';
import { CourseIcon, tint } from './Dashboard';
import { byDate, dateLabel, duration, semesterDate, type Screen } from './workspace';
import { eventDraft } from './CalendarEventEditor';

export function Courses({
  s,
  save,
  dirty,
  go,
  open,
  busy,
  initial,
}: EditorProps & Screen & { initial: string }) {
  const [selection, select] = useState(initial);
  const [course, edit] = useState<Partial<Course> | null>(initial === 'new' ? {} : null);
  const [assessment, change] = useState<Partial<Assessment> | null>(null);
  const current = s.courses.find((c) => c.id === selection) || s.courses[0];
  const goal = s.goals.find((g) => g.courseId === current?.id);
  const items = s.assessments.filter((a) => a.courseId === current?.id).sort(byDate);
  const weight = items.reduce((n, a) => n + a.weightPercent, 0);
  const editing = !!course || !!assessment;
  const stop = () => {
    dirty(false);
    edit(null);
    change(null);
  };
  const buttons = (text: string) => (
    <div className="row-actions">
      <button disabled={busy}>{text}</button>
      <button type="button" className="secondary" disabled={busy} onClick={stop}>
        Cancel
      </button>
    </div>
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Courses</h1>
          <p>
            {s.semester.label} · {s.courses.length} enrolled
          </p>
        </div>
        <div className="row-actions">
          <button className="secondary" onClick={() => go('Documents')}>
            <Icon name="file" />
            Documents
          </button>
          <button className="secondary" onClick={() => go('Import')}>
            <Icon name="upload" />
            Import syllabus
          </button>
          <button disabled={editing} onClick={() => edit({})}>
            <Icon name="plus" />
            Add course
          </button>
        </div>
      </div>
      {course && (
        <form
          className="card edit-form"
          onChange={() => dirty(true)}
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            try {
              await save(async () => {
                const result = await services.saveCourse({
                  id: course.id,
                  icon: course.icon ?? "auto",
                  name: String(data.get('name')).trim(),
                  code: String(data.get('code')).trim(),
                  color: String(data.get('color')),
                  difficulty: Number(data.get('difficulty')),
                  confidence: Number(data.get('confidence')),
                  targetGrade: Number(data.get('target')),
                });
                select(result.id);
              });
              stop();
            } catch {}
          }}
        >
          <h2>{course.id ? 'Edit course' : 'New course'}</h2>
          <div className="form-grid three">
            <label>
              Course name
              <input
                name="name"
                autoFocus
                defaultValue={course.name}
                required
                maxLength={100}
                placeholder="Calculus II"
              />
            </label>
            <label>
              Course code
              <input name="code" defaultValue={course.code} required maxLength={30} placeholder="MATH 201" />
            </label>
            <label>
              Colour
              <input
                name="color"
                type="color"
                defaultValue={
                  course.color || ['#7964e4', '#348b78', '#cf8043', '#4685cb', '#c36b98'][s.courses.length % 5]
                }
              />
            </label>
            <label>
              Difficulty (1–5)
              <input
                type="number"
                name="difficulty"
                required
                min={1}
                max={5}
                defaultValue={course.difficulty ?? 3}
              />
            </label>
            <label>
              Confidence (1–5)
              <input
                type="number"
                name="confidence"
                required
                min={1}
                max={5}
                defaultValue={course.confidence ?? 3}
              />
            </label>
            <label>
              Target grade (%)
              <input
                type="number"
                name="target"
                required
                min={0}
                max={100}
                step="any"
                defaultValue={course.targetGrade ?? 85}
              />
            </label>
          </div>
          <CoursePicker value={course.icon} disabled={busy} onChange={(icon)=>{edit({...course,icon});dirty(true)}} />
          {buttons('Save course')}
        </form>
      )}
      {!current && !course && (
        <div className="card empty">
          <Icon name="courses" size={32} />
          <h2>Add your first course</h2>
          <p>Start with a syllabus or enter a course manually.</p>
          <button onClick={() => edit({})}>Add course</button>
        </div>
      )}
      {current && !course && (
        <div className="course-layout">
          <section className="card course-list">
            <h2>My courses</h2>
            {s.courses.map((c) => (
              <button
                className="row-link"
                key={c.id}
                disabled={!!assessment}
                aria-pressed={current.id === c.id}
                onClick={() => select(c.id)}
              >
                <CourseIcon course={c} />
                <span className="row-description">
                  <strong>{c.name}</strong>
                  <small>{c.code}</small>
                </span>
                <Icon name="right" size={16} />
              </button>
            ))}
          </section>
          <div className="stack">
            <section className="card" style={tint(current)}>
              <div className="section-heading">
                <h2>{current.name}</h2>
                <button className="text-button" disabled={editing} onClick={() => edit(current)}>
                  <Icon name="edit" size={15} />
                  Edit course
                </button>
                <button className="text-button red" disabled={editing||!!assessment} onClick={()=>askRemoval('course',s,current.id)}>Delete course</button>
              </div>
              <small>
                {current.code} · Confidence {current.confidence}/5 · Difficulty {current.difficulty}/5
              </small>
              <div className="term-stats">
                <div>
                  <strong>
                    {current.currentGrade || items.some((a) => a.gradePercent !== null)
                      ? current.currentGrade + '%'
                      : '—'}
                  </strong>
                  <small>Current grade</small>
                </div>
                <div>
                  <strong>{current.targetGrade}%</strong>
                  <small>Grade target</small>
                </div>
                <div>
                  <strong>{duration(goal?.weeklyMinutes || 0)}</strong>
                  <small>Weekly goal</small>
                </div>
              </div>
              <div className="row-actions">
                {goal && (
                  <button className="text-button" onClick={() => open({ kind: 'goal', id: goal.id })}>
                    Edit goal
                  </button>
                )}
                {s.today <= s.semester.end && (
                  <button className="text-button push" onClick={() => open({ kind: 'plan' })}>
                    Plan study time <Icon name="arrow" size={15} />
                  </button>
                )}
              </div>
            </section>
            <section className="card">
              <div className="section-heading">
                <h2>Assessments</h2>
                <button className="secondary" disabled={editing} onClick={() => change({})}>
                  <Icon name="plus" size={16} />
                  Add assessment
                </button>
              </div>
              {assessment && (
                <form
                  className="edit-form inset"
                  onChange={() => dirty(true)}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    try {
                      await save(() =>
                        services.saveAssessment({
                          courseId: current.id,
                          id: assessment.id,
                          title: String(data.get('title')).trim(),
                          dueDate: assessment.start ? assessment.dueDate! : String(data.get('date')),
                          weightPercent: Number(data.get('weight')),
                        })
                      );
                      stop();
                    } catch {}
                  }}
                >
                  <label>
                    Title
                    <input autoFocus name="title" required maxLength={150} defaultValue={assessment.title} />
                  </label>
                  <div className="form-grid">
                    <label>
                      Deadline
                      <input
                        name="date"
                        type="date"
                        required
                        disabled={!!assessment.start}
                        min={s.semester.start}
                        max={s.semester.end}
                        defaultValue={assessment.dueDate || semesterDate(s)}
                      />
                    </label>
                    <label>
                      Weight (%)
                      <input
                        name="weight"
                        type="number"
                        required
                        min={0}
                        max={100}
                        step="any"
                        defaultValue={assessment.weightPercent ?? 10}
                      />
                    </label>
                  </div>
                  {assessment.start && <p>Use the calendar to edit a timed assessment’s date and time.</p>}
                  {buttons('Save assessment')}
                </form>
              )}
              {!items.length && !assessment && (
                <p>No assessments yet. Add deadlines and weights to guide your study plan.</p>
              )}
              {!!items.length && (
                <p className={Math.abs(weight - 100) > 0.001 ? 'warning' : 'quiet'}>
                  {+weight.toFixed(2)}% of course weight entered
                </p>
              )}
              {items.map((a) => (
                <div className="line" key={a.id}>
                  <button
                    className="row-link"
                    onClick={() => open({ kind: 'event', draft: eventDraft(s, 'assessment', a.id, a.dueDate) })}
                  >
                    <span className="row-description">
                      <strong>{a.title}</strong>
                      <small>
                        {dateLabel(a.dueDate)} · {a.weightPercent}% of grade
                      </small>
                    </span>
                  </button>
                  <button className="compact" onClick={() => open({ kind: 'grade', id: a.id })}>
                    {a.gradePercent === null ? 'Add grade' : a.gradePercent + '% · Edit grade'}
                  </button>
                  <button
                    className="plain icon-only"
                    disabled={editing}
                    aria-label={'Edit ' + a.title}
                    onClick={() => change(a)}
                  >
                    <Icon name="edit" />
                  </button>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
export function Profile({ s, save, dirty,editing }: EditorProps & {editing:boolean}) {
  const [profile, setProfile] = useState(s.profile);
  const [availability, setAvailability] = useState(s.availability);
  useEffect(()=>{
    if(!editing){setProfile(s.profile);setAvailability(s.availability)}
  },[editing,s.profile,s.availability]);
  function update(id: string, key: 'startTime' | 'endTime', value: string) {
    setAvailability((v) => v.map((a) => (a.id === id ? { ...a, [key]: value } : a)));
    dirty(true);
  }
  return (
    <form
      className="edit-form"
      onChange={() => dirty(true)}
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await save(async () => {
            if (
              availability.some(
                (a) =>
                  a.startTime >= a.endTime ||
                  availability.some(
                    (b) =>
                      a.id !== b.id &&
                      a.weekday === b.weekday &&
                      a.startTime < b.endTime &&
                      b.startTime < a.endTime
                  )
              )
            )
              throw new Error('Each range must end after it starts and cannot overlap another range.');
            await services.updateStudentProfile({
              patch: {
                name: profile.name,
                preferredSessionMinutes: profile.preferredSessionMinutes,
                studyPreference: profile.studyPreference,
              },
            });
            await services.updateAvailability({ availability });
          });
          dirty(false);
        } catch {}
      }}
    >
      <section className="card">
        <h2>Study preferences</h2>
        <div className="form-grid three">
          <label>
            Name
            <input
              required
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            />
          </label>
          <label>
            Session minutes
            <input
              required
              type="number"
              min="5"
              max="240"
              value={profile.preferredSessionMinutes}
              onChange={(e) => setProfile({ ...profile, preferredSessionMinutes: Number(e.target.value) })}
            />
          </label>
          <label>
            Study preference
            <select
              value={profile.studyPreference}
              onChange={(e) =>
                setProfile({ ...profile, studyPreference: e.target.value as typeof profile.studyPreference })
              }
            >
              <option>morning</option>
              <option>afternoon</option>
              <option>evening</option>
            </select>
          </label>
        </div>
      </section>
      <section className="card">
        <div className="section-heading">
          <div>
            <h2>Weekly availability</h2>
          </div>
          <span className="pill">{availability.length} study windows</span>
        </div>
        {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day, i) => (
          <div className="availability-row" key={day}>
            <label className="day-toggle">
              <input
                type="checkbox"
                checked={availability.some((a) => a.weekday === i + 1)}
                onChange={(e) => {
                  setAvailability((v) =>
                    e.target.checked
                      ? [
                          ...v,
                          { id: crypto.randomUUID(), weekday: i + 1, startTime: '14:00', endTime: '18:00' },
                        ]
                      : v.filter((a) => a.weekday !== i + 1)
                  );
                  dirty(true);
                }}
              />
              {day}
            </label>
            <div>
              {availability
                .filter((a) => a.weekday === i + 1)
                .map((a) => (
                  <div className="time-range" key={a.id}>
                    <input
                      aria-label={`${day} start`}
                      type="time"
                      required
                      value={a.startTime}
                      onChange={(e) => update(a.id, 'startTime', e.target.value)}
                    />
                    <span>to</span>
                    <input
                      aria-label={`${day} end`}
                      type="time"
                      required
                      value={a.endTime}
                      onChange={(e) => update(a.id, 'endTime', e.target.value)}
                    />
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Remove ${day} range`}
                      onClick={() => {
                        setAvailability((v) => v.filter((x) => x.id !== a.id));
                        dirty(true);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setAvailability((v) => [
                  ...v,
                  { id: crypto.randomUUID(), weekday: i + 1, startTime: '18:00', endTime: '20:00' },
                ]);
                dirty(true);
              }}
            >
              + Range
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secondary"
          onClick={() => {
            const monday = availability.filter((a) => a.weekday === 1);
            setAvailability((v) => [
              ...v.filter((a) => a.weekday > 5),
              ...Array.from({ length: 5 }, (_, i) =>
                monday.map((a) => ({ ...a, id: crypto.randomUUID(), weekday: i + 1 }))
              ).flat(),
            ]);
            dirty(true);
          }}
        >
          Copy Monday to weekdays
        </button>
        <p className="muted">Overlapping or reversed time ranges must be corrected before saving.</p>
      </section>
      <button>Save profile & availability</button>
    </form>
  );
}
export function Documents({ s, save, dirty, go }: EditorProps & Pick<Screen,'go'>) {
  const [courseId, setCourseId] = useState(s.courses[0]?.id || '');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [replaceId, setReplaceId] = useState<string | undefined>();
  const [drag, setDrag] = useState(false);
  function choose(f: File | undefined) {
    if (f) {
      setFile(f);
      if (!title) setTitle(f.name);
      dirty(true);
    }
  }
  return (
    <>
      <section className="card">
        <span className="eyebrow">COURSE LIBRARY</span>
        <h2>Upload a document</h2>
        <p>
          This library stores files only. To read deadlines and weights from a PDF or DOCX,{' '}
          <button className="text-button" type="button" onClick={()=>go('Import')}>import a syllabus</button> instead.
        </p>
        {!s.courses.length ? (
          <p>Add a course first in Courses.</p>
        ) : (
          <form
            className="edit-form"
            onChange={() => dirty(true)}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await save(async () => {
                  if (file && file.size > 10 * 1024 * 1024) throw new Error('Choose a file under 10 MB.');
                  const base64 = file
                    ? await new Promise<string>((resolve, reject) => {
                        const r = new FileReader();
                        r.onload = () => resolve(String(r.result).split(',')[1]);
                        r.onerror = reject;
                        r.readAsDataURL(file);
                      })
                    : undefined;
                  await services.saveDocument({ id: replaceId, courseId, title, filename: file?.name, base64 });
                });
                dirty(false);
                setFile(null);
                setTitle('');
                setReplaceId(undefined);
              } catch {}
            }}
          >
            <div className="form-grid">
              <label>
                Course
                <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                  {s.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Document label
                <input required value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
            </div>
            <label
              className={`dropzone ${drag ? 'dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                choose(e.dataTransfer.files[0]);
              }}
            >
              <span className="upload-symbol">+</span>
              <strong>{file ? file.name : 'Drop your document here'}</strong>
              <span>{file ? `${(file.size / 1024).toFixed(1)} KB` : 'or browse files · up to 10 MB'}</span>
              <input
                aria-label="Choose course document"
                type="file"
                onChange={(e) => choose(e.target.files?.[0])}
              />
            </label>
            <button>{replaceId ? 'Save document changes' : 'Upload document'}</button>
          </form>
        )}
      </section>
      <section className="card">
        <h2>Saved documents</h2>
        {!s.documents.length && <p className="muted">Your course library is ready for its first document.</p>}
        {s.documents.map((d) => (
          <div className="session" key={d.id}>
            <div>
              <strong>{d.title}</strong>
              <SyllabusGuide guide={d.guide}/>
              <p>
                {s.courses.find((c) => c.id === d.courseId)?.code} · {d.filename} · {(d.size / 1024).toFixed(1)}{' '}
                KB
              </p>
            </div>
            <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer">
              Download
            </a>
            <button
              type="button"
              disabled={!!file || !!title}
              className="text-button"
              onClick={() => {
                setReplaceId(d.id);
                setCourseId(d.courseId);
                setTitle(d.title);
                dirty(true);
              }}
            >
              Rename / replace
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                if (window.confirm(`Remove ${d.title}? Assignments will remain.`))
                  void save(() => services.removeDocument({ id: d.id })).catch(() => {});
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
