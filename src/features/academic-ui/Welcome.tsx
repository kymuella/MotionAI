import { useEffect, useState } from 'react';
import symbol from './symbol.svg';
import { Icon } from './Icon';

// Mounted once above the planner. Polling and switching semesters never replay the intro.
export function Welcome({ ready, skip, name }: { name?:string; ready: boolean; skip: boolean }) {
  const [done, finish] = useState(
    () => skip || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [loaded, markLoaded] = useState(() => document.readyState === 'complete');
  useEffect(() => {
    if (done) return;
    const end = () => finish(true);
    if (skip) {
      end();
      return;
    }
    const load = () => markLoaded(true);
    if (document.readyState === 'complete') load();
    window.addEventListener('load', load);
    window.addEventListener('keydown', end);
    // Keep a slow external font or unavailable API from blocking the planner.
    const timer = window.setTimeout(end, ready && loaded ? 2200 : 4000);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', end);
      window.removeEventListener('load', load);
    };
  }, [ready, loaded, done, skip]);
  const first=name?.trim().split(/\s+/)[0]||'Admin';
  const greeting='Welcome, '+first+'!';
  if (done || skip) return null;
  return (
    <div
      className={'welcome' + (ready && loaded ? ' welcome-ready' : '')}
      onPointerDown={() => finish(true)}
      onAnimationEnd={(e) => {
        if (e.animationName === 'welcome-exit') finish(true);
      }}
      role="status"
      aria-label={ready ? greeting : 'Opening Motion'}
    >
      <div className="welcome-center" aria-hidden="true">
        <div className="welcome-mark">
          <img alt="" src={symbol} />
          <Icon name="spark" size={26} />
          <Icon name="spark" size={17} />
        </div>
        <div className="welcome-title">
          {[...greeting].map((letter, i) => (
            <span key={i} style={{ animationDelay: 100 + i * Math.min(35,500/greeting.length) + 'ms' }}>
              {letter}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
