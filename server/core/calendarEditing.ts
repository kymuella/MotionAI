import {randomUUID} from 'node:crypto';
import type {ApplicationServices} from '../../shared/services';
import type {StudySession,ScheduleChangeProposal} from '../../shared/types';
import type {Store} from './store';
import {schemas} from './validation';
import {requireRecord,ServiceError} from './errors';
import {validateSchedule} from '../features/academic/engine';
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
    if(!Number.isInteger(durationMinutes)||durationMinutes<5||durationMinutes>240||date!==last)throw new ServiceError('INVALID_INPUT','Study sessions must last 5–240 minutes within one local day.');
    const after:StudySession={...before,id:before?.id||randomUUID(),courseId:courseId!,title:input.title||before?.title||'Study session',date,durationMinutes,status:'planned',mode:'timed',start:input.start,end:input.end};
    const next=state.sessions.filter(s=>s.id!==after.id).concat(after);
    validateSchedule(state,next,new Set([date,...(before?[before.date]:[])]));
    const reason=`Manual calendar edit: ${after.title}`;
    const proposal:ScheduleChangeProposal={id:randomUUID(),sourceRevision:state.revision+1,reason,severity:'major',status:'pending',unscheduledMinutes:0,changes:[{id:randomUUID(),sessionId:after.id,before,after,reason}]};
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
