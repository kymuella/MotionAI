import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/core/store';
import { createServices } from '../server/core/services';
import { schemas } from '../server/core/validation';
import { positionedPdf, positionedPdfPages } from './syllabus-fixture';

const input = {
  mode: 'local' as const,
  filename: 'outline.pdf',
  pdfBase64: positionedPdfPages([
    {
      lines: [
        { text: 'CHEM 1A03 - Introductory Chemistry' },
        { text: 'Fall 2026' },
        ...[
          ['Assessment', 'Due date', 'Weight (%)'],
          ['Lab Report 1', 'Oct 22', '15'],
          ['Midterm', 'Nov 3, 2026', '35%'],
          ['Final Exam', 'TBA', '50%'],
        ].flatMap((r, i) => r.map((text, j) => ({ text, x: [50, 270, 455][j], y: 660 - 20 * i }))),
      ],
    },
    { lines: [{ text: 'Final Exam due December 12, 2026' }, { text: 'Late submissions lose 10% per day.' }] },
  ]),
};
const reviewed = {
  ...input,
  mode: 'confirm' as const,
  review: {
    semesterId: 'fall-2026',
    requestId: randomUUID(),
    course: { name: 'Chemistry', code: 'CHEM 1A03', icon: 'flask' as const, color: '#8276da' },
    assessments: [
      { title: 'Lab Report 1', dueDate: '2026-10-22', weightPercent: 15 },
      { title: 'Midterm', dueDate: '2026-11-03', weightPercent: 35 },
      { title: 'Final Exam', dueDate: '2026-12-12', weightPercent: 50 },
    ],
  },
};
const setup = async (t: import('node:test').TestContext) => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const reopen = () => openStore(join(dir, 'test.json'), { dateMode: 'stored' });
  const store = await reopen();
  return { store, reopen, api: createServices(store) };
};
test('local PDF preview joins table columns with later deadlines and never changes the planner', async (t) => {
  const { store, api } = await setup(t);
  const state = store.read();
  const result = await api.importSyllabus(input);
  assert.equal(result.source, 'local');
  assert.equal(result.course.code, 'CHEM 1A03');
  assert.equal(result.course.name, 'Introductory Chemistry');
  assert.deepEqual(
    result.draft!.assessments.map(({ evidence, ...r }) => r),
    reviewed.review.assessments
  );
  assert.deepEqual(
    result.draft!.assessments[2].evidence?.map((e) => e.page),
    [1, 2]
  );
  assert.deepEqual(store.read(), state);
});
test('local PDF preview never guesses unclear dates or weights and handles scanned or invalid files', async (t) => {
  const { api } = await setup(t);
  const preview = (...lines: string[]) =>
    api.importSyllabus({ ...input, pdfBase64: positionedPdf(lines.map((text) => ({ text }))) });
  const draft = (
    await preview(
      'MATH 2FM3 - Calculus',
      'Fall 2026',
      'Quiz 1 due 10/11/2026 20%',
      'Project TBA 30%',
      'Lab 2 due February 31, 2026',
      'Assignment 1 October 28, 2026 15%',
      'Test on October 12 to 16, 2026 15%',
      'Tentative midterm due Nov 12, 2026 20%'
    )
  ).draft!;
  assert.deepEqual(
    draft.assessments.map((a) => a.dueDate),
    [null, null, null, '2026-10-28', null, null]
  );
  assert.equal(draft.assessments[2].weightPercent, null);
  assert.equal(draft.assessments[3].title, 'Assignment 1');
  assert.match((await preview()).warnings.join(' '), /scanned/);
  await assert.rejects(api.importSyllabus({ ...input, pdfBase64: 'JVBERi0=' }), /PDF/);
  assert.equal(
    schemas.saveCourse.safeParse({
      ...reviewed.review.course,
      difficulty: 3,
      confidence: 3,
      targetGrade: 85,
      icon: 'invalid',
    }).success,
    false
  );
});
test('concurrent confirmations and retries persist a single course, icon, goal, assessments and exact PDF after restart', async (t) => {
  const { store, api, reopen } = await setup(t);
  const before = store.read();
  const [a, b] = await Promise.all([api.importSyllabus(reviewed), api.importSyllabus(reviewed)]);
  assert.deepEqual(a, b);
  assert.equal(a.source, 'confirmed');
  const restarted = await reopen();
  const state = restarted.read();
  assert.equal(state.revision, before.revision + 1);
  assert.equal(state.courses.length, before.courses.length + 1);
  assert.equal(state.courses.at(-1)?.icon, 'flask');
  assert.equal(state.assessments.filter((x) => x.courseId === a.course.id).length, 3);
  assert.equal(state.goals.find((x) => x.courseId === a.course.id)?.weeklyMinutes, 240);
  assert.equal(state.documents.at(-1)?.courseId, a.course.id);
  const files = await readdir(store.uploadDirectory);
  assert.equal(files.length, 1);
  assert.equal((await readFile(join(store.uploadDirectory, files[0]))).toString('base64'), input.pdfBase64);
  assert.deepEqual(await createServices(restarted).importSyllabus(reviewed), a);
  await assert.rejects(
    createServices(restarted).importSyllabus({
      ...reviewed,
      review: { ...reviewed.review, requestId: randomUUID() },
    }),
    /already saved/
  );
  assert.deepEqual(await readdir(store.uploadDirectory), files);
});
test('failed or stale reviews leave no half-saved courses or orphan PDF files', async (t) => {
  const { store, api } = await setup(t);
  const initial = store.read(),
    review = reviewed.review,
    first = review.assessments[0];
  for (const assessments of [
    [first, first],
    [{ ...first, dueDate: '2027-03-12' }],
    [...review.assessments, { ...first, title: 'Extra' }],
  ]) {
    await assert.rejects(api.importSyllabus({ ...reviewed, review: { ...review, assessments } }));
  }
  await assert.rejects(
    api.importSyllabus({ ...reviewed, review: { ...review, semesterId: 'different' } }),
    /Semester changed/
  );
  await assert.rejects(createServices(store.scope('different')).importSyllabus(reviewed), /Semester changed/);
  assert.deepEqual(store.read(), initial);
  assert.deepEqual(await readdir(store.uploadDirectory), []);
});
test('importing into an existing course preserves its grades, icon and goal', async (t) => {
  const { store, api } = await setup(t);
  const course = await api.saveCourse({
    ...reviewed.review.course,
    icon: 'book',
    currentGrade: 81,
    difficulty: 4,
    confidence: 4,
    targetGrade: 90,
  });
  const before = store.read();
  const result = await api.importSyllabus({
    ...reviewed,
    review: { ...reviewed.review, existingCourseId: course.id },
  });
  assert.deepEqual(result.course, course);
  assert.deepEqual(store.read().courses, before.courses);
  assert.deepEqual(store.read().goals, before.goals);
});
