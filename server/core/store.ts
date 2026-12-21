import { JSONFilePreset } from 'lowdb/node';
import {clearTemporaryData,emptyTerm,validateRemoval,withoutCourse} from './privacy';
import type {WorkspacePreferences,Removal} from '../../shared/types';
import { mkdir,rm,readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { StudentContext, Semester } from '../../shared/types';
import { createSeed, DEMO_MIDTERM_TIMES } from './seed';
import { ServiceError } from './errors';
import {localDateNow} from '../../shared/displayTime';
interface Database { preferences?:WorkspacePreferences; version: 2; activeId: string; revision: number; terms: Record<string, StudentContext> }
export interface Store {
  uploadDirectory: string;
  preferences(patch:WorkspacePreferences):Promise<WorkspacePreferences>;
  requestDeletion(input:Removal):Promise<{pending:true}>;
  erase(input:Removal):Promise<void>;
  read(): StudentContext;
  mutate<T>(work: (state: StudentContext) => T): Promise<T>;
  list(): Semester[];
  create(input: Omit<Semester,'id'>): Promise<Semester>;
  select(id: string): Promise<StudentContext>;
  scope(id?: string): Store;
}
export async function openStore(filename = process.env.DB_PATH || 'data/db.json',options:{dateMode?:'live'|'stored';now?:()=>Date;bootstrap?:StudentContext}={}): Promise<Store> {
  const now=options.now||(()=>new Date()),live=options.dateMode!=='stored';
  await mkdir(dirname(filename), { recursive: true });
  const db = await JSONFilePreset<Database | StudentContext>(filename, options.bootstrap||createSeed());
  if (!('version' in db.data)) {
    const old = db.data;
    const semester = old.semester || { id: 'fall-2026', label: 'Fall 2026', start: old.profile.semesterStart, end: old.profile.semesterEnd };
    db.data = { version: 2, activeId: semester.id, revision: old.revision, terms: { [semester.id]: { ...old, semester, documents: old.documents || [] } } };
    await db.write();
  }
  const data = () => db.data as Database;
  // Non-destructively backfill known demo midterm times on existing demo-student records only.
  // Never fabricate times for imported syllabuses or alter progress, commitments, or study history.
  let backfilled = false;
  for (const term of Object.values(data().terms)) {
    if (term.profile?.id !== 'demo-student') continue;
    for (const a of term.assessments || []) {
      const sample = DEMO_MIDTERM_TIMES[a.id];
      if (sample && a.dueDate === sample.dueDate && (!a.start || !a.end)) {
        a.start = sample.start;
        a.end = sample.end;
        backfilled = true;
      }
    }
  }
  if (backfilled) await db.write();
  let queue: Promise<unknown> = Promise.resolve();
  function syncDate(draft:Database){
    if(!live)return;
    const term=draft.terms[draft.activeId],today=localDateNow(now(),term.profile.timezone);
    if(term.today!==today){term.today=today;draft.revision++;term.revision=draft.revision;}
  }
  let request:StudentContext['deletionRequest'];
  const uploads=resolve(process.env.UPLOAD_DIR || dirname(filename)+'/uploads');
  const blobs=(db:Database)=>new Set(Object.values(db.terms).flatMap(t=>t.documents.map(d=>(d as {blob?:string}).blob).filter((k):k is string=>!!k&&/^[a-f0-9-]{36}$/i.test(k))));
  function transaction<T>(work: (draft: Database) => T,academic=true,purge=false): Promise<T> {
    const result = queue.then(async () => {
      const next = structuredClone(data());syncDate(next);const output = work(next);
      if(academic)next.revision++;
      next.terms[next.activeId].revision = next.revision;
      const previous = db.data; db.data = next;
      try { await db.write(); } catch(e) { db.data = previous; throw e; }
      if(academic)request=undefined;
      const keep=blobs(next);
      const files=blobs(previous as Database);
      if(purge){
        clearTemporaryData();
        for(const file of await readdir(uploads).catch((e)=>{if(e.code==='ENOENT')return [];throw e}))
          if(/^[a-f0-9-]{36}$/i.test(file))files.add(file);
      }
      for(const file of files)if(!keep.has(file)){
        try{await rm(resolve(uploads,file),{force:true})}
        catch{
          // A metadata commit cannot be rolled back by a failed unlink.
          if(purge)throw new ServiceError('CLEANUP','The planner was reset but file cleanup failed. Retry the reset.');
          console.error('Motion could not remove an unreferenced upload.');
        }
      }
      return structuredClone(output);
    }); queue = result.catch(() => undefined); return result;
  }
  function scoped(expected?: string): Store {
    const check = (state: Database) => { if (expected && expected !== state.activeId) throw new ServiceError('SEMESTER_CHANGED','Semester changed. Refresh before saving.'); };
    return {
      uploadDirectory: uploads,
      preferences:patch=>transaction(draft=>{
        check(draft);return draft.preferences={...draft.preferences,...patch};
      },false),
      async requestDeletion(input){
        validateRemoval(scoped(expected).read(),input);
        request={...input,nonce:randomUUID()};
        return {pending:true};
      },
      erase:input=>transaction(draft=>{
        check(draft);
        const s=draft.terms[draft.activeId];
        validateRemoval({...s,revision:draft.revision},input);
        if(input.kind==='course'){withoutCourse(s,input.id);return}
        if(input.kind==='all'){draft.terms={};delete draft.preferences}
        else delete draft.terms[input.id];
        const remaining=Object.keys(draft.terms)[0];
        if(remaining)draft.activeId=remaining;
        else {
          const term=emptyTerm(s,input.kind==='all');
          draft.activeId=term.semester.id;
          draft.terms[draft.activeId]=term;
        }
        syncDate(draft);
      },true,input.kind==='all'),
      read() { check(data());const term=data().terms[data().activeId],instant=now(),today=live?localDateNow(instant,term.profile.timezone):term.today;return structuredClone({...term,...(data().preferences?{preferences:data().preferences}:{}),...(request?{deletionRequest:request}:{}),today,revision:data().revision+(today!==term.today?1:0),...(live?{currentTime:instant.toISOString()}:{})}); },
      mutate: work => transaction(draft => { check(draft); draft.terms[draft.activeId].revision = draft.revision; const result=work(draft.terms[draft.activeId]); for(const term of Object.values(draft.terms))term.profile.name=draft.terms[draft.activeId].profile.name;return result; }),
      list: () => Object.values(data().terms).map(t => t.semester),
      create: input => transaction(draft => {
        const semester = { ...input, id: randomUUID() }; const current = draft.terms[draft.activeId];
        draft.terms[semester.id] = { ...createSeed(), semester, profile: { ...current.profile, semesterStart: input.start, semesterEnd: input.end }, today: live?localDateNow(now(),current.profile.timezone):input.start, courses: [], assessments: [], goals: [], availability: [], commitments: [], sessions: [], logs: [], checkIns: [], proposals: [], documents: [] };
        return semester;
      }),
      select: id => transaction(draft => { if (!Object.hasOwn(draft.terms,id)) throw new ServiceError('NOT_FOUND','Semester not found.'); draft.activeId=id;syncDate(draft);return { ...draft.terms[id], revision: draft.revision+1,...(live?{currentTime:now().toISOString()}:{}) }; }),
      scope: scoped
    };
  }
  return scoped();
}
