import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore as openLiveStore } from '../server/core/store';
const openStore=(filename:string)=>openLiveStore(filename,{dateMode:'stored'});
import { createServices } from '../server/core/services';
import { schemas } from '../server/core/validation';
import {localEventTime,calendarTimestamp} from '../shared/calendarTime';
import {localDateNow,longDate,readableDates} from '../shared/displayTime';

test('live Store clock follows local midnight, protects history and invalidates yesterday proposals without per-second revisions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-live-clock-'));let instant='2026-12-13T16:00:00Z';
 try{
  const {createSeed}=await import('../server/core/seed');const seed=createSeed();
  const store=await openLiveStore(join(dir,'db.json'),{now:()=>new Date(instant)}),services=createServices(store);
  assert.equal(store.read().today,'2026-12-13');assert.equal(store.read().currentTime,'2026-12-13T16:00:00.000Z');assert.deepEqual(store.read().sessions,seed.sessions);assert.deepEqual(store.read().logs,seed.logs);
  const proposal=await services.previewScheduleChanges({reason:'Current-date plan'}),revision=store.read().revision;
  instant='2026-12-14T04:59:59Z';assert.equal(store.read().today,'2026-12-13');assert.equal(store.read().revision,revision);
  instant='2026-12-14T05:00:01Z';assert.equal(store.read().today,'2026-12-14');assert.equal(store.read().revision,revision+1);
  await assert.rejects(services.applyScheduleChanges({proposalId:proposal.id,approved:true}),(e:unknown)=>(e as {code:string}).code==='STALE_PROPOSAL');assert.deepEqual(store.read().sessions,seed.sessions);assert.deepEqual(store.read().logs,seed.logs);
  const future=await services.createSemester({label:'Winter',start:'2027-01-04',end:'2027-04-30'});await services.selectSemester({id:future.id});assert.equal(store.read().today,'2026-12-14','a future term does not pretend today is its start');
  assert.equal(localDateNow(new Date('2026-12-14T04:59:59Z'),'America/Toronto'),'2026-12-13');assert.equal(longDate('2026-10-19'),'October 19, 2026');assert.equal(longDate('2026-02-30'),'2026-02-30');
  assert.match(readableDates('Meet on 2026-12-13T18:00:00Z','America/Toronto'),/December 13, 2026.*1:00:00 PM/);assert.equal(readableDates('https://example.com/2026-10-19'),'https://example.com/2026-10-19');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('server recovery snapshot preserves history only when no database exists',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-bootstrap-'));
 try{
  const {gzipSync}=await import('node:zlib'),{decodeBootstrap}=await import('../server/core/bootstrap'),{createSeed}=await import('../server/core/seed');const seed=createSeed();seed.eventNotes={'study:past-calculus':'Keep this historical note'};
  const decoded=decodeBootstrap(gzipSync(JSON.stringify(seed)).toString('base64'));const path=join(dir,'db.json');const store=await openLiveStore(path,{dateMode:'stored',bootstrap:decoded});assert.deepEqual(store.read().logs,seed.logs);assert.deepEqual(store.read().eventNotes,seed.eventNotes);
  await store.mutate(s=>{s.profile.name='Current student';});const reopened=await openLiveStore(path,{dateMode:'stored',bootstrap:decoded});assert.equal(reopened.read().profile.name,'Current student','existing data always wins over the recovery snapshot');
  assert.throws(()=>decodeBootstrap('bad snapshot'));assert.throws(()=>decodeBootstrap(gzipSync('{}').toString('base64')));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('editing an engine-filled calendar preserves the requested move or extension and reflows planned work',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-edit-filled-'));
 try{
  const store=await openStore(join(dir,'db.json')),services=createServices(store),before=store.read();
  const generated=await services.generateSemesterPlan({start:before.today,end:before.semester.end});await services.applyScheduleChanges({proposalId:generated.id,approved:true});
  const full=store.read();assert.ok(full.sessions.length>200);
  const edited=await services.editCalendarEvent({kind:'study',id:'today-calculus',start:'2026-10-19T14:00:00-04:00',end:'2026-10-19T15:30:00-04:00',expectedRevision:full.revision});
  assert.ok(edited.proposal);assert.equal(edited.proposal.changes.find(c=>c.sessionId==='today-calculus')?.after?.durationMinutes,90);assert.deepEqual(store.read().sessions,full.sessions,'reflow is previewed before approval');
  await services.applyScheduleChanges({proposalId:edited.proposal.id,approved:true});assert.equal(store.read().sessions.find(s=>s.id==='today-calculus')!.durationMinutes,90);
  const move=await services.editCalendarEvent({kind:'study',id:'today-calculus',start:'2026-10-19T17:00:00-04:00',end:'2026-10-19T18:30:00-04:00',expectedRevision:store.read().revision});await services.applyScheduleChanges({proposalId:move.proposal!.id,approved:true});
  const moved=store.read().sessions.find(s=>s.id==='today-calculus')!;assert.equal(moved.mode==='timed'&&Date.parse(moved.start),Date.parse('2026-10-19T17:00:00-04:00'));assert.equal(moved.durationMinutes,90);
  const resizedOther=await services.editCalendarEvent({kind:'study',id:'today-physics',start:'2026-10-19T16:00:00-04:00',end:'2026-10-19T17:30:00-04:00',expectedRevision:store.read().revision});assert.equal(resizedOther.proposal!.changes[0].sessionId,'today-physics');await services.applyScheduleChanges({proposalId:resizedOther.proposal!.id,approved:true});
  const pinned=store.read().sessions.find(s=>s.id==='today-physics')!;assert.equal(pinned.manual,true);
  const refreshed=await services.previewScheduleChanges({reason:'Ordinary adaptive refresh after manual editing'});assert.ok(!refreshed.changes.some(c=>c.sessionId===pinned.id&&JSON.stringify(c.after)!==JSON.stringify(pinned)),'a later replan preserves a valid manual duration and placement');
  const {validateSchedule}=await import('../server/features/academic/engine');validateSchedule(store.read(),store.read().sessions,new Set(store.read().sessions.filter(s=>s.status==='planned').map(s=>s.date)));
  assert.deepEqual(store.read().logs,before.logs);assert.deepEqual(store.read().commitments,before.commitments);assert.deepEqual(store.read().assessments,before.assessments);
  assert.deepEqual((await openStore(join(dir,'db.json'))).read().sessions,JSON.parse(JSON.stringify(store.read().sessions)));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('manual moves and extensions override usual hours without expanding automatic scheduling capacity',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-outside-hours-'));
 try{
  const path=join(dir,'db.json'),store=await openStore(path),services=createServices(store),before=store.read();
  const generated=await services.generateSemesterPlan({start:before.today,end:before.semester.end});await services.applyScheduleChanges({proposalId:generated.id,approved:true});
  const edit=async(start:string,end:string)=>{
   const result=await services.editCalendarEvent({kind:'study',id:'today-calculus',start,end,expectedRevision:store.read().revision});
   await services.applyScheduleChanges({proposalId:result.proposal!.id,approved:true});
  };
  await edit('2026-10-19T09:00:00-04:00','2026-10-19T10:00:00-04:00');
  await edit('2026-10-19T19:30:00-04:00','2026-10-19T21:00:00-04:00');
  let session=store.read().sessions.find(s=>s.id==='today-calculus')!;
  assert.equal(session.mode==='timed'&&session.end,'2026-10-19T21:00:00-04:00');assert.equal(session.durationMinutes,90);
  await services.updateAvailability({availability:[]});
  const pending=store.read().proposals.at(-1)!;if(pending.status==='pending')await services.applyScheduleChanges({proposalId:pending.id,approved:true});
  session=store.read().sessions.find(s=>s.id==='today-calculus')!;assert.equal(session.mode==='timed'&&session.end,'2026-10-19T21:00:00-04:00');
  assert.ok(store.read().sessions.filter(s=>s.status==='planned').every(s=>s.manual),'outside placements never provide capacity to generated work');
  await assert.rejects(edit('2026-10-20T12:00:00-04:00','2026-10-20T13:00:00-04:00'),/overlaps/);
  await store.mutate(s=>{s.sessions.push({id:'completed-outside',courseId:session.courseId,title:'Already studied',date:before.today,durationMinutes:60,status:'completed',mode:'timed',start:'2026-10-19T09:00:00-04:00',end:'2026-10-19T10:00:00-04:00'});});
  await assert.rejects(edit('2026-10-19T09:30:00-04:00','2026-10-19T10:30:00-04:00'),/Already studied/);
  assert.deepEqual(store.read().commitments,before.commitments);assert.deepEqual(store.read().logs,before.logs);
  assert.deepEqual((await openStore(path)).read().sessions,JSON.parse(JSON.stringify(store.read().sessions)));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('cursor placement commits and approves engine changes without a dialog, rebases unrelated edits and rejects stale events',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-cursor-'));
 try{
  const {saveCalendarPlacement}=await import('../src/features/academic-ui/saveCalendarPlacement');
  const {eventDraft}=await import('../src/features/academic-ui/CalendarEventEditor');
  const store=await openStore(join(dir,'db.json')),services=createServices(store);
  const plan=await services.generateSemesterPlan({start:store.read().today,end:store.read().semester.end});await services.applyScheduleChanges({proposalId:plan.id,approved:true});
  const before=store.read(),draft={...eventDraft(before,'study','today-calculus'),time:'19:30',endTime:'21:00'};
  await services.updateStudentProfile({patch:{name:'Updated name'}});
  await saveCalendarPlacement(before,draft,services);
  const moved=store.read().sessions.find(s=>s.id==='today-calculus')!;
  assert.equal(moved.durationMinutes,90);assert.equal(moved.mode==='timed'&&Date.parse(moved.start),Date.parse('2026-10-19T19:30:00-04:00'));
  assert.equal(store.read().proposals.at(-1)!.status,'applied');assert.ok(store.read().proposals.at(-1)!.changes.length>1,'dependent changes are applied without another confirmation');
  const saved=store.read();await assert.rejects(saveCalendarPlacement(before,draft,services),/changed elsewhere/);assert.deepEqual(store.read(),saved);
  const conflict={...eventDraft(saved,'study','today-calculus'),date:'2026-10-20',endDate:'2026-10-20',time:'12:00',endTime:'13:00'};
  await assert.rejects(saveCalendarPlacement(saved,conflict,services),/Research seminar/);assert.deepEqual(store.read(),saved);
  await saveCalendarPlacement(saved,{...eventDraft(saved,'commitment','work'),time:'18:00',endTime:'20:00'},services);
  assert.equal(Date.parse(store.read().commitments.find(c=>c.id==='work')!.start),Date.parse('2026-10-21T18:00:00-04:00'));
  assert.equal(store.read().proposals.at(-1)!.status,'applied');assert.deepEqual(store.read().logs,before.logs);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('event notes persist independently of schedule history and export valid calendar snapshots',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-notes-'));
 try{
  const path=join(dir,'db.json'),store=await openStore(path),services=createServices(store),before=store.read();
  const notes='Review integrals, chapters 3; 4\nBring notes '+ 'é'.repeat(100);
  await services.saveEventNotes({kind:'study',id:'past-calculus',notes,expectedRevision:before.revision});
  assert.equal(store.read().eventNotes?.['study:past-calculus'],notes);assert.deepEqual(store.read().sessions,before.sessions);assert.deepEqual(store.read().logs,before.logs);
  await assert.rejects(services.saveEventNotes({kind:'study',id:'past-calculus',notes:'stale',expectedRevision:before.revision}),/Calendar changed/);
  assert.equal(schemas.saveEventNotes.safeParse({kind:'study',id:'x',notes:'x'.repeat(4001),expectedRevision:0}).success,false);
  await services.saveEventNotes({kind:'commitment',id:'seminar',notes,expectedRevision:store.read().revision});
  assert.equal((await openStore(path)).read().eventNotes?.['commitment:seminar'],notes);
  const {calendarICS,calendarEvents}=await import('../server/core/calendarExport');const ics=calendarICS(store.read());
  assert.match(ics,/BEGIN:VCALENDAR/);assert.match(ics,/DESCRIPTION:Review integrals\\, chapters 3\\; 4\\n/);assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75));assert.ok(calendarEvents(store.read()).every(e=>e.key!=='study:future-calculus'),'flexible tasks are never assigned invented external times');
  assert.equal(calendarEvents(store.read()).find(e=>e.key==='commitment:seminar')!.notes,notes);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('calendar consent binds session, state and PKCE; sync updates only owned events and disconnects cleanly',async()=>{
 const {default:express}=await import('express');const {calendarConnections}=await import('../server/core/calendarConnections');
 const dir=await mkdtemp(join(tmpdir(),'motion-oauth-'));const keys=['PUBLIC_APP_URL','GOOGLE_CALENDAR_CLIENT_ID','GOOGLE_CALENDAR_CLIENT_SECRET','OUTLOOK_CALENDAR_CLIENT_ID','OUTLOOK_CALENDAR_CLIENT_SECRET'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 const store=await openStore(join(dir,'db.json'));const calls:{url:string;method:string;body:Record<string,unknown>}[]=[];
 const providerFetch=(async(url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  const target=String(url);if(target.includes('oauth2.googleapis.com/token')||target.includes('login.microsoftonline.com')){const form=new URLSearchParams(String(init?.body));assert.ok(form.get('code_verifier'));assert.equal(form.get('client_secret'),'test-only-secret');return Response.json({access_token:'test-only-access',refresh_token:'test-only-refresh',expires_in:3600});}
  const body=init?.body?JSON.parse(String(init.body)):{};calls.push({url:target,method:init?.method||'GET',body});
  if(target.endsWith('/calendars'))return Response.json({id:'owned-calendar'});
  if(init?.method==='DELETE')return new Response(null,{status:204});
  return Response.json({id:body.id||(init?.method==='POST'?`outlook-event-${calls.length}`:target.split('/').at(-1))});
 }) as typeof fetch;
 const app=express();app.use(express.json());app.use('/api/calendar',calendarConnections(store,providerFetch));app.use((err:Error,_req:unknown,res:import('express').Response,_next:unknown)=>res.status(400).json({error:{message:err.message}}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
 process.env.PUBLIC_APP_URL=base;process.env.GOOGLE_CALENDAR_CLIENT_ID='test-only-client';process.env.GOOGLE_CALENDAR_CLIENT_SECRET='test-only-secret';delete process.env.OUTLOOK_CALENDAR_CLIENT_ID;delete process.env.OUTLOOK_CALENDAR_CLIENT_SECRET;
 let cookie='';
 const post=(path:string,body:unknown,origin=base)=>fetch(base+'/api/calendar/'+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{
  const status=await (await fetch(base+'/api/calendar/status')).json();assert.equal(status.providers[0].configured,true);assert.equal(status.providers[1].configured,false);
  assert.equal((await post('connect',{provider:'google',semesterId:store.read().semester.id},'https://other.example')).status,400);
  const connect=await post('connect',{provider:'google',semesterId:store.read().semester.id});cookie=connect.headers.get('set-cookie')!.split(';')[0];assert.match(connect.headers.get('set-cookie')!,/HttpOnly/);
  const url=new URL((await connect.json()).url);assert.equal(url.hostname,'accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.match(url.searchParams.get('scope')!,/calendar.app.created/);
  const callback=base+'/api/calendar/callback/google?code=test-code&state=';
  const bad=await fetch(callback+'wrong',{headers:{Cookie:cookie},redirect:'manual'});assert.equal(bad.headers.get('location'),base+'/app?calendar=permission_failed');
  const callbackOK=await fetch(callback+url.searchParams.get('state'),{headers:{Cookie:cookie},redirect:'manual'});assert.equal(callbackOK.headers.get('location'),base+'/app?calendar=connected');
  const again=await fetch(callback+url.searchParams.get('state'),{headers:{Cookie:cookie},redirect:'manual'});assert.equal(again.headers.get('location'),base+'/app?calendar=permission_failed','OAuth states cannot be replayed');
  const body={provider:'google',semesterId:store.read().semester.id};assert.equal((await post('sync',body)).status,200);const count=calls.length;await post('sync',body);assert.equal(calls.length,count,'unchanged context does not duplicate provider events');
  const services=createServices(store);await services.saveEventNotes({kind:'commitment',id:'seminar',notes:'Review before meeting',expectedRevision:store.read().revision});await post('sync',body);assert.ok(calls.some(c=>c.method==='PATCH'&&c.body.description==='Review before meeting'));
  await store.mutate(s=>{s.sessions=s.sessions.filter(x=>x.id!=='today-calculus');});await post('sync',body);assert.ok(calls.some(c=>c.method==='DELETE'&&c.url.includes('owned-calendar')));
  const statusText=await (await fetch(base+'/api/calendar/status',{headers:{Cookie:cookie}})).text();assert.ok(!/test-only-access|test-only-refresh|test-only-secret/.test(statusText),'provider credentials never reach the browser');
  process.env.OUTLOOK_CALENDAR_CLIENT_ID='test-only-outlook-client';process.env.OUTLOOK_CALENDAR_CLIENT_SECRET='test-only-secret';
  const microsoft=await post('connect',{provider:'outlook',semesterId:store.read().semester.id});const microsoftURL=new URL((await microsoft.json()).url);assert.equal(microsoftURL.hostname,'login.microsoftonline.com');assert.match(microsoftURL.searchParams.get('scope')!,/Calendars.ReadWrite/);
  const outlookCallback=await fetch(base+'/api/calendar/callback/outlook?code=test-code&state='+microsoftURL.searchParams.get('state'),{headers:{Cookie:cookie},redirect:'manual'});
  assert.equal(outlookCallback.headers.get('location'),base+'/app?calendar=connected');
  assert.equal((await post('sync',{...body,provider:'outlook'})).status,200);assert.ok(calls.some(c=>c.url.startsWith('https://graph.microsoft.com/')&&c.body.isAllDay===true&&c.body.subject));
  assert.ok(calls.some(c=>c.url.startsWith('https://graph.microsoft.com/')&&(c.body.body as {content?:string})?.content==='Review before meeting'));
  assert.equal((await post('disconnect',{provider:'google'})).status,200);assert.equal((await post('sync',body)).status,400);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}await rm(dir,{recursive:true,force:true});}
});

test('calendar placement previews exact edits, validates conflicts, protects history and persists after approval',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'motion-calendar-'));
 try{
  const path=join(dir,'db.json'),store=await openStore(path),services=createServices(store),before=store.read();
  const edit=(extra:Partial<Parameters<typeof services.editCalendarEvent>[0]>={})=>services.editCalendarEvent({kind:'study',id:'today-calculus',start:'2026-10-19T18:00:00-04:00',end:'2026-10-19T19:00:00-04:00',expectedRevision:store.read().revision,...extra});
  const result=await edit();assert.equal(result.proposal?.severity,'major');
  assert.deepEqual(store.read().sessions,before.sessions,'preview does not silently move a session');
  await assert.rejects(services.applyScheduleChanges({proposalId:result.proposal!.id,approved:false}),/Approve/);
  await services.applyScheduleChanges({proposalId:result.proposal!.id,approved:true});
  const moved=store.read().sessions.find(x=>x.id==='today-calculus')!;assert.equal(moved.durationMinutes,60);assert.equal(moved.mode==='timed'&&moved.start,'2026-10-19T18:00:00-04:00');
  const snapshot=store.read();
  await assert.rejects(edit({start:'2026-10-20T12:00:00-04:00',end:'2026-10-20T13:00:00-04:00'}),/overlap|availability/);
  assert.deepEqual(store.read(),snapshot,'invalid edits roll back atomically');
  const outside=await edit({start:'2026-10-19T09:00:00-04:00',end:'2026-10-19T10:00:00-04:00'});
  await services.applyScheduleChanges({proposalId:outside.proposal!.id,approved:true});
  assert.equal(store.read().sessions.find(s=>s.id==='today-calculus')!.mode==='timed'&&(store.read().sessions.find(s=>s.id==='today-calculus') as {start:string}).start,'2026-10-19T09:00:00-04:00');
  assert.deepEqual(store.read().availability,before.availability,'manual placement does not expand recurring availability');
  await assert.rejects(edit({id:'past-calculus'}),/Completed and past/);
  await assert.rejects(edit({expectedRevision:0}),/Calendar changed/);
  const flexible=await edit({id:'future-calculus',start:'2026-10-20T14:00:00-04:00',end:'2026-10-20T15:00:00-04:00'});
  await services.applyScheduleChanges({proposalId:flexible.proposal!.id,approved:true});
  assert.equal(store.read().sessions.filter(x=>x.id==='future-calculus').length,1);
  assert.equal(store.read().sessions.find(x=>x.id==='future-calculus')!.mode,'timed');
  await assert.rejects(edit({kind:'commitment',id:'work'}),/Confirm/);
  await edit({kind:'commitment',id:'work',title:'Updated shift',start:'2026-10-21T18:00:00-04:00',end:'2026-10-21T20:00:00-04:00',confirmed:true});
  assert.equal(store.read().commitments.find(x=>x.id==='work')!.title,'Updated shift');
  await edit({kind:'assessment',id:'midterm-calculus',start:'2026-10-23T11:00:00-04:00',end:'2026-10-23T13:00:00-04:00',confirmed:true});
  assert.equal(store.read().assessments.find(x=>x.id==='midterm-calculus')!.start,'2026-10-23T11:00:00-04:00');
  assert.deepEqual(store.read().logs,before.logs);assert.deepEqual(store.read().sessions.filter(x=>x.status==='completed'),before.sessions.filter(x=>x.status==='completed'));
  assert.deepEqual((await openStore(path)).read().sessions,store.read().sessions);
  assert.equal(localEventTime('2026-10-19','14:00','America/Toronto'),'2026-10-19T18:00:00.000Z');
  assert.equal(localEventTime('2026-11-02','14:00','America/Toronto'),'2026-11-02T19:00:00.000Z');
  assert.equal(calendarTimestamp('2026-10-19T22:00:00.000Z','America/Toronto'),'2026-10-19T18:00:00-04:00');
  const {buildMorningBriefing}=await import('../server/features/accountability/services');assert.equal(buildMorningBriefing(snapshot,snapshot.today).todaySessions.find(s=>s.id==='today-calculus')!.time,'18:00');
  assert.throws(()=>localEventTime('2026-03-08','02:30','America/Toronto'),/daylight-saving/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('check-in persists, approval protects history, and stale proposals cannot apply', async () => {
  const directory=await mkdtemp(join(tmpdir(),'motion-test-'));
  try {
    const path=join(directory,'db.json');
    const store=await openStore(path); const services=createServices(store);
    const before=store.read();
    const result=await services.submitCheckIn({date:before.today,confidence:{calculus:1},note:'Missed study',reports:[{sessionId:'today-calculus',actualMinutes:0,status:'missed'}]});
    assert.equal(store.read().courses[0].confidence,1);
    assert.equal(result.proposal.severity,'major');
    assert.deepEqual(store.read().sessions.find(s=>s.id==='future-calculus'),before.sessions.find(s=>s.id==='future-calculus'));
    await assert.rejects(services.applyScheduleChanges({proposalId:result.proposal.id,approved:false}),/Approve/);
    await services.applyScheduleChanges({proposalId:result.proposal.id,approved:true});
    assert.ok(store.read().sessions.some(s=>s.courseId==='calculus' && s.title==='Catch-up study'));
    await services.applyScheduleChanges({proposalId:result.proposal.id,approved:true});
    assert.deepEqual(store.read().sessions.filter(s=>s.status==='completed'),before.sessions.filter(s=>s.status==='completed'));
    assert.deepEqual(store.read().logs.slice(0,4),before.logs);
    const stale=await services.previewScheduleChanges({reason:'test stale'});
    await services.updateStudentProfile({patch:{name:'Alex Updated'}});
    await assert.rejects(services.applyScheduleChanges({proposalId:stale.id,approved:true}),/State changed/);
    const reopened=await openStore(path);
    assert.equal(reopened.read().profile.name,'Alex Updated');
    assert.equal(reopened.read().checkIns.length,1);
    const snapshot=store.read();
    await assert.rejects(services.submitCheckIn({date:before.today,confidence:{unknown:1},note:'invalid',reports:[{sessionId:'today-cs',actualMinutes:30,status:'completed'}]}));
    assert.deepEqual(store.read(),snapshot,'failed compound check-in rolls back');
  } finally { await rm(directory,{recursive:true,force:true}); }
});
test('all planner contracts are wired and callable; inputs reject invalid values', async () => {
  const directory=await mkdtemp(join(tmpdir(),'motion-contract-'));
  try {
    const services=createServices(await openStore(join(directory,'db.json')));
    assert.equal(Object.keys(services).length,27);
    assert.equal(Object.keys(schemas).length,27);
    const context=await services.getStudentContext({});
    assert.equal(context.courses.length,4);
    assert.equal((await services.getSchedule({start:context.today,end:context.today})).sessions.length,4);
    assert.equal((await services.getAcademicProgress({})).completedMinutes,180);
    assert.equal((await services.getDailyBriefing({date:context.today})).plannedMinutes,180);
    const previousKey=process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try { await assert.rejects(services.importSyllabus({filename:'sample.pdf',pdfBase64:'JVBERi0='}), /OPENAI_API_KEY/); }
    finally { if(previousKey!==undefined)process.env.OPENAI_API_KEY=previousKey; }
    await services.updateStudentProfile({patch:{preferredSessionMinutes:30}});
    await services.updateAvailability({availability:context.availability});
    assert.equal((await services.recordGrade({assessmentId:'quiz-calculus',gradePercent:88})).gradePercent,88);
    await services.updateAcademicGoal({goalId:'goal-calculus',targetGrade:90,weeklyMinutes:300});
    assert.equal((await services.logStudySession({sessionId:'today-cs',actualMinutes:40,status:'completed'})).actualMinutes,40);
    assert.equal((await services.generateSemesterPlan({start:context.profile.semesterStart,end:context.profile.semesterEnd})).status,'pending');
    assert.equal(schemas.recordGrade.safeParse({assessmentId:'quiz-calculus',gradePercent:101}).success,false);
    assert.equal(schemas.getSchedule.safeParse({start:'2026-10-30',end:'2026-10-01'}).success,false);
    assert.equal(schemas.logStudySession.safeParse({sessionId:'x',actualMinutes:20,status:'missed'}).success,false);
  } finally { await rm(directory,{recursive:true,force:true}); }
});


test('legacy migration, semester isolation and file edits preserve existing records',async()=>{
 const {writeFile,readFile}=await import('node:fs/promises');const {createSeed}=await import('../server/core/seed');
 const directory=await mkdtemp(join(tmpdir(),'motion-migration-'));
 try{
 const path=join(directory,'db.json');const seed=createSeed();const legacy={...seed} as Partial<typeof seed>;delete legacy.semester;delete legacy.documents;await writeFile(path,JSON.stringify(legacy));
 const store=await openStore(path);const services=createServices(store);const fall=store.read();assert.deepEqual(fall.logs,seed.logs);
 const winter=await services.createSemester({label:'Winter 2027',start:'2027-01-04',end:'2027-04-30'});await services.selectSemester({id:winter.id});
 assert.equal(store.read().courses.length,0);assert.equal((await services.getAcademicProgress({})).averageGrade,0);assert.match((await services.getDailyBriefing({date:'2027-01-04'})).text,/adding a course/);
 const staleServices=createServices(store.scope(fall.semester.id));await assert.rejects(staleServices.saveCourse({name:'Wrong term',code:'X',color:'#123456',difficulty:2,confidence:3,targetGrade:80}),/Semester changed/);
 const course=await services.saveCourse({name:'Chemistry',code:'CHEM 101',color:'#123456',difficulty:3,confidence:3,targetGrade:85});
 const assessment=await services.saveAssessment({courseId:course.id,title:'Lab report',dueDate:'2027-02-01',weightPercent:20});await services.saveAssessment({...assessment,dueDate:'2027-02-08'});
 const doc=await services.saveDocument({courseId:course.id,title:'Syllabus',filename:'sample.txt',base64:Buffer.from('Original').toString('base64')});
 await services.saveDocument({id:doc.id,courseId:course.id,title:'Updated syllabus',filename:'replacement.txt',base64:Buffer.from('Replacement').toString('base64')});
 assert.equal(store.read().documents[0].filename,'replacement.txt');assert.equal(await readFile(join(store.uploadDirectory,(store.read().documents[0] as typeof doc & {blob:string}).blob),'utf8'),'Replacement');await services.removeDocument({id:doc.id});assert.equal(store.read().assessments.length,1);
 await assert.rejects(services.updateAvailability({availability:[{id:'1',weekday:1,startTime:'14:00',endTime:'16:00'},{id:'2',weekday:1,startTime:'15:00',endTime:'17:00'}]}),/overlap/);
 await services.selectSemester({id:fall.semester.id});assert.deepEqual(store.read().logs,fall.logs);assert.deepEqual(store.read().courses,fall.courses);
 const reopened=await openStore(path);await reopened.select(winter.id);assert.equal(reopened.read().assessments[0].dueDate,'2027-02-08');assert.equal(JSON.parse(await readFile(path,'utf8')).version,2);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('hourly layout uses local time, separates flexible tasks and lays out overlaps',async()=>{
 const {timedBlocks}=await import('../src/features/academic-ui/calendarLayout');const {createSeed}=await import('../server/core/seed');const s=createSeed();
 const {wallClock}=await import('../src/features/academic-ui/calendarLayout');assert.equal(wallClock('2026-10-19T22:00:00.000Z',s.profile.timezone),'18:00');
 const blocks=timedBlocks(s,'2026-10-19');assert.equal(blocks.length,4);assert.equal(blocks[0].start,14*60);assert.equal(blocks[0].end,14*60+45);
 assert.equal(timedBlocks(s,'2026-10-20').some(b=>b.kind==='Study'),false);
 s.commitments.push({id:'overlap',title:'Meeting',start:'2026-10-19T18:15:00Z',end:'2026-10-19T19:00:00Z'});
 const overlap=timedBlocks(s,'2026-10-19');assert.equal(overlap.find(b=>b.id==='today-calculus')?.lanes,2);assert.equal(overlap.find(b=>b.id==='overlap')?.lane,1);
 s.commitments.push({id:'overnight',title:'Travel',start:'2026-10-19T23:00:00-04:00',end:'2026-10-20T01:00:00-04:00'});
 assert.equal(timedBlocks(s,'2026-10-19').find(b=>b.id==='overnight')?.end,1440);assert.equal(timedBlocks(s,'2026-10-20').find(b=>b.id==='overnight')?.start,0);
});


test('commitments validate timestamps, persist in the active semester and preserve schedules',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'motion-commitment-'));
 try{
  const path=join(directory,'db.json');const store=await openStore(path);const services=createServices(store);const before=store.read();
  const input={title:'  Campus shift  ',start:'2026-10-22T14:00:00-04:00',end:'2026-10-22T16:00:00-04:00'};
  const saved=await services.addCommitment(input);assert.ok(saved.id);assert.equal(saved.title,'Campus shift');
  assert.ok((await services.getSchedule({start:'2026-10-22',end:'2026-10-22'})).commitments.some(c=>c.id===saved.id));
  assert.deepEqual(store.read().sessions,before.sessions);assert.deepEqual(store.read().logs,before.logs);
  const snapshot=store.read();
  for(const invalid of [{...input,title:' '},{...input,start:'2026-10-22T14:00:00'},{...input,end:'2026-10-22T17:00:00Z'}])await assert.rejects(services.addCommitment(invalid));
  assert.deepEqual(store.read(),snapshot);
  const other=await services.createSemester({label:'Winter 2027',start:'2027-01-01',end:'2027-04-30'});await services.selectSemester({id:other.id});assert.equal(store.read().commitments.length,0);
  await assert.rejects(createServices(store.scope(before.semester.id)).addCommitment(input),/Semester changed/);
  await services.selectSemester({id:before.semester.id});const reopened=await openStore(path);assert.ok(reopened.read().commitments.some(c=>c.id===saved.id));
 }finally{await rm(directory,{recursive:true,force:true});}
});


import { createSeed } from '../server/core/seed';
import { timedBlocks } from '../src/features/academic-ui/calendarLayout';
import { allocate, priority, validateSchedule } from '../server/features/academic/engine';
import { preview, apply } from '../server/features/academic/services';
import type { StudentContext, ScheduleChangeProposal, StudySession } from '../shared/types';
function smallState(): StudentContext {
  const s=createSeed(); s.sessions=[]; s.logs=[]; s.commitments=[];
  s.profile.semesterEnd='2026-10-25'; s.profile.preferredSessionMinutes=45;
  s.availability=Array.from({length:7},(_,i)=>({id:String(i),weekday:i+1,startTime:'14:00',endTime:'16:00'}));
  return s;
}
function commitDraft(s: StudentContext, p: ScheduleChangeProposal, approved=true) { s.revision++; return apply(s,p.id,approved); }

test('weighted allocations are deterministic, fair, capacity-aware and respect priority signals',()=>{
  const s=smallState();
  s.commitments=[{id:'work',title:'Work',start:'2026-10-19T14:00:00-04:00',end:'2026-10-19T15:00:00-04:00'}];
  const a=allocate(s,s.today,s.profile.semesterEnd), b=allocate(structuredClone(s),s.today,s.profile.semesterEnd);
  assert.deepEqual(a,b); assert.ok(a.unscheduledMinutes>0);
  assert.ok(s.courses.every(c=>a.sessions.some(x=>x.courseId===c.id)));
  validateSchedule(s,a.sessions,new Set(a.sessions.map(x=>x.date)));
  const c=s.courses[0], baseline=priority(s,c,s.today);
  assert.ok(priority(s,{...c,difficulty:5},s.today)>baseline);
  assert.ok(priority(s,{...c,confidence:1},s.today)>baseline);
  assert.ok(priority(s,{...c,currentGrade:40},s.today)>baseline);
  s.assessments.find(a=>a.id==='midterm-calculus')!.dueDate=s.today;
  assert.ok(priority(s,c,s.today)>baseline);
  const noRoom=structuredClone(s);noRoom.availability=[];
  const blocked=allocate(noRoom,s.today,s.profile.semesterEnd);
  assert.equal(blocked.sessions.length,0);
  assert.equal(blocked.unscheduledMinutes,s.courses.reduce((n,c)=>n+Math.ceil(240*(1+(priority(noRoom,c,s.today)-1)/30)),0));
});

test('recovery accounts for missed/shortened work once and previews preserve history',()=>{
  const s=smallState();s.goals.forEach(g=>g.weeklyMinutes=0);
  s.sessions=[{id:'short',courseId:'calculus',date:s.today,durationMinutes:45,status:'completed',mode:'flexible',title:'Study'}, {id:'miss',courseId:'cs',date:'2026-10-18',durationMinutes:30,status:'missed',mode:'flexible',title:'Study'}];
  s.logs=[{id:'short-log',sessionId:'short',date:s.today,actualMinutes:20,status:'completed'}, {id:'miss-log',sessionId:'miss',date:s.today,actualMinutes:0,status:'missed'}];
  const history=structuredClone(s.sessions), logs=structuredClone(s.logs);
  const p=preview(s,'reports');assert.deepEqual(s.sessions,history);assert.equal(p.changes.reduce((n,c)=>n+(c.after?.durationMinutes||0),0),55);
  commitDraft(s,p);
  assert.deepEqual(s.sessions.slice(0,2),history);assert.deepEqual(s.logs,logs);
  assert.equal(preview(s,'same state').changes.length,0);
  const recovery=s.sessions.find(x=>x.title==='Catch-up study')!;
  recovery.status='completed';s.logs.push({id:'done',sessionId:recovery.id,date:s.today,actualMinutes:recovery.durationMinutes,status:'completed'});
  const again=preview(s,'recovery completed');commitDraft(s,again);
  assert.equal(s.sessions.filter(x=>x.status==='planned').reduce((n,x)=>n+x.durationMinutes,0),55-recovery.durationMinutes);
});

test('minor moves, major approval, nullable changes, idempotency and atomic validation',()=>{
  const s=smallState();s.goals.forEach(g=>g.weeklyMinutes=0);
  const original: StudySession={id:'move',courseId:'calculus',date:'2026-10-20',mode:'timed',start:'2026-10-20T14:00:00-04:00',end:'2026-10-20T14:45:00-04:00',durationMinutes:45,status:'planned',title:'Study'};
  s.sessions=[original];
  // Match the exact Tuesday-only goal demand, then shift availability by 15m.
  s.profile.semesterStart='2026-10-20';s.profile.semesterEnd='2026-10-20';
  const score=priority(s,s.courses[0],'2026-10-20');
  s.goals[0].weeklyMinutes=Math.floor(45*7/(1+(score-1)/30));
  s.availability=[{id:'tue',weekday:2,startTime:'14:15',endTime:'15:00'}];
  const p=preview(s,'availability');assert.equal(p.severity,'minor');assert.equal(p.changes.length,1);
  commitDraft(s,p,false);assert.equal(s.sessions[0].id,'move');assert.equal(p.status,'applied');
  apply(s,p.id,false);assert.equal(s.sessions.length,1);
  const remove=preview(s,'remove'); // Set goal to zero to produce a removal.
  s.goals[0].weeklyMinutes=0;
  const removal=preview(s,'no remaining goal');s.revision++;
  assert.throws(()=>apply(s,removal.id,false),/Approve/);apply(s,removal.id,true);s.revision++;assert.equal(s.sessions.length,0);
  assert.throws(()=>apply(s,remove.id,true),/State changed/);
  const invalid: ScheduleChangeProposal={id:'bad',sourceRevision:s.revision,reason:'bad',severity:'major',status:'pending',unscheduledMinutes:0,changes:[{id:'bad-change',sessionId:'new',before:null,after:{...original,id:'new'},reason:'bad'}]};
  s.proposals.push(invalid);const before=structuredClone(s.sessions);
  assert.throws(()=>apply(s,'bad',true),/overlap|availability/);assert.deepEqual(s.sessions,before);assert.equal(invalid.status,'pending');
});

test('semester range uses the shared allocator and regeneration adds no duplicates',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'motion-engine-'));
  try {
    const store=await openStore(join(directory,'db.json'));const services=createServices(store);
    const p=await services.generateSemesterPlan({start:'2026-10-22',end:'2026-10-24'});
    assert.ok(p.changes.length>0);
    assert.ok(p.changes.every(c=>!c.after || c.after.date>='2026-10-22' && c.after.date<='2026-10-24'));
    await assert.rejects(services.applyScheduleChanges({proposalId:p.id,approved:false}),/Approve/);
    await services.applyScheduleChanges({proposalId:p.id,approved:true});
    const again=await services.generateSemesterPlan({start:'2026-10-22',end:'2026-10-24'});
    assert.equal(again.changes.length,0);assert.equal(again.severity,'minor');
    await services.applyScheduleChanges({proposalId:again.id,approved:false});
    const reduced=await services.updateAvailability({availability:[]});assert.equal(reduced.length,0);
    const voice=await services.previewScheduleChanges({reason:'VoiceOS: availability changed'});
    assert.ok(voice.unscheduledMinutes>0);assert.equal(voice.severity,'major');
    await services.applyScheduleChanges({proposalId:voice.id,approved:true});
    assert.equal(store.read().sessions.filter(x=>x.status==='planned' && x.date>=store.read().today).length,0);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('fragmented capacity yields flexible allocations and local timezone survives DST',()=>{
  const s=smallState();s.courses=s.courses.slice(0,1);s.goals=s.goals.slice(0,1);s.goals[0].weeklyMinutes=240;
  s.today='2026-11-02';s.profile.semesterStart=s.today;s.profile.semesterEnd=s.today;
  s.availability=[{id:'mon',weekday:1,startTime:'14:00',endTime:'15:00'}];
  s.commitments=[{id:'break',title:'Break',start:'2026-11-02T14:20:00-05:00',end:'2026-11-02T14:40:00-05:00'}];
  const result=allocate(s,s.today,s.today);
  assert.equal(result.sessions.reduce((n,x)=>n+x.durationMinutes,0),40);
  assert.ok(result.sessions.some(x=>x.mode==='flexible'));
  validateSchedule(s,result.sessions,new Set([s.today]));
  s.commitments=[];
  const full=allocate(s,s.today,s.today);
  const timed=full.sessions.find(x=>x.mode==='timed')!;
  assert.equal(timed.mode==='timed' && timed.start,'2026-11-02T19:00:00.000Z');
  const baseline=full.sessions.reduce((n,x)=>n+x.durationMinutes,0);
  s.goals[0].weeklyMinutes=30;
  assert.ok(allocate(s,s.today,s.today).sessions.reduce((n,x)=>n+x.durationMinutes,0)<baseline);

});

test('timed demo assessments appear in hourly layout, block study capacity, and prioritize pre-exam prep',()=>{
  const s=createSeed();
  const expected = [
    { id: 'midterm-calculus', date: '2026-10-23', startMin: 10*60, endMin: 12*60 },
    { id: 'midterm-cs', date: '2026-10-24', startMin: 13*60, endMin: 15*60 },
    { id: 'midterm-psych', date: '2026-10-25', startMin: 10*60, endMin: 11*60+30 },
    { id: 'midterm-physics', date: '2026-10-26', startMin: 14*60, endMin: 16*60 }
  ];
  for (const e of expected) {
    const a = s.assessments.find(x => x.id === e.id);
    assert.ok(a?.start && a?.end, `${e.id} must have sample start and end`);
    const blocks = timedBlocks(s, e.date);
    const blk = blocks.find(b => b.id === e.id && b.kind === 'Assessment');
    assert.ok(blk, `${e.id} must appear in timedBlocks on ${e.date}`);
    assert.equal(blk.start, e.startMin);
    assert.equal(blk.end, e.endMin);
  }
  // Untimed assessments must not have fabricated start/end times
  assert.ok(s.assessments.filter(a => !a.id.startsWith('midterm-')).every(a => !a.start && !a.end));

  // Engine treats timed assessment windows as fixed unavailable time and prioritizes prep before the exam
  s.sessions = [];
  s.availability = Array.from({ length: 7 }, (_, i) => ({ id: `av-${i}`, weekday: i + 1, startTime: '09:00', endTime: '20:00' }));
  const plan = allocate(s, '2026-10-23', '2026-10-26');
  validateSchedule(s, plan.sessions, new Set(['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26']));
  for (const e of expected) {
    const a = s.assessments.find(x => x.id === e.id)!;
    const aStart = Date.parse(a.start!), aEnd = Date.parse(a.end!);
    const timedOnDay = plan.sessions.filter(x => x.date === e.date && x.mode === 'timed');
    for (const sess of timedOnDay) {
      if (sess.mode !== 'timed') continue;
      const sStart = Date.parse(sess.start), sEnd = Date.parse(sess.end);
      assert.ok(sEnd <= aStart || sStart >= aEnd, `study session ${sess.id} must not overlap timed assessment ${e.id}`);
      if (sess.assessmentId === e.id) {
        assert.ok(sEnd <= aStart, `prep for ${e.id} on exam day must finish before exam starts`);
      }
    }
  }
});

test('openStore non-destructively backfills demo midterm times on existing DB without fabricating imported syllabus times', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-backfill-'));
  try {
    const dbPath = join(dir, 'db.json');
    // Simulate an existing persisted v2 database created before midterm times existed
    const legacySeed = createSeed();
    for (const a of legacySeed.assessments) { delete a.start; delete a.end; }
    legacySeed.assessments.push({ id: 'imported-uuid-1', courseId: 'calculus', title: 'Imported Essay', dueDate: '2026-11-10', weightPercent: 15, gradePercent: null });
    legacySeed.commitments.push({ id: 'custom-c', title: 'Custom commitment', start: '2026-10-22T18:00:00-04:00', end: '2026-10-22T20:00:00-04:00' });
    const v2 = { version: 2, activeId: 'fall-2026', revision: 7, terms: { 'fall-2026': { ...legacySeed, revision: 7 } } };
    const { writeFile } = await import('node:fs/promises');
    await writeFile(dbPath, JSON.stringify(v2, null, 2));

    const store = await openStore(dbPath);
    const ctx = store.read();
    assert.equal(ctx.revision, 7);
    assert.ok(ctx.commitments.some(c => c.id === 'custom-c'), 'existing commitments preserved');
    assert.equal(ctx.assessments.find(a => a.id === 'midterm-calculus')?.start, '2026-10-23T10:00:00-04:00');
    assert.equal(ctx.assessments.find(a => a.id === 'midterm-cs')?.start, '2026-10-24T13:00:00-04:00');
    assert.equal(ctx.assessments.find(a => a.id === 'midterm-psych')?.end, '2026-10-25T11:30:00-04:00');
    assert.equal(ctx.assessments.find(a => a.id === 'midterm-physics')?.end, '2026-10-26T16:00:00-04:00');
    const imported = ctx.assessments.find(a => a.id === 'imported-uuid-1');
    assert.ok(imported && !imported.start && !imported.end, 'imported syllabus assessment must not get fabricated times');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('privacy actions check revision, remove linked files and leave a clean planner across restarts',async()=>{
 const {readdir}=await import('node:fs/promises');
 const dir=await mkdtemp(join(tmpdir(),'motion-erase-'));
 try{
  const path=join(dir,'db.json'),store=await openStore(path),api=createServices(store);
  const initial=store.read();
  await api.updateWorkspace({theme:'dark',companion:true});
  assert.equal(store.read().revision,initial.revision);
  await api.saveDocument({courseId:'calculus',title:'Test',filename:'test.txt',base64:'aGk='});
  const before=store.read(),input={kind:'course' as const,id:'calculus',revision:before.revision};
  await assert.rejects(store.erase({...input,revision:initial.revision}),/planner changed/);
  await api.requestDeletion(input);
  assert.equal(store.read().courses.length,4);
  assert.equal(store.read().deletionRequest?.id,'calculus');
  await store.erase(input);
  const after=store.read();
  assert.equal(after.courses.length,3);
  assert.equal(after.deletionRequest,undefined);
  assert.ok([...after.goals,...after.assessments,...after.sessions,...after.documents].every(x=>x.courseId!=='calculus'));
  assert.ok(after.logs.every(l=>after.sessions.some(s=>s.id===l.sessionId)));
  assert.deepEqual(await readdir(store.uploadDirectory),[]);
  const winter=await store.create({label:'Winter',start:'2027-01-01',end:'2027-04-30'});
  await store.erase({kind:'semester',id:initial.semester.id,revision:store.read().revision});
  assert.equal(store.read().semester.id,winter.id);
  assert.equal(store.read().preferences?.theme,'dark');
  await store.create({label:'Fall',start:'2027-09-01',end:'2027-12-31'});
  await store.erase({kind:'all',id:winter.id,revision:store.read().revision});
  const reopened=await openStore(path);
  assert.equal(reopened.list().length,1);
  assert.notEqual(reopened.read().profile.id,initial.profile.id);
  assert.equal(reopened.read().preferences,undefined);
  assert.equal(reopened.read().courses.length,0);
 }finally{await rm(dir,{recursive:true,force:true})}
});

test('private planner requires a session, revokes cookies on logout and keeps erasure browser-only',async()=>{
 const {mountAuth,passwordKey}=await import('../server/core/auth');
 const {default:express}=await import('express');
 const salt='b'.repeat(32),password='test-only-sample',original=process.env.MOTION_ADMIN_HASH;
 const token=process.env.MOTION_MCP_TOKEN;
 const app=express();
 app.use(express.json());
 process.env.MOTION_ADMIN_HASH=salt+':'+(await passwordKey(password,salt)).toString('hex');
 process.env.MOTION_MCP_TOKEN='test-only-token';
 mountAuth(app);
 app.use('/api',(_,res)=>res.sendStatus(204));
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise(resolve=>server.once('listening',resolve));
  const addr=server.address() as import('node:net').AddressInfo;
  const post=(path:string,body={},headers:Record<string,string>={})=>fetch('http://127.0.0.1:'+addr.port+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  assert.equal((await post('documents/sample')).status,401);
  assert.equal((await post('login',{username:'admin',password:'wrong'})).status,401);
  const login=await post('login',{username:'admin',password});
  assert.equal(login.status,204);
  const raw=login.headers.get('set-cookie')!;
  assert.match(raw,/HttpOnly/);
  const browser={cookie:raw.split(';')[0]};
  const machine={authorization:'Bearer test-only-token'};
  assert.equal((await post('services/getStudentContext',{},machine)).status,204);
  assert.equal((await post('erase',{},machine)).status,401);
  assert.equal((await post('erase',{},browser)).status,204);
  await post('logout',{},browser);
  assert.equal((await post('services/getStudentContext',{},browser)).status,401);
 }finally{
  server.close();
  if(original===undefined)delete process.env.MOTION_ADMIN_HASH;else process.env.MOTION_ADMIN_HASH=original;
  if(token===undefined)delete process.env.MOTION_MCP_TOKEN;else process.env.MOTION_MCP_TOKEN=token;
 }
});
