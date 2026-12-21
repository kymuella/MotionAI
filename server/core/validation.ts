import { z } from 'zod';
import { courseIcons } from '../../shared/types';
import type { ServiceName } from '../../shared/services';
const date = z.iso.date();
const id = z.string().min(1).max(200);
const confidence = z.number().int().min(1).max(5);
const minutes = z.number().int().min(0).max(10080);
const percent = z.number().min(0).max(100);
const range = z.object({ start: date, end: date }).refine(v => v.start <= v.end, 'Start must be before end.');
const report = z.object({ sessionId: id, actualMinutes: minutes, status: z.enum(['completed','missed']), confidence: confidence.optional() }).refine(v => v.status !== 'missed' || v.actualMinutes === 0, 'Missed sessions must have zero minutes.');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const commitmentInput = z.object({title:z.string().trim().min(1).max(200),start:z.iso.datetime({offset:true}),end:z.iso.datetime({offset:true})}).refine(v=>Date.parse(v.end)>Date.parse(v.start), 'End must be later than start.');
const pdf = z.object({
  filename: z.string().trim().max(200).regex(/\.pdf$/i),
  pdfBase64: z.string().max(14000000).regex(/^JVBER[A-Za-z0-9+/=\r\n]*$/)
});
const word=z.object({
  filename:z.string().trim().max(200).regex(/\.docx$/i),
  pdfBase64:z.string().max(14000000).regex(/^UEsD[A-Za-z0-9+/=]+$/)
});
const identity = {
  code:z.string().trim().min(1).max(30), name:z.string().trim().min(1).max(100),
  color:z.string().regex(/^#[0-9a-fA-F]{6}$/), icon:z.enum(courseIcons).optional()
};
const review = z.object({
  semesterId: id, requestId: z.uuid(), existingCourseId: id.optional(),
  course:z.object(identity).strict(),
  assessments:z.array(z.object({
    title:z.string().trim().min(1).max(150), dueDate:date, weightPercent:percent
  }).strict()).max(150)
}).strict();
export const schemas: Record<ServiceName, z.ZodType> = {
  updateWorkspace:z.object({
    theme:z.enum(['original','light','dark']).optional(),sounds:z.boolean().optional(),
    companion:z.boolean().optional(),spokenReplies:z.boolean().optional(),replyVoice:z.string().trim().min(1).max(150).optional(),
    replySpeed:z.union([z.literal(.85),z.literal(.96),z.literal(1.1)]).optional(),
    calendarView:z.enum(['Day','Week','Month','Agenda']).optional()
  }).strict().refine(p=>Object.keys(p).length>0),
  requestDeletion:z.object({kind:z.enum(['course','semester','all']),id,revision:z.number().int().nonnegative()}).strict(),
  saveEventNotes:z.object({kind:z.enum(['study','commitment','assessment']),id,notes:z.string().max(4000),expectedRevision:z.number().int().nonnegative()}).strict(),
  editCalendarEvent:z.object({kind:z.enum(['study','commitment','assessment']),id:id.optional(),title:z.string().trim().min(1).max(150).optional(),courseId:id.optional(),start:z.iso.datetime({offset:true}),end:z.iso.datetime({offset:true}),expectedRevision:z.number().int().nonnegative(),confirmed:z.boolean().optional(),notes:z.string().max(4000).optional()}).strict().refine(v=>Date.parse(v.end)>Date.parse(v.start),'End must follow start.'),
  addCommitment: commitmentInput,
  updateSemester: z.object({label:z.string().min(1).max(80),start:date,end:date}).refine(v=>v.start<=v.end),
  listSemesters: z.object({}),
  createSemester: z.object({label:z.string().min(1).max(80),start:date,end:date}).refine(v=>v.start<=v.end),
  selectSemester: z.object({id}),
  saveCourse: z.object({id:id.optional(),...identity,difficulty:confidence,confidence,targetGrade:percent,currentGrade:percent.optional()}),
  saveAssessment: z.object({id:id.optional(),courseId:id,title:z.string().min(1).max(150),dueDate:date,start:z.iso.datetime({offset:true}).optional(),end:z.iso.datetime({offset:true}).optional(),weightPercent:percent}).refine(v=>(!v.start&&!v.end)||(Boolean(v.start&&v.end)&&Date.parse(v.end!)>Date.parse(v.start!)),'Assessment end must follow start.'),
  saveDocument: z.object({id:id.optional(),courseId:id,title:z.string().min(1).max(150),filename:z.string().min(1).max(200).optional(),base64:z.string().max(14000000).regex(/^[A-Za-z0-9+/=\r\n]+$/).optional()}).refine(v=>!v.base64||!!v.filename),
  removeDocument: z.object({id}),
  getStudentContext: z.object({}), getAcademicProgress: z.object({}),
  updateStudentProfile: z.object({ patch: z.object({ name: z.string().min(1).max(100).optional(), preferredSessionMinutes: z.number().int().min(5).max(240).optional(), studyPreference: z.enum(['morning','afternoon','evening']).optional() }).strict() }),
  importSyllabus: z.union([
    pdf.extend({mode:z.enum(['local','ai']).optional()}),
    word.extend({mode:z.literal('local')}).strict(),
    word.extend({mode:z.literal('confirm'),review}).strict(),
    pdf.extend({mode:z.literal('confirm'),review}).strict()
  ]),
  generateSemesterPlan: range, getSchedule: range,
  logStudySession: report,
  submitCheckIn: z.object({ date, confidence: z.record(id,confidence), note: z.string().max(2000), reports: z.array(report).max(100) }),
  updateAvailability: z.object({ availability: z.array(z.object({ id, weekday: z.number().int().min(1).max(7), startTime: time, endTime: time }).refine(v => v.startTime < v.endTime, 'End must be after start.')).max(50), commitments: z.array(z.object({id,title:z.string().min(1).max(150),start:z.iso.datetime({offset:true}),end:z.iso.datetime({offset:true})}).refine(v=>Date.parse(v.start)<Date.parse(v.end),'Commitment end must follow start.')).max(200).optional() }),
  recordGrade: z.object({ assessmentId: id, gradePercent: percent }),
  updateAcademicGoal: z.object({ goalId: id, targetGrade: percent, weeklyMinutes: minutes }),
  previewScheduleChanges: z.object({ reason: z.string().min(1).max(500) }),
  applyScheduleChanges: z.object({ proposalId: id, approved: z.boolean() }),
  getDailyBriefing: z.object({ date })
};
