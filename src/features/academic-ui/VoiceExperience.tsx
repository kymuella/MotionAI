import { Icon } from './Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getVoiceActivity,
  sendVoiceCommand,
  type VoiceAssistantCard,
  type VoiceCommandResult,
} from '../../api';
import { CompanionDock, type CompanionState } from './Companion';
import type { SessionRequest } from './StudySession';
import type { ApplicationServices } from '../../../shared/services';
import type { StudentContext } from '../../../shared/types';
import { isVoiceOSShortcut, createDictationAutoSend } from './voiceShortcut';
import { createReplyNarrator } from './replyNarration';
import { requestsFullReply, spokenSummary, wantsDetailedNarration } from './spokenSummary';
import { cleanVoiceTranscript } from '../../../shared/voiceTranscript';
import { longDate, readableDates } from '../../../shared/displayTime';
import { chatDayLabel, chatTime } from './chatTime';
import {
  readConversation,
  writeConversation,
  CHAT_HISTORY_LIMIT,
  type ChatTurn,
  type ConversationMemory,
} from './conversationMemory';

export interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function cleanVoiceHistory(turns: ChatTurn[]) {
  const history: ChatTurn[] = [];
  let discarded = false;
  for (const turn of turns) {
    if (turn.role === 'user') {
      const text = cleanVoiceTranscript(turn.text);
      discarded = !text;
      if (text) history.push({ ...turn, text });
    } else if (!discarded) history.push(turn);
  }
  return { history, discarded };
}

// Each recording owns its listeners and builds text only from that recording's results.
export function bindRecognition(
  rec: Recognition,
  callbacks: { text: (text: string) => void; end: () => void; error: (error: string) => void }
) {
  let active = true;
  rec.onresult = (e) => {
    if (!active) return;
    const final: string[] = [];
    const interim: string[] = [];
    Array.from(e.results).forEach((result) =>
      (result.isFinal ? final : interim).push(result[0].transcript.trim())
    );
    callbacks.text([...final, ...interim].filter(Boolean).join(' '));
  };
  rec.onend = () => {
    if (active) callbacks.end();
  };
  rec.onerror = (e) => {
    if (active) callbacks.error(e.error);
  };
  return () => {
    active = false;
    rec.onresult = null;
    rec.onend = null;
    rec.onerror = null;
    rec.abort();
  };
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}

interface ProactiveReminder {
  key: string;
  assessmentId: string;
  course: string;
  color: string;
  title: string;
  dueDate: string;
  daysUntil: number;
  weightPercent: number;
  currentGrade: number;
  targetGrade: number;
}

function pickProactiveReminder(ctx: StudentContext): ProactiveReminder | null {
  const candidates = ctx.assessments
    .filter((a) => a.gradePercent === null && a.dueDate >= ctx.today)
    .map((a) => {
      const daysUntil = diffDays(ctx.today, a.dueDate);
      const windowTag = daysUntil === 0 ? '0d' : daysUntil <= 1 ? '1d' : daysUntil <= 3 ? '3d' : null;
      if (!windowTag) return null;
      const course = ctx.courses.find((c) => c.id === a.courseId);
      if (!course) return null;
      const key = `motion-rem:${ctx.profile.id}:${ctx.semester.id}:${a.id}:${windowTag}`;
      try {
        if (localStorage.getItem(key)) return null;
      } catch {}
      const urgencyScore =
        (daysUntil <= 0 ? 100 : (4 - daysUntil) * 25) +
        a.weightPercent +
        Math.max(0, course.targetGrade - course.currentGrade) +
        (5 - course.confidence) * 8;
      return {
        key,
        urgencyScore,
        assessmentId: a.id,
        course: course.name,
        color: course.color,
        title: a.title,
        dueDate: a.dueDate,
        daysUntil,
        weightPercent: a.weightPercent,
        currentGrade: course.currentGrade,
        targetGrade: course.targetGrade,
      };
    })
    .filter((x): x is ProactiveReminder & { urgencyScore: number } => !!x)
    .sort((a, b) => b.urgencyScore - a.urgencyScore);

  return candidates[0] ?? null;
}

function StructuredCard({ card }: { card: VoiceAssistantCard }) {
  if (card.kind === 'agenda')
    return (
      <section className="ai-agenda-card">
        <header className="ai-card-header">
          <strong>{card.title}</strong>
          <span className="ai-card-sub">{readableDates(card.dateLabel)}</span>
        </header>
        <div className="ai-agenda-list">
          {card.events.map((item) => (
            <article className="ai-agenda-event" style={{ borderLeftColor: item.color }} key={item.id}>
              <div className="ai-agenda-time">
                {item.time}
                <span>{item.status}</span>
              </div>
              <div>
                <strong>{item.course}</strong>
                <p>{item.title}</p>
                <small>{readableDates(item.detail)}</small>
              </div>
            </article>
          ))}
        </div>
        {!card.events.length && <p className="quiet">No timed events in this range.</p>}
        {card.flexible.length > 0 && (
          <section className="ai-flexible-tasks">
            <h4>Flexible study · choose your time</h4>
            {card.flexible.map((item) => (
              <article key={item.id}>
                <i className="course-dot" style={{ background: item.color }} />
                <div>
                  <strong>
                    {item.course} · {item.title}
                  </strong>
                  <small>{item.detail}</small>
                </div>
              </article>
            ))}
          </section>
        )}
        {card.moreCount > 0 && <small className="ai-more">{card.moreCount} more items on your calendar</small>}
      </section>
    );
  if (card.kind === 'briefing') {
    return (
      <div className="ai-briefing-card">
        <div className="ai-card-header">
          <strong>{card.greeting} ☀️</strong>
          <span className="ai-card-sub">Here&apos;s what your day looks like.</span>
        </div>
        <div className="ai-briefing-stats">
          <span>{formatDuration(card.plannedMinutes)} planned</span>
          <span>
            {card.sessionCount} {card.sessionCount === 1 ? 'session' : 'sessions'}
          </span>
        </div>
        {card.focus.length > 0 && (
          <div className="ai-card-section">
            <span className="ai-section-label">Your focus today</span>
            <ul>
              {card.focus.map((item, idx) => (
                <li className="ai-focus-row" style={{ borderLeftColor: item.color }} key={idx}>
                  <i className="course-dot" style={{ background: item.color }} />
                  <span>
                    <strong>{item.course}</strong>
                    <small>{item.title}</small>
                    <small>
                      {item.time} · {item.durationMinutes} min
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {card.watchOut && (
          <div className="ai-callout" style={{ borderLeftColor: card.watchOut.color }}>
            <strong>Keep an eye on {card.watchOut.course}</strong>
            <small>{readableDates(card.watchOut.detail)}</small>
          </div>
        )}
        {card.deadlines.length > 0 && (
          <section className="ai-upcoming-deadlines">
            <h4>Coming up</h4>
            {card.deadlines.map((d, i) => (
              <div key={i}>
                <strong>
                  {d.course} · {d.title}
                </strong>
                <small>
                  {longDate(d.dueDate)} · {d.weightPercent}% of grade
                </small>
              </div>
            ))}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="ai-proposal-card">
      <div className="ai-card-header">
        <strong>{card.headline}</strong>
        <span className={`ai-pill ${card.severity}`}>
          {card.status === 'applied' ? 'Applied' : card.severity}
        </span>
      </div>
      {card.changes.length > 0 && (
        <ul>
          {card.changes.map((c, idx) => (
            <li key={idx}>
              <strong>{c.course}</strong> · {c.session}
              <small>
                {readableDates(c.from)} → {readableDates(c.to)}
              </small>
            </li>
          ))}
        </ul>
      )}
      {card.unscheduledMinutes > 0 && (
        <small className="ai-warn">{card.unscheduledMinutes} min could not fit in current availability.</small>
      )}
    </div>
  );
}

export function VoiceExperience({
  context,
  services: _services,
  run,
  busy,
  onClose,
  onOpen,
  showCompanion = false,
  active = true,
  sessionRequest,
  onSessionComplete,
  sessionEnding = false,
}: {
  context: StudentContext;
  services: ApplicationServices;
  run: (work: () => Promise<unknown>) => void;
  busy: boolean;
  onClose: () => void;
  onOpen?: () => void;
  showCompanion?: boolean;
  active?: boolean;
  sessionRequest?: SessionRequest | null;
  onSessionComplete?: () => void;
  sessionEnding?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('Ready');
  const [level, setLevel] = useState(0);
  const [inputMode, setInputMode] = useState<'voiceos' | 'browser'>('voiceos');
  const [shortcutHeld, setShortcutHeld] = useState(false);

  const transcript = useRef<HTMLTextAreaElement>(null);
  const shortcutLatch = useRef(false);
  const autoSendCancelled = useRef(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const memoryKey = `motion-conversation:${context.profile.id}:${context.semester.id}`;
  const [memory] = useState<ConversationMemory>(() => {
    try {
      const saved = readConversation(memoryKey, localStorage, sessionStorage);
      if (saved?.id && Array.isArray(saved.history)) {
        const cleaned = cleanVoiceHistory(saved.history);
        return { ...saved, history: cleaned.history, response: cleaned.discarded ? null : saved.response };
      }
    } catch {}
    return { id: crypto.randomUUID(), history: [] };
  });
  const [response, setResponse] = useState<VoiceCommandResult | null>(memory.response || null);
  const [history, setHistory] = useState<ChatTurn[]>(memory.history);
  const [visibleHistory, setVisibleHistory] = useState(40);
  const [historySaveError, setHistorySaveError] = useState(false);
  const [error, setError] = useState('');
  const [celebrating, setCelebrating] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [spokenReplies, setSpokenReplies] = useState(() => {
    try {
      return localStorage.getItem('motion-spoken-replies') === 'on';
    } catch {
      return false;
    }
  });
  const [speechError, setSpeechError] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState(() => {
    try {
      return localStorage.getItem('motion-reply-voice') || 'female';
    } catch {
      return '';
    }
  });
  const [speechRate, setSpeechRate] = useState(() => {
    try {
      const n = Number(localStorage.getItem('motion-reply-speed'));
      return n >= 0.8 && n <= 1.2 ? n : 0.96;
    } catch {
      return 0.96;
    }
  });
  useEffect(()=>{
    const p=context.preferences;
    if(p?.replySpeed)setSpeechRate(p.replySpeed);
    if(p?.replyVoice)setVoiceURI(p.replyVoice);
    if(p?.spokenReplies!==undefined)setSpokenReplies(p.spokenReplies);
  },[context.preferences]);
  const selectedVoice =
    voices.find((v) => v.name === voiceURI) ||
    voices.find((v) => v.name === (voiceURI === 'male' ? 'Google UK English Male' : 'Google US English')) ||
    voices[0];
  const narrator = useMemo(
    () =>
      typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
        ? createReplyNarrator(
            window.speechSynthesis,
            (text) => new SpeechSynthesisUtterance(text),
            setSpeaking,
            () => setSpeechError('Audio unavailable. Tap Read summary or Read details to retry.')
          )
        : null,
    []
  );
  useEffect(() => () => narrator?.stop(), [narrator]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => /^en\b/i.test(v.lang)));
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('motion-reply-voice', voiceURI);
      localStorage.setItem('motion-reply-speed', String(speechRate));
    } catch {}
  }, [voiceURI, speechRate]);
  useEffect(() => {
    try {
      localStorage.setItem('motion-spoken-replies', spokenReplies ? 'on' : 'off');
    } catch {}
    if (!spokenReplies) narrator?.stop();
  }, [spokenReplies, narrator]);
  const [dismissedKey, setDismissedKey] = useState('');

  const seenRequest = useRef(0);
  const ending = useRef(false);
  const panel = useRef<HTMLDialogElement>(null);
  const previousSchedule = useRef(JSON.stringify(context.sessions));
  const conversationBottom = useRef<HTMLDivElement>(null);
  const conversationId = useRef(memory.id);
  const recognition = useRef<Recognition | null>(null);
  const detach = useRef<(() => void) | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const alive = useRef(true);
  const epoch = useRef(0);
  const startingRef = useRef(false);
  const processingRef = useRef(false);
  const busyLatest = useRef(busy);
  busyLatest.current = busy;
  const submitLatest = useRef<(command: string) => void>(() => {});
  submitLatest.current = (command) => {
    void submit(command);
  };
  const dictationAutoSend = useMemo(
    () =>
      createDictationAutoSend((command) => {
        if (!alive.current || processingRef.current || busyLatest.current) return false;
        submitLatest.current(command);
        return true;
      }),
    []
  );
  useEffect(() => () => dictationAutoSend.cancel(), [dictationAutoSend]);

  const reminder = useMemo(() => {
    const picked = pickProactiveReminder(context);
    return picked && picked.key !== dismissedKey ? picked : null;
  }, [context, dismissedKey]);

  function dismissReminder(key: string) {
    try {
      localStorage.setItem(key, 'dismissed');
    } catch {}
    setDismissedKey(key);
  }

  function release() {
    cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audio.current?.close().catch(() => {});
    audio.current = null;
  }
  function endRecording(message = 'Stopped') {
    epoch.current++;
    detach.current?.();
    detach.current = null;
    recognition.current = null;
    startingRef.current = false;
    release();
    if (alive.current) {
      setLevel(0);
      setListening(false);
      setStarting(false);
      setStatus(message);
    }
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      endRecording();
    };
  }, []);
  useEffect(() => {
    if (!active) endRecording();
  }, [active]);

  function prepareVoiceOS(clear = false) {
    if (processingRef.current || busy) return;
    narrator?.stop();
    dictationAutoSend.cancel();
    autoSendCancelled.current = false;
    endRecording();
    setAgentMode(false);
    setInputMode('voiceos');
    setEditorOpen(true);
    if (clear) {
      setText('');
    }
    if (!active) onOpen?.();
    setStatus('Ready for VoiceOS');
    requestAnimationFrame(() => transcript.current?.focus({ preventScroll: true }));
  }
  useEffect(() => {
    if (active) {
      autoSendCancelled.current = false;
      setInputMode('voiceos');
      setEditorOpen(true);
      requestAnimationFrame(() => transcript.current?.focus({ preventScroll: true }));
    }
  }, [active]);
  useEffect(() => {
    if (!editorOpen) return;
    const focusFrame = requestAnimationFrame(() => transcript.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(focusFrame);
  }, [editorOpen]);
  useEffect(() => {
    function releaseShortcut() {
      if (shortcutLatch.current) dictationAutoSend.release();
      shortcutLatch.current = false;
      setShortcutHeld(false);
    }
    function down(event: KeyboardEvent) {
      if (document.querySelector('dialog[open]:not(.assistant-panel)')) return;

      if (
        (event.key === 'Control' || event.key === 'Alt') &&
        event.ctrlKey &&
        event.altKey &&
        !event.shiftKey &&
        !event.repeat
      ) {
        narrator?.stop();
        endRecording();
        setAgentMode(true);
        setEditorOpen(true);
        if (!active) onOpen?.();
      }
      if (event.key === 'Escape') {
        narrator?.stop();
        autoSendCancelled.current = true;
        dictationAutoSend.cancel();
        shortcutLatch.current = false;
        setShortcutHeld(false);
        return;
      }
      if (!isVoiceOSShortcut(event) || shortcutLatch.current || processingRef.current || busy) return;
      // Dictation into course/settings fields must keep its original target.
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input,textarea,[contenteditable="true"]') &&
        target !== transcript.current
      )
        return;
      shortcutLatch.current = true;
      prepareVoiceOS(true);
      dictationAutoSend.arm();
      setShortcutHeld(true);
      // Let VoiceOS receive its OS shortcut. This does not launch or record audio in the browser.
    }
    function up(event: KeyboardEvent) {
      if (event.key === 'Control' || event.key === 'Shift') releaseShortcut();
    }
    function blur() {
      releaseShortcut();
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [active, busy]);

  async function start() {
    if (startingRef.current || recognition.current || processingRef.current) return;
    narrator?.stop();
    endRecording();
    dictationAutoSend.cancel();
    setAgentMode(false);
    setInputMode('browser');
    setShortcutHeld(false);

    setEditorOpen(true);
    const Constructor =
      (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) {
      setStatus('Speech unavailable - type above');
      return;
    }
    const attempt = ++epoch.current;
    startingRef.current = true;
    setStarting(true);
    setError('');
    setStatus('Connecting microphone...');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || attempt !== epoch.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const ac = new AudioContext();
      audio.current = ac;
      await ac.resume();
      if (!alive.current || attempt !== epoch.current) {
        media.getTracks().forEach((t) => t.stop());
        void ac.close().catch(() => {});
        return;
      }
      const analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      ac.createMediaStreamSource(media).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (attempt !== epoch.current) return;
        analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((n, v) => n + ((v - 128) / 128) ** 2, 0) / samples.length);
        setLevel(Math.min(1, rms * 8));
        frame.current = requestAnimationFrame(tick);
      };
      tick();
      const rec = new Constructor();
      recognition.current = rec;
      rec.lang = 'en-CA';
      rec.continuous = true;
      rec.interimResults = true;
      detach.current = bindRecognition(rec, {
        text: (words) => {
          if (alive.current && attempt === epoch.current)
            setText([text.trim(), cleanVoiceTranscript(words)].filter(Boolean).join(' '));
        },
        error: (reason) => endRecording(`Microphone: ${reason}`),
        end: () => endRecording('Stopped'),
      });
      rec.start();
      startingRef.current = false;
      setStarting(false);
      setListening(true);
      setStatus('Listening');
    } catch (e) {
      if (alive.current && attempt === epoch.current)
        endRecording(e instanceof Error ? e.message : 'Microphone unavailable');
    }
  }

  async function submit(command = text.trim()) {
    const commandAt = Date.now();
    command = cleanVoiceTranscript(command);
    if (!command || busy || processingRef.current) return;
    narrator?.stop();
    dictationAutoSend.cancel();
    if (response && requestsFullReply(command)) {
      setHistory((prev) => [
        ...prev.slice(-(CHAT_HISTORY_LIMIT - 2)),
        { role: 'user', text: command, at: commandAt },
        { role: 'assistant', text: response.reply, at: Date.now() },
      ]);
      setText('');
      setError('');
      if (selectedVoice)
        narrator?.speak(readableDates(response.reply, context.profile.timezone), selectedVoice, speechRate);
      return;
    }
    processingRef.current = true;
    setProcessing(true);
    setError('');
    setEditorOpen(true);
    try {
      const result = await sendVoiceCommand({ text: command, sessionId: conversationId.current });
      if (!alive.current) return;
      setHistory((prev) => [
        ...prev.slice(-(CHAT_HISTORY_LIMIT - 2)),
        { role: 'user', text: command, at: commandAt },
        {
          role: 'assistant',
          text: result.reply,
          at: Date.now(),
          ...(result.card ? { card: result.card } : {}),
        },
      ]);
      setResponse(result);
      received(result, wantsDetailedNarration(command));
      setText((previous) => (cleanVoiceTranscript(previous) === command ? '' : previous));
      if (result.mutated) run(() => Promise.resolve());
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof Error ? e.message : 'Command failed. Please try again.');
    } finally {
      processingRef.current = false;
      if (alive.current) setProcessing(false);
    }
  }

  async function confirmAction(tool: string, args: Record<string, unknown>) {
    if (processingRef.current) return;
    narrator?.stop();
    processingRef.current = true;
    setProcessing(true);
    setRescheduling(true);
    setError('');
    setEditorOpen(true);
    try {
      let result: VoiceCommandResult | null = null;
      await new Promise<void>((resolve, reject) => {
        run(async () => {
          try {
            result = await sendVoiceCommand({ confirm: { tool, args }, sessionId: conversationId.current });
            resolve();
          } catch (err) {
            reject(err);
            throw err;
          }
        });
      });
      if (!alive.current || !result) return;
      const finalResult = result as VoiceCommandResult;
      setHistory((prev) => {
        const cleaned =
          tool === 'approve_schedule_change'
            ? prev.filter((t) => !(t.card?.kind === 'proposal' && t.card.status === 'pending'))
            : prev;
        return [
          ...cleaned.slice(-(CHAT_HISTORY_LIMIT - 1)),
          {
            role: 'assistant',
            text: finalResult.reply,
            at: Date.now(),
            ...(finalResult.card ? { card: finalResult.card } : {}),
          },
        ];
      });
      setResponse(finalResult);
      received(finalResult);
      setText('');
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof Error ? e.message : 'Could not execute action.');
    } finally {
      processingRef.current = false;
      if (alive.current) {
        setProcessing(false);
        setRescheduling(false);
      }
    }
  }

  useEffect(() => {
    try {
      setHistorySaveError(
        !writeConversation(memoryKey, { id: conversationId.current, history, response }, localStorage)
      );
    } catch {
      setHistorySaveError(true);
    }
  }, [history, response, memoryKey]);

  useEffect(() => {
    let cursor: string | undefined,
      disposed = false,
      fetching = false;
    const controller = new AbortController();
    async function poll() {
      if (disposed || fetching) return;
      fetching = true;
      try {
        const activity = await getVoiceActivity(context.semester.id, cursor, controller.signal);
        if (disposed) return;
        cursor = activity.cursor || 'empty';
        if (!activity.events.length) return;
        setHistory((previous) =>
          [
            ...previous,
            ...activity.events.map(({ response: r, at }) => ({
              role: 'assistant' as const,
              text: r.reply,
              at: at ?? Date.now(),
              source: 'voiceos' as const,
              ...(r.card ? { card: r.card } : {}),
            })),
          ].slice(-CHAT_HISTORY_LIMIT)
        );
        const latest = activity.events.at(-1)!.response;
        if (!processingRef.current)
          setResponse((previous) => (previous?.status === 'needs_confirmation' ? previous : latest));
        if (!document.querySelector('dialog[open]')) setEditorOpen(true);
        // VoiceOS is already narrating. Never replay these results with browser speech.
      } catch {
        /* Native VoiceOS and academic polling continue independently. */
      } finally {
        fetching = false;
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 2000);
    return () => {
      disposed = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [context.semester.id]);

  function received(result: VoiceCommandResult, details = false) {
    setSpeechError('');
    if (spokenReplies && !agentMode && selectedVoice)
      narrator?.speak(
        readableDates(details ? result.reply : spokenSummary(result), context.profile.timezone),
        selectedVoice,
        speechRate
      );
    if (result.mutated) setCelebrating(true);
    if ((ending.current || sessionEnding) && result.mutated && result.tool === 'submit_check_in') {
      ending.current = false;
      onSessionComplete?.();
    }
  }

  useEffect(() => {
    if (!celebrating) return;
    const timer = setTimeout(() => setCelebrating(false), 3600);
    return () => clearTimeout(timer);
  }, [celebrating, context.sessions]);

  useEffect(() => {
    const signature = JSON.stringify(context.sessions);
    if (previousSchedule.current !== signature) {
      previousSchedule.current = signature;
      setCelebrating(true);
    }
  }, [context.sessions]);

  useEffect(() => {
    const pane = conversationBottom.current?.parentElement,
      latest = conversationBottom.current?.previousElementSibling;
    if (pane)
      pane.scrollTo({
        top: latest
          ? pane.scrollTop + latest.getBoundingClientRect().top - pane.getBoundingClientRect().top
          : pane.scrollHeight,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
  }, [history, processing, editorOpen]);

  useEffect(() => {
    if (processing || busy || !sessionRequest || seenRequest.current === sessionRequest.id) return;
    seenRequest.current = sessionRequest.id;
    setAgentMode(false);
    setEditorOpen(true);
    if (sessionRequest.kind === 'reopen') {
      ending.current = true;
      return;
    }
    if (sessionRequest.kind === 'evening') {
      ending.current = true;
      setEditorOpen(true);
      void submit("Let's do my evening check-in.");
    } else {
      void submit('Morning briefing');
    }
  }, [sessionRequest, processing, busy]);

  // Open on intent only. Restoring a semester must never speak or take focus.
  useEffect(() => {
    const dialog = panel.current!;
    if (!editorOpen) return;
    dialog.showModal();
    return () => dialog.close();
  }, [editorOpen]);
  function dismiss() {
    narrator?.stop();
    autoSendCancelled.current = true;
    dictationAutoSend.cancel();
    endRecording();
    setAgentMode(false);
    setEditorOpen(false);
    onClose();
  }

  const pending = processing || busy;
  const needsConfirm = response?.status === 'needs_confirmation' && response.pendingAction;
  const needsApproval = response?.status === 'done' && response.schedule?.needsApproval;
  const companionState: CompanionState =
    listening || shortcutHeld
      ? 'listening'
      : speaking
        ? 'speaking'
        : rescheduling
          ? 'rescheduling'
          : processing
            ? 'thinking'
            : error
              ? 'error'
              : celebrating
                ? 'celebrating'
                : 'idle';

  return (
    <>
      <dialog
        ref={panel}
        className="assistant-panel"
        aria-label="Ask Motion"
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}
      >
        <div className="section-heading">
          <h2>
            <Icon name="spark" size={21} /> Ask Motion
          </h2>
          <button className="plain icon-only" aria-label="Close assistant" onClick={dismiss}>
            <Icon name="close" size={21} />
          </button>
        </div>
        <div className="segments">
          <button className="plain" aria-pressed={!agentMode} onClick={() => prepareVoiceOS()}>
            Chat &amp; dictation
          </button>
          <button
            className="plain"
            aria-pressed={agentMode}
            onClick={() => {
              endRecording();
              dictationAutoSend.cancel();
              narrator?.stop();
              setAgentMode(true);
            }}
          >
            VoiceOS Agent
          </button>
        </div>
        {agentMode && (
          <div className="summary-line">
            <strong>Use desktop Agent Mode</strong>
            <p>
              Hold Ctrl + Alt in VoiceOS to ask about your courses or edit your calendar. VoiceOS handles
              confirmations and spoken replies.
            </p>
            <small>
              {context.semester.label} · {context.courses.length} courses
            </small>
          </div>
        )}
        <section className="top-assistant-response" aria-label="Assistant response" aria-busy={processing}>
          <div className="voice-response-content" aria-live="polite">
            {reminder && reminder.daysUntil >= 0 && (
              <section className="ai-reminder-card">
                <strong>
                  {reminder.course} · {reminder.title}
                </strong>
                <p>
                  Due {longDate(reminder.dueDate)} · {reminder.weightPercent}% of your grade
                </p>
                <div className="row-actions">
                  <button
                    className="secondary"
                    disabled={pending}
                    onClick={() => {
                      dismissReminder(reminder.key);
                      void submit('I need more time for ' + reminder.course);
                    }}
                  >
                    I need more time
                  </button>
                  <button className="text-button" onClick={() => dismissReminder(reminder.key)}>
                    Dismiss
                  </button>
                </div>
              </section>
            )}
            {historySaveError && (
              <p className="quiet" role="status">
                Chat history could not be saved. Allow browser storage to keep it after closing this tab.
              </p>
            )}
            {history.length > visibleHistory && (
              <button className="text-button" onClick={() => setVisibleHistory((count) => count + 40)}>
                Show earlier messages ({history.length - visibleHistory})
              </button>
            )}
            {processing ? (
              <div className="voice-loading" role="status">
                <span />
                <span />
                <span />
                <p>{rescheduling ? 'Adapting your schedule...' : 'Thinking...'}</p>
              </div>
            ) : error ? (
              <p className="voice-error" role="alert">
                {error}
              </p>
            ) : history.length > 0 ? (
              history.slice(-visibleHistory).map((turn, i, turns) => (
                <div key={i} className={`chat-turn ${turn.role}`}>
                  {(i === 0 ||
                    chatDayLabel(turn.at, context.today, context.profile.timezone) !==
                      chatDayLabel(turns[i - 1].at, context.today, context.profile.timezone)) && (
                    <div className="chat-day-separator">
                      <span>{chatDayLabel(turn.at, context.today, context.profile.timezone)}</span>
                    </div>
                  )}
                  {turn.source === 'voiceos' && (
                    <small className="voiceos-result-label">VoiceOS · Mr. Motion</small>
                  )}
                  {turn.card ? (
                    <StructuredCard card={turn.card} />
                  ) : turn.role === 'user' ? (
                    <p className="voice-user-turn">{turn.text}</p>
                  ) : (
                    <section className="ai-conversation-card">
                      <header>
                        <span className="ai-reply-icon">✦</span> Mr. Motion
                      </header>
                      {turn.text
                        .split(/\n\s*\n/)
                        .filter(Boolean)
                        .map((paragraph, i) => (
                          <p key={i}>{readableDates(paragraph, context.profile.timezone)}</p>
                        ))}
                    </section>
                  )}
                  <time
                    className="chat-timestamp"
                    dateTime={turn.at === undefined ? undefined : new Date(turn.at).toISOString()}
                  >
                    {chatTime(turn.at, context.profile.timezone)}
                  </time>
                </div>
              ))
            ) : (
              <p className="voice-reply">
                {readableDates(
                  response?.reply ||
                    'What would you like to plan? Ask about your next deadline, study time or a change to your schedule.',
                  context.profile.timezone
                )}
              </p>
            )}
            <div ref={conversationBottom} />
          </div>

          {!processing && needsConfirm && (
            <div className="voice-response-actions">
              <button
                disabled={pending}
                onClick={() => void confirmAction(response!.pendingAction!.tool, response!.pendingAction!.args)}
              >
                Confirm {response!.pendingAction!.title}
              </button>
              <button
                className="secondary"
                onClick={() => {
                  setResponse(null);
                  setHistory((prev) => [
                    ...prev.slice(-(CHAT_HISTORY_LIMIT - 1)),
                    { role: 'assistant', text: 'Cancelled. Nothing was changed.', at: Date.now() },
                  ]);
                }}
              >
                Cancel
              </button>
            </div>
          )}

          {!processing && needsApproval && (
            <div className="voice-response-actions">
              <button
                disabled={pending}
                onClick={() =>
                  void confirmAction('approve_schedule_change', { proposalId: response!.schedule!.proposalId })
                }
              >
                Approve schedule
              </button>
              <button
                className="secondary"
                onClick={() => {
                  setResponse((prev) => (prev ? { ...prev, schedule: undefined } : null));
                  setHistory((prev) => [
                    ...prev.slice(-(CHAT_HISTORY_LIMIT - 1)),
                    {
                      role: 'assistant',
                      text: 'Left unchanged for now. You can approve it anytime from the calendar.',
                      at: Date.now(),
                    },
                  ]);
                }}
              >
                Keep current
              </button>
            </div>
          )}
        </section>
        {!agentMode && (
          <>
            <div className="suggestions">
              <button className="compact" disabled={pending} onClick={() => void submit('Morning briefing')}>
                Daily briefing
              </button>
              <button
                className="compact"
                disabled={pending}
                onClick={() => void submit('What is on my calendar tomorrow?')}
              >
                Tomorrow
              </button>
              <button
                className="compact"
                disabled={pending}
                onClick={() => void submit("I'm done studying for today.")}
              >
                Check in
              </button>
              <button className="compact" disabled={pending} onClick={() => void submit('Why?')}>
                Why this plan?
              </button>
            </div>
            <div className="composer">
              <textarea
                ref={transcript}
                aria-label="Command transcript"
                aria-describedby="voice-input-hint"
                rows={2}
                disabled={pending}
                placeholder="Ask about your schedule…"
                value={text}
                onChange={(e) => {
                  if (listening || starting) endRecording();
                  const raw = e.target.value,
                    cleaned = cleanVoiceTranscript(raw),
                    words = cleaned === raw.trim() ? raw : cleaned;
                  setText(words);
                  if (inputMode === 'voiceos') dictationAutoSend.update(words);
                }}
                onPaste={(e) => {
                  const words = cleanVoiceTranscript(e.clipboardData.getData('text'));
                  if (!words) {
                    e.preventDefault();
                    return;
                  }
                  if (inputMode !== 'voiceos') return;
                  e.preventDefault();
                  const field = e.currentTarget;
                  const previous = text;
                  const start = previous ? field.selectionStart : 0,
                    end = previous ? field.selectionEnd : 0;
                  const next = previous.slice(0, start) + words + previous.slice(end);
                  setText(next);
                  if (!autoSendCancelled.current) dictationAutoSend.update(next);
                }}
                onKeyDown={(e) => {
                  if (
                    !e.nativeEvent.isComposing &&
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !pending &&
                    !listening &&
                    !starting &&
                    text.trim()
                  ) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <button
                className="plain icon-only"
                aria-label={listening || starting ? 'Stop recording' : 'Use browser microphone'}
                title={listening || starting ? 'Stop recording' : 'Use browser microphone'}
                disabled={pending}
                onClick={() => (listening || starting ? endRecording() : void start())}
              >
                {listening || starting ? <span className="recording-stop" /> : <Icon name="mic" size={21} />}
              </button>
              <button
                className="icon-only"
                aria-label="Send"
                disabled={pending || listening || starting || !text.trim()}
                onClick={() => void submit()}
              >
                <Icon name="send" />
              </button>
            </div>
            <div className="voice-footer">
              <small role="status" id="voice-input-hint">
                {inputMode === 'browser'
                  ? status
                  : shortcutHeld
                    ? 'Listening through VoiceOS…'
                    : 'VoiceOS · Hold Ctrl + Shift to dictate and release to send.'}
              </small>
              {(listening || starting) && (
                <div className="sound-wave active" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, i) => (
                    <i key={i} style={{ height: 6 + Math.sin(i + 1) ** 2 * (8 + level * 28) }} />
                  ))}
                </div>
              )}
            </div>
            <details>
              <summary>Spoken replies &amp; dictation</summary>
              <div className="voice-narration" aria-label="Browser spoken replies">
                <button
                  className="text-button"
                  disabled={!narrator || !selectedVoice}
                  aria-pressed={spokenReplies}
                  onClick={() => {
                    const patch={spokenReplies:!spokenReplies}; run(()=>_services.updateWorkspace(patch));
                    if (spokenReplies) narrator?.stop();
                    else {
                      setSpeechError('');
                      narrator?.speak('Spoken replies on.', selectedVoice, speechRate);
                    }
                  }}
                >
                  Spoken replies {spokenReplies ? 'on' : 'off'}
                </button>
                {speaking ? (
                  <button className="text-button" onClick={() => narrator?.stop()}>
                    Stop speaking
                  </button>
                ) : (
                  <>
                    <button
                      className="text-button"
                      disabled={!narrator || !selectedVoice || !response?.reply || processing}
                      onClick={() => {
                        setSpeechError('');
                        if (response)
                          narrator?.speak(
                            readableDates(spokenSummary(response), context.profile.timezone),
                            selectedVoice,
                            speechRate
                          );
                      }}
                    >
                      Read summary
                    </button>
                    <button
                      className="text-button"
                      disabled={!narrator || !selectedVoice || !response?.reply || processing}
                      onClick={() => {
                        setSpeechError('');
                        narrator?.speak(
                          readableDates(response?.reply || '', context.profile.timezone),
                          selectedVoice,
                          speechRate
                        );
                      }}
                    >
                      Read details
                    </button>
                  </>
                )}
                <select
                  aria-label="Reply voice"
                  value={selectedVoice?.name || ''}
                  onChange={(e) => {
                    narrator?.stop();
                    const patch={replyVoice:e.target.value}; run(()=>_services.updateWorkspace(patch));
                  }}
                >
                  {!voices.length && <option value="">Unavailable</option>}
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.name}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Reply speed"
                  value={speechRate}
                  onChange={(e) => {
                    narrator?.stop();
                    const patch={replySpeed:Number(e.target.value)}; run(()=>_services.updateWorkspace(patch));
                  }}
                >
                  <option value={0.85}>Relaxed</option>
                  <option value={0.96}>Natural</option>
                  <option value={1.1}>Quick</option>
                </select>
                <small role="status">
                  {!narrator
                    ? 'Speech unavailable in this browser'
                    : speechError ||
                      (!selectedVoice ? 'No English voice available on this device.' : 'Browser voice')}
                </small>
              </div>
              <button className="text-button" disabled={pending} onClick={() => prepareVoiceOS(true)}>
                New VoiceOS command
              </button>
              <small>Use the microphone to dictate in your browser. Review your words before sending.</small>
            </details>
          </>
        )}
      </dialog>
      {showCompanion && (
        <CompanionDock
          state={companionState}
          open={editorOpen}
          onToggle={() => {
            if (editorOpen) dismiss();
            else prepareVoiceOS();
          }}
          bubble={null}
        />
      )}
    </>
  );
}
