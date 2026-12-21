import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import type {Express,Request} from 'express';
import {readFileSync} from 'node:fs';

const ttl = 8*3600_000;
const sessions = new Map<string,number>();
const attempts = new Map<string,number[]>();
let pending=0;
const production=process.env.NODE_ENV==='production';
const cookie=production?'__Host-motion':'motion_session';
function verifier(){
  if(process.env.MOTION_ADMIN_HASH)return process.env.MOTION_ADMIN_HASH;
  if(!production && process.env.NODE_ENV!=='test'){
    try{return readFileSync('.env.admin','utf8').trim()}catch{}
  }
  return '';
}
export function passwordKey(password:string,salt:string){
  return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,
    {N:131072,r:8,p:1,maxmem:160*1024*1024},
    (error,key)=>error?reject(error):resolve(key)));
}
const sid=(req:Request)=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
export function mountAuth(app:Express){
  const hash=verifier();
  const configured=/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash);
  const testing=process.env.NODE_ENV==='test'&&!hash;
  const options={httpOnly:true,secure:production,sameSite:'lax' as const,path:'/'};
  const valid=(req:Request)=>testing||(sessions.get(sid(req))??0)>Date.now();
  app.use('/api',(req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method==='POST' && (!req.is('application/json') || ['cross-site','same-site'].includes(req.get('Sec-Fetch-Site')||''))){
      res.status(403).json({error:{message:'Use Motion to make changes.'}});return;
    }
    next();
  });
  app.get('/api/session',(req,res)=>res.json({signedIn:valid(req),configured:configured||testing}));
  app.post('/api/login',async(req,res)=>{
    if(!configured){res.sendStatus(503);return}
    const now=Date.now(),ip=req.ip||'local';
    for(const [key,list] of attempts)if(list.at(-1)!<now-600000)attempts.delete(key);
    const recent=(attempts.get(ip)||[]).filter(t=>t>now-600000);
    if(recent.length>=6||pending>=2){res.sendStatus(429);return}
    attempts.set(ip,[...recent,now]);
    const {username,password}=req.body??{};
    if(typeof password!=='string'||password.length>256){res.sendStatus(401);return}
    const [salt,expected]=hash.split(':');
    pending++;
    try{
      const key=await passwordKey(password,salt);
      if(!timingSafeEqual(key,Buffer.from(expected,'hex'))||username!=='admin'){res.sendStatus(401);return}
      attempts.delete(ip);
      sessions.delete(sid(req));
      for(const [key,end] of sessions)if(end<=now)sessions.delete(key);
      const id=randomBytes(32).toString('hex');
      sessions.set(id,now+ttl);
      res.cookie(cookie,id,{...options,maxAge:ttl}).sendStatus(204);
    }finally{pending--}
  });
  app.post('/api/logout',(req,res)=>{
    sessions.delete(sid(req));
    res.clearCookie(cookie,options).sendStatus(204);
  });
  app.use('/api',(req,res,next)=>{
    if(valid(req)){next();return}
    const token=process.env.MOTION_MCP_TOKEN;
    if(token && req.method==='POST' && /^\/(services|voice\/syllabus)\//.test(req.path)){
      const value=Buffer.from(req.get('authorization')||''),expected=Buffer.from('Bearer '+token);
      if(value.length===expected.length&&timingSafeEqual(value,expected)){next();return}
    }
    res.status(401).json({error:{code:'LOGIN_REQUIRED',message:'Sign in to continue.'}});
  });
}
