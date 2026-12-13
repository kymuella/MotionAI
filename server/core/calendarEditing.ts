import {randomUUID} from 'node:crypto';
import type {ApplicationServices} from '../../shared/services';
import type {StudySession,ScheduleChangeProposal} from '../../shared/types';
import type {Store} from './store';
import {schemas} from './validation';
import {requireRecord,ServiceError} from './errors';
import {allocate,validateSchedule} from '../features/academic/engine';
import {previewAfterEdit} from '../features/academic/services';
import {calendarTimestamp} from '../../shared/calendarTime';

const localDate=(timestamp:string,zone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));
export function calendarEditing(store:Store):Pick<ApplicationServices,'editCalendarEvent'|'saveEventNotes'>{
 return {saveEventNotes:input=>{
  schemas.saveEventNotes.parse(input);
  return store.mutate(state=>{
   if(input.expectedRevision!==state.revision)throw new ServiceError('STALE_PROPOSAL','Calendar changed. Reopen the event before saving notes.');
   requireRecord((input.kind==='study'?state.sessions:input.kind==='commitment'?state.commitments:state.assessments).find(e=>e.id===input.id),'Event');
   state.eventNotes??={};state.eventNotes[`${input.kind}:${input.id}`]=input.notes;
   return {notes:input.notes};
  });
 },editCalendarEvent:input=>{
  schemas.editCalendarEvent.parse(input);
  return store.mutate(state=>{
   if(input.expectedRevision!==state.revision)throw new ServiceError('STALE_PROPOSAL','Calendar changed. Close this editor and review the latest event before saving.');
   input={...input,start:calendarTimestamp(input.start,state.profile.timezone),end:calendarTimestamp(input.end,state.profile.timezone)};
   const date=localDate(input.start,state.profile.timezone),last=localDate(new Date(Date.parse(input.end)-1).toISOString(),state.profile.timezone);
   if(date<state.today||date<state.semester.start||last>state.semester.end)throw new ServiceError('HISTORY_PROTECTED','Choose a current or future time within this semester.');
   if(input.kind==='study'){
    const before=input.id?requireRecord(state.sessions.find(s=>s.id===input.id),'Study session'):null;
    if(before&&(before.status!=='planned'||before.date<state.today))throw new ServiceError('HISTORY_PROTECTED','Completed and past study sessions cannot be edited.');
    const courseId=input.courseId||before?.courseId;requireRecord(state.courses.find(c=>c.id===courseId),'Course');
    if(before&&courseId!==before.courseId)throw new ServiceError('INVALID_INPUT','Keep the existing session course.');
    const durationMinutes=(Date.parse(input.end)-Date.parse(input.start))/60000;
    if(!Number.isInteger(durationMinutes)||durationMinutes<1||durationMinutes>240||date!==last)throw new ServiceError('INVALID_INPUT','Study sessions must last 1–240 minutes within one local day.');
    const after:StudySession={...before,id:before?.id||randomUUID(),courseId:courseId!,title:input.title||before?.title||'Study session',date,durationMinutes,status:'planned',mode:'timed',start:input.start,end:input.end,manual:true};
    // Fixed events/history remain protected. Other planned work can be reflowed
    // by the same engine instead of rejecting every edit in a full calendar.
    try{validateSchedule(state,state.sessions.filter(s=>s.status!=='planned').concat(after),new Set([date]));}
    catch(error){
      if(!(error instanceof ServiceError)||!/overlap|availability|capacity/i.test(error.message))throw error;
      const blocked=[...state.commitments,...state.assessments.filter(a=>a.start&&a.end),...state.sessions.filter(s=>s.status==='completed'&&s.mode==='timed')].find(e=>'start' in e&&'end' in e&&e.start&&e.end&&Date.parse(e.start)<Date.parse(input.end)&&Date.parse(e.end)>Date.parse(input.start));
      if(blocked)throw new ServiceError('INVALID_INPUT',`That time overlaps "${blocked.title}". Choose another time; fixed events and completed sessions stay in place.`);
      const weekday=(new Date(`${date}T12:00:00Z`).getUTCDay()+6)%7+1;
      const windows=state.availability.filter(a=>a.weekday===weekday).map(a=>`${a.startTime}–${a.endTime}`).join(', ')||'none';
      throw new ServiceError('INVALID_INPUT',`That session does not fit your remaining study availability on ${date} (${windows}). Choose another time or update availability in Settings.`);
    }
    let next=state.sessions.filter(s=>s.id!==after.id).concat(after),unscheduledMinutes=0;
    try{validateSchedule(state,next,new Set([date,...(before?[before.date]:[])]));}
    catch(error){
      if(!(error instanceof ServiceError)||error.code!=='INVALID_INPUT')throw error;
      const result=allocate({...state,sessions:next},state.today,state.profile.semesterEnd,'Manual calendar edit',new Set([after.id]));
      next=result.sessions;unscheduledMinutes=result.unscheduledMinutes;
    }
    const reason=`Manual calendar edit: ${after.title}`;
    const previous=new Map(state.sessions.map(s=>[s.id,s])),following=new Map(next.map(s=>[s.id,s]));
    const changes=[...new Set([after.id,...previous.keys(),...following.keys()])].flatMap(id=>{const a=previous.get(id)||null,b=following.get(id)||null;return id!==after.id&&JSON.stringify(a)===JSON.stringify(b)?[]:[{id:randomUUID(),sessionId:id,before:a,after:b,reason}];});
    const proposal:ScheduleChangeProposal={id:randomUUID(),sourceRevision:state.revision+1,reason,severity:'major',status:'pending',unscheduledMinutes,changes};
    state.proposals.push(proposal);if(input.notes!==undefined){state.eventNotes??={};state.eventNotes[`study:${after.id}`]=input.notes;}return {event:after,proposal};
   }
   if(!input.confirmed)throw new ServiceError('APPROVAL_REQUIRED','Confirm the event title and exact times before saving.');
   const count=state.proposals.length;
   if(input.kind==='commitment'){
    const before=input.id?requireRecord(state.commitments.find(c=>c.id===input.id),'Commitment'):undefined;
    if(before&&localDate(before.start,state.profile.timezone)<state.today)throw new ServiceError('HISTORY_PROTECTED','Past commitments cannot be edited.');
    const event={id:before?.id||randomUUID(),title:input.title||before?.title||'Commitment',start:input.start,end:input.end};
    if(before)Object.assign(before,event);else state.commitments.push(event);
    if(input.notes!==undefined){state.eventNotes??={};state.eventNotes[`commitment:${event.id}`]=input.notes;}
    previewAfterEdit(state,`Explicit calendar edit: ${event.title}`);
    return {event,proposal:state.proposals.length>count?state.proposals.at(-1):undefined};
   }
   const event=requireRecord(state.assessments.find(a=>a.id===input.id),'Assessment');
   if(event.dueDate<state.today||event.gradePercent!==null)throw new ServiceError('HISTORY_PROTECTED','Past or graded assessments cannot be moved.');
   Object.assign(event,{title:input.title||event.title,dueDate:date,start:input.start,end:input.end});
   if(input.notes!==undefined){state.eventNotes??={};state.eventNotes[`assessment:${event.id}`]=input.notes;}
   previewAfterEdit(state,`Explicit assessment calendar edit: ${event.title}`);
   return {event,proposal:state.proposals.length>count?state.proposals.at(-1):undefined};
  });
 }};
}
