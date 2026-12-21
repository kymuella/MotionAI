import {onErase} from '../../../core/privacy';
import type {Express} from 'express';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {isInitializeRequest} from '@modelcontextprotocol/sdk/types.js';
import {createMcpServer} from './mcp';
import {presentVoiceOSTool,type AssistantResponse} from '../assistant';

// Deployed app and local bridge use the same transport and single API writer.
export function mountMcpEndpoint(app:Express){
 const sessions=new Map<string,{transport:StreamableHTTPServerTransport;touched:number}>();
 // Bounded, temporary presentation cache. All academic writes still use Store.
 const activity:Array<{id:string;semesterId:string;at:number;response:AssistantResponse}>=[];
 onErase(()=>{activity.length=0});
 app.get('/api/voice/activity',(req,res)=>{
  const semesterId=req.query.semesterId,after=req.query.after;
  if(typeof semesterId!=='string'||!semesterId||semesterId.length>200||(after!==undefined&&(typeof after!=='string'||after.length>200))){res.status(400).json({error:'Choose a valid semester and activity cursor.'});return;}
  const current=activity.filter(e=>e.semesterId===semesterId&&Date.now()-e.at<30*60_000);
  const index=typeof after==='string'?current.findIndex(e=>e.id===after):-1;
  // Initial reads establish a baseline instead of replaying prior tool results.
  res.json({cursor:current.at(-1)?.id||null,events:after==='empty'?current:index>=0?current.slice(index+1):[]});
 });
 app.all('/mcp',async(req,res)=>{
  try{
   const token=process.env.MOTION_MCP_TOKEN;
   if(!token&&process.env.NODE_ENV!=='test'){res.status(503).json({error:'MCP access is not configured.'});return;}
   if(token){
    const actual=Buffer.from(req.header('authorization')||'');const expected=Buffer.from(`Bearer ${token}`);
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected)){res.setHeader('WWW-Authenticate','Bearer');res.status(401).json({error:'A valid Motion MCP access token is required.'});return;}
   }
   const id=req.header('mcp-session-id');let entry=id?sessions.get(id):undefined;
   if(!entry){
    if(id){res.status(404).json({jsonrpc:'2.0',id:null,error:{code:-32001,message:'MCP session expired. Reconnect to Motion Planner.'}});return;}
    if(req.method!=='POST'||!isInitializeRequest(req.body)){res.status(400).json({error:'Initialize a new MCP session first.'});return;}
    for(const [key,value] of sessions)if(Date.now()-value.touched>30*60_000){sessions.delete(key);void value.transport.close();}
    if(sessions.size>=40){res.status(503).json({error:'Too many MCP sessions. Retry later.'});return;}
    const server=createMcpServer(undefined,async(tool,data,_services,ctx)=>{
     if(['get_workspace','read_pending_syllabus','stage_syllabus_review'].includes(tool.name))return;
     activity.push({id:randomUUID(),semesterId:ctx.semester.id,at:Date.now(),response:presentVoiceOSTool(ctx,tool.name,tool.title,data)});
     if(activity.length>100)activity.splice(0,activity.length-100);
    });
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:()=>randomUUID(),onsessioninitialized:key=>{sessions.set(key,entry!);}});
    entry={transport,touched:Date.now()};await server.connect(transport);
    const previousClose=transport.onclose;
    transport.onclose=()=>{if(transport.sessionId)sessions.delete(transport.sessionId);previousClose?.();};
   }
   entry.touched=Date.now();await entry.transport.handleRequest(req,res,req.body);
  }catch(error){console.error(error);if(!res.headersSent)res.status(500).json({error:'MCP request failed.'});}
 });
}
