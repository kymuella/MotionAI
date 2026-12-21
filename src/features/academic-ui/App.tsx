import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { services, setActiveSemester } from '../../api';
import { CalendarConnections } from './CalendarConnections';
import { CalendarEventEditor } from './CalendarEventEditor';
import { Courses, Profile, Documents } from './Editors';
import { Planner } from './Planner';
import { StudySessionControls, useStudySession } from './StudySession';
import { useInterfaceSounds } from './useInterfaceSounds';
import { VoiceExperience } from './VoiceExperience';
import { Today, Progress } from './Dashboard';
import { Modal, Workflows } from './Workflows';
import { Icon, type IconName } from './Icon';
import { Privacy,askRemoval,logout } from './Account';
import { Welcome } from './Welcome';
import { SetupUpload } from './SetupUpload';
import logo from './primary-horizontal.svg';
import reverse from './reverse-horizontal.svg';
import { pages, semesterDate, type Save, type Page, type Dialog } from './workspace';

function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preferences remain available in memory. */
  }
}
type Feedback = { tone: 'busy' | 'success' | 'error'; text: string };
export default function App() {
  const client = useQueryClient();
  const [page, setPage] = useState<Page>('Today');
  const [selection, select] = useState('');
  const [epoch, reset] = useState(0);
  const [dialog, setDialog] = useState<Dialog | undefined>(() =>
    new URLSearchParams(location.search).has('calendar') ? { kind: 'connections' } : undefined
  );
  const [dirty, setDirty] = useState(false);
  const [pending, guard] = useState<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, notify] = useState<Feedback>();
  const [voice, setVoice] = useState(false);
  const [bot, setBot] = useState(() => preference('motion-companion', 'off') === 'on');
  const [theme, setTheme] = useState(() => {
    const choice = preference('motion-appearance', 'original');
    return ['original', 'dark', 'light'].includes(choice) ? choice : 'original';
  });
  const sounds = useInterfaceSounds();
  const writing = useRef(false),
    afterSave = useRef<(() => void) | null>(null);
  const term = useRef('');
  const main = useRef<HTMLElement>(null);
  const context = useQuery({
    queryKey: ['context'],
    refetchInterval: 2000,
    queryFn: async () => {
      const next = await services.getStudentContext({});
      if (term.current && term.current !== next.semester.id) {
        if (dirty) throw new Error('Semester changed elsewhere. Finish or discard your edits first.');
        setDialog(undefined);
        setPage('Today');
        select('');
        setVoice(false);
        void client.invalidateQueries({ queryKey: ['semesters'] });
      }
      term.current = next.semester.id;
      setActiveSemester(next.semester.id);
      return next;
    },
  });
  const semesters = useQuery({ queryKey: ['semesters'], queryFn: () => services.listSemesters({}) });
  const s = context.data;
  const preferences=s?.preferences;
  useLayoutEffect(()=>{
    if(preferences?.theme)setTheme(preferences.theme);
    if(preferences?.sounds!==undefined)sounds.setEnabled(preferences.sounds);
    if(preferences?.companion!==undefined){
      setBot(preferences.companion);
      remember('motion-companion',preferences.companion?'on':'off');
    }
  },[preferences]);
  const timer = useStudySession(s);
  const proposal = s?.proposals.at(-1);
  const pendingPlan =
    proposal?.status === 'pending' && proposal.changes.length > 0 && !!s && s.today <= s.semester.end;
  const reviewRequested =
    proposal?.status === 'pending' &&
    !!s &&
    proposal.sourceRevision === s.revision &&
    proposal.unscheduledMinutes > 0;
  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = theme;
    remember('motion-appearance', theme);
  }, [theme]);
  useEffect(() => {
    if (!message || message.tone !== 'success') return;
    const id = setTimeout(() => notify(undefined), 2700);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);
  useEffect(() => {
    if (!s) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || (!e.metaKey && !e.ctrlKey) || e.altKey) return;
      e.preventDefault();
      if (!document.querySelector('dialog[open]') && !voice) open({ kind: 'quick' });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
  const save: Save = async (work, success = 'Saved.') => {
    if (writing.current) throw new Error('Another update is still saving.');
    writing.current = true;
    setBusy(true);
    notify({ tone: 'busy', text: 'Saving…' });
    try {
      await work();
      await client.invalidateQueries({ queryKey: ['context'], exact: true });
      void client.invalidateQueries({ queryKey: ['semesters'], exact: true });
      notify({ tone: 'success', text: success });
      window.dispatchEvent(new Event('motion:saved'));
      const next = afterSave.current;
      afterSave.current = null;
      if (next) {
        setDirty(false);
        queueMicrotask(next);
      }
    } catch (e) {
      afterSave.current = null;
      const text = e instanceof Error ? e.message.replace(/^[A-Z_]+: /, '') : 'Could not save your changes.';
      notify({ tone: 'error', text });
      throw e;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  function run(work: () => Promise<unknown>) {
    void save(work).catch(() => {});
  }
  function navigate(next: () => void) {
    if (writing.current) return;
    if (dirty) {
      guard(() => next);
      return;
    }
    next();
  }
  function close() {
    setDialog(undefined);
    notify((m) => (m?.tone === 'error' ? undefined : m));
  }
  function go(next: Page, item = '') {
    navigate(() => {
      close();
      select(item);
      setPage(next);
      setVoice(false);
      reset((n) => n + 1);
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    });
  }
  function open(next: Dialog) {
    navigate(() => {
      notify(undefined);
      setDialog(next);
    });
  }
  function ask() {
    navigate(() => {
      close();
      setVoice(true);
    });
  }
  function switchTerm(id: string, create?: { label: string; start: string; end: string }) {
    navigate(
      () =>
        void save(
          async () => {
            if (create && (!create.label || create.start > create.end))
              throw new Error('Enter a name and choose an end date on or after the first day.');
            await client.cancelQueries({ queryKey: ['context'] });
            const target = create ? (await services.createSemester(create)).id : id;
            const value = await services.selectSemester({ id: target });
            term.current = value.semester.id;
            setActiveSemester(value.semester.id);
            client.setQueryData(['context'], value);
            setPage('Today');
            select('');
            setVoice(false);
            setDialog(undefined);
            window.scrollTo(0, 0);
          },
          create ? 'Semester created.' : 'Semester opened.'
        ).catch(() => {})
    );
  }
  const actions = s && { s, go, open, busy };
  const editor = s && { s, save, dirty: setDirty };
  const activePage = page === 'Import' || page === 'Documents' ? 'Courses' : page;
  const error = message?.tone === 'error' ? message.text : undefined;
  const sessionControls = <StudySessionControls session={timer} busy={busy} />;
  return (
    <div className="workspace">
       {s&&<Privacy s={s} locked={busy||dirty||!!dialog}/>}
      <Welcome name={s?.profile.name} ready={!!s} skip={context.isError || page!=='Today' || !!dialog || voice}/>
      <a href="#main" className="skip">
        Skip to planner
      </a>
      <header className="mast">
        <div className="mast-inner">
          <div className="identity">
            <button className="plain brand" onClick={() => go('Today')} aria-label="Motion home">
              <img src={theme==='dark'?reverse:logo} alt="Motion" width="132" height="36" />
            </button>
            {s && (
              <div className="term-select">
                <select
                  aria-label="Semester"
                  disabled={busy}
                  value={s.semester.id}
                  onChange={(e) =>
                    e.target.value === '__new' ? open({ kind: 'semester' }) : switchTerm(e.target.value)
                  }
                >
                  {(semesters.data?.some((t) => t.id === s.semester.id) ? semesters.data : [s.semester]).map(
                    (t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    )
                  )}
                  <option value="__new">+ New semester…</option>
                </select>
                <Icon name="down" size={15} />
              </div>
            )}
          </div>
          <nav aria-label="Main navigation">
            {pages.map((p) => (
              <button
                key={p}
                className="plain"
                aria-current={activePage === p ? 'page' : undefined}
                onClick={() => go(p)}
              >
                <Icon name={p.toLowerCase() as IconName} />
                {p}
              </button>
            ))}
          </nav>
          <div className="mast-tools">
            <button
              className="secondary quick-trigger"
              aria-label="Quick actions"
              aria-keyshortcuts="Control+k Meta+k"
              title="Quick actions"
              disabled={!s || busy}
              onClick={() => open({ kind: 'quick' })}
            >
              <Icon name="search" size={16} />
              <span>Quick actions</span>
              <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>
            <button className="ask" aria-label="Ask Motion" disabled={!s || busy} onClick={ask}>
              <Icon name="spark" />
              <span>Ask Motion</span>
            </button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} ref={main} className={page === 'Calendar' ? 'calendar-page' : ''}>
        {context.isError && (
          <div className="notice error" role="alert">
            {context.error.message}
            <button className="text-button" onClick={() => void context.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!s && !context.isError && (
          <div className="loading" role="status">
            <span className="spinner" />
            Loading your planner…
          </div>
        )}
        {s && actions && editor && (
          <>
            {(pendingPlan || reviewRequested) && (
              <div className="notice">
                <Icon name="spark" />
                <strong>
                  {proposal?.sourceRevision === s.revision
                    ? 'Study plan ready for review'
                    : 'Your study plan preview is out of date'}
                </strong>
                <button className="text-button push" onClick={() => open({ kind: 'review' })}>
                  Review changes <Icon name="arrow" />
                </button>
              </div>
            )}
            <div className="page" key={s.semester.id + page + epoch}>
              {page === 'Today' && <Today {...actions} sessionControls={sessionControls} />}
              {page === 'Calendar' && (
                <Planner
                  {...actions}
                  save={save}
                  initial={selection || semesterDate(s)}
                  sessionControls={s.today <= s.semester.end ? sessionControls : null}
                />
              )}
              {page === 'Progress' && <Progress {...actions} />}
              {page === 'Courses' && <Courses {...editor} {...actions} initial={selection} />}
              {(page === 'Import' || page === 'Documents') && (
                <div className="narrow">
                  <div className="page-heading">
                    <h1>{page === 'Import' ? 'Import syllabus' : 'Course documents'}</h1>
                    <button className="secondary" onClick={() => go('Courses')}>
                      <Icon name="left" />
                      Courses
                    </button>
                  </div>
                  {page === 'Import' ? (
                    <>
                      <SetupUpload {...editor} go={go} />
                      <div className="row-actions">
                        <button className="secondary" onClick={() => go('Courses', 'new')}>
                          Add course manually
                        </button>
                        {s.courses.length > 0 && s.today <= s.semester.end && (
                          <button onClick={() => open({ kind: 'plan' })}>Preview study plan</button>
                        )}
                      </div>
                    </>
                  ) : (
                    <Documents {...editor} go={go} />
                  )}
                </div>
              )}
              {page === 'Settings' && (
                <>
                  <div className="page-heading">
                    <div>
                      <h1>Settings</h1>
                      <p>Study preferences and workspace</p>
                    </div>
                    <button className="secondary" onClick={() => open({ kind: 'semester' })}>
                      <Icon name="plus" />
                      New semester
                    </button>
                  </div>
                  <div className="dashboard">
                    <Profile {...editor} editing={dirty} />
                    <div className="stack">
                      <section className="card">
                        <h2>Workspace</h2>
                        <label>
                          Appearance
                          <select value={theme} onChange={(e) => {
                            const theme=e.target.value as 'original'|'dark'|'light';
                            run(()=>services.updateWorkspace({theme}));
                          }}>
                            <option value="original">Motion lavender</option>
                            <option value="light">Neutral light</option>
                            <option value="dark">Dark</option>
                          </select>
                        </label>
                        <label className="toggle">
                          <input
                            data-sound="off"
                            type="checkbox"
                            checked={sounds.enabled}
                            onChange={()=>run(()=>services.updateWorkspace({sounds:!sounds.enabled}))}
                          />
                          Interface sounds
                        </label>
                        <label className="toggle">
                          <input
                            type="checkbox"
                            checked={bot}
                            onChange={(e) => {
                              const companion=e.target.checked;
                              run(()=>services.updateWorkspace({companion}));
                            }}
                          />
                          Show Mr. Motion on screen
                        </label>
                      </section>
                      <section className="card">
                        <h2>Calendar</h2>
                        <p>
                          {s.profile.timezone} · {s.semester.label}
                        </p>
                        <button className="secondary" onClick={() => open({ kind: 'connections' })}>
                          <Icon name="link" />
                          Connect or export
                        </button>
                      </section>
                      <section className="card privacy-actions">
                        <h2>Account &amp; privacy</h2>
                        <button className="secondary" disabled={busy} onClick={()=>{if(!dirty||confirm('Discard unsaved edits and sign out?'))void logout().catch(()=>notify({tone:'error',text:'Sign out failed. Try again.'}))}}>Sign out</button>
                        <button className="text-button red" disabled={busy||dirty} onClick={()=>askRemoval('semester',s)}>Delete semester · {s.semester.label}</button>
                        <button className="text-button red" disabled={busy||dirty} onClick={()=>askRemoval('all',s)}>Delete all personal data</button>
                      </section>
                      {s.today <= s.semester.end && (
                        <section className="card">
                          <h2>Study plan</h2>
                          <p>See how your availability affects the weeks ahead.</p>
                          <button onClick={() => open({ kind: 'plan' })}>Preview study plan</button>
                        </section>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </main>
      {s && actions && (
        <>
          <CalendarConnections s={s} open={dialog?.kind === 'connections'} onClose={close} />
          {dialog?.kind === 'event' ? (
            <CalendarEventEditor s={s} initial={dialog.draft} save={save} onClose={close} />
          ) : (
            dialog && (
              <Workflows
                {...actions}
                dialog={dialog}
                save={save}
                close={close}
                create={(data) => switchTerm('', data)}
                ask={ask}
                finish={timer.complete}
                fail={error}
              />
            )
          )}
          <VoiceExperience
            key={s.semester.id}
            context={s}
            active={voice}
            services={services}
            busy={busy}
            run={run}
            showCompanion={bot}
            sessionRequest={timer.request}
            sessionEnding={timer.ending}
            onSessionComplete={timer.complete}
            onOpen={() => setVoice(true)}
            onClose={() => setVoice(false)}
          />
        </>
      )}
      {message && (!dialog || !error) && (
        <div className={'feedback ' + message.tone} role={error ? 'alert' : 'status'}>
          {busy && <span className="spinner" />}
          {message.text}
          {!busy && (
            <button className="plain icon-only" onClick={() => notify(undefined)} aria-label="Dismiss">
              <Icon name="close" />
            </button>
          )}
        </div>
      )}
      {pending && (
        <Modal title="Unsaved changes" close={() => guard(null)}>
          <p>Keep editing or discard the current draft before continuing.</p>
          <div className="row-actions">
            {page !== 'Import' && (
              <button
                onClick={() => {
                  const form = main.current?.querySelector<HTMLFormElement>('form.edit-form');
                  guard(null);
                  if (form?.reportValidity()) {
                    afterSave.current = pending;
                    form.requestSubmit();
                  }
                }}
              >
                Save &amp; continue
              </button>
            )}
            <button
              className="secondary"
              onClick={() => {
                setDirty(false);
                guard(null);
                reset((n) => n + 1);
                pending();
              }}
            >
              Discard changes
            </button>
            <button className="text-button" onClick={() => guard(null)}>
              Keep editing
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
