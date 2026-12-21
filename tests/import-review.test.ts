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
    reviewed.review.assessments,
  );
  assert.deepEqual(
    result.draft!.assessments[2].evidence?.map((e) => e.page),
    [1, 2],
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
      'Tentative midterm due Nov 12, 2026 20%',
    )
  ).draft!;
  assert.deepEqual(
    draft.assessments.map((a) => a.dueDate),
    [null, null, null, '2026-10-28', null, null],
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
    false,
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
    /already saved/,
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
    /Semester changed/,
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

import { interpretRows } from '../server/features/academic/localSyllabus';
import { crc32, deflateRawSync } from 'node:zlib';
function parseLines(lines: string[], filename = 'outline.pdf') {
  return interpretRows(
    ['ART 3AB1 - Visual Studies', 'Fall 2026', ...lines].map((text, y) => {
      const box = { x: 0, y, width: 1, height: 1 };
      return {
        text,
        method: 'row',
        page: 1,
        box,
        cells: text.split('\t').map((text, x) => ({ ...box, text, x })),
      };
    }),
    filename,
  );
}

test('numbered grading lists use per-item marks, keep unresolved dates and flag conflicting IDs', () => {
  const draft = parseLines(
    [
      '1. Quizzes: 20% (5 x 4%), ongoing.',
      '2. Journal Entries, 30%, due September 12, October 15,',
      'and November 8 (10%/entry)',
      '3. Studio Project, 50%, due November 13 and December 4',
      'The first statement is due November 10.',
      'Late penalties: 5% per day.',
    ],
    '3BC1-Fall.pdf',
  );
  assert.equal(draft.courseCode, null);
  assert.match(draft.warnings.join(' '), /November 10/);
  assert.deepEqual(
    draft.assessments.map((a) => [a.dueDate, a.weightPercent]),
    [
      [null, 20],
      ['2026-09-12', 10],
      ['2026-10-15', 10],
      ['2026-11-08', 10],
      [null, null],
      ['2026-12-04', null],
    ],
  );
});

test('assessment list joins detailed deadlines without creating extra grades for policy text', () => {
  const draft = parseLines([
    '• Report: 40%',
    '• Final Exam: 60%',
    'REPORT: 40% (Due 15 October)',
    'Late assignments lose 5% per day.',
  ]);
  assert.equal(draft.assessments.length, 2);
  assert.equal(draft.assessments[0].dueDate, '2026-10-15');
  assert.equal(draft.assessments[0].evidence?.length, 2);
});
test('alternative marking columns never add together or schedule releases', () => {
  const draft = parseLines([
    'Evaluation\tOption A\tOption B',
    'Assignments (best 2 of 3)\t20%\t20%',
    'Final Exam\t80%\t80%',
    'Assignment\tRelease\tDue',
    'Assignment 1\tOct 1\tOct 8',
  ]);
  assert.equal(draft.assessments[0].dueDate, '2026-10-08');
  assert.equal(draft.assessments[0].weightPercent, null);
  assert.equal(draft.assessments.length, 2);
});
test('nested components use their own dates and omit the parent total', () => {
  const draft = parseLines([
    'Assessment\tDue Date\tWeight',
    'Paper\t40%',
    'Oct 2',
    '- Abstract',
    'Oct 9',
    '- Draft\t10%',
    'Nov 2',
    '- Final paper\t30%',
    'Exam\tTBA\t60%',
  ]);
  assert.deepEqual(
    draft.assessments.map((a) => a.title),
    ['Abstract', 'Draft', 'Final paper', 'Exam'],
  );
  assert.equal(draft.assessments[1].dueDate, '2026-10-09');
  assert.equal(draft.assessments[1].weightPercent, null);
});

test('Word preview and confirmation validate the compressed document and preserve the original bytes', async (t) => {
  const { api, store } = await setup(t);
  const name = Buffer.from('word/document.xml');
  const xml = Buffer.from(
    '<w:document><w:body><w:p><w:r><w:t>ART 3AB1 - Art History</w:t></w:r></w:p><w:tbl>' +
      ['Essay', 'Project', 'Final Exam']
        .map(
          (title, i) =>
            '<w:tr><w:tc><w:p><w:r><w:t>' +
            title +
            '</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>' +
            [20, 30, 50][i] +
            '%</w:t></w:r></w:p></w:tc></w:tr>',
        )
        .join('') +
      '</w:tbl></w:body></w:document>',
  );
  const compressed = deflateRawSync(xml),
    header = Buffer.alloc(30),
    directory = Buffer.alloc(46),
    end = Buffer.alloc(22);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(8, 8);
  header.writeUInt32LE(crc32(xml), 14);
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(xml.length, 22);
  header.writeUInt16LE(name.length, 26);
  directory.writeUInt32LE(0x02014b50);
  header.copy(directory, 6, 4, 30);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length + name.length, 12);
  end.writeUInt32LE(header.length + name.length + compressed.length, 16);
  const file = Buffer.concat([header, name, compressed, directory, name, end]);
  const upload = { filename: 'art.docx', pdfBase64: file.toString('base64') };
  const result = await api.importSyllabus(
    schemas.importSyllabus.parse({ ...upload, mode: 'local' }) as typeof input,
  );
  assert.deepEqual(
    result.draft?.assessments.map((a) => a.weightPercent),
    [20, 30, 50],
  );
  assert.equal(result.draft?.guide?.pending.length, 3);
  const { id, code, name: courseName, color } = result.course;
  assert.equal(code, 'ART 3AB1');
  await api.importSyllabus({
    ...upload,
    mode: 'confirm',
    review: { ...reviewed.review, requestId: id, course: { code, name: courseName, color }, assessments: [] },
  });
  assert.deepEqual(
    await readFile(join(store.uploadDirectory, (await readdir(store.uploadDirectory))[0])),
    file,
  );
  await assert.rejects(
    api.importSyllabus({ ...upload, mode: 'local', pdfBase64: file.subarray(0, 72).toString('base64') }),
    /Word file/,
  );
});

test('the syllabus guide survives a restart without turning undated marks into calendar entries', async (t) => {
  const { api, reopen } = await setup(t);
  const pdfBase64 = positionedPdf([
    { text: 'CHEM 1A03 - Introductory Chemistry' },
    { text: 'Fall 2026' },
    { text: 'Instructor: Dr. Sam Lee' },
    { text: 'Email: sam@example.org' },
    { text: 'Midterm due October 20, 2026 40%' },
    { text: 'Final Exam TBA 60%' },
  ]);
  const draft = (await api.importSyllabus({ ...input, pdfBase64 })).draft!;
  assert.equal(draft.guide?.pending.length, 1);
  assert.match(JSON.stringify(draft.guide?.sections), /sam@example.org/);
  draft.guide.pending[0].title = 'Tampered preview';
  await api.importSyllabus({ ...reviewed, pdfBase64, review: { ...reviewed.review, assessments: [] } });
  const doc = (await reopen()).read().documents[0];
  assert.match(doc.guide!.pending[0].title, /Final Exam/i);
  assert.equal(doc.guide!.pending[0].weightPercent, 60);
  const replacement = await api.saveDocument({
    courseId: doc.courseId,
    id: doc.id,
    title: 'Replacement',
    filename: 'new.pdf',
    base64: input.pdfBase64,
  });
  assert.equal(replacement.guide, undefined);
});

test('explicit dates respect weekday conflicts and ambiguous numeric dates stay unresolved', async (t) => {
  const { syllabusDates } = await import('../server/features/academic/syllabusDates');
  const { store } = await setup(t);
  const read = (line: string) => syllabusDates(line, 'Fall 2026', store.read());
  assert.deepEqual(read('Friday, October 9').dates, ['2026-10-09']);
  assert.deepEqual(read('Thursday, October 9').dates, []);
  assert.deepEqual(read('10/11').dates, []);
  assert.deepEqual(read('September 17-19').dates, ['2026-09-17', '2026-09-19']);
});
