import {useState,useEffect, type ReactNode, type FormEvent} from 'react';
import {Landscape} from './Landscape';
import {Modal} from './Workflows';
import type {Removal,StudentContext} from '../../../shared/types';
import logo from './primary-horizontal.svg';
import reverse from './reverse-horizontal.svg';
import { plannerEntry, siteRoutes } from '../../../shared/siteRoutes';
import './account.css';

function clearLocal(all:boolean){
  for(const storage of [localStorage,sessionStorage]){
    for(const key of Object.keys(storage)){
      if(all?/^(motion[-:]|mr-motion-)/.test(key):/^motion-(conversation|rem|session):/.test(key))storage.removeItem(key);
    }
  }
}
export async function logout(){
  const result=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  if(!result.ok)throw Error('Sign out failed. Please retry.');
  clearLocal(false);
  location.replace(siteRoutes.home);
}
export function Account({children,page}:{children:ReactNode;page:'login'|'planner'}){
  const [status,set]=useState<'checking'|'ready'|'setup'|'offline'|'signed'>('checking');
  const [visible,show]=useState(false);
  const [pending,wait]=useState(false);
  const [error,report]=useState(() => new URLSearchParams(location.search).get('expired') === '1' ? 'Your session ended. Sign in again.' : '');
  useEffect(()=>{
    let current=true;
    try{document.documentElement.dataset.appearance=localStorage.getItem('motion-appearance')||'original'}catch{}
    fetch('/api/session').then(response => {
      if (!response.ok) throw new Error('Could not check session.');
      return response.json();
    }).then(info => {
      if (!current) return;
      if (page === 'planner' && !info.signedIn) {
        location.replace(plannerEntry(siteRoutes.login, location.search));
      } else if (page === 'login' && info.signedIn) {
        location.replace(plannerEntry(siteRoutes.planner, location.search));
      } else {
        set(info.signedIn ? 'signed' : info.configured ? 'ready' : 'setup');
      }
    }).catch(() => { if (current) set('offline'); });
    const expired = () => {
      clearLocal(false);
      set('checking');
      location.replace(plannerEntry(siteRoutes.login, location.search, true));
    };
    window.addEventListener('motion:expired',expired);
    return ()=>{current=false;window.removeEventListener('motion:expired',expired)};
  },[page]);
  async function login(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(pending)return;
    const values=new FormData(e.currentTarget);
    report('');wait(true);
    try{
      const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(values))});
      if(r.ok){location.replace(plannerEntry(siteRoutes.planner, location.search));return}
      else report(r.status===429?'Too many attempts. Try again in a few minutes.':r.status===401?'Check your username and password.':'Sign-in is unavailable. Please try again.');
    }catch{report('Could not reach Motion. Check your connection.')}
    finally{wait(false)}
  }
  if(status==='signed')return <>{children}</>;
  return <main className="signin">
    <section className="signin-box">
      <div className="signin-art"><Landscape/><img src={document.documentElement.dataset.appearance==='dark'?reverse:logo} alt="Motion"/></div>
      <form onSubmit={login}>
        <a className="signin-home" href={siteRoutes.home}>← Back to Motion</a>
        <h1>Sign in</h1>
        {status==='ready'?<>
          <p>Pick up where you left off.</p>
          <label>Username<input required name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}/></label>
          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input id="password" type={visible?'text':'password'} name="password" required autoComplete="current-password" maxLength={256}/>
            <button type="button" className="text-button" aria-label={visible?'Hide password':'Show password'} onClick={()=>show(!visible)}>{visible?'Hide':'Show'}</button>
          </div>
          {error&&<p className="red" role="alert">{error}</p>}
          <button className="signin-submit" disabled={pending}>{pending?'Signing in…':'Sign in'}</button>
        </>:status==='setup'?<p>Sign-in hasn’t been configured yet. Contact the workspace owner.</p>:status==='offline'?<button type="button" onClick={()=>location.reload()}>Retry connection</button>:<p role="status">Opening Motion…</p>}
      </form>
    </section>
  </main>
}
export function Privacy({s,locked}:{s:StudentContext;locked:boolean}){
  const [target,choose]=useState<Removal>();
  const [text,type]=useState('');
  const [error,report]=useState('');
  const [working,wait]=useState(false);
  function open(t:Removal){choose(t);type('');report('')}
  useEffect(()=>{
    function ask(e:Event){open((e as CustomEvent<Removal>).detail)}
    window.addEventListener('motion:remove',ask);
    return ()=>window.removeEventListener('motion:remove',ask);
  },[]);
  const request=s.deletionRequest;
  useEffect(()=>{
    if(request&&!locked&&!target&&sessionStorage.getItem('motion-review')!==request.nonce){
      sessionStorage.setItem('motion-review',request.nonce);open(request);
    }
  },[request,locked,target]);
  if(!target)return null;
  const {kind,id,revision}=target;
  const course=s.courses.find(c=>c.id===id);
  const label=kind==='course'?course?.code:kind==='semester'?s.semester.label:'DELETE';
  const stale=revision!==s.revision||!label||(kind!=='course'&&id!==s.semester.id);
  const title=kind==='course'?'Delete '+(course?.name||'course')+'?':kind==='semester'?'Delete '+s.semester.label+'?':'Delete all personal data?';
  async function submit(e:FormEvent){
    e.preventDefault();
    if(working||stale||text!==label)return;
    wait(true);
    try{
      const r=await fetch('/api/erase',{method:'POST',headers:{'Content-Type':'application/json','X-Semester-Id':s.semester.id},body:JSON.stringify({kind,id,revision,confirmation:text})});
      if(!r.ok)throw Error();
      clearLocal(kind==='all');
      location.replace(siteRoutes.planner);
    }catch{report('Could not verify deletion. Reload the planner before trying again.');wait(false)}
  }
  return <Modal title={title} busy={working} close={()=>choose(undefined)}>
    <form onSubmit={submit}>
      <p>{kind==='course'?'This permanently removes the course, its grades, files, goals, study sessions and logs.':kind==='semester'?'All courses, documents and study history in this semester will be permanently deleted. If this is your last semester, a blank one will open.':'This permanently clears every semester, course, grade, document, study record and saved preference. Your sign-in stays active. External calendars are unchanged.'}</p>
      <p>Saved chats and study timers on this browser will also be cleared.</p>
      {stale?<p role="alert">The planner changed. Close this window and review your selection.</p>:<label>Type <strong>{label}</strong> to confirm<input data-initial autoComplete="off" value={text} onChange={e=>type(e.target.value)}/></label>}
      {error&&<p role="alert">{error}</p>}
      <div className="row-actions"><button type="button" className="secondary" disabled={working} onClick={()=>choose(undefined)}>Cancel</button>
      <button className="erase" disabled={working||stale||text!==label}>{working?'Deleting…':'Delete permanently'}</button></div>
    </form>
  </Modal>
}
export function askRemoval(kind:Removal['kind'],s:StudentContext,id=s.semester.id){
  window.dispatchEvent(new CustomEvent('motion:remove',{detail:{kind,id,revision:s.revision}}));
}
