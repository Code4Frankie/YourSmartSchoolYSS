/**
 * This is the single most important test in the whole project.
 * It directly proves YSS acceptance scenario #10 from the spec:
 * "A school user cannot access another school's records by changing
 * an ID or URL."
 *
 * Uses mongodb-memory-server to spin up a real, temporary MongoDB
 * instance for the test run — no external database needed. It's
 * started as a one-node REPLICA SET (not a plain standalone), because
 * school creation uses a multi-document transaction, and MongoDB only
 * supports transactions on a replica set.
 *
 * NOTE: the very first time this runs, mongodb-memory-server downloads
 * a real mongod binary from a MongoDB-operated CDN. That requires
 * outbound internet access to mongodb.org's download servers. It was
 * NOT possible to run this test file in the sandboxed environment this
 * project was built in (that environment only allows outbound requests
 * to a short allowlist of domains, and MongoDB's download host isn't on
 * it) — so unlike the earlier Postgres version of this same test suite,
 * this file has been written carefully but has NOT been executed and
 * proven to pass by me. Run `npm test` yourself after `npm install` on
 * a machine with normal internet access before trusting this is green.
 */
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

const request = require('supertest');
const bcrypt = require('bcrypt');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');

let replset;
let app, User;

beforeAll(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replset.getUri('yss-test');

  // app.js only wires up routes/middleware — it never calls connectDB()
  // itself (only server.js does, for the real running server), so
  // connecting mongoose directly here is all that's needed for the
  // models (required next) to work against this in-memory replica set.
  await mongoose.connect(process.env.MONGODB_URI);

  app = require('../src/app');
  ({ User } = require('../src/models'));
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await replset.stop();
});

let platformToken;

beforeAll(async () => {
  const passwordHash = await bcrypt.hash('PlatformPass123!', 10);
  await User.create({
    schoolId: null,
    email: 'platform@yss.test',
    passwordHash,
    role: 'platform_admin',
    status: 'active',
  });

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'platform@yss.test', password: 'PlatformPass123!' });

  platformToken = loginRes.body.token;
}, 30000);

async function createSchool(name, slug) {
  const res = await request(app)
    .post('/api/v1/platform/schools')
    .set('Authorization', `Bearer ${platformToken}`)
    .send({
      name,
      slug,
      adminEmail: `admin@${slug}.test`,
      adminPassword: 'SchoolAdminPass123!',
    });
  return res.body;
}

async function loginAsSchoolAdmin(slug) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: `admin@${slug}.test`, password: 'SchoolAdminPass123!', schoolSlug: slug });
  return res.body.token;
}

describe('Tenant isolation', () => {
  let schoolA, schoolB, tokenA, tokenB;

  beforeAll(async () => {
    const createdA = await createSchool('Lafia Academy', 'lafia');
    const createdB = await createSchool('Jos International', 'jos');
    schoolA = createdA.school;
    schoolB = createdB.school;
    tokenA = await loginAsSchoolAdmin('lafia');
    tokenB = await loginAsSchoolAdmin('jos');
  }, 30000);

  test('platform admin can create two separate schools', () => {
    expect(schoolA.slug).toBe('lafia');
    expect(schoolB.slug).toBe('jos');
    expect(schoolA.id).not.toBe(schoolB.id);
  });

  test("School A's admin sees School A's own dashboard correctly", async () => {
    const res = await request(app)
      .get('/api/v1/school/dashboard')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'lafia');

    expect(res.status).toBe(200);
    expect(res.body.school.id).toBe(schoolA.id);
    expect(res.body.school.name).toBe('Lafia Academy');
  });

  test("School A's admin is REJECTED when requesting School B's dashboard by slug", async () => {
    // This is the attack: authenticated as School A, but asking for School B.
    const res = await request(app)
      .get('/api/v1/school/dashboard')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-School-Slug', 'jos'); // <-- someone else's school

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/do not have access/i);
  });

  test("School B's admin cannot log in and see School A's data under any slug mismatch", async () => {
    const res = await request(app)
      .get('/api/v1/school/dashboard')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-School-Slug', 'lafia');

    expect(res.status).toBe(403);
  });

  test('a request with no auth token at all is rejected', async () => {
    const res = await request(app)
      .get('/api/v1/school/dashboard')
      .set('X-School-Slug', 'lafia');

    expect(res.status).toBe(401);
  });

  test('a non-platform-admin cannot create a school', async () => {
    const res = await request(app)
      .post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Rogue School', slug: 'rogue', adminEmail: 'x@rogue.test', adminPassword: 'password123' });

    expect(res.status).toBe(403);
  });

  test('two schools can each have their own admin@<slug>.test without colliding', async () => {
    const resA = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@lafia.test', password: 'SchoolAdminPass123!', schoolSlug: 'lafia' });
    const resB = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@jos.test', password: 'SchoolAdminPass123!', schoolSlug: 'jos' });

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.body.user.schoolId).not.toBe(resB.body.user.schoolId);
  });

  test('creating a second school with the same slug is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ name: 'Duplicate Lafia', slug: 'lafia', adminEmail: 'x@dup.test', adminPassword: 'password12345' });

    expect(res.status).toBe(409);
  });
});
