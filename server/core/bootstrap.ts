import {gunzipSync} from 'node:zlib';
import {z} from 'zod';
import type {StudentContext} from '../../shared/types';

// Optional server-only recovery snapshot for an empty ephemeral deployment.
// Existing database files always win. This is never an HTTP import endpoint.
const id=z.string().min(1).max(200),date=z.iso.date(),timestamp=z.iso.datetime({offset:true}),percent=z.number().min(0).max(100),rating=z.number().int().min(1).max(5);
const session=z.object({id,courseId:id,assessmentId:id.optional(),date,durationMinutes:z.number().int().positive(),status:z.enum(['planned','completed','missed']),title:z.string(),manual:z.boolean().optional(),mode:z.enum(['timed','flexible']),start:timestamp.optional(),end:timestamp.optional()}).refine(s=>s.mode==='flexible'||!!(s.start&&s.end&&Date.parse(s.end)-Date.parse(s.start)===s.durationMinutes*60000));
const semester=z.object({id,label:z.string(),start:date,end:date});
const snapshot=z.object({
 revision:z.number().int().nonnegative(),today:date,semester,
 profile:z.object({id,name:z.string(),timezone:z.string(),semesterStart:date,semesterEnd:date,preferredSessionMinutes:z.number().int().min(5).max(240),studyPreference:z.enum(['morning','afternoon','evening'])}),
 courses:z.array(z.object({id,code:z.string(),name:z.string(),color:z.string(),difficulty:rating,confidence:rating,currentGrade:percent,targetGrade:percent})),
 assessments:z.array(z.object({id,courseId:id,title:z.string(),dueDate:date,start:timestamp.optional(),end:timestamp.optional(),weightPercent:percent,gradePercent:percent.nullable()})),
 goals:z.array(z.object({id,courseId:id,targetGrade:percent,weeklyMinutes:z.number().int().nonnegative()})),
 availability:z.array(z.object({id,weekday:z.number().int().min(1).max(7),startTime:z.string(),endTime:z.string()})),
 commitments:z.array(z.object({id,title:z.string(),start:timestamp,end:timestamp})),sessions:z.array(session),
 logs:z.array(z.object({id,sessionId:id,date,actualMinutes:z.number().int().nonnegative(),status:z.enum(['completed','missed']),confidence:rating.optional()})),
 checkIns:z.array(z.object({id,date,confidence:z.record(id,rating),note:z.string()})),
 proposals:z.array(z.object({id,sourceRevision:z.number().int().nonnegative(),reason:z.string(),severity:z.enum(['minor','major']),status:z.enum(['pending','applied']),unscheduledMinutes:z.number().nonnegative(),changes:z.array(z.object({id,sessionId:id,before:session.nullable(),after:session.nullable(),reason:z.string()}))})),
 documents:z.array(z.object({id,courseId:id,title:z.string(),filename:z.string(),size:z.number().nonnegative(),uploadedAt:timestamp}).passthrough()),eventNotes:z.record(z.string(),z.string()).optional()
});
export function decodeBootstrap(encoded:string):StudentContext{
 if(encoded.length>120000||!/^[A-Za-z0-9+/=]+$/.test(encoded))throw new Error('Invalid recovery snapshot encoding.');
 const value=snapshot.parse(JSON.parse(gunzipSync(Buffer.from(encoded,'base64'),{maxOutputLength:3_000_000}).toString('utf8')));
 new Intl.DateTimeFormat('en-US',{timeZone:value.profile.timezone});
 return value as StudentContext;
}
