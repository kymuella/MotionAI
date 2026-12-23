import {mountAuth} from './core/auth';
import express from 'express';
import { resolve } from 'node:path';
import { ZodError } from 'zod';
import { openStore } from './core/store';
import { createServices } from './core/services';
import { schemas } from './core/validation';
import { ServiceError } from './core/errors';
import { createSeed } from './core/seed';
import { handleVoiceCommand, voiceCommandInput } from './features/accountability/assistant';
import { ToolError } from './features/accountability/voiceos/tools';
import { syllabusBridge } from './features/accountability/voiceos/syllabusBridge';
import {mountMcpEndpoint} from './features/accountability/voiceos/httpEndpoint';
import type { ServiceName } from '../shared/services';
import {calendarConnections} from './core/calendarConnections';
import {decodeBootstrap} from './core/bootstrap';
import { calendarReturn, siteRoutes } from '../shared/siteRoutes';

const store = await openStore(undefined,{dateMode:process.env.NODE_ENV==='test'&&process.env.MOTION_TEST_CLOCK==='stored'?'stored':'live',...(process.env.MOTION_BOOTSTRAP_SNAPSHOT?{bootstrap:decodeBootstrap(process.env.MOTION_BOOTSTRAP_SNAPSHOT)}:{})});

const app = express();
if(process.env.RENDER==='true')app.set('trust proxy',1);
app.get('/api/health', (_req, res) => res.json({ ok: true, mode: 'engine', voice: 'mcp' }));
app.use(express.json({ limit: '15mb' }));
mountAuth(app);
app.use('/api/calendar',calendarConnections(store));
mountMcpEndpoint(app);
app.use('/api/voice/syllabus', syllabusBridge(store));
app.post('/api/erase',async(req,res,next)=>{
  try {
    const input=schemas.requestDeletion.parse({kind:req.body.kind,id:req.body.id,revision:req.body.revision}) as import('../shared/types').Removal;
    const scoped=store.scope(req.get('X-Semester-Id'));
    const s=scoped.read();
    const label=input.kind==='all'?'DELETE':input.kind==='semester'?s.semester.label:s.courses.find(c=>c.id===input.id)?.code;
    if(!label||req.body.confirmation!==label)throw new ServiceError('INVALID_INPUT','Type the exact confirmation to continue.');
    await scoped.erase(input);
    res.json({removed:true});
  } catch(e){next(e)}
});
app.post('/api/services/:name', async (req, res, next) => {
  try {
    const name = req.params.name as ServiceName;
    if (!Object.hasOwn(schemas, name)) throw new ServiceError('NOT_FOUND', 'Unknown service.');
    const input = schemas[name].parse(req.body);
    // The whitelist and per-method schemas validate the runtime HTTP boundary.
    const services = createServices(store.scope(name === 'getStudentContext' || name === 'listSemesters' ? undefined : req.get('X-Semester-Id')));
    const service = services[name] as (input: unknown) => Promise<unknown>;
    res.json({ data: await service(input) });
  } catch (error) { next(error); }
});
app.post('/api/voice/command', async (req, res, next) => {
  try {
    const input = voiceCommandInput.parse(req.body);
    const semesterId = input.semesterId || req.get('X-Semester-Id');
    const scoped = store.scope(semesterId);
    scoped.read();
    const services = createServices(scoped);
    res.json({ data: await handleVoiceCommand(services, input) });
  } catch (error) { next(error); }
});
if (process.env.NODE_ENV !== 'production') {
  app.post('/api/dev/advance-day', async (_req, res, next) => { try { res.json({ data: await store.mutate(s => { const d = new Date(`${s.today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); s.today = d.toISOString().slice(0, 10); return s.today; }) }); } catch (e) { next(e); } });
  app.post('/api/dev/reset', async (_req, res, next) => { try { res.json({ data: await store.mutate(s => { if (s.semester.id !== 'fall-2026') throw new ServiceError('INVALID_INPUT', 'Demo reset is only available in the original Fall workspace.'); const revision = s.revision; Object.assign(s, createSeed(), { revision }); return s.today; }) }); } catch (e) { next(e); } });
}
app.get('/api/documents/:id', (req, res, next) => {
  try {
    const document = store.read().documents.find(d => d.id === req.params.id) as (import('../shared/types').CourseDocument & { blob: string }) | undefined;
    if (!document || !document.blob) throw new ServiceError('NOT_FOUND', 'Document not found.');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(document.filename)}`);
    res.type('application/octet-stream').sendFile(resolve(store.uploadDirectory, document.blob));
  } catch (e) { next(e); }
});
const frontend = resolve('dist');
app.get(siteRoutes.home, (req, res, next) => {
  const calendar = calendarReturn(req.query.calendar);
  if (!calendar) return next();
  res.redirect(siteRoutes.planner + '?calendar=' + calendar);
});
app.get([siteRoutes.login, siteRoutes.planner], (_req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex');
  res.sendFile(resolve(frontend, 'index.html'));
});
app.get(siteRoutes.founders, (_req, res) => res.sendFile(resolve(frontend, 'index.html')));
app.use(express.static(frontend));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const code = error instanceof ServiceError || error instanceof ToolError ? error.code : error instanceof ZodError ? 'INVALID_INPUT' : 'INTERNAL_ERROR';
  const message = error instanceof Error ? error.message : 'Request failed.';
  res.status(code === 'INTERNAL_ERROR' ? 500 : code === 'NOT_FOUND' ? 404 : 400).json({ error: { code, message } });
});
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
app.listen(port, host, () => console.log(`Motion API http://${host}:${port} (real scheduling engine)`));
