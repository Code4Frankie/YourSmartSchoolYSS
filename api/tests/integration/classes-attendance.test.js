import { PASS, startTestApp } from '../helpers/testApp.js';

const date = '2026-10-12';
let t, lafia, jos, teacher1, teacher2, classA, classA2, classB, studentA, studentB;

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  teacher1 = await t.createTeacher(lafia.as, 1);
  teacher2 = await t.createTeacher(lafia.as, 2);
  classA = await t.createClass(lafia.as, 'Primary 4');
  classA2 = await t.createClass(lafia.as, 'JSS 1', 'jss');
  classB = await t.createClass(jos.as, 'Primary 4');
  await t.call('PATCH', `/school/classes/${classA.id}/teacher`, { ...lafia.as, body: { teacherId: teacher1.id } });
  studentA = await t.createStudent(lafia.as, { admissionNo: 'LA-001', classId: classA.id });
  studentB = await t.createStudent(jos.as, { admissionNo: 'JO-001', classId: classB.id });
});
afterAll(() => t?.stop());

const record = (as, classId, records, day = date) => (
  t.call('POST', '/school/attendance', { ...as, body: { classId, date: day, records } })
);
const read = (as, classId, day = date) => t.call('GET', '/school/attendance', { ...as, query: { classId, date: day } });

describe('Classes and teachers', () => {
  test('two schools can both have a "Primary 4", but one school cannot have two', async () => {
    expect(classA.id).not.toBe(classB.id);
    const again = await t.call('POST', '/school/classes', { ...lafia.as, body: { name: 'Primary 4', level: 'primary' } });
    expect(again.status).toBe(409);
  });

  test('a teacher sees only the class they teach', async () => {
    const mine = await t.call('GET', '/school/classes', teacher1.as);
    expect(mine.body.classes.map((c) => c.name)).toEqual(['Primary 4']);
    expect((await t.call('GET', '/school/classes', teacher2.as)).body.classes).toEqual([]);
  });

  test('a teacher cannot create classes or accounts', async () => {
    expect((await t.call('POST', '/school/classes', { ...teacher1.as, body: { name: 'Sneaky', level: 'ss' } })).status).toBe(403);
    const account = { name: 'X', email: 'x@lafia.test', password: PASS };
    expect((await t.call('POST', '/school/users/teachers', { ...teacher1.as, body: account })).status).toBe(403);
  });

  test('an account cannot be created with a chosen role', async () => {
    const body = { name: 'X', email: 'x@lafia.test', password: PASS, role: 'school_admin' };
    expect((await t.call('POST', '/school/users/teachers', { ...lafia.as, body })).status).toBe(400);
  });

  test("another school's teacher cannot be assigned", async () => {
    const other = await t.createTeacher(jos.as, 9);
    const res = await t.call('PATCH', `/school/classes/${classA.id}/teacher`, { ...lafia.as, body: { teacherId: other.id } });
    expect(res.status).toBe(400);
  });

  test("a student cannot be placed in another school's class", async () => {
    const made = await t.call('POST', '/school/students', {
      ...lafia.as, body: { admissionNo: 'LA-777', firstName: 'Evil', lastName: 'Plan', classId: classB.id },
    });
    expect(made.status).toBe(400);
    const moved = await t.call('PATCH', `/school/students/${studentA.id}`, { ...lafia.as, body: { classId: classB.id } });
    expect(moved.status).toBe(400);
  });

  test('teacher lists never include password hashes', async () => {
    const res = await t.call('GET', '/school/users/teachers', lafia.as);
    expect(res.body.teachers).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|\$2[aby]\$/i);
  });
});

describe('Attendance', () => {
  test('the class teacher can record it, and recording again updates it', async () => {
    const first = await record(teacher1.as, classA.id, [{ studentId: studentA.id, status: 'present' }]);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ recorded: 1, version: expect.any(String) });
    await record(teacher1.as, classA.id, [{ studentId: studentA.id, status: 'late', note: 'Bus delay' }]);
    const { body } = await read(teacher1.as, classA.id);
    expect(body.records).toHaveLength(1);
    expect(body.records[0]).toMatchObject({ status: 'late', studentId: studentA.id });
  });

  test("a class someone does not teach looks like one that does not exist", async () => {
    const saved = await record(teacher2.as, classA.id, [{ studentId: studentA.id, status: 'absent' }]);
    expect(saved.status).toBe(404);
    const seen = await read(teacher2.as, classA.id);
    const missing = await read(teacher2.as, 'aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(seen.status).toBe(404);
    expect(seen.body).toEqual(missing.body);
  });

  test('a school admin can record for any class in their school', async () => {
    expect((await record(lafia.as, classA.id, [{ studentId: studentA.id, status: 'absent' }], '2026-10-13')).status).toBe(201);
  });

  test('students from another class or school are refused, and nothing is saved', async () => {
    expect((await record(lafia.as, classA2.id, [{ studentId: studentA.id, status: 'present' }])).status).toBe(400);
    const mixed = await record(lafia.as, classA.id, [
      { studentId: studentA.id, status: 'present' }, { studentId: studentB.id, status: 'present' },
    ], '2026-10-14');
    expect(mixed.status).toBe(400);
    expect((await read(lafia.as, classA.id, '2026-10-14')).body.records).toEqual([]);
  });

  test("another school can neither read nor change it", async () => {
    expect((await record(jos.as, classA.id, [{ studentId: studentA.id, status: 'absent' }])).status).toBe(404);
    expect((await read(jos.as, classA.id)).status).toBe(404);
    expect((await read(lafia.as, classA.id)).body.records[0].status).toBe('late');
  });

  test.each([
    ['the wrong date format', '12/10/2026', 'present'],
    ['a date that does not exist', '2026-02-31', 'present'],
    ['a future date', '2999-01-01', 'present'],
    ['an unknown status', date, 'napping'],
  ])('refuses %s', async (_, day, status) => {
    expect((await record(lafia.as, classA.id, [{ studentId: studentA.id, status }], day)).status).toBe(400);
  });

  test('refuses the same student twice in one register', async () => {
    const twice = [{ studentId: studentA.id, status: 'present' }, { studentId: studentA.id, status: 'absent' }];
    expect((await record(lafia.as, classA.id, twice)).status).toBe(400);
  });

  test('a student who changes class keeps their old register, out of the new teacher\'s reach', async () => {
    const day = '2026-10-15';
    await t.call('PATCH', `/school/classes/${classA2.id}/teacher`, { ...lafia.as, body: { teacherId: teacher2.id } });
    const mover = await t.createStudent(lafia.as, { admissionNo: 'LA-050', classId: classA.id });
    await record(teacher1.as, classA.id, [{ studentId: mover.id, status: 'absent', note: 'Private' }], day);
    await t.call('PATCH', `/school/students/${mover.id}`, { ...lafia.as, body: { classId: classA2.id } });

    expect((await record(teacher2.as, classA2.id, [{ studentId: mover.id, status: 'present' }], day)).status).toBe(400);
    expect((await read(teacher2.as, classA2.id, day)).body.records).toEqual([]);
    expect((await read(teacher1.as, classA.id, day)).body.records[0]).toMatchObject({ status: 'absent', note: 'Private' });
  });

  test('saving again without a note removes the old one', async () => {
    const day = '2026-10-16';
    await record(teacher1.as, classA.id, [{ studentId: studentA.id, status: 'late', note: 'Bus delay' }], day);
    await record(teacher1.as, classA.id, [{ studentId: studentA.id, status: 'present' }], day);
    expect((await read(teacher1.as, classA.id, day)).body.records[0].note).toBeUndefined();
  });

  test('a register sent late does not overwrite a newer one', async () => {
    const day = '2026-10-19';
    const send = (as, status, lastSeen) => t.call('POST', '/school/attendance', {
      ...as, body: { classId: classA.id, date: day, lastSeen, records: [{ studentId: studentA.id, status }] },
    });
    expect((await read(teacher1.as, classA.id, day)).body.version).toBeNull();
    expect((await send(lafia.as, 'excused', null)).status).toBe(201);

    const late = await send(teacher1.as, 'absent', null);
    expect(late.status).toBe(409);
    expect(late.body.errorCode).toBe('REGISTER_CHANGED');
    const now = (await read(teacher1.as, classA.id, day)).body;
    expect(now.records[0].status).toBe('excused');

    // The same register sent twice is not a conflict.
    expect((await send(teacher1.as, 'excused', null)).status).toBe(201);
    // After looking at the newer one, the teacher may change it.
    expect((await send(teacher1.as, 'absent', now.version)).status).toBe(201);
  });

  test('a class list shows its own teacher only the names needed', async () => {
    const path = `/school/classes/${classA.id}/students`;
    const mine = await t.call('GET', path, teacher1.as);
    expect(mine.body.students).toEqual([{ id: studentA.id, firstName: 'Amina', lastName: 'Musa', admissionNo: 'LA-001' }]);
    expect((await t.call('GET', path, teacher2.as)).status).toBe(404);
    expect((await t.call('GET', path, jos.as)).status).toBe(404);
  });

  test('a badly formed class id is a clean 404', async () => {
    expect((await read(lafia.as, 'not-an-id')).status).toBe(404);
  });
});
