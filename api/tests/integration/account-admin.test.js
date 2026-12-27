import { Alert, AuditEntry } from '../../src/models/index.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, platform, lafia, jos, teacher, josTeacher;
const tryPassword = (email, schoolSlug, password) => t.call('POST', '/auth/login', { body: { email, password, schoolSlug } });

beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '1000' });
  platform = { token: await t.createPlatformAdmin() };
  lafia = await t.createSchool(platform.token, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform.token, 'Jos International', 'jos');
  teacher = await t.createTeacher(lafia.as, 1);
  josTeacher = await t.createTeacher(jos.as, 1);
});
afterAll(() => t?.stop());

describe('A school admin managing accounts', () => {
  test('can reset a password: the old one and every device stop working', async () => {
    const res = await t.call('POST', `/school/users/${teacher.id}/reset-password`, lafia.as);
    expect(res.status).toBe(200);
    expect(res.body.temporaryPassword).toMatch(/^([a-z2-9]{4}-){3}[a-z2-9]{4}$/);
    expect((await t.call('GET', '/school/classes', teacher.as)).status).toBe(401);
    expect((await tryPassword(teacher.email, 'lafia', PASS)).status).toBe(401);
    const signedIn = await tryPassword(teacher.email, 'lafia', res.body.temporaryPassword);
    expect(signedIn.body.user.mustChangePassword).toBe(true);
  });

  test('can add a teacher without choosing a password for them', async () => {
    const body = { name: 'Ada Eze', email: 'ada@lafia.test' };
    const res = await t.call('POST', '/school/users/teachers', { ...lafia.as, body });
    expect(res.status).toBe(201);
    expect((await tryPassword(body.email, 'lafia', res.body.temporaryPassword)).body.user.mustChangePassword).toBe(true);
  });

  test('a reset also unlocks the account', async () => {
    const locked = await t.createTeacher(lafia.as, 2);
    for (let i = 0; i < 5; i += 1) await tryPassword(locked.email, 'lafia', 'wrong-password');
    const { body } = await t.call('POST', `/school/users/${locked.id}/reset-password`, lafia.as);
    expect((await tryPassword(locked.email, 'lafia', body.temporaryPassword)).status).toBe(200);
  });

  test('can suspend and reactivate an account', async () => {
    const person = await t.createTeacher(lafia.as, 3);
    const set = (status) => t.call('PATCH', `/school/users/${person.id}/status`, { ...lafia.as, body: { status } });
    expect((await set('suspended')).body.user.status).toBe('suspended');
    expect((await t.call('GET', '/school/classes', person.as)).status).toBe(401);
    expect((await set('active')).status).toBe(200);
    // The old device stays signed out.
    expect((await t.call('GET', '/school/classes', person.as)).status).toBe(401);
    expect((await tryPassword(person.email, 'lafia', PASS)).status).toBe(200);
  });

  test("another school's account, an admin, and a missing one all look the same", async () => {
    const answers = [];
    for (const id of [josTeacher.id, lafia.admin.id, 'aaaaaaaaaaaaaaaaaaaaaaaa']) {
      answers.push(await t.call('POST', `/school/users/${id}/reset-password`, lafia.as));
      answers.push(await t.call('PATCH', `/school/users/${id}/status`, { ...lafia.as, body: { status: 'suspended' } }));
    }
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(answers[0].body);
    }
    expect((await t.call('GET', '/school/classes', josTeacher.as)).status).toBe(200);
  });
});

describe('The platform admin managing schools', () => {
  test('can list and search schools', async () => {
    const res = await t.call('GET', '/platform/schools', { ...platform, query: { search: 'lafia' } });
    expect(Object.values(res.body.counts).reduce((sum, n) => sum + n, 0)).toBeGreaterThan(res.body.total);
    expect(res.body.schools.map((s) => s.slug)).toEqual(['lafia']);
  });

  test("can reset a school admin's password, and the school is alerted", async () => {
    const third = await t.createSchool(platform.token, 'Third School', 'third');
    const path = `/platform/schools/${third.school.id}/admins`;
    const { body: { admins } } = await t.call('GET', path, platform);
    expect(admins.map((a) => a.email)).toEqual(['admin@third.test']);
    const res = await t.call('POST', `${path}/${admins[0].id}/reset-password`, platform);
    expect(res.status).toBe(200);
    expect((await tryPassword('admin@third.test', 'third', res.body.temporaryPassword)).status).toBe(200);
    const query = { kind: 'admin_password_reset', schoolId: third.school.id };
    expect(await Alert.countDocuments(query)).toBe(1);
    // A second reset is noticed even after the first was marked as seen.
    await Alert.updateMany(query, { status: 'seen' });
    await t.call('POST', `${path}/${admins[0].id}/reset-password`, platform);
    expect(await Alert.countDocuments({ ...query, status: 'open' })).toBe(1);
  });

  test('cannot reach teachers, or an admin through the wrong school', async () => {
    const reset = (schoolId, id) => t.call('POST', `/platform/schools/${schoolId}/admins/${id}/reset-password`, platform);
    expect((await reset(lafia.school.id, teacher.id)).status).toBe(404);
    expect((await reset(jos.school.id, lafia.admin.id)).status).toBe(404);
  });

  test('closing a school signs everyone out, and reopening does not sign them back in', async () => {
    const shut = await t.createSchool(platform.token, 'Shut School', 'shut');
    const set = (status) => t.call('PATCH', `/platform/schools/${shut.school.id}/status`, { ...platform, body: { status } });
    expect((await set('suspended')).status).toBe(200);
    expect((await t.call('GET', '/school/dashboard', shut.as)).status).toBe(401);
    expect((await tryPassword('admin@shut.test', 'shut', PASS)).status).toBe(401);
    await set('active');
    expect((await t.call('GET', '/school/dashboard', shut.as)).status).toBe(401);
    expect((await tryPassword('admin@shut.test', 'shut', PASS)).status).toBe(200);
    expect(await AuditEntry.countDocuments({ action: 'school.suspended', schoolId: shut.school.id })).toBe(1);
  });
});
