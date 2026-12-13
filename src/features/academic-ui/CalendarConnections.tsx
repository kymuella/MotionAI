import {useEffect,useRef,useState} from 'react';
import type {StudentContext} from '../../../shared/types';
type Provider='google'|'outlook';
type Connection={provider:Provider;configured:boolean;connected:boolean;semesterId?:string;lastSync?:string;error?:string;syncedRevision:number};
async function request(path:string,body?:unknown){const response=await fetch(`/api/calendar/${path}`,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const value=await response.json();if(!response.ok)throw new Error(value.error?.message||'Calendar connection failed.');return value;}
export function CalendarConnections({s,open,onClose}:{s:StudentContext;open:boolean;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),working=useRef(new Set<Provider>());
 const [providers,setProviders]=useState<Connection[]>([]),[busy,setBusy]=useState<Provider[]>([]),[message,setMessage]=useState(()=>new URLSearchParams(location.search).get('calendar')==='permission_failed'?'Calendar permission was denied or expired. Connect again to continue.':'');
 async function refresh(){try{const data=await request('status');if(alive.current)setProviders(data.providers);}catch(e){if(alive.current)setMessage(e instanceof Error?e.message:'Could not load calendar connections.');}}
 useEffect(()=>{alive.current=true;void refresh();const interval=setInterval(()=>void refresh(),30000);return()=>{alive.current=false;clearInterval(interval);};},[]);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();if(!open)dialog.current?.close();},[open]);
 async function sync(provider:Provider){if(working.current.has(provider))return;working.current.add(provider);setBusy([...working.current]);try{const result=await request('sync',{provider,semesterId:s.semester.id});if(alive.current)setMessage(result.pending?`Syncing ${result.pending} more events…`:'Calendar is up to date.');await refresh();}catch(e){if(alive.current)setMessage(e instanceof Error?e.message:'Sync failed.');}finally{working.current.delete(provider);if(alive.current)setBusy([...working.current]);}}
 useEffect(()=>{for(const item of providers)if(item.connected&&item.semesterId===s.semester.id&&item.syncedRevision<s.revision&&!item.error)void sync(item.provider);},[s.revision,providers]);
 async function connect(provider:Provider){try{const result=await request('connect',{provider,semesterId:s.semester.id});window.location.assign(result.url);}catch(e){setMessage(e instanceof Error?e.message:'Could not connect calendar.');}}
 async function disconnect(provider:Provider){try{await request('disconnect',{provider});await refresh();setMessage('Disconnected. Your exported calendar remains in the calendar app.');}catch(e){setMessage(e instanceof Error?e.message:'Could not disconnect.');}}
 return <dialog className="calendar-editor calendar-connections" ref={dialog} aria-labelledby="calendar-connections-title" onCancel={onClose}>
  <div className="section-heading"><h2 id="calendar-connections-title">Connected calendars</h2><button className="text-button" aria-label="Close calendar connections" onClick={onClose}>×</button></div>
  <p className="quiet">Keep a dedicated MotionAI calendar up to date with {s.semester.label}. Dates, durations and event notes sync from MotionAI while this website is open. Edits in your other calendar do not change this planner.</p>
  <p className="quiet">Connecting opens Google or Microsoft’s permission screen. This shared demo exports the current semester’s planner.</p>
  {providers.map(item=><section className="calendar-provider" key={item.provider}><div><strong>{item.provider==='google'?'Google Calendar':'Outlook Calendar'}</strong><small>{!item.configured?'Not enabled on this deployment yet':item.connected?item.semesterId!==s.semester.id?'Connected to another semester':item.lastSync?`Last synced ${new Date(item.lastSync).toLocaleTimeString()}`:'Connected · preparing first sync':'Not connected'}</small>{item.error&&<p className="voice-error">{item.error}</p>}</div><div>{item.connected?<><button className="text-button" disabled={busy.includes(item.provider)} onClick={()=>void disconnect(item.provider)}>Disconnect</button>{item.semesterId===s.semester.id&&<button disabled={busy.includes(item.provider)} onClick={()=>void sync(item.provider)}>{busy.includes(item.provider)?'Syncing…':'Sync now'}</button>}</>:<button disabled={!item.configured} onClick={()=>void connect(item.provider)}>Connect</button>}</div></section>)}
  {!providers.length&&<p className="quiet">Loading connections…</p>}
  <section className="calendar-provider"><div><strong>Apple Calendar & other apps</strong><small>Import a calendar file. This is a snapshot, not automatic sync.</small></div><a className="calendar-export" href={`/api/calendar/export.ics?semesterId=${encodeURIComponent(s.semester.id)}`}>Download .ics</a></section>
  {message&&<p className="notice" role="status">{message}</p>}
  <p className="quiet">Connections expire after eight hours or a server restart. Reconnect to continue syncing. You can also revoke access in your Google or Microsoft account.</p>
 </dialog>;
}
