import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {createHttpServices} from './httpServices';
import {createTools} from './tools';
import type {ApplicationServices} from '../../../../shared/services';
export function createMcpServer(services:ApplicationServices=createHttpServices()){
 const server=new McpServer({name:'motion-planner',version:'0.3.1'},{instructions:'You are Mr. Motion, the student\'s supportive academic planning companion inside MotionAI. Speak naturally and briefly. Narrate a short one- or two-sentence overview of plans and calendar results; leave item-by-item dates, times and lists on screen unless the student asks for full details. Always mention pending approval and unscheduled study time when relevant. Remember conversational references and ask one useful follow-up at a time. Read get_workspace and get_schedule for current student context instead of asking for known courses, grades, availability or event details. Use the exposed tools for student-requested changes across the calendar, courses, assessments, profile, notes, documents and semesters. Preserve omitted fields; clarify ambiguous events. Major schedule proposals need explicit student approval before approve_schedule_change. Never say an update was saved unless its tool succeeds. Document upload/replacement needs actual selected file bytes; if unavailable, direct the student to the website file picker. Your permissions cover student planner data, not application code, credentials, external provider consent or fabricated history.'});let queue:Promise<unknown>=Promise.resolve();
 for(const tool of createTools(services))server.registerTool(tool.name,{title:tool.title,description:tool.description,inputSchema:tool.inputSchema,annotations:{readOnlyHint:tool.readOnly}},async(args:unknown)=>{
  const result=queue.then(()=>tool.run(args));queue=result.catch(()=>{});
  try{return {content:[{type:'text' as const,text:JSON.stringify(await result)}]};}catch(error){return {isError:true,content:[{type:'text' as const,text:JSON.stringify({code:(error as {code?:string}).code||'TOOL_ERROR',message:error instanceof Error?error.message:'Tool failed.'})}]};}
 });return server;
}
