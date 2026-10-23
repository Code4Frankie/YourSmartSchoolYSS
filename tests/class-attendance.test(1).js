/**
 * Tests for classes, teacher accounts and attendance.
 * Same caveat as the other suites: written carefully and syntax-checked,
 * but NOT executed by me — mongodb-memory-server cannot download its
 * mongod binary from the sandbox this was built in. Run `npm test`
 * yourself before trusting it is green.
 *
 * What this suite is really checking:
 *  1. A teacher can record attendance ONLY for the class they teach.
 *  2. Nobody can reach, or attach students to, ANOTHER school's class by
 *     passing its real database ID (cross-tenant reference attacks).
 *  3. Attendance for a class is invisible to other schools.
 */
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

const request = require('supertest');
const bcrypt = require('bcrypt');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let replset, app, User;

beforeAll(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replset.getUri('yss-test-attendance');
  await mongoose.connect(process.env.MONGODB_URI);
  app = require('../src/app');
  ({ User } = require('../src/models'));
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await replset.stop();
});

const PASS = 'SchoolAdminPass123!';
let adminA, adminB, teacher1, teacher2, classA, classA2, classB, studentA, studentB;

const as = (token, slug) => ({ Authorization: `Bearer ${token}`, 'X-School-Slug': slug });

async function login(email, slug) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASS, schoolSlug: slug });
  return res.body.token;
}

beforeAll(async () => {
  await User.create({
    schoolId: null, email: 'platform@yss.test', role: 'platform_admin', status: 'active',
    passwordHash: await bcrypt.hash('PlatformPass123!', 10),
  });
  const platform = await request(app).post('/api/v1/auth/login')
    .send({ email: 'platform@yss.test', password: 'PlatformPass123!' });

  for (const [name, slug] of [['Lafia Academy', 'lafia'], ['Jos International', 'jos']]) {
    await request(app).post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${platform.body.token}`)
      .send({ name, slug, adminEmail: `admin@${slug}.test`, adminPassword: PASS });
  }
  adminA = await login('admin@lafia.test', 'lafia');
  adminB = await login('admin@jos.test', 'jos');

  // School A: two teachers, two classes, one student in class 1.
  for (const n of [1, 2]) {
    await request(app).post('/api/v1/school/users/teachers')
      .set(as(adminA, 'lafia'))
      .send({ name: `Teacher ${n}`, email: `t${n}@lafia.test`, password: PASS });
  }
  teacher1 = await login('t1@lafia.test', 'lafia');
  teacher2 = await login('t2@lafia.test', 'lafia');

  const teachers = await request(app).get('/api/v1/school/users/teachers').set(as(adminA, 'lafia'));
  const t1Id = teachers.body.teachers.find((t) => t.email === 't1@lafia.test')._id;

  classA = (await request(app).post('/api/v1/school/classes').set(as(adminA, 'lafia'))
    .send({ name: 'Primary 4', level: 'primary' })).body.class;
  classA2 = (await request(app).post('/api/v1/school/classes').set(as(adminA, 'lafia'))
    .send({ name: 'JSS 1', level: 'jss' })).body.class;
  await request(app).patch(`/api/v1/school/classes/${classA._id}/teacher`)
    .set(as(adminA, 'lafia')).send({ teacherId: t1Id });

  studentA = (await request(app).post('/api/v1/school/students').set(as(adminA, 'lafia'))
    .send({ admissionNo: 'LA-001', firstName: 'Amina', lastName: 'Musa', gender: 'female', classId: classA._id })).body.student;

  // School B: one class, one student.
  classB = (await request(app).post('/api/v1/school/classes').set(as(adminB, 'jos'))
    .send({ name: 'Primary 4', level: 'primary' })).body.class;
  studentB = (await request(app).post('/api/v1/school/students').set(as(adminB, 'jos'))
    .send({ admissionNo: 'JO-001', firstName: 'Bello', lastName: 'Ahmed', gender: 'male', classId: classB._id })).body.student;
}, 60000);

describe('Classes & teachers', () => {
  test('two schools can both have a class named "Primary 4"', () => {
    expect(classA._id).toBeDefined();
    expect(classB._id).toBeDefined();
    expect(classA._id).not.toBe(classB._id);
  });

  test('duplicate class name within one school is rejected', async () => {
    const res = await request(app).post('/api/v1/school/classes').set(as(adminA, 'lafia'))
      .send({ name: 'Primary 4', level: 'primary' });
    expect(res.status).toBe(409);
  });

  test('a teacher sees only the class they teach', async () => {
    const mine = await request(app).get('/api/v1/school/classes').set(as(teacher1, 'lafia'));
    expect(mine.body.classes.map((c) => c.name)).toEqual(['Primary 4']);

    const other = await request(app).get('/api/v1/school/classes').set(as(teacher2, 'lafia'));
    expect(other.body.classes).toHaveLength(0);
  });

  test("a teacher cannot create classes or teacher accounts", async () => {
    const c = await request(app).post('/api/v1/school/classes').set(as(teacher1, 'lafia'))
      .send({ name: 'Sneaky', level: 'ss' });
    expect(c.status).toBe(403);
    const t = await request(app).post('/api/v1/school/users/teachers').set(as(teacher1, 'lafia'))
      .send({ name: 'X', email: 'x@lafia.test', password: PASS });
    expect(t.status).toBe(403);
  });

  test("cannot assign another school's teacher to my class", async () => {
    await request(app).post('/api/v1/school/users/teachers').set(as(adminB, 'jos'))
      .send({ name: 'Jos Teacher', email: 'jt@jos.test', password: PASS });
    const list = await request(app).get('/api/v1/school/users/teachers').set(as(adminB, 'jos'));
    const josTeacherId = list.body.teachers[0]._id;

    const res = await request(app).patch(`/api/v1/school/classes/${classA._id}/teacher`)
      .set(as(adminA, 'lafia')).send({ teacherId: josTeacherId });
    expect(res.status).toBe(400);
  });

  test("cannot attach my student to ANOTHER school's class", async () => {
    const res = await request(app).post('/api/v1/school/students').set(as(adminA, 'lafia'))
      .send({ admissionNo: 'LA-777', firstName: 'Evil', lastName: 'Plan', gender: 'male', classId: classB._id });
    expect(res.status).toBe(400);

    const move = await request(app).patch(`/api/v1/school/students/${studentA._id}`)
      .set(as(adminA, 'lafia')).send({ classId: classB._id });
    expect(move.status).toBe(400);
  });
});

describe('Attendance', () => {
  const date = '2026-10-12';

  test('the class teacher can record attendance for their class', async () => {
    const res = await request(app).post('/api/v1/school/attendance').set(as(teacher1, 'lafia'))
      .send({ classId: classA._id, date, records: [{ studentId: studentA._id, status: 'present' }] });
    expect(res.status).toBe(201);
    expect(res.body.recorded).toBe(1);
  });

  test('re-recording the same day UPDATES rather than duplicating', async () => {
    await request(app).post('/api/v1/school/attendance').set(as(teacher1, 'lafia'))
      .send({ classId: classA._id, date, records: [{ studentId: studentA._id, status: 'late', note: 'Bus delay' }] });

    const res = await request(app).get(`/api/v1/school/attendance?classId=${classA._id}&date=${date}`)
      .set(as(teacher1, 'lafia'));
    expect(res.status).toBe(200);
    expect(res.body.records).toHaveLength(1);
    expect(res.body.records[0].status).toBe('late');
  });

  test("a teacher who is NOT the class teacher is forbidden", async () => {
    const res = await request(app).post('/api/v1/school/attendance').set(as(teacher2, 'lafia'))
      .send({ classId: classA._id, date, records: [{ studentId: studentA._id, status: 'absent' }] });
    expect(res.status).toBe(403);

    const read = await request(app).get(`/api/v1/school/attendance?classId=${classA._id}&date=${date}`)
      .set(as(teacher2, 'lafia'));
    expect(read.status).toBe(403);
  });

  test('a school admin can record for any class in their school', async () => {
    const res = await request(app).post('/api/v1/school/attendance').set(as(adminA, 'lafia'))
      .send({ classId: classA._id, date: '2026-10-13', records: [{ studentId: studentA._id, status: 'absent' }] });
    expect(res.status).toBe(201);
  });

  test("a student from a different class in the same school is rejected", async () => {
    const res = await request(app).post('/api/v1/school/attendance').set(as(adminA, 'lafia'))
      .send({ classId: classA2._id, date, records: [{ studentId: studentA._id, status: 'present' }] });
    expect(res.status).toBe(400);
  });

  test("IDOR: School B cannot record attendance against School A's class", async () => {
    const res = await request(app).post('/api/v1/school/attendance').set(as(adminB, 'jos'))
      .send({ classId: classA._id, date, records: [{ studentId: studentA._id, status: 'absent' }] });
    expect(res.status).toBe(404);
  });

  test("IDOR: School B cannot read School A's attendance", async () => {
    const res = await request(app).get(`/api/v1/school/attendance?classId=${classA._id}&date=${date}`)
      .set(as(adminB, 'jos'));
    expect(res.status).toBe(404);
    expect(res.body.records).toBeUndefined();
  });

  test("School A's attendance was NOT altered by School B's attempt", async () => {
    const res = await request(app).get(`/api/v1/school/attendance?classId=${classA._id}&date=${date}`)
      .set(as(adminA, 'lafia'));
    expect(res.body.records[0].status).toBe('late');
  });

  test('invalid dates and statuses are rejected', async () => {
    const badDate = await request(app).post('/api/v1/school/attendance').set(as(adminA, 'lafia'))
      .send({ classId: classA._id, date: '12/10/2026', records: [{ studentId: studentA._id, status: 'present' }] });
    expect(badDate.status).toBe(400);

    const badStatus = await request(app).post('/api/v1/school/attendance').set(as(adminA, 'lafia'))
      .send({ classId: classA._id, date, records: [{ studentId: studentA._id, status: 'napping' }] });
    expect(badStatus.status).toBe(400);
  });

  test('a malformed class id is a clean 404, not a server error', async () => {
    const res = await request(app).get(`/api/v1/school/attendance?classId=not-an-id&date=${date}`)
      .set(as(adminA, 'lafia'));
    expect(res.status).toBe(404);
  });
});
