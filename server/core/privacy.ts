import {randomUUID} from 'node:crypto';
import type {StudentContext,Removal} from '../../shared/types';
import {ServiceError} from './errors';
import {createSeed} from './seed';

const clearHandlers=new Set<()=>void>();
export function onErase(fn:()=>void){clearHandlers.add(fn)}
export function clearTemporaryData(){for(const fn of clearHandlers)fn()}

export function validateRemoval(s:StudentContext,input:Removal){
  if(input.revision!==s.revision ||
    (input.kind==='course'?!s.courses.some(c=>c.id===input.id):input.id!==s.semester.id))
    throw new ServiceError('STALE','The planner changed. Refresh and review your selection.');
}
export function withoutCourse(s:StudentContext,id:string){
  const sessions=new Set(s.sessions.filter(x=>x.courseId===id).map(x=>x.id));
  const assessments=new Set(s.assessments.filter(x=>x.courseId===id).map(x=>x.id));
  s.sessions=s.sessions.filter(x=>!sessions.has(x.id));
  s.logs=s.logs.filter(x=>!sessions.has(x.sessionId));
  s.assessments=s.assessments.filter(x=>!assessments.has(x.id));
  s.goals=s.goals.filter(x=>x.courseId!==id);
  s.documents=s.documents.filter(x=>x.courseId!==id);
  s.courses=s.courses.filter(x=>x.id!==id);
  for(const row of s.checkIns)delete row.confidence[id];
  for(const session of sessions)delete s.eventNotes?.['study:'+session];
  for(const assessment of assessments)delete s.eventNotes?.['assessment:'+assessment];
  s.proposals=[];
}
export function emptyTerm(s:StudentContext,erase:boolean):StudentContext{
  const id=randomUUID(),start=s.today;
  const end=new Date(Date.parse(start)+119*86400000).toISOString().slice(0,10);
  const profile=erase?{...createSeed().profile,id:randomUUID(),name:'Admin'}:s.profile;
  return {semester:{id,start,end,label:'New semester'},revision:s.revision,today:start,
    profile:{...profile,semesterStart:start,semesterEnd:end},
    courses:[],assessments:[],sessions:[],logs:[],checkIns:[],proposals:[],commitments:[],documents:[],goals:[],availability:[]};
}
