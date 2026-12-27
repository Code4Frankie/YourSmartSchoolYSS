import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/config/logger.js';
import { runMigrations } from '../../src/migrations/index.js';
import { up } from '../../src/migrations/001-initial-indexes.js';
import { Attendance, AuditEntry, Class, School, Student, User } from '../../src/models/index.js';
import { seedDemo } from '../../src/services/demoService.js';
import { seedPlatformAdmin } from '../../src/services/seedService.js';
import { startTestApp } from '../helpers/testApp.js';

let t;
beforeAll(async () => { t = await startTestApp(); });
afterAll(() => t?.stop());

test('migrations are safe to run again', async () => {
  expect(await runMigrations()).toEqual([]);
  await up();
});

test('the platform admin seed has no default, and refuses weak or published passwords', async () => {
  const adminEmail = 'owner@yss.test';
  await expect(seedPlatformAdmin({ adminEmail })).rejects.toThrow(/PLATFORM_ADMIN_PASSWORD/);
  await expect(seedPlatformAdmin({ adminEmail, adminPassword: 'ChangeMe123!' })).rejects.toThrow(/PLATFORM_ADMIN_PASSWORD/);
  await expect(seedPlatformAdmin({ adminPassword: 'a-long-private-password' })).rejects.toThrow(/PLATFORM_ADMIN_EMAIL/);
  expect(await User.countDocuments()).toBe(0);

  const good = { adminEmail, adminPassword: 'a-long-private-password' };
  expect(await seedPlatformAdmin(good)).toEqual({ created: true });
  expect(await seedPlatformAdmin(good)).toEqual({ created: false });
  expect(await t.login(adminEmail, undefined, good.adminPassword)).toBeTruthy();
});

test('demo data needs demo mode, is all marked as test data, and works', async () => {
  await expect(seedDemo(t.env)).rejects.toThrow(/DEMO_MODE/);
  const demoEnv = { ...t.env, demoMode: true };
  const result = await seedDemo(demoEnv);
  expect(await seedDemo(demoEnv)).toEqual({ created: false, renamed: false });
  // A demo from an older version gets the new names, once.
  await School.updateOne({ slug: result.slug }, { name: 'Demo School' });
  expect(await seedDemo(demoEnv)).toEqual({ created: false, renamed: true });
  expect((await School.findOne({ slug: result.slug })).name).toBe('Mbawuar Sec. Sch.');
  await Student.updateOne({ admissionNo: 'DEMO-001' }, { firstName: 'Older' });
  expect(await seedDemo(demoEnv)).toEqual({ created: false, renamed: true });
  expect((await Student.findOne({ admissionNo: 'DEMO-001' })).firstName).toBe('Fadoon');
  expect(await AuditEntry.countDocuments({ action: 'demo.seeded', isTest: true })).toBe(1);

  const signIn = (app) => request(app).post('/api/v1/auth/login')
    .send({ email: 'admin@demo.test', password: result.password, schoolSlug: result.slug });
  const demoApp = createApp({ env: demoEnv, logger: createLogger('silent') });
  const { body: { token } } = await signIn(demoApp);
  const addClass = (app, name) => request(app).post('/api/v1/school/classes')
    .set('Authorization', `Bearer ${token}`).set('X-School-Slug', result.slug).send({ name, level: 'jss' });
  expect((await addClass(demoApp, 'JSS 1')).status).toBe(201);

  for (const model of [School, Class, Student, Attendance]) {
    expect(await model.countDocuments()).toBeGreaterThan(0);
    expect(await model.countDocuments({ isTest: { $ne: true } })).toBe(0);
  }
  expect(await User.countDocuments({ schoolId: { $ne: null }, isTest: { $ne: true } })).toBe(0);

  // With demo mode off, demo accounts and their existing tokens stop working.
  expect((await signIn(t.app)).status).toBe(401);
  expect((await addClass(t.app, 'JSS 2')).status).toBe(401);
});

test('demo data is refused in a database that holds a real school', async () => {
  await School.create({ name: 'Real School', slug: 'real-school' });
  await School.deleteOne({ slug: 'demo-school' });
  await expect(seedDemo({ ...t.env, demoMode: true })).rejects.toThrow(/real schools/);
});
