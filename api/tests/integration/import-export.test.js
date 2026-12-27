import { randomUUID } from 'node:crypto';
import { Alert, AuditEntry, Enrolment, ParentLink, Student, User } from '../../src/models/index.js';
import { schoolToday } from '../../src/utils/dates.js';
import { startTestApp } from '../helpers/testApp.js';

let t, lafia, jos, teacher, p4;
const TODAY = schoolToday();
const Y = Number(TODAY.slice(0, 4));
const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
  .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));
const TERM = TODAY === `${Y}-12-31` ? 3 : 2;

const post = (as, path, body) => t.call('POST', path, { ...as, body });
const bring = async (kind, rows, body = {}, as = lafia.as) => (await post(as, `/school/import/${kind}`, { rows, save: true, ...body })).body;
const take = (list, body = {}, as = lafia.as) => post(as, '/school/export', { list, ...body });
const child = (n, more) => ({ admissionNo: `A-${n}`, firstName: `Child${n}`, lastName: 'Musa', ...more });

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  teacher = await t.createTeacher(lafia.as, 1);
  p4 = await t.createClass(lafia.as, 'Primary 4');
  const { year } = (await post(lafia.as, '/school/years', { name: `${Y - 1}/${Y}`, terms })).body;
  await post(lafia.as, `/school/years/${year.id}/start`, {});
});
afterAll(() => t?.stop());

describe('Bringing in students', () => {
  test('names every problem by row, never what was typed, and saves nothing', async () => {
    await t.createStudent(lafia.as, { admissionNo: 'OLD' });
    const answer = await bring('students', [
      child(1, { class: 'primary 4' }), child(1), child(2, { class: 'Secret 9' }), child(3, { dateOfBirth: '31/02/2016' }),
      child(4, { admissionNo: 'OLD' }), { firstName: 'NoNumber', lastName: 'X' }, child(5, { nin: '12345678901' }),
    ]);
    expect(answer.saved).toBe(false);
    expect(answer.problems.map((p) => p.row)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(JSON.stringify(answer.problems)).not.toMatch(/Secret|NoNumber|123456|nin/);
    expect(await Student.countDocuments({ firstName: /^Child/ })).toBe(0);
  });

  test('checking saves nothing, then everything comes in together and in the right class', async () => {
    const rows = [child(1, { class: 'primary 4', dateOfBirth: '2016-05-01', guardianPhone: '08031234567' }), child(2)];
    expect(await bring('students', rows, { save: false })).toEqual({ count: 2, problems: [], saved: false });
    expect(await Student.countDocuments({ firstName: /^Child/ })).toBe(0);
    expect(await bring('students', rows)).toEqual({ count: 2, problems: [], saved: true });
    const made = await Student.findOne({ admissionNo: 'A-1' });
    expect([String(made.classId), made.status]).toEqual([p4.id, 'active']);
    expect(await Enrolment.countDocuments({ studentId: made._id, classId: p4.id })).toBe(1);
    expect((await bring('students', rows)).problems).toHaveLength(2); // sending it again adds nobody
  });

  test('refuses a class name that two classes share', async () => {
    for (const name of ['Nursery One', 'nursery one']) await t.createClass(lafia.as, name);
    expect((await bring('students', [child(9, { class: 'Nursery One' })])).problems).toMatchObject([{ row: 1, message: /Two of your classes/ }]);
  });

  test('two files at once cannot make the same student twice', async () => {
    const send = () => post(lafia.as, '/school/import/students', { rows: [child(50), child(51)], save: true });
    const answers = await Promise.all([send(), send()]);
    expect(answers.filter((r) => r.body.saved)).toHaveLength(1);
    for (const r of answers) expect([200, 409]).toContain(r.status);
    expect(await Student.countDocuments({ admissionNo: /^A-5/ })).toBe(2);
  });

  test('500 rows are fine, 501 are refused', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => child(1000 + i, { class: 'Primary 4' }));
    expect((await post(jos.as, '/school/import/students', { rows, save: true })).status).toBe(400);
    await t.createClass(jos.as, 'Primary 4');
    expect((await bring('students', rows.slice(1), {}, jos.as)).saved).toBe(true);
  });
});

describe('Bringing in people', () => {
  test('teachers get their own temporary password, which works once', async () => {
    const bad = await bring('teachers', [{ name: 'A', email: teacher.email }, { name: 'B', email: 'b@x.test' }, { name: 'C', email: 'B@x.test' }]);
    expect(bad.problems.map((p) => p.row)).toEqual([1, 3]);
    const { accounts } = await bring('teachers', [{ name: 'Bisi', email: 'Bisi@lafia.test' }, { name: 'Sani', email: 'sani@lafia.test' }]);
    expect(accounts.map((a) => a.email)).toEqual(['bisi@lafia.test', 'sani@lafia.test']);
    expect(accounts[0].temporaryPassword).not.toBe(accounts[1].temporaryPassword);
    const signIn = await post({}, '/auth/login', { email: 'bisi@lafia.test', password: accounts[0].temporaryPassword, schoolSlug: 'lafia' });
    expect(signIn.body.user).toMatchObject({ role: 'teacher', mustChangePassword: true });
    expect(await t.login('bisi@lafia.test', 'lafia', accounts[1].temporaryPassword)).toBeUndefined();
  });

  test('one parent on two rows is one account with two children', async () => {
    const rows = [1, 2].map((n) => ({ admissionNo: `A-${n}`, name: 'Ngozi Musa', email: 'ngozi@home.test' }));
    const { parents } = await bring('parents', rows, { save: false });
    expect(parents).toEqual([{
      name: 'Ngozi Musa', email: 'ngozi@home.test', children: [1, 2].map((n) => ({ firstName: `Child${n}`, lastName: 'Musa', admissionNo: `A-${n}` })),
    }]);
    const answer = await bring('parents', rows);
    expect(answer).toMatchObject({ saved: true, accounts: [{ email: 'ngozi@home.test' }] });
    const { _id } = await User.findOne({ email: 'ngozi@home.test' });
    expect(await ParentLink.countDocuments({ parentId: _id })).toBe(2);
  });

  test('a parent who has an account is linked only after a yes', async () => {
    const rows = [{ admissionNo: 'A-50', name: 'Someone', email: 'ngozi@home.test' }];
    const asked = await bring('parents', rows);
    expect(asked).toMatchObject({ saved: false, problems: [], parents: [{ name: 'Ngozi Musa', differentName: true, children: [{ firstName: 'Child50' }] }] });
    expect((await bring('parents', rows, { linkExisting: ['a'.repeat(24)] })).saved).toBe(false);
    expect((await bring('parents', rows, { linkExisting: [asked.parents[0].id] }))).toMatchObject({ saved: true, accounts: [] });
    expect((await bring('parents', rows)).problems).toMatchObject([{ message: 'This parent is already linked to this student.' }]);
  });

  test('lost passwords are made again, only for new people who never signed in', async () => {
    const renew = (body, as = lafia.as) => post(as, '/school/import/passwords', { role: 'teacher', save: true, ...body });
    expect((await renew({ save: false })).body).toEqual({ count: 1, saved: false }); // Bisi signed in above
    const { accounts } = (await renew()).body;
    expect(accounts.map((a) => a.email)).toEqual(['sani@lafia.test']);
    expect((await renew({ save: false }, jos.as)).body.count).toBe(0);
    expect((await renew({ role: 'school_admin' })).status).toBe(400);
    expect((await post({}, '/auth/login', { email: 'sani@lafia.test', password: accounts[0].temporaryPassword, schoolSlug: 'lafia' })).status).toBe(200);
    expect((await renew()).body).toEqual({ count: 0, saved: false });
    await User.collection.updateOne({ email: 'ngozi@home.test' }, { $set: { createdAt: new Date(Date.now() - 25 * 60 * 60_000) } });
    expect((await renew({ role: 'parent', save: false })).body.count).toBe(0);
    expect(await AuditEntry.countDocuments({ action: 'teachers.passwords_renewed', count: 1 })).toBe(1);
  });

  test('refuses staff, unknown students, and one email with two names', async () => {
    const { problems } = await bring('parents', [
      { admissionNo: 'A-1', name: 'T', email: teacher.email }, { admissionNo: 'NONE', name: 'U', email: 'u@home.test' },
      { admissionNo: 'A-1', name: 'V', email: 'v@home.test' }, { admissionNo: 'A-2', name: 'W', email: 'v@home.test' },
      { admissionNo: 'A-1001', name: 'Other school', email: 'o@home.test' },
    ]);
    expect(problems.map((p) => p.row)).toEqual([1, 2, 4, 5]);
  });
});

describe('Taking lists out', () => {
  beforeAll(async () => {
    const students = await Student.find({ schoolId: lafia.school.id, classId: p4.id });
    await t.call('PATCH', `/school/classes/${p4.id}/teacher`, { ...lafia.as, body: { teacherId: teacher.id } });
    await post(teacher.as, '/school/attendance', {
      classId: p4.id, date: TODAY, records: students.map((s) => ({ studentId: s.id, status: 'late', note: 'Private note' })),
    });
    const { subject } = (await post(lafia.as, '/school/subjects', { name: 'Mathematics' })).body;
    await t.call('PUT', `/school/classes/${p4.id}/subjects`, { ...lafia.as, body: { subjects: [{ subjectId: subject.id, teacherId: null }] } });
    await t.call('PUT', '/school/results/sheet', { ...lafia.as, body: {
      classId: p4.id, subjectId: subject.id, term: TERM, revision: 0, scores: [{ studentId: students[0].id, values: [20, 15.5, 45] }],
    } });
    await t.call('PUT', '/school/fees', { ...lafia.as, body: { classId: p4.id, term: TERM, items: [{ name: 'Tuition', amount: 5_000_050 }] } });
    await post(lafia.as, '/school/invoices', { classId: p4.id, term: TERM });
    const { invoices } = (await t.call('GET', '/school/invoices', lafia.as)).body;
    await post(lafia.as, `/school/invoices/${invoices[0].id}/payments`, { amount: 1_000_000, method: 'pos', paidOn: TODAY, key: randomUUID() });
  });

  test('each list has the right rows', async () => {
    const rows = async (list, body) => (await take(list, body)).body.rows;
    expect((await rows('students')).find((r) => r[0] === 'A-1')).toEqual([
      'A-1', 'Musa', 'Child1', 'Primary 4', '2016-05-01', '', '', '08031234567', 'active',
    ]);
    expect(await rows('parents')).toContainEqual(['A-2', 'Ngozi Musa', 'ngozi@home.test', 'Musa, Child2']);
    expect((await rows('teachers')).map((r) => r[0])).toEqual(['Bisi', 'Sani', 'Teacher 1']);
    expect(await rows('results', { term: TERM })).toEqual([['A-1', 'Musa', 'Child1', 'Primary 4', 'Mathematics', 20, 15.5, 45, 80.5, 'A1', 'no']]);
    expect(await rows('attendance', { term: TERM })).toEqual([['A-1', 'Musa', 'Child1', 'Primary 4', 0, 1, 0, 0]]);
    expect(await rows('invoices', { term: TERM })).toEqual([['INV-00001', 'A-1', 'Musa', 'Child1', 'Primary 4', 50_000.5, 10_000, 40_000.5, 'no']]);
    expect(await rows('payments', { term: TERM })).toEqual([
      ['RCT-00001', TODAY, 'INV-00001', 'A-1', 'Musa', 'Child1', 'Primary 4', 10_000, 'pos', 'no', ''],
    ]);
  });

  test('the first page adds up registers and fees, for this school only', async () => {
    const { classes, fees } = (await t.call('GET', '/school/dashboard', lafia.as)).body;
    expect(classes.find((c) => c.id === p4.id)).toEqual({ id: p4.id, name: 'Primary 4', students: 1, marked: 1, here: 1 });
    expect(fees).toEqual({ term: TERM, total: 5_000_050, paid: 1_000_000 });
    expect((await t.call('GET', '/school/dashboard', jos.as)).body).toMatchObject({ fees: null, classes: [{ marked: 0 }] });
  });

  test('needs a term where one makes sense, and stays inside the school', async () => {
    expect((await take('results')).status).toBe(400);
    expect((await take('students', { term: 1 })).status).toBe(400);
    const { years: [mine] } = (await t.call('GET', '/school/years', lafia.as)).body;
    expect((await take('results', { term: 1, yearId: mine.id }, jos.as)).status).toBe(404);
    expect((await take('parents', {}, jos.as)).body.rows).toEqual([]);
    for (const list of ['attendance', 'students', 'parents']) {
      expect(JSON.stringify((await take(list, list === 'attendance' ? { term: TERM } : {})).body)).not.toMatch(/Private note|password/i);
    }
  });

  test('a lot of data, or a list of everyone, raises an alert for that school', async () => {
    const kinds = async (as) => (await t.call('GET', '/school/alerts', as)).body.alerts.map((a) => a.kind);
    const { schoolId } = await User.findOne({ email: teacher.email });
    await AuditEntry.collection.deleteMany({ schoolId, action: /exported$/ });
    await Alert.deleteMany({});
    await take('teachers');
    expect(await kinds(lafia.as)).not.toContain('bulk_export');
    expect((await take('students', {}, jos.as)).body.rows).toHaveLength(500);
    expect(await kinds(jos.as)).toContain('bulk_export');
    expect(await kinds(lafia.as)).not.toContain('bulk_export');
    await take('parents');
    expect(await kinds(lafia.as)).toContain('bulk_export');
  });
});

test('the audit trail has counts, and nothing personal is logged', async () => {
  const entries = await AuditEntry.find({ action: /(imported|exported)$/, schoolId: lafia.school.id }).lean();
  expect(entries.find((e) => e.action === 'students.imported').count).toBe(2);
  const text = JSON.stringify(entries) + t.logs.join('');
  for (const value of ['Child1', 'Ngozi', 'home.test', 'A-50']) expect(text).not.toContain(value);
});
