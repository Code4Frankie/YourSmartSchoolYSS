import { startTestApp } from '../helpers/testApp.js';

let t, platform, lafia, jos;

beforeAll(async () => {
  t = await startTestApp();
  platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
});
afterAll(() => t?.stop());

describe('Separation between schools', () => {
  test('a platform admin can create two separate schools', () => {
    expect(lafia.school.slug).toBe('lafia');
    expect(jos.school.slug).toBe('jos');
    expect(lafia.school.id).not.toBe(jos.school.id);
  });

  test("a school admin sees their own school's dashboard", async () => {
    const res = await t.call('GET', '/school/dashboard', lafia.as);
    expect(res.status).toBe(200);
    expect(res.body.school).toMatchObject({ id: lafia.school.id, name: 'Lafia Academy' });
    expect(res.body.stats).toEqual({ students: 0, teachers: 0, classes: 0 });
  });

  test('another school gets exactly the same answer as a school that does not exist', async () => {
    const other = await t.call('GET', '/school/dashboard', { ...lafia.as, slug: 'jos' });
    const missing = await t.call('GET', '/school/dashboard', { ...lafia.as, slug: 'no-such-school' });
    expect(other.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(missing.status).toBe(404);
  });

  test('the same is true in the other direction', async () => {
    expect((await t.call('GET', '/school/dashboard', { ...jos.as, slug: 'lafia' })).status).toBe(404);
  });

  test('a request with no token is refused', async () => {
    const res = await t.call('GET', '/school/dashboard', { slug: 'lafia' });
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe('SIGN_IN_REQUIRED');
  });

  test('a request that names no school is refused', async () => {
    const res = await t.call('GET', '/school/dashboard', { token: lafia.as.token });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('SCHOOL_REQUIRED');
  });

  test('a school admin cannot create a school', async () => {
    const res = await t.call('POST', '/platform/schools', {
      token: lafia.as.token,
      body: { name: 'Rogue School', slug: 'rogue', adminEmail: 'x@rogue.test', adminPassword: 'password12345' },
    });
    expect(res.status).toBe(403);
  });

  test('two schools can use the same admin email', async () => {
    const res = await t.call('POST', '/platform/schools', {
      token: platform,
      body: { name: 'Third School', slug: 'third', adminEmail: 'admin@lafia.test', adminPassword: 'password12345' },
    });
    expect(res.status).toBe(201);
  });

  test('a duplicate short name is refused, and leaves nothing half-made', async () => {
    const { User } = await import('../../src/models/index.js');
    const before = await User.countDocuments();
    const res = await t.call('POST', '/platform/schools', {
      token: platform,
      body: { name: 'Duplicate', slug: 'lafia', adminEmail: 'x@dup.test', adminPassword: 'password12345' },
    });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('A school with that short name already exists.');
    expect(await User.countDocuments()).toBe(before);
  });
});
