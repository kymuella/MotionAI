import type { ApplicationServices, ServiceInput, ServiceName, ServiceOutput } from '../shared/services';
let activeSemester = "";
export function setActiveSemester(id:string){activeSemester=id;}
export async function callService<K extends ServiceName>(name: K, input: ServiceInput<K>): Promise<ServiceOutput<K>> {
  const response = await fetch(`/api/services/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(activeSemester ? {'X-Semester-Id':activeSemester}: {}) }, body: JSON.stringify(input) });
  if(response.status===401)window.dispatchEvent(new Event('motion:expired'));
  const result = await response.json();
  if (!response.ok) throw new Error(`${result.error?.code || 'REQUEST_FAILED'}: ${result.error?.message || response.statusText}`);
  return result.data;
}
export type VoiceAssistantCard =
  | {
      kind: 'briefing';
      greeting: string;
      plannedMinutes: number;
      sessionCount: number;
      focus: Array<{ course: string; color: string; title: string; time: string; durationMinutes: number }>;
      watchOut?: { course: string; color: string; detail: string };
      deadlines: Array<{ course: string; title: string; dueDate: string; weightPercent: number }>;
    }
  | { kind: 'agenda'; title: string; dateLabel: string; events: Array<{id:string;title:string;course:string;color:string;time:string;detail:string;status:string}>; flexible: Array<{id:string;title:string;course:string;color:string;time:string;detail:string;status:string}>; moreCount:number }
  | {
      kind: 'proposal';
      headline: string;
      severity: 'minor' | 'major';
      status: 'pending' | 'applied';
      unscheduledMinutes: number;
      changes: Array<{ course: string; session: string; from: string; to: string }>;
    };
export interface VoiceCommandResult {
  status: 'done' | 'needs_confirmation';
  mode: 'openai' | 'gemini' | 'local';
  reply: string;
  speechSummary?:string;
  tool?: string;
  mutated: boolean;
  pendingAction?: { tool: string; title: string; summary: string; args: Record<string, unknown> };
  schedule?: { proposalId: string; severity: 'minor' | 'major'; status: 'pending' | 'applied'; needsApproval: boolean; unscheduledMinutes?:number; message: string; changes: { course: string; session: string; from: string; to: string }[] };
  card?: VoiceAssistantCard;
}
export async function sendVoiceCommand(input: { text: string; sessionId?: string } | { confirm: { tool: string; args: Record<string, unknown> }; sessionId?: string }): Promise<VoiceCommandResult> {
  const response = await fetch('/api/voice/command', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(activeSemester ? {'X-Semester-Id':activeSemester}: {}) }, body: JSON.stringify(input) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || response.statusText);
  return result.data;
}
export async function getVoiceActivity(semesterId:string,after?:string,signal?:AbortSignal):Promise<{cursor:string|null;events:Array<{id:string;at?:number;response:VoiceCommandResult}>}>{
 const query=new URLSearchParams({semesterId,...(after?{after}:{})});
 const response=await fetch(`/api/voice/activity?${query}`,{signal});
 if(!response.ok)throw new Error('VoiceOS activity is temporarily unavailable.');
 return response.json();
}
// Typed service object shared by frontend and voice adapter. Implementations stay server-side.
export const services: ApplicationServices = {
  saveEventNotes:input=>callService('saveEventNotes',input),
  editCalendarEvent:input=>callService('editCalendarEvent',input),
  addCommitment: input=>callService("addCommitment",input),
  updateSemester: i=>callService("updateSemester",i), listSemesters: i=>callService("listSemesters",i), createSemester: i=>callService("createSemester",i),selectSemester: i=>callService("selectSemester",i),updateWorkspace:i=>callService('updateWorkspace',i),requestDeletion:i=>callService('requestDeletion',i),
    saveCourse:i=>callService("saveCourse",i),saveAssessment:i=>callService("saveAssessment",i),saveDocument:i=>callService("saveDocument",i),removeDocument:i=>callService("removeDocument",i),
  getStudentContext: input => callService('getStudentContext',input),
  updateStudentProfile: input => callService('updateStudentProfile',input),
  importSyllabus: input => callService('importSyllabus',input),
  generateSemesterPlan: input => callService('generateSemesterPlan',input),
  getSchedule: input => callService('getSchedule',input),
  logStudySession: input => callService('logStudySession',input),
  submitCheckIn: input => callService('submitCheckIn',input),
  updateAvailability: input => callService('updateAvailability',input),
  recordGrade: input => callService('recordGrade',input),
  updateAcademicGoal: input => callService('updateAcademicGoal',input),
  previewScheduleChanges: input => callService('previewScheduleChanges',input),
  applyScheduleChanges: input => callService('applyScheduleChanges',input),
  getDailyBriefing: input => callService('getDailyBriefing',input),
  getAcademicProgress: input => callService('getAcademicProgress',input)
};
