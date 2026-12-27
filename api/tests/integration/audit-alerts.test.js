import { Alert, AuditEntry } from '../../src/models/index.js';
import { requestContext } from '../../src/middleware/requestContext.js';
import { schoolToday } from '../../src/utils/dates.js';
import { startTestApp } from '../helpers/testApp.js';

let t, platform, lafia, jos;
const fail = (email, schoolSlug) => t.call('POST', '/auth/login', { body: { email, password: 'wrong-password', schoolSlug } });

beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '1000' });
  platform = { token: await t.createPlatformAdmin() };
  lafia = await t.createSchool(platform.token, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform.token, 'Jos International', 'jos');
});
afterAll(() => t?.stop());

describe('Audit log screen', () => {
  test("shows a school its own entries only, with the person's name", async () => {
    const teacher = await t.createTeacher(lafia.as, 1);
    await t.createClass(jos.as, 'Primary 4');
    await t.call('GET', '/school/classes', teacher.as);
    const { body } = await t.call('GET', '/school/audit', { ...lafia.as, query: { limit: 100 } });
    expect(body.total).toBeGreaterThan(0);
    expect(body.entries.every((e) => e.schoolId === lafia.school.id)).toBe(true);
    const signedIn = body.entries.find((e) => e.action === 'auth.signed_in' && e.actor.id === teacher.id);
    expect(signedIn.actor).toEqual({ id: teacher.id, role: 'teacher', name: 'Teacher 1' });
  });

  test('can be narrowed by action, person and day', async () => {
    const get = (query) => t.call('GET', '/school/audit', { ...lafia.as, query });
    const today = schoolToday();
    const created = await get({ action: 'user.created', from: today, to: today });
    expect(created.body.entries.every((e) => e.action === 'user.created')).toBe(true);
    expect(created.body.total).toBe(2);
    expect((await get({ to: '2020-01-01' })).body.total).toBe(0);
    expect((await get({ actorId: jos.admin.id })).body.total).toBe(0);
  });

  test('refuses crafted filters', async () => {
    for (const query of ['action[$ne]=x', 'schoolId=x', 'limit=0', 'from=yesterday']) {
      expect((await t.call('GET', '/school/audit', { ...lafia.as, query })).status).toBe(400);
    }
  });

  test('shows the platform every school, naming only its own team', async () => {
    const { body } = await t.call('GET', '/platform/audit', { ...platform, query: { limit: 100 } });
    expect(new Set(body.entries.map((e) => e.schoolId)).size).toBeGreaterThanOrEqual(2);
    // Only the platform's own team is named, never people at a school.
    for (const { actor } of body.entries.filter((e) => e.actor)) expect(actor.name === null).toBe(!actor.role.startsWith('platform_'));
    expect(JSON.stringify(body)).not.toMatch(/Teacher \d|@lafia/);
  });
});

describe('Alerts', () => {
  test('ten failures from one address raise one alert for the platform', async () => {
    for (let i = 0; i < 12; i += 1) await fail(`nobody${i}@lafia.test`, 'lafia');
    const alerts = await Alert.find({ kind: 'failed_sign_ins' });
    // A burst that crosses a quarter hour may be split in two.
    expect([1, 2]).toContain(alerts.length);
    expect(Math.max(...alerts.map((a) => a.count))).toBeGreaterThanOrEqual(10);
    const { body } = await t.call('GET', '/platform/alerts', { ...platform, query: { status: 'open' } });
    expect(body.alerts.some((a) => a.kind === 'failed_sign_ins')).toBe(true);
    expect((await t.call('GET', '/school/alerts', lafia.as)).body.alerts.some((a) => a.kind === 'failed_sign_ins')).toBe(false);
  });

  test('locking an admin, and three accounts in one school, alerts that school only', async () => {
    const people = [await t.createTeacher(jos.as, 1), await t.createTeacher(jos.as, 2)];
    for (const email of [...people.map((p) => p.email), 'admin@jos.test']) {
      for (let i = 0; i < 5; i += 1) await fail(email, 'jos');
    }
    const kinds = async (as) => (await t.call('GET', '/school/alerts', as)).body.alerts.map((a) => a.kind);
    expect(await kinds(jos.as)).toEqual(expect.arrayContaining(['admin_locked', 'accounts_locked']));
    expect(await kinds(lafia.as)).toEqual([]);
  });

  test('can be marked as seen, but not by another school', async () => {
    const { body: { alerts } } = await t.call('GET', '/school/alerts', jos.as);
    const path = `/school/alerts/${alerts[0].id}/seen`;
    expect((await t.call('POST', path, lafia.as)).status).toBe(404);
    expect((await t.call('POST', path, jos.as)).body.alert.status).toBe('seen');
    expect(await AuditEntry.countDocuments({ action: 'alert.seen' })).toBe(1);
  });

  test('a burst that carries on opens its alert again', async () => {
    await Alert.updateMany({ kind: 'failed_sign_ins' }, { status: 'seen' });
    await fail('nobody@lafia.test', 'lafia');
    expect(await Alert.countDocuments({ kind: 'failed_sign_ins', status: 'open' })).toBe(1);
  });

  test('addresses in one IPv6 block count as one source', async () => {
    const refs = [];
    const context = requestContext(t.env, { info() {} });
    for (const ip of ['2001:db8:1:1::1', '2001:db8:1:1::2', '2001:db8:ffff::1']) {
      const req = { ip };
      context(req, { setHeader() {}, on() {} }, () => refs.push(req.sourceRef));
    }
    expect(refs[0]).toBe(refs[1]);
    expect(refs[0]).not.toBe(refs[2]);
  });

  test('a problem with alerts does not change the sign-in answer', async () => {
    const original = Alert.updateOne;
    Alert.updateOne = () => { throw new Error('alerts are down'); };
    try {
      expect((await fail('nobody@lafia.test', 'lafia')).status).toBe(401);
    } finally {
      Alert.updateOne = original;
    }
    expect(t.logs.join('')).toContain('alert failed');
  });

  test('alerts and logs hold no personal data', async () => {
    const text = JSON.stringify(await Alert.find().lean()) + t.logs.join('');
    for (const value of ['lafia.test', 'jos.test', 'Teacher 1', 'Lafia Academy', '127.0.0.1']) expect(text).not.toContain(value);
  });
});
