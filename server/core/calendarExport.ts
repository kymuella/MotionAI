import {createHash} from 'node:crypto';
import type {StudentContext} from '../../shared/types';
export interface ExportEvent {key:string;title:string;notes:string;start:string;end:string;allDay:boolean}
export function calendarEvents(s:StudentContext):ExportEvent[]{
 const note=(kind:string,id:string)=>s.eventNotes?.[`${kind}:${id}`]||'';
 const nextDate=(day:string)=>new Date(Date.parse(`${day}T12:00:00Z`)+86400000).toISOString().slice(0,10);
 return [
  ...s.sessions.flatMap(e=>e.mode==='timed'?[{key:`study:${e.id}`,title:`${s.courses.find(c=>c.id===e.courseId)?.code||'Study'} · ${e.title}`,notes:note('study',e.id),start:e.start,end:e.end,allDay:false}]:[]),
  ...s.commitments.map(e=>({key:`commitment:${e.id}`,title:e.title,notes:note('commitment',e.id),start:e.start,end:e.end,allDay:false})),
  ...s.assessments.map(e=>({key:`assessment:${e.id}`,title:`${s.courses.find(c=>c.id===e.courseId)?.code||'Assessment'} · ${e.title}`,notes:note('assessment',e.id),start:e.start||e.dueDate,end:e.end||nextDate(e.dueDate),allDay:!e.start}))
 ];
}
export const externalEventId=(semester:string,key:string)=>createHash('sha256').update(`${semester}:${key}`).digest('hex');
const escapeICS=(s:string)=>s.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
const stamp=(s:string)=>new Date(s).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
export function calendarICS(s:StudentContext):string{
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//MotionAI//Academic Planner//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',`X-WR-CALNAME:${escapeICS(`MotionAI — ${s.semester.label}`)}`];
 for(const e of calendarEvents(s))lines.push('BEGIN:VEVENT',`UID:${externalEventId(s.semester.id,e.key)}@motionai`,`DTSTAMP:${stamp(new Date().toISOString())}`,`SUMMARY:${escapeICS(e.title)}`,`DESCRIPTION:${escapeICS(e.notes)}`,e.allDay?`DTSTART;VALUE=DATE:${e.start.replace(/-/g,'')}`:`DTSTART:${stamp(e.start)}`,e.allDay?`DTEND;VALUE=DATE:${e.end.replace(/-/g,'')}`:`DTEND:${stamp(e.end)}`,'END:VEVENT');
 lines.push('END:VCALENDAR');
 // RFC 5545 folding counts UTF-8 octets, without splitting a code point.
 return lines.map(line=>{let result='',width=0;for(const c of line){const bytes=Buffer.byteLength(c);if(width+bytes>75){result+='\r\n ';width=1;}result+=c;width+=bytes;}return result;}).join('\r\n')+'\r\n';
}
