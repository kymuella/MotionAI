import {onErase} from './privacy';
import {Router,type Request} from 'express';
import {createHash,randomBytes} from 'node:crypto';
import {z} from 'zod';
import type {Store} from './store';
import {calendarEvents,calendarICS,externalEventId,type ExportEvent} from './calendarExport';
import { siteRoutes } from '../../shared/siteRoutes';

type Provider='google'|'outlook';
type Link={access:string;refresh:string;expires:number;calendarId:string;events:Map<string,{id:string;fingerprint:string}>;revision:number;lastSync?:string;error?:string;running?:Promise<unknown>};
type Session={expires:number;semesterId:string;links:Partial<Record<Provider,Link>>;oauth?:{state:string;provider:Provider;verifier:string;expires:number}};
const endpoints={google:{authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',scope:'https://www.googleapis.com/auth/calendar.app.created'},outlook:{authorize:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',token:'https://login.microsoftonline.com/common/oauth2/v2.0/token',scope:'offline_access https://graph.microsoft.com/Calendars.ReadWrite'}};
const providerSchema=z.enum(['google','outlook']);
export function calendarConnections(store:Store,request:typeof fetch=fetch){
 const router=Router(),sessions=new Map<string,Session>();
 onErase(()=>{sessions.clear()});
 const base=()=>{const value=process.env.PUBLIC_APP_URL||process.env.RENDER_EXTERNAL_URL||(process.env.NODE_ENV==='production'?'':'http://127.0.0.1:5173');return value.replace(/\/$/,'');};
 const credentials=(provider:Provider)=>({client_id:process.env[provider==='google'?'GOOGLE_CALENDAR_CLIENT_ID':'OUTLOOK_CALENDAR_CLIENT_ID']||'',client_secret:process.env[provider==='google'?'GOOGLE_CALENDAR_CLIENT_SECRET':'OUTLOOK_CALENDAR_CLIENT_SECRET']||''});
 const configured=(provider:Provider)=>!!(base()&&credentials(provider).client_id&&credentials(provider).client_secret);
 function session(req:Request,create=false){
  for(const [id,s] of sessions)if(s.expires<Date.now())sessions.delete(id);
  const id=req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith('motion_calendar='))?.slice('motion_calendar='.length);
  const found=id?sessions.get(id):undefined;if(found)return {id:id!,value:found};
  if(!create)return null;if(sessions.size>=100)throw new Error('Calendar connections are busy. Try again later.');
  const key=randomBytes(32).toString('hex'),value:Session={expires:Date.now()+8*3600000,semesterId:'',links:{}};sessions.set(key,value);return {id:key,value};
 }
 function sameOrigin(req:Request){if(!base()||req.get('Origin')!==new URL(base()).origin)throw new Error('Open calendar settings from MotionAI to continue.');}
 async function token(provider:Provider,form:Record<string,string>){
  const response=await request(endpoints[provider].token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...credentials(provider),...form}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('Calendar authorization expired or was denied. Connect again.');
  const data=await response.json() as {access_token?:string;refresh_token?:string;expires_in?:number};if(!data.access_token)throw new Error('Calendar authorization returned no access token.');return data;
 }
 async function api(provider:Provider,link:Link,path:string,method='GET',body?:unknown){
  if(link.expires<Date.now()+60000){if(!link.refresh)throw new Error('Connect again to renew calendar permissions.');const fresh=await token(provider,{grant_type:'refresh_token',refresh_token:link.refresh});link.access=fresh.access_token!;link.refresh=fresh.refresh_token||link.refresh;link.expires=Date.now()+(fresh.expires_in||3600)*1000;}
  const root=provider==='google'?'https://www.googleapis.com/calendar/v3':'https://graph.microsoft.com/v1.0';
  return request(root+path,{method,headers:{Authorization:`Bearer ${link.access}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 }
 async function checked(response:Response):Promise<Record<string,unknown>>{if(!response.ok)throw new Error(`Calendar request failed (${response.status}). Reconnect if permissions have expired.`);return response.status===204?{}:response.json() as Promise<Record<string,unknown>>;}
 function payload(provider:Provider,e:ExportEvent){
  if(provider==='google')return {summary:e.title,description:e.notes,start:e.allDay?{date:e.start}:{dateTime:e.start},end:e.allDay?{date:e.end}:{dateTime:e.end}};
  return {subject:e.title,body:{contentType:'text',content:e.notes},isAllDay:e.allDay,start:{dateTime:e.allDay?`${e.start}T00:00:00`:new Date(e.start).toISOString().slice(0,-1),timeZone:'UTC'},end:{dateTime:e.allDay?`${e.end}T00:00:00`:new Date(e.end).toISOString().slice(0,-1),timeZone:'UTC'}};
 }
 async function sync(provider:Provider,s:Session){
  const link=s.links[provider];if(!link)throw new Error('Connect this calendar first.');
  if(link.running)return link.running;
  const work=(async()=>{
   try{
    const ctx=store.scope(s.semesterId).read(),events=calendarEvents(ctx);const current=new Set(events.map(e=>e.key));let processed=0,pending=0;
    if(!link.calendarId){const result=await checked(await api(provider,link,provider==='google'?'/calendars':'/me/calendars','POST',provider==='google'?{summary:`MotionAI — ${ctx.semester.label}`,timeZone:ctx.profile.timezone}:{name:`MotionAI — ${ctx.semester.label}`}));if(typeof result.id!=='string')throw new Error('Calendar creation returned no ID.');link.calendarId=result.id;}
    const root=provider==='google'?`/calendars/${encodeURIComponent(link.calendarId)}/events`:`/me/calendars/${encodeURIComponent(link.calendarId)}/events`;
    for(const e of events){
     const body=payload(provider,e),fingerprint=JSON.stringify(body),old=link.events.get(e.key);if(old?.fingerprint===fingerprint)continue;if(processed>=30){pending++;continue;}
     let id=old?.id||(provider==='google'?externalEventId(s.semesterId,e.key):'');
     let response=await api(provider,link,old?`${root}/${encodeURIComponent(id)}`:root,old?'PATCH':'POST',old?body:{...body,...(provider==='google'?{id}:{transactionId:externalEventId(s.semesterId,e.key).slice(0,32)})});
     if(provider==='google'&&!old&&response.status===409)response=await api(provider,link,`${root}/${encodeURIComponent(id)}`,'PATCH',body);
     if(old&&response.status===404)response=await api(provider,link,root,'POST',{...body,...(provider==='google'?{id}:{})});
     const saved=await checked(response);id=typeof saved.id==='string'?saved.id:id;if(!id)throw new Error('Calendar event returned no ID.');link.events.set(e.key,{id,fingerprint});processed++;
    }
    // Delete only events previously created by this connection, never personal events.
    for(const [key,event] of link.events){if(current.has(key))continue;if(processed>=30){pending++;continue;}const response=await api(provider,link,`${root}/${encodeURIComponent(event.id)}`,'DELETE');if(!response.ok&&response.status!==404&&response.status!==410)await checked(response);link.events.delete(key);processed++;}
    if(!pending){link.revision=ctx.revision;link.lastSync=new Date().toISOString();}link.error=undefined;return {processed,pending,lastSync:link.lastSync};
   }catch(error){link.error=error instanceof Error?error.message:'Calendar sync failed.';throw error;}
  })();link.running=work;try{return await work;}finally{link.running=undefined;}
 }
 router.get('/status',(req,res)=>{const s=session(req)?.value;res.setHeader('Cache-Control','no-store');res.json({providers:(['google','outlook'] as Provider[]).map(provider=>{const link=s?.links[provider];return {provider,configured:configured(provider),connected:!!link,semesterId:s?.semesterId,lastSync:link?.lastSync,error:link?.error,syncedRevision:link?.revision??-1};})});});
 router.post('/connect',async(req,res,next)=>{try{sameOrigin(req);const {provider,semesterId}=z.object({provider:providerSchema,semesterId:z.string().min(1)}).parse(req.body);if(!configured(provider))throw new Error('Calendar connection requires server setup.');store.scope(semesterId).read();const entry=session(req,true)!;if(entry.value.semesterId&&entry.value.semesterId!==semesterId&&Object.keys(entry.value.links).length)throw new Error('Disconnect your current semester calendar before connecting another semester.');entry.value.semesterId=semesterId;const state=randomBytes(32).toString('hex'),verifier=randomBytes(48).toString('base64url');entry.value.oauth={state,provider,verifier,expires:Date.now()+600000};res.cookie('motion_calendar',entry.id,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*3600000,path:'/api/calendar'});const params=new URLSearchParams({client_id:credentials(provider).client_id,redirect_uri:`${base()}/api/calendar/callback/${provider}`,response_type:'code',scope:endpoints[provider].scope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',...(provider==='google'?{access_type:'offline',prompt:'consent'}:{prompt:'select_account'})});res.json({url:`${endpoints[provider].authorize}?${params}`});}catch(e){next(e);}});
 router.get('/callback/:provider',async(req,res)=>{try{const provider=providerSchema.parse(req.params.provider),s=session(req)?.value,oauth=s?.oauth;if(!s||!oauth||oauth.provider!==provider||oauth.state!==req.query.state||oauth.expires<Date.now())throw new Error('Invalid or expired calendar authorization.');s.oauth=undefined;if(req.query.error)throw new Error('Calendar permission was not granted.');const code=z.string().min(1).parse(req.query.code);store.scope(s.semesterId).read();const data=await token(provider,{grant_type:'authorization_code',code,code_verifier:oauth.verifier,redirect_uri:`${base()}/api/calendar/callback/${provider}`});s.links[provider]={access:data.access_token!,refresh:data.refresh_token||'',expires:Date.now()+(data.expires_in||3600)*1000,calendarId:'',events:new Map(),revision:-1};res.redirect(base() + siteRoutes.planner + '?calendar=connected');}catch{res.redirect(base() + siteRoutes.planner + '?calendar=permission_failed');}});
 router.post('/sync',async(req,res,next)=>{try{sameOrigin(req);const {provider,semesterId}=z.object({provider:providerSchema,semesterId:z.string()}).parse(req.body),s=session(req)?.value;if(!s||s.semesterId!==semesterId)throw new Error('Connect this semester calendar first.');res.json(await sync(provider,s));}catch(e){next(e);}});
 router.post('/disconnect',(req,res,next)=>{try{sameOrigin(req);const provider=providerSchema.parse(req.body.provider),s=session(req)?.value;if(s?.links[provider]?.running)throw new Error('Wait for the current sync to finish before disconnecting.');if(s)delete s.links[provider];res.json({disconnected:true});}catch(e){next(e);}});
 router.get('/export.ics',(req,res,next)=>{try{const semester=z.string().min(1).parse(req.query.semesterId);res.setHeader('Content-Disposition','attachment; filename="MotionAI.ics"');res.setHeader('Cache-Control','no-store');res.type('text/calendar').send(calendarICS(store.scope(semester).read()));}catch(e){next(e);}});
 return router;
}
