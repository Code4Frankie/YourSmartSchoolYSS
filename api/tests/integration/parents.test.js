import { Announcement, Attendance, AuditEntry, ParentLink } from '../../src/models/index.js';
import { CONSENT_WORDING } from '../../src/services/parentService.js';
import { schoolToday } from '../../src/utils/dates.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, lafia, jos, teacher, p4, p5, ada, bola, stranger, mum, year;
const TODAY = schoolToday();
const Y = Number(TODAY.slice(0, 4));
const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
  .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));
const TERM = TODAY === `${Y}-12-31` ? 3 : 2;

const get = (as, path, query) => t.call('GET', path, { ...as, query });
const post = (as, path, body) => t.call('POST', path, { ...as, body });
const link = (as, student, body) => post(as, `/school/students/${student.id}/parents`, body);
const report = (as, child) => get(as, `/school/children/${child.id}/report`, { yearId: year.id, term: TERM });
const setLock = (locked) => t.call('PUT', '/school/results/lock', { ...lafia.as, body: { classId: p4.id, term: TERM, locked } });

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  teacher = await t.createTeacher(lafia.as, 1);
  p4 = await t.createClass(lafia.as, 'Primary 4');
  p5 = await t.createClass(lafia.as, 'Primary 5');
  await t.call('PATCH', `/school/classes/${p4.id}/teacher`, { ...lafia.as, body: { teacherId: teacher.id } });
  ada = await t.createStudent(lafia.as, { admissionNo: '1', firstName: 'Ada', classId: p4.id });
  bola = await t.createStudent(lafia.as, { admissionNo: '2', firstName: 'Bola', classId: p5.id });
  stranger = await t.createStudent(lafia.as, { admissionNo: '3', firstName: 'Chidi', classId: p4.id });
  year = (await post(lafia.as, '/school/years', { name: `${Y - 1}/${Y}`, terms })).body.year;
  await post(lafia.as, `/school/years/${year.id}/start`, {});
  mum = await t.createParent(lafia.as, 1, ada);
});
afterAll(() => t?.stop());

describe('Linking parents', () => {
  test('a new parent gets a temporary password that must be changed', async () => {
    const res = await link(lafia.as, stranger, { name: 'New Parent', email: 'new@lafia.test' });
    expect(res.status).toBe(201);
    const token = await t.login('new@lafia.test', 'lafia', res.body.temporaryPassword);
    expect((await get({ token, slug: 'lafia' }, '/school/children')).body.errorCode).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  test('a used email never links by itself', async () => {
    const again = await link(lafia.as, bola, { name: 'Someone', email: mum.email });
    expect([again.status, again.body.errorCode]).toEqual([409, 'PARENT_EXISTS']);
    const staff = await link(lafia.as, bola, { name: 'Someone', email: teacher.email });
    expect([staff.status, staff.body.errorCode]).toEqual([409, 'ALREADY_EXISTS']);
    expect(await ParentLink.countDocuments({ studentId: bola.id })).toBe(0);
  });

  test('the same parent can have two children, but not the same one twice', async () => {
    expect((await link(lafia.as, bola, { parentId: mum.id })).status).toBe(201);
    expect((await link(lafia.as, bola, { parentId: mum.id })).status).toBe(409);
    const { children } = (await get(mum.as, '/school/children')).body;
    expect(children.map((c) => [c.firstName, c.class])).toEqual([['Ada', 'Primary 4'], ['Bola', 'Primary 5']]);
    const { parents } = (await get(lafia.as, '/school/parents', { search: mum.email })).body;
    expect(parents[0].children.map((c) => c.firstName)).toEqual(['Ada', 'Bola']);
  });

  test('only a parent account of the same school can be linked', async () => {
    const away = await t.createStudent(jos.as, { admissionNo: '1' });
    expect((await link(jos.as, away, { parentId: mum.id })).status).toBe(400);
    expect((await link(lafia.as, bola, { parentId: teacher.id })).status).toBe(400);
    expect((await link(jos.as, ada, { name: 'X', email: 'x@jos.test' })).status).toBe(404);
    expect((await get(jos.as, `/school/students/${ada.id}/family`)).status).toBe(404);
    expect((await t.call('DELETE', `/school/students/${ada.id}/parents/${mum.id}`, jos.as)).status).toBe(404);
    expect((await get(jos.as, '/school/parents')).body.total).toBe(0);
    expect((await link(lafia.as, bola, { parentId: mum.id, email: 'x@lafia.test' })).status).toBe(400);
  });
});

describe('What a parent sees', () => {
  beforeAll(async () => {
    const records = [{ studentId: ada.id, status: 'absent', note: 'Private note' }, { studentId: stranger.id, status: 'present' }];
    await post(teacher.as, '/school/attendance', { classId: p4.id, date: TODAY, records });
    const { subject } = (await post(lafia.as, '/school/subjects', { name: 'Mathematics' })).body;
    await t.call('PUT', `/school/classes/${p4.id}/subjects`, { ...lafia.as, body: { subjects: [{ subjectId: subject.id, teacherId: null }] } });
    await t.call('PUT', '/school/results/sheet', { ...lafia.as, body: {
      classId: p4.id, subjectId: subject.id, term: TERM, revision: 0,
      scores: [{ studentId: ada.id, values: [20, 20, 40] }, { studentId: stranger.id, values: [10, 10, 40] }],
    } });
  });

  test('attendance without the notes teachers write', async () => {
    const { body } = await get(mum.as, `/school/children/${ada.id}`);
    expect(body.attendance).toMatchObject({ term: TERM, days: 1, absent: 1, notPresent: [{ date: TODAY, status: 'absent' }] });
    expect(JSON.stringify(body)).not.toMatch(/note/i);
  });

  test('a report card only while it is final, and only their own child on it', async () => {
    expect((await report(mum.as, ada)).status).toBe(404);
    await setLock(true);
    expect((await get(mum.as, `/school/children/${ada.id}`)).body.reports).toMatchObject([{ yearId: year.id, term: TERM }]);
    const { body } = await report(mum.as, ada);
    expect(body.cards).toHaveLength(1);
    expect(body.cards[0]).toMatchObject({ student: { firstName: 'Ada' }, average: 80, position: 1, classSize: 2 });
    expect(JSON.stringify(body)).not.toMatch(/Chidi/);
    expect(JSON.stringify(body)).not.toContain(stranger.id);
    await setLock(false);
    expect((await report(mum.as, ada)).status).toBe(404);
    expect((await get(mum.as, `/school/children/${ada.id}`)).body.reports).toEqual([]);
    await setLock(true);
  });

  test("another person's child looks the same as one that does not exist", async () => {
    const nobody = { id: 'a'.repeat(24) };
    const other = await t.createStudent(jos.as, { admissionNo: '9' });
    for (const child of [stranger, other]) {
      for (const ask of [
        (c) => get(mum.as, `/school/children/${c.id}`),
        (c) => report(mum.as, c),
        (c) => post(mum.as, `/school/students/${c.id}/consent`, { decision: 'given', wording: CONSENT_WORDING }),
      ]) {
        const [real, made] = [await ask(child), await ask(nobody)];
        expect(real.status).toBe(404);
        expect(real.body).toEqual(made.body);
      }
    }
  });

  test('unlinking takes effect at once, and an archived student is hidden', async () => {
    const dad = await t.createParent(lafia.as, 2, ada);
    expect((await report(dad.as, ada)).status).toBe(200);
    expect((await t.call('DELETE', `/school/students/${ada.id}/parents/${dad.id}`, lafia.as)).status).toBe(204);
    expect((await report(dad.as, ada)).status).toBe(404);
    expect((await get(dad.as, '/school/children')).body.children).toEqual([]);
    expect((await report(mum.as, ada)).status).toBe(200);
    expect((await t.call('DELETE', `/school/students/${ada.id}/parents/${dad.id}`, lafia.as)).status).toBe(404);

    const status = (value) => t.call('PATCH', `/school/students/${ada.id}`, { ...lafia.as, body: { status: value } });
    await status('archived');
    expect((await get(mum.as, `/school/children/${ada.id}`)).status).toBe(404);
    await status('active');
  });

  test('a parent can be suspended like a teacher', async () => {
    const uncle = await t.createParent(lafia.as, 3, ada);
    await t.call('PATCH', `/school/users/${uncle.id}/status`, { ...lafia.as, body: { status: 'suspended' } });
    expect((await get(uncle.as, '/school/children')).status).toBe(401);
  });
});

test('consent keeps every decision, and the newest one counts', async () => {
  const state = async () => (await get(mum.as, '/school/children')).body.children.find((c) => c.id === ada.id).consent;
  const decide = (as, decision, wording = as === mum.as ? CONSENT_WORDING : undefined) => (
    post(as, `/school/students/${ada.id}/consent`, { decision, wording })
  );
  expect((await decide(mum.as, 'given', 'an older one')).body.errorCode).toBe('WORDING_CHANGED');
  expect((await post(mum.as, `/school/students/${ada.id}/consent`, { decision: 'given' })).status).toBe(409);
  expect(await state()).toBeNull();
  expect((await decide(mum.as, 'given')).status).toBe(204);
  expect(await state()).toBe('given');
  await decide(mum.as, 'withdrawn');
  await decide(lafia.as, 'given');
  expect(await state()).toBe('given');
  const { consent } = (await get(lafia.as, `/school/students/${ada.id}/family`)).body;
  expect(consent.map((c) => [c.decision, c.how, c.by])).toEqual([
    ['given', 'paper', null], ['withdrawn', 'online', 'Parent 1'], ['given', 'online', 'Parent 1'],
  ]);
  expect((await decide(mum.as, 'maybe')).status).toBe(400);
});

describe('Announcements', () => {
  const write = (body) => post(lafia.as, '/school/announcements', { title: 'Notice', text: 'Line one\nLine two', audience: 'everyone', ...body });
  const titles = async (as) => (await get(as, '/school/announcements')).body.announcements.map((a) => a.title);

  test('each person reads only what is for them', async () => {
    const child = await t.createStudent(lafia.as, { admissionNo: '7', firstName: 'Eze', classId: p5.id });
    const aunt = await t.createParent(lafia.as, 4, child);
    await write({ title: 'All' });
    await write({ title: 'Staff', audience: 'teachers' });
    await write({ title: 'Parents', audience: 'parents' });
    expect((await write({ title: 'P4 only', audience: 'parents', classId: p4.id })).status).toBe(201);
    expect(await titles(lafia.as)).toEqual(['P4 only', 'Parents', 'Staff', 'All']);
    expect(await titles(teacher.as)).toEqual(['Staff', 'All']);
    expect(await titles(mum.as)).toEqual(['P4 only', 'Parents', 'All']);
    expect(await titles(aunt.as)).toEqual(['Parents', 'All']);
    expect(await titles(jos.as)).toEqual([]);
  });

  test('a suspended child still counts, and with no child here there is no news', async () => {
    const child = await t.createStudent(lafia.as, { admissionNo: '8', firstName: 'Femi', classId: p4.id });
    const dad = await t.createParent(lafia.as, 5, child);
    const status = (value) => t.call('PATCH', `/school/students/${child.id}`, { ...lafia.as, body: { status: value } });
    await status('suspended');
    expect(await titles(dad.as)).toEqual(['P4 only', 'Parents', 'All']);
    await status('archived');
    expect(await titles(dad.as)).toEqual([]);
    await status('active');
    await t.call('DELETE', `/school/students/${child.id}/parents/${dad.id}`, lafia.as);
    expect(await titles(dad.as)).toEqual([]);
  });

  test("an earlier year's class notice is not shown to this year's parents", async () => {
    await Announcement.updateOne({ title: 'P4 only' }, { yearId: 'a'.repeat(24) });
    expect(await titles(mum.as)).toEqual(['Parents', 'All']);
  });

  test('taking one down hides it from everyone but the admin', async () => {
    const all = (await get(lafia.as, '/school/announcements')).body.announcements.find((a) => a.title === 'All');
    expect((await post(jos.as, `/school/announcements/${all.id}/take-down`)).status).toBe(404);
    expect((await post(lafia.as, `/school/announcements/${all.id}/take-down`)).status).toBe(204);
    expect((await post(lafia.as, `/school/announcements/${all.id}/take-down`)).status).toBe(204);
    expect(await titles(mum.as)).toEqual(['Parents']);
    expect((await get(lafia.as, '/school/announcements')).body.announcements.find((a) => a.id === all.id).takenDown).toBe(true);
  });

  test('refuses a class for other readers, and classes of other schools', async () => {
    const away = await t.createClass(jos.as, 'Primary 1');
    expect((await write({ classId: p4.id })).status).toBe(400);
    expect((await write({ audience: 'parents', classId: away.id })).status).toBe(400);
    expect((await write({ text: 'Bell \u0007' })).status).toBe(400);
  });
});

test('nothing personal reaches the audit trail or the logs', async () => {
  const entries = await AuditEntry.find({ action: /^(parent|consent|announcement)\./ }).lean();
  expect(new Set(entries.map((e) => e.action))).toEqual(new Set([
    'parent.linked', 'parent.unlinked', 'consent.given', 'consent.withdrawn', 'announcement.posted', 'announcement.taken_down',
  ]));
  const text = JSON.stringify(entries) + t.logs.join('');
  for (const value of [mum.email, 'Parent 1', 'Line one', 'P4 only', PASS]) expect(text).not.toContain(value);
  expect(await Attendance.countDocuments({ note: 'Private note' })).toBe(1);
});
