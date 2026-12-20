import {useEffect,useRef,useState} from 'react';
import type {CalendarEventEdit} from '../../../shared/services';
import type {StudentContext,ScheduleChangeProposal} from '../../../shared/types';
import {localEventTime} from '../../../shared/calendarTime';
import {services} from '../../api';
import {zonedParts} from './calendarLayout';

export type EventDraft={kind:CalendarEventEdit['kind'];id?:string;title:string;courseId:string;date:string;time:string;endDate:string;endTime:string;notes:string};
const clock=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
export function moveEventStart(draft:EventDraft,date:string,time:string,zone:string):EventDraft{
 if(!date||!time)return {...draft,date,time};
 let duration=30*60000;
 if(draft.date&&draft.time&&draft.endDate&&draft.endTime){const previous=Date.parse(localEventTime(draft.endDate,draft.endTime,zone))-Date.parse(localEventTime(draft.date,draft.time,zone));if(Number.isFinite(previous)&&previous>0)duration=previous;}
 const end=zonedParts(new Date(Date.parse(localEventTime(date,time,zone))+Math.max(60000,duration)).toISOString(),zone);
 return {...draft,date,time,endDate:end.date,endTime:clock(end.minute)};
}
export function eventDraft(s:StudentContext,kind:EventDraft['kind'],id?:string,date=s.today,minute=14*60):EventDraft{
 const item=id?(kind==='study'?s.sessions:kind==='commitment'?s.commitments:s.assessments).find(e=>e.id===id):undefined;
 const timed=item&&'start' in item&&item.start&&'end' in item&&item.end?{start:item.start,end:item.end}:undefined;
 if(item&&'dueDate' in item)date=item.dueDate;
 if(item&&'date' in item)date=item.date;
 const start=timed?zonedParts(timed.start,s.profile.timezone):{date,minute};
 const end=timed?zonedParts(timed.end,s.profile.timezone):{date:start.date,minute:Math.min(1439,start.minute+(item&&'durationMinutes' in item?item.durationMinutes:30))};
 return {kind,id,title:item?.title||'',courseId:item&&'courseId' in item?item.courseId:s.courses[0]?.id||'',date:start.date,time:clock(start.minute),endDate:end.date,endTime:clock(end.minute),notes:id?s.eventNotes?.[`${kind}:${id}`]||'':''};
}
export function CalendarEventEditor({s,initial,save,onClose}:{s:StudentContext;initial:EventDraft;save:(work:()=>Promise<unknown>)=>Promise<void>;onClose:()=>void}){
 const [draft,setDraft]=useState(initial),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const revision=useRef(s.revision),dialog=useRef<HTMLDialogElement>(null);
 const existing=draft.id?(draft.kind==='study'?s.sessions:draft.kind==='commitment'?s.commitments:s.assessments).find(x=>x.id===draft.id):undefined;
 const locked=!!existing&&(initial.date<s.today||('status' in existing&&existing.status!=='planned')||('gradePercent' in existing&&existing.gradePercent!==null));
 const originalEvent=useRef(existing),originalNotes=useRef(initial.notes),[proposal,setProposal]=useState<ScheduleChangeProposal|null>(null);
 useEffect(()=>{dialog.current?.showModal();},[]);
 const set=(key:keyof EventDraft,value:string)=>setDraft(d=>({...d,[key]:value}));
 async function freshRevision(notesOnly=false){
  const latest=await services.getStudentContext({});
  if(latest.semester.id!==s.semester.id||latest.profile.timezone!==s.profile.timezone)throw new Error('The semester or timezone changed. Reopen the event before saving.');
  if(draft.id){const event=(draft.kind==='study'?latest.sessions:draft.kind==='commitment'?latest.commitments:latest.assessments).find(e=>e.id===draft.id);
   if(!event||(!notesOnly&&JSON.stringify(event)!==JSON.stringify(originalEvent.current))||(latest.eventNotes?.[`${draft.kind}:${draft.id}`]||'')!==originalNotes.current)throw new Error('This event was changed elsewhere. Reopen it to review the latest version; your draft is still shown here.');
  }
  revision.current=latest.revision;return latest.revision;
 }
 async function submit(){
  setSaving(true);setError('');
  try{
   let review:ScheduleChangeProposal|null=null;
   await save(async()=>{
    if(proposal){await services.applyScheduleChanges({proposalId:proposal.id,approved:true});return;}
    const expectedRevision=await freshRevision();
    const input:CalendarEventEdit={kind:draft.kind,...(draft.id?{id:draft.id}:{}),title:draft.title,courseId:draft.courseId||undefined,start:localEventTime(draft.date,draft.time,s.profile.timezone),end:localEventTime(draft.endDate,draft.endTime,s.profile.timezone),expectedRevision,confirmed:true,notes:draft.notes};
    const result=await services.editCalendarEvent(input);
    originalNotes.current=draft.notes;
    if(draft.kind==='study'&&result.proposal){if(result.proposal.changes.length>1){review=result.proposal;return;}await services.applyScheduleChanges({proposalId:result.proposal.id,approved:true});}
   });
   if(review)setProposal(review);else onClose();
  }catch(e){setError(e instanceof Error?e.message:'Could not save this event.');}finally{setSaving(false);}
 }
 async function saveNotes(){if(!draft.id)return;setSaving(true);setError('');try{await save(async()=>services.saveEventNotes({kind:draft.kind,id:draft.id!,notes:draft.notes,expectedRevision:await freshRevision(true)}));onClose();}catch(e){setError(e instanceof Error?e.message:'Could not save notes.');}finally{setSaving(false);}}
 return <dialog className="calendar-editor" ref={dialog} aria-labelledby="calendar-editor-title" onCancel={e=>{if(saving)e.preventDefault();else onClose();}}>
  <form onSubmit={e=>{e.preventDefault();void submit();}}>
   <div className="section-heading"><h2 id="calendar-editor-title">{draft.id?'Edit event':'Add event'}</h2><button type="button" className="text-button" disabled={saving} onClick={onClose} aria-label="Close event editor">×</button></div>
   {locked&&<p className="notice" role="status">This event is in the past, completed or graded, so its schedule is read-only. You can still update its notes. Current and future events can be moved or resized.</p>}
   {existing&&!locked&&!('start' in existing&&existing.start)&&<p className="summary-line">This {draft.kind==='study'?'study task':'deadline'} has no fixed time. Save notes to leave it flexible, or confirm a time below.</p>}
   <fieldset disabled={locked||saving||!!proposal}>
   {!draft.id&&<label>Event type<select value={draft.kind} onChange={e=>set('kind',e.target.value)}><option value="commitment">Commitment / personal event</option><option value="study">Study session</option></select></label>}
   {!draft.id&&draft.kind==='study'&&<label>Study task<select value="" onChange={e=>{if(!e.target.value)return;
    const next=eventDraft(s,'study',e.target.value);
    originalEvent.current=s.sessions.find(item=>item.id===e.target.value);
    originalNotes.current=next.notes;
    setDraft(moveEventStart(next,draft.date,draft.time,s.profile.timezone));}}><option value="">New study session</option>{s.sessions.filter(x=>x.mode==='flexible'&&x.status==='planned'&&x.date>=s.today).map(x=><option key={x.id} value={x.id}>{s.courses.find(c=>c.id===x.courseId)?.code} · {x.title} ({x.durationMinutes} min)</option>)}</select></label>}
   <label>Title<input autoFocus required maxLength={150} value={draft.title} onChange={e=>set('title',e.target.value)}/></label>
   {draft.kind==='study'&&<label>Course<select required disabled={!!draft.id} value={draft.courseId} onChange={e=>set('courseId',e.target.value)}><option value="">Choose a course</option>{s.courses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
   <div className="calendar-editor-grid"><label>Start date<input type="date" required min={s.today>s.semester.start?s.today:s.semester.start} max={s.semester.end} value={draft.date} onChange={e=>{try{setDraft(moveEventStart(draft,e.target.value,draft.time,s.profile.timezone));setError('');}catch(error){setError((error as Error).message);}}}/></label><label>Start time<input type="time" required value={draft.time} onChange={e=>{try{setDraft(moveEventStart(draft,draft.date,e.target.value,s.profile.timezone));setError('');}catch(error){setError((error as Error).message);}}}/></label><label>End date<input type="date" required min={draft.date} max={s.semester.end} value={draft.endDate} onChange={e=>set('endDate',e.target.value)}/></label><label>End time<input type="time" required value={draft.endTime} onChange={e=>set('endTime',e.target.value)}/></label></div>
   </fieldset>
   <label>Event notes<textarea disabled={!!proposal} maxLength={4000} value={draft.notes} placeholder="Add reminders, study topics, links or anything to remember…" onChange={e=>set('notes',e.target.value)}/></label>
   <p className="quiet">Times in {s.profile.timezone}. {draft.kind==='study'?'Your chosen time can fall outside study hours. Commitments, exams and completed sessions stay protected.':'Review any major study plan changes separately.'}</p>
   {proposal&&<section className="calendar-edit-review" aria-label="Review adjusted study plan"><h3>Review the adjusted study plan</h3><p>Review your chosen time. {proposal.changes.length-1} other study changes are proposed. Nothing has moved yet.</p><div>{proposal.changes.map(c=><p key={c.id}><strong>{s.courses.find(x=>x.id===(c.after||c.before)?.courseId)?.code} · {(c.after||c.before)?.title}</strong><br/>{c.before?`${c.before.date} ${c.before.mode==='timed'?new Intl.DateTimeFormat('en-GB',{timeZone:s.profile.timezone,hour:'2-digit',minute:'2-digit'}).format(new Date(c.before.start)):'flexible'} (${c.before.durationMinutes} min)`:'New'} → {c.after?`${c.after.date} ${c.after.mode==='timed'?new Intl.DateTimeFormat('en-GB',{timeZone:s.profile.timezone,hour:'2-digit',minute:'2-digit'}).format(new Date(c.after.start)):'flexible'} (${c.after.durationMinutes} min)`:'Removed'}</p>)}</div></section>}
   {error&&<p className="notice" role="alert">{error}</p>}
   <div className="calendar-editor-actions"><button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancel</button>{proposal&&<button type="button" className="secondary" disabled={saving} onClick={()=>setProposal(null)}>Edit again</button>}{draft.id&&!proposal&&<button type="button" disabled={saving} onClick={()=>void saveNotes()}>Save notes</button>}{!locked&&<button disabled={saving}>{saving?'Saving…':proposal?'Approve adjusted plan':draft.kind==='study'?'Approve & save':'Save event'}</button>}</div>
  </form>
 </dialog>;
}
