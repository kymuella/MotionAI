import {useEffect,useRef,useState} from 'react';
import type {CalendarEventEdit} from '../../../shared/services';
import type {StudentContext} from '../../../shared/types';
import {localEventTime} from '../../../shared/calendarTime';
import {services} from '../../api';
import {zonedParts} from './calendarLayout';

export type EventDraft={kind:CalendarEventEdit['kind'];id?:string;title:string;courseId:string;date:string;time:string;endDate:string;endTime:string;notes:string};
const clock=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
export function eventDraft(s:StudentContext,kind:EventDraft['kind'],id?:string,date=s.today,minute=14*60):EventDraft{
 const item=id?(kind==='study'?s.sessions:kind==='commitment'?s.commitments:s.assessments).find(e=>e.id===id):undefined;
 const timed=item&&'start' in item&&item.start&&'end' in item&&item.end?{start:item.start,end:item.end}:undefined;
 const start=timed?zonedParts(timed.start,s.profile.timezone):{date,minute};
 const end=timed?zonedParts(timed.end,s.profile.timezone):{date:start.date,minute:Math.min(1439,start.minute+(item&&'durationMinutes' in item?item.durationMinutes:30))};
 return {kind,id,title:item?.title||'',courseId:item&&'courseId' in item?item.courseId:s.courses[0]?.id||'',date:start.date,time:clock(start.minute),endDate:end.date,endTime:clock(end.minute),notes:id?s.eventNotes?.[`${kind}:${id}`]||'':''};
}
export function CalendarEventEditor({s,initial,save,onClose}:{s:StudentContext;initial:EventDraft;save:(work:()=>Promise<unknown>)=>Promise<void>;onClose:()=>void}){
 const [draft,setDraft]=useState(initial),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const revision=useRef(s.revision),dialog=useRef<HTMLDialogElement>(null);
 const existing=initial.id?(initial.kind==='study'?s.sessions:initial.kind==='commitment'?s.commitments:s.assessments).find(x=>x.id===initial.id):undefined;
 const locked=!!existing&&(initial.date<s.today||('status' in existing&&existing.status!=='planned')||('gradePercent' in existing&&existing.gradePercent!==null));
 useEffect(()=>{dialog.current?.showModal();},[]);
 const set=(key:keyof EventDraft,value:string)=>setDraft(d=>({...d,[key]:value}));
 async function submit(){
  setSaving(true);setError('');
  try{
   const input:CalendarEventEdit={kind:draft.kind,...(draft.id?{id:draft.id}:{}),title:draft.title,courseId:draft.courseId||undefined,start:localEventTime(draft.date,draft.time,s.profile.timezone),end:localEventTime(draft.endDate,draft.endTime,s.profile.timezone),expectedRevision:revision.current,confirmed:true,notes:draft.notes};
   await save(async()=>{const result=await services.editCalendarEvent(input);if(draft.kind==='study'&&result.proposal)await services.applyScheduleChanges({proposalId:result.proposal.id,approved:true});});
   onClose();
  }catch(e){setError(e instanceof Error?e.message:'Could not save this event.');}finally{setSaving(false);}
 }
 async function saveNotes(){if(!draft.id)return;setSaving(true);setError('');try{await save(()=>services.saveEventNotes({kind:draft.kind,id:draft.id!,notes:draft.notes,expectedRevision:revision.current}));onClose();}catch(e){setError(e instanceof Error?e.message:'Could not save notes.');}finally{setSaving(false);}}
 return <dialog className="calendar-editor" ref={dialog} aria-labelledby="calendar-editor-title" onCancel={e=>{if(saving)e.preventDefault();else onClose();}}>
  <form onSubmit={e=>{e.preventDefault();void submit();}}>
   <div className="section-heading"><h2 id="calendar-editor-title">{draft.id?'Edit event':'Place an event'}</h2><button type="button" className="text-button" disabled={saving} onClick={onClose} aria-label="Close event editor">×</button></div>
   <fieldset disabled={locked||saving}>
   {!draft.id&&<label>Event type<select value={draft.kind} onChange={e=>set('kind',e.target.value)}><option value="commitment">Commitment / personal event</option><option value="study">Study session</option></select></label>}
   {!draft.id&&draft.kind==='study'&&<label>Study task<select value="" onChange={e=>{if(e.target.value)setDraft({...eventDraft(s,'study',e.target.value),date:draft.date,time:draft.time,endDate:draft.endDate,endTime:draft.endTime});}}><option value="">New study session</option>{s.sessions.filter(x=>x.mode==='flexible'&&x.status==='planned'&&x.date>=s.today).map(x=><option key={x.id} value={x.id}>{s.courses.find(c=>c.id===x.courseId)?.code} · {x.title} ({x.durationMinutes} min)</option>)}</select></label>}
   <label>Title<input autoFocus required maxLength={150} value={draft.title} onChange={e=>set('title',e.target.value)}/></label>
   {draft.kind==='study'&&<label>Course<select required disabled={!!draft.id} value={draft.courseId} onChange={e=>set('courseId',e.target.value)}><option value="">Choose a course</option>{s.courses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
   <div className="calendar-editor-grid"><label>Start date<input type="date" required min={s.today>s.semester.start?s.today:s.semester.start} max={s.semester.end} value={draft.date} onChange={e=>setDraft(d=>({...d,date:e.target.value,endDate:d.endDate===d.date?e.target.value:d.endDate}))}/></label><label>Start time<input type="time" required value={draft.time} onChange={e=>set('time',e.target.value)}/></label><label>End date<input type="date" required min={draft.date} max={s.semester.end} value={draft.endDate} onChange={e=>set('endDate',e.target.value)}/></label><label>End time<input type="time" required value={draft.endTime} onChange={e=>set('endTime',e.target.value)}/></label></div>
   </fieldset>
   <label>Event notes<textarea maxLength={4000} value={draft.notes} placeholder="Add reminders, study topics, links or anything to remember…" onChange={e=>set('notes',e.target.value)}/></label>
   <p className="quiet">Times in {s.profile.timezone}. {draft.kind==='study'?'Saving approves this exact placement. Study time must fit your availability and avoid conflicts.':'This explicitly changes the event. Any major study-plan adjustments appear for separate approval.'}</p>
   {error&&<p className="notice" role="alert">{error}</p>}
   <div className="calendar-editor-actions"><button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancel</button>{draft.id&&<button type="button" disabled={saving} onClick={()=>void saveNotes()}>Save notes</button>}{!locked&&<button disabled={saving}>{saving?'Saving…':draft.kind==='study'?'Approve & save':'Save event'}</button>}</div>
  </form>
 </dialog>;
}
