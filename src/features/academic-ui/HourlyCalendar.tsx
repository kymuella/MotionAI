import { useEffect, useMemo, useRef, useState } from 'react';
import type { StudentContext } from '../../../shared/types';
import { timedBlocks, zonedParts } from './calendarLayout';
import {eventDraft,type EventDraft} from './CalendarEventEditor';

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const fmtMin = (m: number) => {
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  return `${h % 12 || 12}:${mm} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
};
function shortTz(tz: string): string {
  if (/Toronto|New_York|Detroit|Montreal/i.test(tz)) return 'ET';
  if (/Chicago|Winnipeg/i.test(tz)) return 'CT';
  if (/Denver|Edmonton/i.test(tz)) return 'MT';
  if (/Los_Angeles|Vancouver/i.test(tz)) return 'PT';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
      .formatToParts(new Date())
      .find(p => p.type === 'timeZoneName')?.value || tz;
  } catch {
    return tz;
  }
}
function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}
function deadlineUrgency(dueDate: string, today: string, graded: boolean): 'overdue' | 'due-today' | 'due-soon' | 'upcoming' {
  if (graded) return 'upcoming';
  const delta = diffDays(today, dueDate);
  if (delta < 0) return 'overdue';
  if (delta === 0) return 'due-today';
  if (delta <= 3) return 'due-soon';
  return 'upcoming';
}

// Consistent muted course colour palette with accessible dark ink
function courseTheme(courseId: string, fallbackColor?: string): { bg: string; accent: string; ink: string } {
  if ((!fallbackColor && courseId === 'calculus') || fallbackColor === '#7a6cf0') return { bg: '#f1edfd', accent: '#7a6cf0', ink: '#342764' };
  if ((!fallbackColor && courseId === 'cs') || fallbackColor === '#3e9986') return { bg: '#e8f6f2', accent: '#3e9986', ink: '#1a4a40' };
  if ((!fallbackColor && courseId === 'physics') || fallbackColor === '#508cce') return { bg: '#eaf3fb', accent: '#508cce', ink: '#1b3f66' };
  if ((!fallbackColor && courseId === 'psych') || fallbackColor === '#d3944e') return { bg: '#fdf2e7', accent: '#d3944e', ink: '#633e18' };
  const accent = fallbackColor || '#7c65d3';
  return { bg: `${accent}18`, accent, ink: '#322b45' };
}

function cleanTaskTitle(title: string): string {
  return title
    .replace(/^Prepare:\s*Midterm$/i, 'Midterm review')
    .replace(/^Prepare:\s*Final exam$/i, 'Exam preparation')
    .replace(/^Prepare:\s*/i, '')
    .replace(/^Catch-up study$/i, 'Lecture catch-up')
    .replace(/^Weekly study$/i, 'Concept review');
}

export function HourlyCalendar({ s, days, onEdit, onPlace, saving=false }: { s: StudentContext; days: string[]; onEdit:(draft:EventDraft)=>void; onPlace:(draft:EventDraft)=>void; saving?:boolean }) {
  const [showHours,setShowHours]=useState(false);
  const now=s.currentTime?zonedParts(s.currentTime,s.profile.timezone):undefined;
  const scroll = useRef<HTMLDivElement>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [drop,setDrop]=useState<{day:string;minute:number}|null>(null);
  const [resize,setResize]=useState<{id:string;day:string;kind:EventDraft['kind'];start:number;end:number}|null>(null);
  const resizeLive=useRef<typeof resize>(null);
  const suppressClick=useRef(false);
  const grid = {gridTemplateColumns: '60px repeat(' + days.length + ',minmax(0,1fr))'};
  const slot=(y:number,top:number)=>Math.max(0,Math.min(1425,Math.round((y-top)/64*4)*15));
  const place=(draft:EventDraft,day:string,minute:number,duration:number)=>{
    const clock=(m:number)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
    const end=minute+duration;
    const endDay=new Date(`${day}T12:00:00Z`);endDay.setUTCDate(endDay.getUTCDate()+Math.floor(end/1440));
    if(!saving)onPlace({...draft,date:day,time:clock(minute),endDate:endDay.toISOString().slice(0,10),endTime:clock(end%1440)});
  };

  const dayBlocks = useMemo(() => days.map(day => ({ day, blocks: timedBlocks(s, day) })), [s, days]);

  const earliestMinute = useMemo(
    () => dayBlocks.flatMap(d => d.blocks).reduce((min, b) => Math.min(min, b.start), Infinity),
    [dayBlocks]
  );

  useEffect(() => {
    const targetHour = Number.isFinite(earliestMinute) ? Math.max(0, Math.floor(earliestMinute / 60) - 1) : 8;
    scroll.current?.scrollTo({ top: Math.max(0, targetHour * 64 - 10) });
  }, [days[0], earliestMinute]);

  const hasDeadlines = days.some(day => s.assessments.some(a => a.dueDate === day));

  return (
    <>
    <div className={'hourly-calendar'+(days.length===1?' one-day':'')}>
      <p className="calendar-edit-hint">Select an event for details or notes. Drag to move or resize and save changes automatically.</p>
      <div className="hour-scroll" ref={scroll}>
        <div className="hour-content">
        <div className="hour-top">
      <div className="hourly-head" style={grid}>
        <div className="timezone-label" title={s.profile.timezone}>{shortTz(s.profile.timezone)}</div>
        {days.map(day => (
          <div className={`hourly-day ${day === s.today ? 'today' : ''}`} key={day}>
            <span>{new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00Z`))}</span>
            <strong>{Number(day.slice(-2))}</strong>
          </div>
        ))}
      </div>

      {hasDeadlines && (
        <div className="deadline-strip" style={grid} aria-label="Fixed academic deadlines">
          <span className="deadline-strip-label">Deadlines</span>
          {days.map(day => {
            const list = s.assessments.filter(a => a.dueDate === day);
            const first = list[0];
            const extra = list.length - 1;
            const course = first ? s.courses.find(c => c.id === first.courseId) : undefined;
            const urgency = first ? deadlineUrgency(first.dueDate, s.today, first.gradePercent !== null) : 'upcoming';
            const firstTime = first?.start && first?.end
              ? `${fmtMin(zonedParts(first.start, s.profile.timezone).minute)}–${fmtMin(zonedParts(first.end, s.profile.timezone).minute)}`
              : '';
            return (
              <div className="deadline-cell" key={day}>
                {first && (
                  <button type="button" onClick={()=>onEdit(eventDraft(s,'assessment',first.id,day))}
                    data-motion-id={`Deadline:${first.id}`}
                    data-motion-version={JSON.stringify(first)}
                    className={`deadline-pill ${urgency}`}
                    style={{ borderLeftColor: course?.color || '#d3944e' }}
                    title={`${course?.name || ''} (${course?.code || ''}) · ${first.title}${firstTime ? ` · ${firstTime}` : ''} (${first.weightPercent}%) · Fixed deadline`}
                  >
                    <span className="deadline-title">
                      {course?.code} · {first.title}
                    </span>
                    <small>{firstTime ? `${firstTime} · ` : ''}{first.weightPercent}%{urgency === 'due-today' ? ' · Today' : urgency === 'overdue' ? ' · Check status' : ''}</small>
                    {s.eventNotes?.[`assessment:${first.id}`]&&<small className="event-note-preview" title={s.eventNotes[`assessment:${first.id}`]}>Note: {s.eventNotes[`assessment:${first.id}`]}</small>}
                  </button>
                )}
                {extra > 0 && (
                  <button
                    type="button"
                    className="deadline-more"
                    onClick={() => setExpandedDay(expandedDay === day ? null : day)}
                  >
                    +{extra} more
                  </button>
                )}
                {expandedDay === day && list.length > 1 && (
                  <div className="deadline-popover" role="dialog" aria-label={`Deadlines on ${day}`}>
                    {list.map(a => {
                      const c = s.courses.find(x => x.id === a.courseId);
                      const aTime = a.start && a.end
                        ? `${fmtMin(zonedParts(a.start, s.profile.timezone).minute)}–${fmtMin(zonedParts(a.end, s.profile.timezone).minute)}`
                        : '';
                      return (
                        <button key={a.id} className="plain deadline-popover-row" onClick={()=>{setExpandedDay(null);onEdit(eventDraft(s,'assessment',a.id,day));}}>
                          <span style={{ color: c?.color }}>{c?.code}</span>
                          <strong>{a.title}</strong>
                          <small>{aTime ? `${aTime} · ` : ''}{a.weightPercent}%</small>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

        </div>
        <div className="hourly-body" style={grid}>
          <div className="hour-labels">
            {Array.from({ length: 24 }, (_, h) => (
              <span style={{ top: h * 64 }} key={h}>{hourLabel(h)}</span>
            ))}
          </div>
          {dayBlocks.map(({ day, blocks }) => (
            <div className={`hour-track ${day === s.today ? 'is-today-track' : ''}`} key={day}
              aria-label={`Calendar ${day}`}
              onDoubleClick={e=>{if(e.target instanceof Element&&e.target.closest('.positioned-event'))return;onEdit(eventDraft(s,'commitment',undefined,day,slot(e.clientY,e.currentTarget.getBoundingClientRect().top)));}}
              onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='move';setDrop({day,minute:slot(e.clientY,e.currentTarget.getBoundingClientRect().top)});}}
              onDragLeave={()=>setDrop(null)}
              onDrop={e=>{e.preventDefault();setDrop(null);try{const data=JSON.parse(e.dataTransfer.getData('application/motion-event'));if(!['study','commitment','assessment'].includes(data.kind)||typeof data.id!=='string')return;const draft=eventDraft(s,data.kind,data.id);place(draft,day,Math.max(0,slot(e.clientY-(data.offset||0),e.currentTarget.getBoundingClientRect().top)),data.duration);}catch{}}}>
              {drop?.day===day&&<div className="calendar-drop-preview" style={{top:drop.minute/60*64}}>{fmtMin(drop.minute)}</div>}
              {Array.from({ length: 24 }, (_, h) => (
                <div className="hour-line" style={{ top: h * 64 }} key={h} />
              ))}
              {showHours && day>=s.semester.start && day<=s.semester.end && s.availability.filter(a=>a.weekday===(new Date(day+'T12:00Z').getUTCDay()+6)%7+1).map(a=>{
                const offset=(clock:string)=>{const [h,m]=clock.split(':').map(Number);return (h+m/60)*64};
                return <div key={a.id} className="availability-mark" style={{top:offset(a.startTime),height:offset(a.endTime)-offset(a.startTime)}}/>;
              })}
              {now?.date===day&&<div className="now-line" aria-hidden="true" style={{top:now.minute/60*64}}/>}
              {blocks.map(x => {
                const isCommitment = x.kind === 'Commitment';
                const isAssessment = x.kind === 'Assessment';
                const isFixed = isCommitment || isAssessment;
                const session = !isFixed ? s.sessions.find(item => item.id === x.id) : undefined;
                const kind:EventDraft['kind']=isCommitment?'commitment':isAssessment?'assessment':'study';
                const notes=s.eventNotes?.[`${kind}:${x.id}`]?.trim();
                const editable=!saving&&day>=s.today&&day>=s.semester.start&&day<=s.semester.end&&(!session||session.status==='planned')&&(!session||session.date>=s.today)&&(!isAssessment||s.assessments.find(a=>a.id===x.id)?.gradePercent===null);
                const original=editable?eventDraft(s,kind,x.id):null;
                const singleDay=original&&original.date===day&&(original.endDate===day||original.endTime==='00:00');
                const assessment = isAssessment ? s.assessments.find(item => item.id === x.id) : undefined;
                const course = s.courses.find(c => c.id === x.courseId);
                const state = session
                  ? session.status === 'completed'
                    ? 'completed'
                    : session.status === 'missed'
                      ? 'missed'
                      : session.date < s.today
                        ? 'unconfirmed'
                        : 'upcoming'
                  : 'fixed';
                const duration = Math.max(1, x.end - x.start);
                // Exact proportional height minus 2px breathing gap so neighboring blocks NEVER visually overlap
                const heightPx = Math.max(14, (duration / 60) * 64 - 2);
                const tier = duration < 20 ? 'micro' : duration < 30 ? 'short' : duration < 60 ? 'medium' : 'long';
                const theme = isCommitment ? { bg: '#f2f3f6', accent: '#8e95a8', ink: '#3b404d' } : courseTheme(x.courseId, course?.color);
                const taskLabel = isCommitment ? x.title : isAssessment ? x.title : cleanTaskTitle(x.title);
                const primaryLabel = isCommitment ? x.title : (course?.name || taskLabel);
                const timeRange = `${fmtMin(x.start)}–${fmtMin(x.end)}`;
                const weightLabel = assessment ? `${assessment.weightPercent}%` : '';
                const tooltip = isCommitment
                  ? `${x.title} · ${timeRange} (${duration} min) · Protected commitment`
                  : isAssessment
                    ? `${course?.name || ''} (${course?.code || ''}) · ${x.title} · ${timeRange} · ${weightLabel} · Fixed assessment`
                    : `${course?.name || 'Study'} (${course?.code || ''}) · ${taskLabel} · ${timeRange} (${duration} min)${state === 'completed' ? ' · Completed' : state === 'unconfirmed' ? ' · Unconfirmed' : state === 'missed' ? ' · Skipped' : ''}`;

                return (
                  <article
                    data-motion-id={`${x.kind}:${x.id}`}
                    data-motion-version={JSON.stringify([x.title, x.start, x.end, session?.status, session?.date, assessment?.weightPercent])}
                    className={`positioned-event ${isFixed ? 'event-fixed' : 'event-adaptive'} ${isAssessment ? 'event-assessment' : ''} tier-${tier} state-${state}`}
                    key={`${x.kind}-${x.id}`}
                    draggable={!!(editable&&singleDay)}
                    tabIndex={0}
                    role="button"
                    aria-label={`Edit ${x.title} on ${day}`}
                    onClick={()=>{if(suppressClick.current){suppressClick.current=false;return;}if(!saving)onEdit(eventDraft(s,kind,x.id));}}
                    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onEdit(eventDraft(s,kind,x.id));}}}
                    onDragStart={e=>{if(!editable||!singleDay||resizeLive.current){e.preventDefault();return;}suppressClick.current=true;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/motion-event',JSON.stringify({kind,id:x.id,duration:x.end-x.start,offset:e.clientY-e.currentTarget.getBoundingClientRect().top}));}}
                    onDragEnd={()=>{setDrop(null);setTimeout(()=>{suppressClick.current=false;},0);}}
                    style={{
                      top: ((resize?.id===x.id&&resize.day===day?resize.start:x.start) / 60) * 64 + 1,
                      height: resize?.id===x.id&&resize.day===day?Math.max(14,(resize.end-resize.start)/60*64-2):heightPx,
                      left: `calc(${(x.lane / x.lanes) * 100}% + 2px)`,
                      width: `calc(${100 / x.lanes}% - 4px)`,
                      backgroundColor: theme.bg,
                      borderLeftColor: theme.accent,
                      ...(isAssessment ? { borderColor: `${theme.accent}55`, borderLeftColor: theme.accent } : {}),
                      color: theme.ink
                    }}
                    title={`${tooltip}${notes?` · Notes: ${notes}`:''} · ${editable&&singleDay?'Drag to move · Drag either edge to resize · Click to edit':'Click for details and notes'}`}
                  >
                    {editable&&singleDay&&(['start','end'] as const).map(edge=><span key={edge} className={`event-resize-handle resize-${edge}`} role="separator" aria-orientation="horizontal" aria-label={`Resize ${edge} of ${x.title}`} title={`Drag to change ${edge} time`}
                      onClick={e=>e.stopPropagation()}
                      onDragStart={e=>e.preventDefault()}
                      onPointerDown={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);resizeLive.current={id:x.id,day,kind,start:x.start,end:x.end};setResize(resizeLive.current);}}
                      onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const track=e.currentTarget.closest('.hour-track');if(!track)return;const minute=slot(e.clientY,track.getBoundingClientRect().top);resizeLive.current={id:x.id,day,kind,start:edge==='start'?Math.min(x.end-15,minute):x.start,end:edge==='end'?Math.max(x.start+15,Math.min(1440,minute)):x.end};setResize(resizeLive.current);}}
                      onPointerCancel={()=>{resizeLive.current=null;setResize(null);}}
                      onPointerUp={e=>{e.stopPropagation();if(!e.currentTarget.hasPointerCapture(e.pointerId))return;e.currentTarget.releasePointerCapture(e.pointerId);const current=resizeLive.current;resizeLive.current=null;setResize(null);if(current&&(current.start!==x.start||current.end!==x.end)){suppressClick.current=true;place(eventDraft(s,kind,x.id),day,current.start,current.end-current.start);setTimeout(()=>{suppressClick.current=false;},0);}}}/>)}
                    {resize?.id===x.id&&resize.day===day&&<span className="event-resize-time">{fmtMin(resize.start)}–{fmtMin(resize.end)}</span>}
                    {tier === 'micro' && (
                      <strong className="ev-line">{notes?`Note: ${notes}`:isFixed ? `${primaryLabel}` : primaryLabel}</strong>
                    )}
                    {tier === 'short' && (
                      <strong className="ev-line">
                        {notes?`Note: ${notes}`:isAssessment ? `${primaryLabel} · ${taskLabel}` : isCommitment ? `${primaryLabel}` : `${primaryLabel} · ${duration}m`}
                      </strong>
                    )}
                    {tier === 'medium' && (
                      <>
                        <div className="ev-head">
                          <strong className="ev-line">{isFixed ? `${primaryLabel}` : primaryLabel}</strong>
                          {isAssessment && weightLabel && <span className="ev-badge">{weightLabel}</span>}
                          {state === 'completed' && <span className="ev-badge done" aria-label="Completed">✓</span>}
                          {state === 'unconfirmed' && <span className="ev-badge unconf" aria-label="Unconfirmed">•</span>}
                        </div>
                        <span className={`ev-sub ${notes?'event-note-preview':''}`}>
                          {notes?`Note: ${notes}`:isAssessment ? `${taskLabel} · ${timeRange}` : isCommitment ? timeRange : `${taskLabel} · ${duration} min`}
                        </span>
                      </>
                    )}
                    {tier === 'long' && (
                      <>
                        <div className="ev-head">
                          <strong className="ev-line">{isFixed ? `${primaryLabel}` : primaryLabel}</strong>
                          {isAssessment && weightLabel && <span className="ev-badge">{weightLabel}</span>}
                          {state === 'completed' && <span className="ev-badge done" aria-label="Completed">✓</span>}
                          {state === 'unconfirmed' && <span className="ev-badge unconf" aria-label="Unconfirmed">Unconfirmed</span>}
                        </div>
                        <span className={`ev-sub ${notes?'event-note-preview':''}`}>
                          {notes?`Note: ${notes}`:isAssessment ? taskLabel : isCommitment ? `${duration} min` : `${taskLabel} · ${duration} min`}
                        </span>
                        <small className="ev-time">{timeRange}</small>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          ))}
        </div>
        </div>
      </div>
    </div>
    <div className="calendar-foot">
      <label><input type="checkbox" checked={showHours} onChange={e=>setShowHours(e.target.checked)}/>Show study hours</label>
      <small>{showHours&&!s.availability.length?'Set availability in Settings':s.profile.timezone}</small>
    </div>
    </>
  );
}
