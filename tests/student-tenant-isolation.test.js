/**
 * Same caveat as tests/tenant-isolation.test.js: written carefully, not
 * executed by me (mongodb-memory-server can't download its binary from
 * this sandbox — see that file's header comment for the full explanation).
 * Run `npm test` yourself before trusting this is green.
 *
 * This file tests something stricter than the original tenant-isolation
 * suite: that file proved a mismatched X-School-Slug header gets
 * rejected. This file proves the deeper case — that even when a school
 * admin sends their OWN correct tenant header, they still cannot reach
 * another school's student by guessing or somehow obtaining that
 * student's real database ID (an IDOR / insecure-direct-object-reference
 * attack). The two are different bugs; a system can pass one and fail
 * the other if a developer forgets to filter by schoolId on a
 * single-record lookup specifically.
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
  process.env.MONGODB_URI = replset.getUri('yss-test-students');
  await mongoose.connect(process.env.MONGODB_URI);

  app = require('../src/app');
  ({ User } = require('../src/models'));
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await replset.stop();
});

let platformToken, tokenA, tokenB, schoolAId, schoolBId;

beforeAll(async () => {
  const passwordHash = await bcrypt.hash('PlatformPass123!', 10);
  await User.create({ schoolId: null, email: 'platform@yss.test', passwordHash, role: 'platform_admin', status: 'active' });

  const platformLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'platform@yss.test', password: 'PlatformPass123!' });
  platformToken = platformLogin.body.token;

  async function createSchool(name, slug) {
    const res = await request(app)
      .post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ name, slug, adminEmail: `admin@${slug}.test`, adminPassword: 'SchoolAdminPass123!' });
    return res.body.school;
  }

  const schoolA = await createSchool('Lafia Academy', 'lafia');
  const schoolB = await createSchool('Jos International', 'jos');
  schoolAId = schoolA.id;
  schoolBId = schoolB.id;

  async function loginAs(slug) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: `admin@${slug}.test`, password: 'SchoolAdminPass123!', schoolSlug: slug });
    return res.body.token;
  }

  tokenA = await loginAs('lafia');
  tokenB = await loginAs('jos');
}, 30000);

describe('Student module — tenant isolation', () => {
  let studentAId;

  test("School A's admin can create a student", async () => {
    const res = await request(app)
      .post('/api/v1/school/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia')
      .send({ admissionNo: 'LA-001', firstName: 'Amina', lastName: 'Musa', gender: 'female', guardianName: 'Mrs. Musa' });

    expect(res.status).toBe(201);
    expect(res.body.student.firstName).toBe('Amina');
    studentAId = res.body.student._id || res.body.student.id;
  });

  test("School B's admin sees an EMPTY student list — not School A's student", async () => {
    const res = await request(app)
      .get('/api/v1/school/students')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-School-Slug', 'jos');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(res.body.students).toHaveLength(0);
  });

  test("IDOR: School B's admin fetching School A's student BY ITS REAL ID gets 404, not the record", async () => {
    // This is the critical one. Correct own-tenant auth + correct own-tenant
    // header, but the :id in the URL belongs to a DIFFERENT school's
    // student. This must not leak the record.
    const res = await request(app)
      .get(`/api/v1/school/students/${studentAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-School-Slug', 'jos');

    expect(res.status).toBe(404);
    expect(res.body.student).toBeUndefined();
  });

  test('IDOR: School B cannot UPDATE School A\'s student by guessing its ID either', async () => {
    const res = await request(app)
      .patch(`/api/v1/school/students/${studentAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-School-Slug', 'jos')
      .send({ status: 'archived' });

    expect(res.status).toBe(404);

    // Confirm it genuinely wasn't changed — fetch it back as its real owner.
    const check = await request(app)
      .get(`/api/v1/school/students/${studentAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia');
    expect(check.body.student.status).toBe('active');
  });

  test("School A's admin CAN fetch and update their own student normally", async () => {
    const res = await request(app)
      .patch(`/api/v1/school/students/${studentAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia')
      .send({ guardianName: 'Mr. Musa' });

    expect(res.status).toBe(200);
    expect(res.body.student.guardianName).toBe('Mr. Musa');
  });

  test('two schools can each use the same admission number without colliding', async () => {
    const res = await request(app)
      .post('/api/v1/school/students')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-School-Slug', 'jos')
      .send({ admissionNo: 'LA-001', firstName: 'Bello', lastName: 'Ahmed', gender: 'male' });

    // Same admission number as School A's student — fine, because the
    // uniqueness constraint is (schoolId, admissionNo), not admissionNo alone.
    expect(res.status).toBe(201);
  });

  test('duplicate admission number WITHIN the same school is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/school/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia')
      .send({ admissionNo: 'LA-001', firstName: 'Duplicate', lastName: 'Student', gender: 'male' });

    expect(res.status).toBe(409);
  });

  test('search filters correctly within a school', async () => {
    const res = await request(app)
      .get('/api/v1/school/students?search=Amina')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.students[0].firstName).toBe('Amina');
  });
});
