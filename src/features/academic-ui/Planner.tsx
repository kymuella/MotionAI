import { HourlyCalendar } from './HourlyCalendar';
import {LiveClock} from './LiveClock';
import {services} from '../../api';
import {saveCalendarPlacement} from './saveCalendarPlacement';
import {zonedParts,wallClock} from './calendarLayout';
import {CalendarEventEditor,eventDraft,type EventDraft} from './CalendarEventEditor';
import { useEffect,useState,useRef,type ReactNode } from 'react';
import {useAdaptiveMotion} from './useAdaptiveMotion';
import type { StudentContext } from '../../../shared/types';
const iso=(d:Date)=>d.toISOString().slice(0,10);
const add=(date:string,n:number)=>{const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return iso(d);};
export function Planner({s,sessionControls,save}:{s:StudentContext;sessionControls?:ReactNode;save:(work:()=>Promise<unknown>)=>Promise<void>}){
 const root=useRef<HTMLElement>(null);
 const [editing,setEditing]=useState<EventDraft|null>(null);
 const [placing,setPlacing]=useState(false),[placementMessage,setPlacementMessage]=useState(''),[placementError,setPlacementError]=useState('');const placementBusy=useRef(false);
 async function place(draft:EventDraft){if(placementBusy.current)return;placementBusy.current=true;setPlacing(true);setPlacementError('');setPlacementMessage('Saving event…');try{await save(()=>saveCalendarPlacement(s,draft,services));setPlacementMessage('Event saved.');}catch(error){setPlacementMessage('');setPlacementError(error instanceof Error?error.message:'Could not move this event.');}finally{placementBusy.current=false;setPlacing(false);}}
 const [view,setView]=useState('Weekly');const [date,setDate]=useState(s.today);
 const previousToday=useRef(s.today);
 useEffect(()=>{const before=previousToday.current;setDate(current=>current===before?s.today:current);previousToday.current=s.today;},[s.today]);
 const d=new Date(`${date}T12:00:00Z`);const monday=add(date,-((d.getUTCDay()+6)%7));
 const monthStart=`${date.slice(0,7)}-01`;const gridStart=add(monthStart,-((new Date(`${monthStart}T12:00:00Z`).getUTCDay()+6)%7));
 const days=view==='Daily'?[date]:Array.from({length:view==='Weekly'?7:42},(_,i)=>add(view==='Weekly'?monday:gridStart,i));
 useAdaptiveMotion(root,JSON.stringify([s.sessions,s.assessments]),view+date);
 function move(n:number){if(view==='Monthly'){const next=new Date(d);next.setUTCMonth(next.getUTCMonth()+n,1);setDate(iso(next));}else setDate(add(date,n*(view==='Weekly'?7:1)));}
 return <section className="calendar" ref={root}><div className="calendar-toolbar"><div className="calendar-date"><div className="calendar-title"><h1>{new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(d)}</h1><LiveClock timezone={s.profile.timezone} serverTime={s.currentTime}/></div><div className="calendar-arrows"><button aria-label="Previous dates" onClick={()=>move(-1)}>&larr;</button><button onClick={()=>setDate(s.today)}>Today</button><button aria-label="Next dates" onClick={()=>move(1)}>&rarr;</button></div></div>{sessionControls}<button className="text-button" onClick={()=>setEditing(eventDraft(s,'commitment',undefined,date))}>+ Event</button><div className="segmented">{['Daily','Weekly','Monthly'].map(v=><button aria-pressed={view===v} className={view===v?'selected':''} onClick={()=>setView(v)} key={v}>{v}</button>)}</div></div>{view!=='Monthly'?<HourlyCalendar s={s} days={days} onEdit={setEditing} onPlace={draft=>void place(draft)} saving={placing}/>:<div className={`calendar-grid ${view.toLowerCase()}`}>{days.map(day=>{
 const outside=day<s.semester.start||day>s.semester.end;
 const events=[...s.sessions.filter(x=>x.date===day).map(x=>({id:x.id,title:x.title,courseId:x.courseId,detail:x.mode==='timed'?`${wallClock(x.start,s.profile.timezone)} - ${wallClock(x.end,s.profile.timezone)}`:`Flexible / ${x.durationMinutes} min`,type:'Study'})),...s.assessments.filter(x=>x.dueDate===day).map(x=>({id:x.id,title:x.title,courseId:x.courseId,detail:`${x.weightPercent}% of grade`,type:'Deadline'})),...s.commitments.filter(x=>zonedParts(x.start,s.profile.timezone).date<=day&&zonedParts(x.end,s.profile.timezone).date>=day).map(x=>({id:x.id,title:x.title,courseId:'',detail:wallClock(x.start,s.profile.timezone),type:'Commitment'}))];
 return <div className={`calendar-column ${day===s.today?'is-today':''} ${outside?'outside-term':''}`} key={day}><button className="day-heading" onClick={()=>{setDate(day);setView('Daily');}}><span>{new Intl.DateTimeFormat('en',{weekday:'short',timeZone:'UTC'}).format(new Date(`${day}T12:00Z`))}</span><strong>{Number(day.slice(-2))}</strong></button>{outside?<span className="quiet">Outside term</span>:<div className="day-events">{events.map(x=>{const c=s.courses.find(c=>c.id===x.courseId);return <article data-motion-id={`${x.type}:${x.id}`} data-motion-version={JSON.stringify(x)} onDoubleClick={()=>setEditing(eventDraft(s,x.type==='Study'?'study':x.type==='Deadline'?'assessment':'commitment',x.id))} className={`calendar-event ${x.type==='Deadline'?'deadline':''}`} style={{borderLeftColor:c?.color||'#aaa'}} key={`${x.type}-${x.id}`}><small>{x.type} {c?.code}</small><strong>{x.title}</strong><span>{x.detail}</span></article>;})}</div>}</div>;
 })}</div>}{placementError&&<p className="notice" role="alert">{placementError}</p>}{placementMessage&&<p className="calendar-placement-status" role="status">{placementMessage}</p>}{editing&&<CalendarEventEditor key={JSON.stringify(editing)} s={s} initial={editing} save={save} onClose={()=>setEditing(null)}/>}</section>;
}
