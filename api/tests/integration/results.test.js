import { AcademicYear, AuditEntry, ScoreSheet } from '../../src/models/index.js';
import { gradeOf, DEFAULT_GRADING } from '../../src/services/gradingService.js';
import { schoolToday } from '../../src/utils/dates.js';
import { startTestApp } from '../helpers/testApp.js';

const Y = Number(schoolToday().slice(0, 4));
// Today is in the second term, whatever the date.
const YEAR = {
  name: `${Y - 1}/${Y}`,
  terms: [
    { startsOn: `${Y - 1}-09-10`, endsOn: `${Y - 1}-12-15` },
    { startsOn: `${Y}-01-01`, endsOn: `${Y}-12-30` },
    { startsOn: `${Y}-12-31`, endsOn: `${Y}-12-31` },
  ],
};
const TERM = schoolToday() === `${Y}-12-31` ? 3 : 2;

let t, lafia, jos, maths, english, p4, p5, classTeacher, mathsTeacher, ada, bola, chidi, yearId;
const get = (as, path, query) => t.call('GET', path, { ...as, query });
const put = (as, path, body) => t.call('PUT', path, { ...as, body });
const sheet = (as, extra = {}) => get(as, '/school/results/sheet', { classId: p4.id, subjectId: maths.id, term: TERM, ...extra });
const save = (as, scores, revision, extra = {}) => put(as, '/school/results/sheet', {
  classId: p4.id, subjectId: maths.id, term: TERM, revision, ...extra,
  scores: scores.map(([student, values]) => ({ studentId: student.id, values })),
});
const lock = (as, body = {}) => put(as, '/school/results/lock', { classId: p4.id, term: TERM, locked: true, ...body });
const reports = async (as, extra = {}) => (await get(as, '/school/reports', { classId: p4.id, term: TERM, ...extra }));

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  classTeacher = await t.createTeacher(lafia.as, 1);
  mathsTeacher = await t.createTeacher(lafia.as, 2);
  p4 = await t.createClass(lafia.as, 'Primary 4');
  p5 = await t.createClass(lafia.as, 'Primary 5');
  await t.call('PATCH', `/school/classes/${p4.id}/teacher`, { ...lafia.as, body: { teacherId: classTeacher.id } });
  [ada, bola, chidi] = await Promise.all(['Ada', 'Bola', 'Chidi'].map((firstName, i) => (
    t.createStudent(lafia.as, { admissionNo: `${i}`, firstName, lastName: 'Test', classId: p4.id })
  )));
  const subject = async (as, name) => (await t.call('POST', '/school/subjects', { ...as, body: { name } })).body.subject;
  maths = await subject(lafia.as, 'Mathematics');
  english = await subject(lafia.as, 'English');
});
afterAll(() => t?.stop());

const names = (body) => body.cards.map((c) => [c.student.firstName, c.position, c.classSize]);

test('grades follow the total, and an unfinished score has none', () => {
  const grade = (...values) => gradeOf(DEFAULT_GRADING, values).grade;
  expect(grade(20, 20, 35)).toBe('A1');
  expect(grade(20, 20, 34.5)).toBe('B2');
  expect(grade(0, 0, 0)).toBe('F9');
  expect(gradeOf(DEFAULT_GRADING, [10, null, 50])).toEqual({ total: null, grade: null, remark: null });
  expect(gradeOf(DEFAULT_GRADING, undefined).total).toBeNull();
});

test('subjects belong to one school, once each', async () => {
  expect((await t.call('POST', '/school/subjects', { ...lafia.as, body: { name: 'mathematics' } })).status).toBe(409);
  expect((await get(jos.as, '/school/subjects')).body.subjects).toEqual([]);
  expect((await t.call('PATCH', `/school/subjects/${maths.id}`, { ...jos.as, body: { name: 'X' } })).status).toBe(404);
});

test('a class gets subjects and teachers from its own school only', async () => {
  const set = (as, subjects) => put(as, `/school/classes/${p4.id}/subjects`, { subjects });
  const stranger = await t.createTeacher(jos.as, 9);
  expect((await set(jos.as, [])).status).toBe(404);
  expect((await set(lafia.as, [{ subjectId: maths.id, teacherId: stranger.id }])).status).toBe(400);
  expect((await set(lafia.as, [{ subjectId: 'a'.repeat(24), teacherId: null }])).status).toBe(400);
  const list = [{ subjectId: maths.id, teacherId: mathsTeacher.id }, { subjectId: english.id, teacherId: null }];
  expect((await set(lafia.as, list)).body.subjects).toEqual(list);
  expect((await get(lafia.as, `/school/classes/${p4.id}/subjects`)).body.subjects).toHaveLength(2);
});

test('scores need a school year first', async () => {
  expect((await sheet(mathsTeacher.as)).body.errorCode).toBe('NO_SCHOOL_YEAR');
  yearId = (await t.call('POST', '/school/years', { ...lafia.as, body: YEAR })).body.year.id;
  await t.call('POST', `/school/years/${yearId}/start`, { ...lafia.as, body: {} });
  const theirs = (await t.call('POST', '/school/years', { ...jos.as, body: YEAR })).body.year.id;
  await t.call('POST', `/school/years/${theirs}/start`, { ...jos.as, body: {} });
  expect((await sheet(mathsTeacher.as)).body).toMatchObject({ revision: 0, locked: false, subject: { name: 'Mathematics' } });
});

test('marking can be changed until scores exist, and must make sense', async () => {
  const good = { ...DEFAULT_GRADING, parts: [{ name: 'Tests', max: 40 }, { name: 'Exam', max: 60 }] };
  const bad = [
    { ...good, parts: [{ name: 'Exam', max: 90 }] },
    { ...good, grades: [{ from: 0, grade: 'F', remark: 'Fail' }, { from: 50, grade: 'P', remark: 'Pass' }] },
    { ...good, grades: [{ from: 50, grade: 'P', remark: 'Pass' }, { from: 10, grade: 'F', remark: 'Fail' }] },
  ];
  for (const body of bad) expect((await put(lafia.as, '/school/grading', body)).status).toBe(400);
  expect((await put(lafia.as, '/school/grading', good)).status).toBe(200);
  expect((await sheet(lafia.as)).body.parts).toEqual(good.parts);
  expect((await put(lafia.as, '/school/grading', DEFAULT_GRADING)).status).toBe(200);
});

describe('Entering scores', () => {
  test('only the subject teacher and school admins may', async () => {
    for (const as of [classTeacher.as, jos.as]) {
      expect((await sheet(as)).status).toBe(404);
      expect((await save(as, [[ada, [1, 1, 1]]], 0)).status).toBe(404);
    }
    expect((await get(classTeacher.as, '/school/results', { term: TERM })).body.sheets).toEqual([]);
    expect((await sheet(mathsTeacher.as, { subjectId: english.id })).status).toBe(404);
  });

  test('refuses scores that cannot be right', async () => {
    for (const values of [[21, 0, 0], [-1, 0, 0], [1.25, 0, 0], [1, 1], ['5', 1, 1]]) {
      expect((await save(mathsTeacher.as, [[ada, values]], 0)).status).toBe(400);
    }
    const other = await t.createStudent(lafia.as, { admissionNo: 'P5', classId: p5.id });
    expect((await save(mathsTeacher.as, [[other, [1, 1, 1]]], 0)).status).toBe(400);
    expect(await ScoreSheet.countDocuments()).toBe(0);
  });

  test('two people starting at once cannot undo each other', async () => {
    const answers = await Promise.all([
      save(mathsTeacher.as, [[ada, [18, 17, 50]]], 0), save(lafia.as, [[ada, [1, 1, 1]]], 0),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const { revision } = (await sheet(mathsTeacher.as)).body;
    expect((await save(mathsTeacher.as, [[ada, [18, 17, 50]], [bola, [18, 17, 50]], [chidi, [10, null, null]]], revision)).status).toBe(200);
    const { body } = await sheet(mathsTeacher.as);
    expect(body.students.map((s) => [s.firstName, s.total, s.grade])).toEqual([['Ada', 85, 'A1'], ['Bola', 85, 'A1'], ['Chidi', null, null]]);
    expect(body.students[2].values).toEqual([10, null, null]);
    const { sheets } = (await get(mathsTeacher.as, '/school/results', { term: TERM })).body;
    expect(sheets).toEqual([expect.objectContaining({ class: 'Primary 4', subject: 'Mathematics', students: 3, complete: 2, locked: false })]);
  });

  test('marking cannot change once scores exist, except showing positions', async () => {
    const changed = { ...DEFAULT_GRADING, parts: [{ name: 'Exam', max: 100 }] };
    expect((await put(lafia.as, '/school/grading', changed)).body.errorCode).toBe('SCORES_EXIST');
    expect((await put(lafia.as, '/school/grading', { ...DEFAULT_GRADING, showPosition: false })).status).toBe(200);
    expect((await put(lafia.as, '/school/grading', DEFAULT_GRADING)).status).toBe(200);
  });
});

describe('Report cards', () => {
  test('are for admins and the class teacher', async () => {
    expect((await reports(mathsTeacher.as)).status).toBe(404);
    expect((await reports(jos.as)).status).toBe(404);
    expect((await reports(classTeacher.as)).status).toBe(200);
  });

  test('show totals, shared places, attendance and remarks', async () => {
    const day = schoolToday();
    const records = [{ studentId: ada.id, status: 'late' }, { studentId: bola.id, status: 'absent' }];
    await t.call('POST', '/school/attendance', { ...classTeacher.as, body: { classId: p4.id, date: day, records } });
    await save(lafia.as, [[chidi, [10, 10, 30]]], 0, { subjectId: english.id });

    const remark = (as, text) => put(as, '/school/reports/remark', { studentId: ada.id, term: TERM, remark: text });
    expect((await remark(mathsTeacher.as, 'No')).status).toBe(404);
    expect((await remark(jos.as, 'No')).status).toBe(404);
    expect((await remark(classTeacher.as, 'Works hard')).status).toBe(204);
    expect((await remark(lafia.as, 'Well done')).status).toBe(204);

    const { body } = await reports(lafia.as);
    expect(body).toMatchObject({ final: false, year: { name: YEAR.name }, term: TERM });
    const [a, b, c] = body.cards;
    expect(a).toMatchObject({
      average: 85, position: 1, classSize: 3, attendance: { present: 1, days: 1 }, remarks: { teacher: 'Works hard', head: 'Well done' },
    });
    expect(b).toMatchObject({ position: 1, attendance: { present: 0, days: 1 } });
    expect(c).toMatchObject({ average: 50, position: 3 });
    expect(c.results.map((r) => [r.subject, r.total])).toEqual([['English', 50], ['Mathematics', null]]);
  });

  test('sending the same scores twice, after a lost answer, is harmless', async () => {
    const { revision } = (await sheet(mathsTeacher.as)).body;
    const scores = [[ada, [18, 17, 50]]];
    expect((await save(mathsTeacher.as, scores, 0)).body).toEqual({ revision });
    expect((await save(mathsTeacher.as, [[ada, [18, 17, 49]]], 0)).body.errorCode).toBe('SCORES_CHANGED');
  });

  test('settings sent with their fields in another order count as the same', async () => {
    const grades = DEFAULT_GRADING.grades.map(({ from, grade, remark }) => ({ grade, from, remark }));
    expect((await put(lafia.as, '/school/grading', { ...DEFAULT_GRADING, grades })).status).toBe(200);
  });

  test('locking stops every change until an admin unlocks', async () => {
    expect((await lock(classTeacher.as)).status).toBe(403);
    expect((await lock(jos.as)).status).toBe(404);
    expect((await lock(lafia.as, { subjectId: maths.id })).body.changed).toBe(1);
    const { revision } = (await sheet(mathsTeacher.as)).body;
    for (const as of [mathsTeacher.as, lafia.as]) {
      expect((await save(as, [[ada, [1, 1, 1]]], revision)).body.errorCode).toBe('RESULTS_LOCKED');
    }
    expect((await reports(lafia.as)).body.final).toBe(false);
    await lock(lafia.as);
    expect((await reports(lafia.as)).body.final).toBe(true);
    const remark = { studentId: ada.id, term: TERM, remark: 'Changed' };
    expect((await put(classTeacher.as, '/school/reports/remark', remark)).body.errorCode).toBe('RESULTS_LOCKED');
    await lock(lafia.as, { locked: false });
    expect((await save(mathsTeacher.as, [[ada, [18, 17, 50]]], revision)).status).toBe(200);
  });

  test('a student who changes class during the term keeps their scores', async () => {
    const first = await t.createClass(lafia.as, 'Nursery 1');
    const dayo = await t.createStudent(lafia.as, { admissionNo: 'DY', firstName: 'Dayo', classId: first.id });
    await put(lafia.as, `/school/classes/${first.id}/subjects`, { subjects: [{ subjectId: maths.id, teacherId: null }] });
    await save(lafia.as, [[dayo, [20, 15, 50]]], 0, { classId: first.id });
    await t.call('PATCH', `/school/students/${dayo.id}`, { ...lafia.as, body: { classId: p5.id } });
    const { cards } = (await reports(lafia.as, { classId: p5.id })).body;
    expect(cards.find((c) => c.student.id === dayo.id)).toMatchObject({ average: 85 });
    expect((await reports(lafia.as, { classId: first.id })).body.cards).toEqual([]);

    // Primary 4 was final with Bola on it, so Bola's card stays there.
    await t.call('PATCH', `/school/students/${bola.id}`, { ...lafia.as, body: { classId: p5.id } });
    expect((await reports(lafia.as)).body.cards.map((c) => c.student.firstName)).toEqual(['Ada', 'Bola', 'Chidi']);
  });

  test('final cards stay exactly the same when students move or leave', async () => {
    // Set up a class of its own, with three students and two subjects.
    const p6 = await t.createClass(lafia.as, 'Primary 6');
    const [x, y, z] = await Promise.all(['Xena', 'Yemi', 'Zara'].map((firstName) => (
      t.createStudent(lafia.as, { admissionNo: firstName, firstName, lastName: 'Six', classId: p6.id })
    )));
    const subjects = [{ subjectId: maths.id, teacherId: mathsTeacher.id }, { subjectId: english.id, teacherId: mathsTeacher.id }];
    await put(lafia.as, `/school/classes/${p6.id}/subjects`, { subjects });
    const here = { classId: p6.id };
    await save(lafia.as, [[x, [20, 20, 50]], [y, [10, 10, 40]], [z, [5, 5, 20]]], 0, here);

    // English has no scores. Locking everything covers it too.
    expect((await lock(lafia.as, { ...here, subjectId: maths.id })).body.final).toBe(false);
    expect((await lock(lafia.as, here)).body.final).toBe(true);
    expect((await save(mathsTeacher.as, [[z, [20, 20, 60]]], 1, { ...here, subjectId: english.id })).body.errorCode).toBe('RESULTS_LOCKED');
    const before = (await reports(lafia.as, here)).body;
    expect(names(before)).toEqual([['Xena', 1, 3], ['Yemi', 2, 3], ['Zara', 3, 3]]);

    await t.call('PATCH', `/school/students/${x.id}`, { ...lafia.as, body: { classId: p4.id } });
    await t.call('PATCH', `/school/students/${y.id}`, { ...lafia.as, body: { status: 'transferred' } });
    await put(lafia.as, '/school/grading', { ...DEFAULT_GRADING, showPosition: false });
    await put(lafia.as, `/school/classes/${p6.id}/subjects`, { subjects: [] });
    expect((await reports(lafia.as, here)).body).toEqual(before);
    await put(lafia.as, '/school/grading', DEFAULT_GRADING);

    // Xena's card for this term belongs to the old class, and is closed to the new teacher.
    expect((await reports(lafia.as)).body.cards.map((c) => c.student.firstName)).not.toContain('Xena');
    const remark = { studentId: x.id, term: TERM, remark: 'New' };
    expect((await put(classTeacher.as, '/school/reports/remark', remark)).status).toBe(404);
    expect((await put(lafia.as, '/school/reports/remark', remark)).body.errorCode).toBe('RESULTS_LOCKED');

    expect((await lock(lafia.as, { ...here, locked: false })).body.final).toBe(false);
    await put(lafia.as, `/school/classes/${p6.id}/subjects`, { subjects });
    const { revision } = (await sheet(lafia.as, here)).body;
    expect((await save(lafia.as, [[x, [20, 20, 55]]], revision, here)).status).toBe(200); // corrected after moving
    expect(names((await reports(lafia.as, here)).body)).toEqual(names(before));
    expect((await lock(lafia.as, here)).body.final).toBe(true);
    const again = (await reports(lafia.as, here)).body;
    expect(names(again)).toEqual(names(before));
    expect(again.cards[0].average).toBe(95);
  });

  test('a student who joins a class that is already final still gets a card', async () => {
    const make = (name) => t.createClass(lafia.as, name);
    const [from, to] = [await make('Primary 1'), await make('Primary 2')];
    const mover = await t.createStudent(lafia.as, { admissionNo: 'MV', firstName: 'Mover', classId: from.id });
    const other = await t.createStudent(lafia.as, { admissionNo: 'OT', firstName: 'Other', classId: to.id });
    for (const [cls, student] of [[from, mover], [to, other]]) {
      await put(lafia.as, `/school/classes/${cls.id}/subjects`, { subjects: [{ subjectId: maths.id, teacherId: null }] });
      await save(lafia.as, [[student, [20, 20, 40]]], 0, { classId: cls.id });
    }
    await lock(lafia.as, { classId: to.id });
    await t.call('PATCH', `/school/students/${mover.id}`, { ...lafia.as, body: { classId: to.id } });
    await lock(lafia.as, { classId: from.id });
    expect(names((await reports(lafia.as, { classId: from.id })).body)).toEqual([['Mover', 1, 1]]);
    expect(names((await reports(lafia.as, { classId: to.id })).body)).toEqual([['Other', 1, 1]]);
  });

  test('after a move, the old teachers can no longer add anything', async () => {
    const [from, to] = [await t.createClass(lafia.as, 'Nursery 2'), await t.createClass(lafia.as, 'Nursery 3')];
    const [oldTeacher, newTeacher] = [await t.createTeacher(lafia.as, 7), await t.createTeacher(lafia.as, 8)];
    const child = await t.createStudent(lafia.as, { admissionNo: 'CH', firstName: 'Child', classId: from.id });
    for (const [cls, teacher] of [[from, oldTeacher], [to, newTeacher]]) {
      await t.call('PATCH', `/school/classes/${cls.id}/teacher`, { ...lafia.as, body: { teacherId: teacher.id } });
      await put(lafia.as, `/school/classes/${cls.id}/subjects`, { subjects: [{ subjectId: maths.id, teacherId: teacher.id }] });
    }
    const here = { classId: from.id };
    expect((await save(oldTeacher.as, [[child, [null, null, null]]], 0, here)).status).toBe(200);
    await t.call('PATCH', `/school/students/${child.id}`, { ...lafia.as, body: { classId: to.id } });

    expect((await sheet(oldTeacher.as, here)).body.students).toEqual([]);
    expect((await save(oldTeacher.as, [[child, [20, 20, 60]]], 1, here)).status).toBe(400);
    const remark = (as, text) => put(as, '/school/reports/remark', { studentId: child.id, term: TERM, remark: text });
    expect((await remark(newTeacher.as, 'Mine')).status).toBe(204);
    expect((await remark(oldTeacher.as, 'Replaced')).status).toBe(404);
    expect((await reports(lafia.as, { classId: to.id })).body.cards[0].remarks.teacher).toBe('Mine');
  });

  test('a student left off final cards is named until the class is locked again', async () => {
    const [home, other] = [await t.createClass(lafia.as, 'Junior 1'), await t.createClass(lafia.as, 'Junior 2')];
    const [stays, returns] = [
      await t.createStudent(lafia.as, { admissionNo: 'S1', firstName: 'Stays', classId: home.id }),
      await t.createStudent(lafia.as, { admissionNo: 'S2', firstName: 'Returns', classId: home.id }),
    ];
    const here = { classId: home.id };
    const move = (cls) => t.call('PATCH', `/school/students/${returns.id}`, { ...lafia.as, body: { classId: cls.id } });
    await put(lafia.as, `/school/classes/${home.id}/subjects`, { subjects: [{ subjectId: maths.id, teacherId: null }] });
    await save(lafia.as, [[stays, [20, 20, 40]], [returns, [10, 10, 40]]], 0, here);
    await move(other);
    await lock(lafia.as, here);
    expect((await reports(lafia.as, here)).body.leftOut).toEqual([]);
    await move(home);
    expect((await reports(lafia.as, here)).body.leftOut).toMatchObject([{ firstName: 'Returns' }]);
    await lock(lafia.as, { ...here, locked: false });
    await lock(lafia.as, here);
    const { cards, leftOut } = (await reports(lafia.as, here)).body;
    expect([cards.length, leftOut]).toEqual([2, []]);
  });

  test('a remark sent at the moment of locking is on the card, or refused', async () => {
    const cls = await t.createClass(lafia.as, 'Primary 3');
    const student = await t.createStudent(lafia.as, { admissionNo: 'RM', classId: cls.id });
    await put(lafia.as, `/school/classes/${cls.id}/subjects`, { subjects: [{ subjectId: maths.id, teacherId: null }] });
    await save(lafia.as, [[student, [20, 20, 40]]], 0, { classId: cls.id });
    for (let i = 0; i < 6; i += 1) {
      const text = `Remark ${i}`;
      const [sent] = await Promise.all([
        put(lafia.as, '/school/reports/remark', { studentId: student.id, term: TERM, remark: text }), lock(lafia.as, { classId: cls.id }),
      ]);
      const { cards } = (await reports(lafia.as, { classId: cls.id })).body;
      expect(cards[0].remarks.head === text).toBe(sent.status === 204);
      await lock(lafia.as, { classId: cls.id, locked: false });
    }
  });

  test('scores for one term always use the same marking, even entered late', async () => {
    const other = TERM === 3 ? 2 : TERM - 1;
    await save(lafia.as, [[ada, [18, 17, 50]]], 0, { term: other });
    await ScoreSheet.deleteMany({ term: TERM, schoolId: lafia.school.id });
    const parts = [{ name: 'Project', max: 40 }, { name: 'Exam', max: 60 }];
    expect((await put(lafia.as, '/school/grading', { ...DEFAULT_GRADING, parts })).status).toBe(200);
    expect((await sheet(lafia.as, { term: other, subjectId: english.id })).body.parts).toEqual(DEFAULT_GRADING.parts);
    expect((await sheet(lafia.as)).body.parts).toEqual(parts);
  });

  test('results and remarks never reach the audit trail or the logs', async () => {
    const trail = JSON.stringify(await AuditEntry.find({ action: /^results/ }).lean());
    for (const text of ['Works hard', 'values', 'Ada']) {
      expect(trail).not.toContain(text);
      expect(t.logs.join('')).not.toContain(text);
    }
  });

  test('results left open can still be locked after the year has closed', async () => {
    const term = TERM === 3 ? 2 : TERM - 1;
    await AcademicYear.updateOne({ _id: yearId }, { status: 'closed' });
    const body = { term, yearId };
    expect((await reports(lafia.as, body)).body.final).toBe(false);
    expect((await lock(lafia.as, body)).body.final).toBe(true);
    expect((await reports(lafia.as, body)).body.final).toBe(true);
    expect((await lock(lafia.as, { ...body, locked: false })).body.errorCode).toBe('YEAR_CLOSED');
    expect((await reports(classTeacher.as, body)).status).toBe(404);
  });
});
