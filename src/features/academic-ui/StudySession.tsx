import { Icon } from './Icon';
import { useEffect, useState } from 'react';
import type { StudentContext } from '../../../shared/types';
export interface SessionRequest {
  id: number;
  kind: 'morning' | 'evening' | 'reopen';
}
export function useStudySession(context?: StudentContext) {
  const key = context ? `motion-session:${context.profile.id}:${context.semester.id}:${context.today}` : '';
  const [session, setSession] = useState<{ key: string; start: number; ending: boolean } | null>(null);
  const [request, setRequest] = useState<(SessionRequest & { key: string }) | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setRequest(null);
    try {
      const stored = localStorage.getItem(key);
      setSession(stored ? { key, ...JSON.parse(stored) } : null);
    } catch {
      setSession(null);
    }
  }, [key]);
  const current = session?.key === key ? session : null;
  useEffect(() => {
    if (!current) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [current?.start]);
  function press() {
    const next = current ? { ...current, ending: true } : { key, start: Date.now(), ending: false };
    setSession(next);
    setNow(Date.now());
    try {
      localStorage.setItem(key, JSON.stringify({ start: next.start, ending: next.ending }));
    } catch {}
    setRequest({ key, id: Date.now(), kind: current ? (current.ending ? 'reopen' : 'evening') : 'morning' });
  }
  function complete() {
    setRequest(null);
    try {
      localStorage.removeItem(key);
    } catch {}
    setSession(null);
  }
  const seconds = current ? Math.max(0, Math.floor((now - current.start) / 1000)) : 0;
  return {
    request: request?.key === key ? request : null,
    complete,
    press,
    active: !!current,
    ending: !!current?.ending,
    elapsed: `${Math.floor(seconds / 3600) ? `${Math.floor(seconds / 3600)}:` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
  };
}
export function StudySessionControls({
  session,
  busy,
}: {
  session: ReturnType<typeof useStudySession>;
  busy: boolean;
}) {
  return (
    <div className="study-session-controls">
      {session.active && (
        <span className="session-elapsed" aria-label="Session elapsed time">
          {session.elapsed}
        </span>
      )}
      <button
        disabled={busy}
        className={session.active ? 'secondary' : 'session-start'}
        onClick={session.press}
      >
        <Icon name={session.active ? 'clock' : 'play'} size={15} />
        {session.ending ? 'Continue check-in' : session.active ? 'Wrap up my day' : 'Start my day'}
      </button>
    </div>
  );
}
