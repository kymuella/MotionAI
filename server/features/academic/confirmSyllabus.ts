import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { CourseDocument, StudentContext, SyllabusImport, SyllabusResult } from '../../../shared/types';
import { ServiceError, requireRecord } from '../../core/errors';
import type { Store } from '../../core/store';
import { schemas } from '../../core/validation';
import { readDraft } from './localSyllabus';
import { pdfBytes } from './pdfLayout';
import { previewAfterEdit } from './services';

type Confirmation = Extract<SyllabusImport, { mode: 'confirm' }>;
type SavedFile = CourseDocument & {
  blob: string;
  importHash: string;
  submission: string;
  requestId: string;
  assessmentIds: string[];
};
const key = (s: string) =>
  s
    .trim()
    .replace(/[\s-]+/g, '')
    .toUpperCase();
const fail = (message: string): never => {
  throw new ServiceError('INVALID_INPUT', message);
};
const digest = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');

// Files are immutable. Publish the file reference, course, goal and assessments in one Store write.
export async function confirmSyllabus(store: Store, input: Confirmation): Promise<SyllabusResult> {
  const parsed = schemas.importSyllabus.parse(input) as Confirmation;
  const { review } = parsed;
  // Validate the original HTTP scope as well as the semester captured by the form.
  if (store.read().semester.id !== review.semesterId)
    throw new ServiceError(
      'SEMESTER_CHANGED',
      'Semester changed. Reopen the intended semester before importing.'
    );
  const scoped = store.scope(review.semesterId);
  const bytes = pdfBytes(parsed);
  const importHash = digest(bytes);
  const submission = digest(JSON.stringify([importHash, review]));
  const prior = (s: StudentContext): SyllabusResult | undefined => {
    const doc = (s.documents as Partial<SavedFile>[]).find((d) => d.requestId === review.requestId);
    if (!doc) return;
    if (doc.submission !== submission) fail('That review was already saved. Open Courses to edit it.');
    return {
      course: requireRecord(
        s.courses.find((c) => c.id === doc.courseId),
        'Course'
      ),
      assessments: s.assessments.filter((a) => doc.assessmentIds?.includes(a.id)),
      warnings: [],
      source: 'confirmed',
    };
  };
  const saved = prior(scoped.read());
  if (saved) return saved;
  // Never trust a client to have run preview or to have retained the same file.
  const {guide}=await readDraft(parsed,scoped.read(),true);
  const blob = randomUUID(),
    path = resolve(store.uploadDirectory, blob);
  await mkdir(store.uploadDirectory, { recursive: true });
  try {
    await writeFile(path, bytes, { flag: 'wx' });
    return await scoped.mutate((s): SyllabusResult => {
      if (
        (s.documents as Partial<SavedFile>[]).some(
          (d) => d.requestId === review.requestId || d.importHash === importHash
        )
      )
        fail('This syllabus is already saved in this semester. Open Courses to review it.');
      const existing = review.existingCourseId
        ? requireRecord(
            s.courses.find((c) => c.id === review.existingCourseId),
            'Course'
          )
        : undefined;
      if (existing && key(existing.code) !== key(review.course.code))
        fail('The course code changed. Review the course again.');
      if (!existing && s.courses.some((c) => key(c.code) === key(review.course.code)))
        fail('This course already exists. Select it to add the syllabus.');
      if (!key(review.course.code)) fail('Enter the course code.');
      const course = existing ?? {
        ...review.course,
        id: randomUUID(),
        currentGrade: 0,
        confidence: 3,
        difficulty: 3,
        targetGrade: 85,
      };
      const current = s.assessments.filter((a) => a.courseId === course.id);
      let total = current.reduce((sum, a) => sum + a.weightPercent, 0);
      const seen = new Set(current.map((a) => key(a.title) + '/' + a.dueDate));
      const assessments = review.assessments.map((a) => {
        if (a.dueDate < s.semester.start || a.dueDate > s.semester.end)
          fail('Every deadline must fall within the selected semester.');
        const unique = key(a.title) + '/' + a.dueDate;
        if (seen.has(unique))
          fail(a.title + ' already has this deadline. Exclude the duplicate before saving.');
        seen.add(unique);
        total += a.weightPercent;
        return { ...a, id: randomUUID(), courseId: course.id, gradePercent: null };
      });
      if (assessments.length && total > 100.01)
        fail('The combined assessment weights exceed 100%. Check for overlapping categories.');
      if (!existing) {
        s.courses.push(course);
        s.goals.push({
          id: randomUUID(),
          courseId: course.id,
          targetGrade: course.targetGrade,
          weeklyMinutes: 240,
        });
      }
      s.assessments.push(...assessments);
      const file: SavedFile = {
        id: randomUUID(),
        courseId: course.id,
        title: 'Syllabus',
        filename: parsed.filename,
        size: bytes.length,
        uploadedAt: new Date().toISOString(),
        guide: guide && {...guide,pending:guide.pending.filter(row=>!assessments.some(a=>key(a.title)===key(row.title)))},
        blob,
        importHash,
        submission,
        requestId: review.requestId,
        assessmentIds: assessments.map((a) => a.id),
      };
      s.documents.push(file);
      if (!existing || assessments.length) previewAfterEdit(s, 'Syllabus imported for ' + course.code);
      return { course, assessments, source: 'confirmed', warnings: [] };
    });
  } catch (error) {
    await unlink(path).catch(() => undefined);
    const replay = prior(scoped.read());
    if (replay) return replay;
    throw error;
  }
}
