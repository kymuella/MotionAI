import { SyllabusGuide } from './SyllabusGuide';
import { useState, useEffect, useRef } from 'react';
import { services } from '../../api';
import type { SyllabusResult, CourseIconId, SourceEvidence } from '../../../shared/types';
import type { EditorProps } from './Editors';
import { CoursePicker } from './CoursePicker';
import { Icon } from './Icon';
import { dateLabel, type Screen } from './workspace';

type Upload = { file: File; pdfBase64: string; requestId: string };
type Row = {
  title: string;
  dueDate: string;
  weightPercent: string;
  include: boolean;
  evidence?: SourceEvidence[];
};
type Draft = {
  name: string;
  code: string;
  icon: CourseIconId;
  color: string;
  rows: Row[];
  guide?: import('../../../shared/types').SyllabusGuide;
  warnings: string[];
  existingCourseId?: string;
};
const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '');
const message = (error: unknown) =>
  error instanceof Error ? error.message.replace(/^[A-Z_]+: /, '') : 'Could not read the file. Try again.';
async function read(file: File): Promise<Upload> {
  if (!/\.(pdf|docx)$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024)
    throw new Error('Choose a non-empty PDF or DOCX up to 10 MB.');
  if (file.name.length > 200) throw new Error('Shorten the filename to 200 characters or fewer.');
  if (/\.pdf$/i.test(file.name) && (await file.slice(0, 5).text()) !== '%PDF-')
    throw new Error('This file is not a PDF. Export it as a PDF and try again.');
  const pdfBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be read. Select it again.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
  return { file, pdfBase64, requestId: crypto.randomUUID() };
}
async function bridge(path: string, input: unknown) {
  const r = await fetch('/api/voice/syllabus/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(30000),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error?.message || 'VoiceOS could not read the file.');
  return body.data;
}
export function SetupUpload({ s, save, dirty, go }: EditorProps & Pick<Screen, 'go'>) {
  const [queue, setQueue] = useState<File[]>([]);
  const [upload, setUpload] = useState<Upload>();
  const [draft, update] = useState<Draft>();
  const [status, show] = useState('');
  const [error, report] = useState('');
  const [source, setSource] = useState('');
  const [pending, wait] = useState('');
  const [saved, finish] = useState<SyllabusResult>();
  const [drag, highlight] = useState(false);
  const errorLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorLine.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  const version = useRef(0);
  const lock = useRef(false);
  const [edited, mark] = useState(false);
  const { semester } = s;
  const existing = s.courses.find((c) => c.id === draft?.existingCourseId);
  const working = !!status || !!pending;
  const attached = s.assessments.filter((a) => a.courseId === existing?.id);
  const isWord = /\.docx$/i.test(upload?.file.name || '');
  const rows = draft?.rows || [];
  const selected = rows.filter((r) => r.include);
  const total =
    selected.reduce((sum, r) => sum + Number(r.weightPercent), 0) +
    attached.reduce((sum, a) => sum + a.weightPercent, 0);
  const duplicate = draft && !existing && s.courses.find((c) => normalize(c.code) === normalize(draft.code));
  const counts = new Map<string, number>();
  const rowKey = (r: { title: string; dueDate: string }) => normalize(r.title) + '/' + r.dueDate;
  for (const r of selected) counts.set(rowKey(r), (counts.get(rowKey(r)) ?? 0) + 1);
  const alreadySaved = new Set(attached.map(rowKey));
  const issue = (r: Row) => {
    if (!r.title.trim()) return 'Add a title';
    if (!r.dueDate) return 'Check the deadline';
    if (r.dueDate < semester.start || r.dueDate > semester.end) return 'Outside this semester';
    if (!r.weightPercent || Number(r.weightPercent) < 0 || Number(r.weightPercent) > 100)
      return 'Check the weight';
    if (alreadySaved.has(rowKey(r))) return 'Already in this course';
    if ((counts.get(rowKey(r)) ?? 0) > 1) return 'Duplicate deadline';
    return '';
  };
  const incomplete = selected.filter(issue);
  const canTrack = (row: Row) => !row.include && !row.weightPercent && !issue({ ...row, weightPercent: '0' });
  const unweighted = rows.filter(canTrack).length;
  useEffect(
    () => () => {
      version.current++;
    },
    [],
  );
  useEffect(() => {
    if (!upload) {
      setSource('');
      return;
    }
    const url = URL.createObjectURL(
      new Blob([upload.file], {
        type: isWord
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf',
      }),
    );
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [upload, isWord]);
  function choose(files: FileList) {
    const [first, ...rest] = Array.from(files);
    if (!first) return;
    setQueue(rest);
    void scan(first, 'local', rest.length > 0);
  }
  function advance() {
    if (lock.current || working) return;
    if (edited && !saved && !window.confirm('Skip this file and discard its edits?')) return;
    const [next, ...rest] = queue;
    clear();
    setQueue(rest);
    if (next) void scan(next, 'local', true);
  }
  function clear() {
    setQueue([]);
    version.current++;
    setUpload(undefined);
    update(undefined);
    wait('');
    show('');
    report('');
    dirty(false);
    finish(undefined);
    mark(false);
  }
  function change(patch: Partial<Draft>) {
    if (draft) {
      update({ ...draft, ...patch });
      dirty(true);
      mark(true);
      report('');
    }
  }
  function editRow(i: number, patch: Partial<Row>) {
    change({ rows: rows.map((r, j) => (i === j ? { ...r, ...patch } : r)) });
  }
  function accept(result: SyllabusResult) {
    const d = result.draft;
    const data = d?.assessments ?? result.assessments;
    const next: Draft = {
      name: d?.courseName ?? result.course.name,
      code: d?.courseCode ?? result.course.code,
      color: result.course.color,
      icon: 'auto',
      rows: data.map((a) => ({
        title: a.title,
        dueDate: a.dueDate ?? '',
        weightPercent: a.weightPercent === null ? '' : String(a.weightPercent),
        include:
          !!a.dueDate && a.dueDate >= semester.start && a.dueDate <= semester.end && a.weightPercent !== null,
        evidence: 'evidence' in a ? a.evidence : undefined,
      })),
      guide: d?.guide,
      warnings: d?.warnings ?? result.warnings,
    };
    update(next);
    mark(false);
    wait('');
    report('');
    dirty(true);
  }
  async function extract(item: Upload, mode: 'local' | 'ai' | 'voice', id: number) {
    const file = { filename: item.file.name, pdfBase64: item.pdfBase64 };
    if (mode === 'voice') {
      const response = await bridge('upload', { ...file, semesterId: semester.id });
      if (version.current === id) wait(response.draftId);
    } else {
      const result = await services.importSyllabus({ ...file, mode });
      if (version.current === id) accept(result);
    }
  }
  async function scan(file: File, mode: 'local' | 'ai' | 'voice' = 'local', newFile = false) {
    if (lock.current) return;
    if (!newFile && edited && !window.confirm('Replace your edits with a new extraction?')) return;
    const id = ++version.current;
    wait('');
    report('');
    dirty(true);
    show(
      mode === 'local'
        ? 'Reading your syllabus…'
        : mode === 'ai'
          ? 'Extracting with AI…'
          : 'Preparing VoiceOS…',
    );
    try {
      const item = upload?.file === file ? upload : await read(file);
      if (id !== version.current) return;
      setUpload(item);
      await extract(item, mode, id);
    } catch (error) {
      if (id === version.current) {
        report(message(error));
        if (!draft && !queue.length && !newFile) dirty(false);
      }
    } finally {
      if (id === version.current) show('');
    }
  }
  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    let timer: number;
    async function poll() {
      try {
        const response = await bridge('status', { semesterId: semester.id, draftId: pending });
        if (cancelled) return;
        if (response.result) accept(response.result);
        else timer = window.setTimeout(poll, 2000);
      } catch (e) {
        if (!cancelled) {
          report(message(e));
          wait('');
        }
      }
    }
    timer = window.setTimeout(poll, 1600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, semester.id]);
  async function confirm() {
    if (!draft || !upload || working || lock.current) return;
    if (duplicate) return report('Choose the existing course above to avoid adding it twice.');
    if (draft.existingCourseId && !existing) return report('Choose a course in this semester.');
    if (!existing && (!normalize(draft.code) || !draft.name.trim()))
      return report('Enter a course name and code.');
    if (incomplete.length)
      return report('Check the highlighted assessments or untick them to leave them out.');
    if (selected.length && total > 100.01)
      return report('The combined weight exceeds 100%. Check the rows for overlapping categories.');
    lock.current = true;
    show('Saving course and syllabus…');
    report('');
    try {
      await save(async () => {
        const { code, name, color, icon } = existing ?? draft;
        const result = await services.importSyllabus({
          mode: 'confirm',
          filename: upload.file.name,
          pdfBase64: upload.pdfBase64,
          review: {
            requestId: upload.requestId,
            semesterId: semester.id,
            existingCourseId: existing?.id,
            course: { code, name, color, icon },
            assessments: selected.map((r) => ({
              title: r.title,
              dueDate: r.dueDate,
              weightPercent: Number(r.weightPercent),
            })),
          },
        });
        if (result.source !== 'confirmed')
          throw new Error('The server did not confirm the import. Refresh and try again.');
        finish(result);
        mark(false);
        dirty(queue.length > 0);
        update(undefined);
        setUpload(undefined);
      });
    } catch (e) {
      report(message(e));
    } finally {
      lock.current = false;
      show('');
    }
  }
  // Wait for the planner refresh to release the save lock before offering the next file.
  if (saved && !working)
    return (
      <section className="card import-success" role="status">
        <Icon name="checkin" size={30} />
        <h2>{saved.course.code} saved</h2>
        <p>
          {saved.course.name} · {saved.assessments.length}{' '}
          {saved.assessments.length === 1 ? 'deadline' : 'deadlines'} added. The original file is in Course
          documents.
        </p>
        <div className="row-actions">
          <button onClick={() => go('Courses', saved.course.id)}>
            View course <Icon name="arrow" />
          </button>
          <button className="secondary" onClick={advance}>
            {queue.length ? 'Review next (' + queue.length + ' left)' : 'Import another'}
          </button>
        </div>
      </section>
    );
  return (
    <form
      className="card edit-form syllabus"
      onSubmit={(e) => {
        e.preventDefault();
        void confirm();
      }}
    >
      <h2>{draft ? 'Review your syllabus' : 'Upload a syllabus'}</h2>
      <p>
        {draft
          ? 'Checked items become deadlines. Open syllabus notes to see undated items and other course details.'
          : 'Choose one or more PDF or Word files. Review and save each course separately.'}
      </p>
      {queue.length > 0 && (
        <div className="import-term">
          <strong>{queue.length} more in this batch</strong>
          <span style={{ overflowWrap: 'anywhere' }}>Next · {queue[0].name}</span>
          <button type="button" className="text-button" disabled={working} onClick={advance}>
            Skip current file
          </button>
        </div>
      )}
      {!upload && !status && !queue.length && (
        <label
          className={'dropzone' + (drag ? ' dragging' : '')}
          onDragOver={(e) => {
            e.preventDefault();
            highlight(true);
          }}
          onDragLeave={() => highlight(false)}
          onDrop={(e) => {
            e.preventDefault();
            highlight(false);
            choose(e.dataTransfer.files);
          }}
        >
          <Icon name="upload" size={29} />
          <strong>Drop syllabuses here or choose files</strong>
          <span>Searchable PDF or Word document · Up to 10 MB each</span>
          <input
            type="file"
            multiple
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-label="Upload syllabus PDF or DOCX"
            onChange={(e) => {
              if (e.target.files) choose(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      )}
      {upload && (
        <div className="pdf-file">
          <Icon name="file" />
          <a
            download={isWord ? upload.file.name : undefined}
            href={source}
            target="_blank"
            rel="noreferrer"
            title="Open original file"
          >
            {upload.file.name} ↗
          </a>
          <button
            className="text-button"
            type="button"
            disabled={lock.current}
            onClick={() => {
              if (
                queue.length
                  ? window.confirm('Discard this file and the remaining queue?')
                  : !edited || window.confirm('Discard your edits and choose a new file?')
              )
                clear();
            }}
          >
            {queue.length ? 'Clear batch' : 'Change file'}
          </button>
        </div>
      )}
      {status && (
        <p role="status" className="line">
          <span className="spinner" />
          {status}
        </p>
      )}
      {pending && (
        <div className="inset" role="status">
          <p>In VoiceOS Agent Mode, say “Interpret my uploaded MotionAI syllabus and send it for review.”</p>
          <details>
            <summary>Preview ID</summary>
            {pending}
          </details>
          <button type="button" className="secondary" onClick={() => wait('')}>
            Stop waiting
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="import-problem" ref={errorLine}>
          {error}
        </p>
      )}
      {upload && !isWord && !working && (
        <details className="other-readers">
          <summary>Other ways to read this PDF</summary>
          <p>
            Optional services share extracted text with the selected provider. VoiceOS needs desktop Agent
            Mode. OpenAI needs a configured server key.
          </p>
          <div className="row-actions">
            <button type="button" className="secondary" onClick={() => void scan(upload.file)}>
              Read locally again
            </button>
            <button type="button" className="secondary" onClick={() => void scan(upload.file, 'voice')}>
              Prepare for VoiceOS
            </button>
            <button type="button" className="secondary" onClick={() => void scan(upload.file, 'ai')}>
              Extract with OpenAI
            </button>
          </div>
        </details>
      )}
      {draft && !working && (
        <>
          <SyllabusGuide guide={draft.guide} />
          {draft.warnings.map((w, i) => (
            <p className="import-problem" key={i}>
              {w}
            </p>
          ))}
          <div className="import-term">
            <Icon name="calendar" />
            <strong>{semester.label}</strong>
            <small>
              {dateLabel(semester.start, { month: 'short', day: 'numeric', year: 'numeric' })} –{' '}
              {dateLabel(semester.end, { month: 'short', day: 'numeric', year: 'numeric' })}
            </small>
          </div>
          {s.courses.length > 0 && (
            <label>
              Save to
              <select
                value={draft.existingCourseId || ''}
                onChange={(e) => change({ existingCourseId: e.target.value || undefined })}
              >
                <option value="">New course</option>
                {s.courses.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!existing ? (
            <>
              <div className="form-grid">
                <label>
                  Course name
                  <input
                    required
                    maxLength={100}
                    value={draft.name}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <label>
                  Course code
                  <input
                    required
                    maxLength={30}
                    value={draft.code}
                    onChange={(e) => change({ code: e.target.value })}
                  />
                </label>
              </div>
              {duplicate && (
                <div className="import-problem">
                  {duplicate.code} already exists.{' '}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => change({ existingCourseId: duplicate.id })}
                  >
                    Use existing course
                  </button>
                </div>
              )}
              <CoursePicker value={draft.icon} onChange={(icon) => change({ icon })} />
            </>
          ) : (
            <p>
              Existing grades, course details and goals will stay the same. Only new assessments and this file
              will be added.
            </p>
          )}
          <div className="section-heading">
            <h3>
              Selected {selected.length} of {rows.length}
            </h3>
            <strong className={total > 100.01 ? 'bad' : ''}>
              {Number(total.toFixed(2))}% {existing ? 'combined' : 'total'}
            </strong>
          </div>
          {unweighted > 0 && (
            <div className="import-problem">
              <p>
                {unweighted} dated {unweighted === 1 ? 'item has' : 'items have'} no individual weight. You
                can track these deadlines without counting them toward your grade.
              </p>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  change({
                    rows: rows.map((row) =>
                      canTrack(row) ? { ...row, weightPercent: '0', include: true } : row,
                    ),
                  })
                }
              >
                Include {unweighted} at 0%
              </button>
            </div>
          )}
          {total > 100.01 && (
            <p className="import-problem">
              Review the weights. A category and its individual items may count the same work twice.
            </p>
          )}
          {incomplete.length > 0 && (
            <p className="import-problem">
              {incomplete.length} {incomplete.length === 1 ? 'item needs' : 'items need'} attention. Check the
              original text below each item.
            </p>
          )}
          {incomplete.length > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                change({
                  rows: rows.map((row) => (row.include && issue(row) ? { ...row, include: false } : row)),
                })
              }
            >
              Exclude flagged items ({incomplete.length})
            </button>
          )}
          {rows.map((row, i) => (
            <fieldset key={i} className={'review-row' + (row.include && issue(row) ? ' needs-check' : '')}>
              <legend>
                {row.include ? 'Assessment ' + (i + 1) : 'Skipped · ' + (issue(row) || 'Optional')}
              </legend>
              <div className="section-heading">
                <label>
                  <input
                    type="checkbox"
                    checked={row.include}
                    onChange={(e) => editRow(i, { include: e.target.checked })}
                  />
                  {row.include ? 'Include' : row.title || 'Excluded'}
                </label>
                {row.include && <small>{issue(row)}</small>}
              </div>
              {!row.include && (
                <p>
                  {row.dueDate
                    ? dateLabel(row.dueDate, { month: 'short', day: 'numeric', year: 'numeric' })
                    : 'Date unconfirmed'}{' '}
                  · {row.weightPercent ? row.weightPercent + '%' : 'Weight unconfirmed'}
                </p>
              )}
              {row.include && (
                <div className="assessment-fields">
                  <label>
                    Title
                    <input
                      required
                      maxLength={150}
                      value={row.title}
                      onChange={(e) => editRow(i, { title: e.target.value })}
                    />
                  </label>
                  <label>
                    Deadline
                    <input
                      type="date"
                      required
                      min={semester.start}
                      max={semester.end}
                      value={row.dueDate}
                      onChange={(e) => editRow(i, { dueDate: e.target.value })}
                    />
                  </label>
                  <label>
                    Weight (%)
                    <input
                      required
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={row.weightPercent}
                      onChange={(e) => editRow(i, { weightPercent: e.target.value })}
                    />
                  </label>
                </div>
              )}
              {!!row.evidence?.length && (
                <details open={!!issue(row)}>
                  <summary>Source text</summary>
                  {row.evidence.map((item, j) => (
                    <small className="pdf-line" key={j}>
                      {isWord ? item.locator : 'Page ' + item.page} · {item.text}
                    </small>
                  ))}
                </details>
              )}
            </fieldset>
          ))}
          <button
            type="button"
            className="secondary"
            disabled={rows.length >= 150}
            onClick={() =>
              change({ rows: [...rows, { title: '', weightPercent: '', dueDate: '', include: true }] })
            }
          >
            + Add assessment
          </button>
          <p>
            {existing ? '' : 'New courses start with an 85% target and a four-hour weekly goal. '}
            {!selected.length ? 'No deadlines will be added. ' : ''}The original file will be saved with the
            course.
          </p>
          <div className="row-actions">
            <button
              type="submit"
              disabled={
                (!existing && (!normalize(draft.code) || !draft.name.trim())) ||
                !!duplicate ||
                !!incomplete.length ||
                (selected.length > 0 && total > 100.01)
              }
            >
              Confirm &amp; save course
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                advance();
              }}
            >
              {queue.length ? 'Skip file' : 'Discard draft'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
