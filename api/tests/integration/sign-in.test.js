import jwt from 'jsonwebtoken';
import { AuditEntry, School, User } from '../../src/models/index.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, platform, lafia, teacher;
const attempt = (email, schoolSlug, password) => (
  t.call('POST', '/auth/login', { body: { email, password, ...(schoolSlug && { schoolSlug }) } })
);

beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '1000' });
  platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  teacher = await t.createTeacher(lafia.as, 1);
});
afterAll(() => t?.stop());

describe('Sign-in', () => {
  test('works, and never returns the password hash', async () => {
    const res = await attempt('ADMIN@lafia.test', 'lafia', PASS);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'admin@lafia.test', role: 'school_admin' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toMatch(/hash/i);
  });

  test('gives one answer for every kind of failure', async () => {
    const suspended = await t.createTeacher(lafia.as, 2);
    await User.updateOne({ _id: suspended.id }, { status: 'suspended' });
    await t.createSchool(platform, 'Closed School', 'closed');
    await School.updateOne({ slug: 'closed' }, { status: 'suspended' });

    const answers = await Promise.all([
      attempt('admin@lafia.test', 'lafia', 'wrong-password'),
      attempt('nobody@lafia.test', 'lafia', PASS),
      attempt('admin@lafia.test', 'no-such-school', PASS),
      attempt('admin@lafia.test', undefined, PASS),
      attempt('admin@closed.test', 'closed', PASS),
      attempt(suspended.email, 'lafia', PASS),
    ]);
    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(answers[0].body);
    }
  });

  test('locks the account after five wrong passwords, even when sent together', async () => {
    const { email } = await t.createTeacher(lafia.as, 3);
    await Promise.all(Array.from({ length: 5 }, () => attempt(email, 'lafia', 'wrong-password')));
    const locked = await attempt(email, 'lafia', PASS);
    expect(locked.status).toBe(401);
    expect(locked.body.errorCode).toBe('SIGN_IN_FAILED');
    expect(await AuditEntry.countDocuments({ action: 'auth.account_locked' })).toBe(1);

    await User.updateOne({ email }, { lockedUntil: new Date(Date.now() - 1000) });
    expect((await attempt(email, 'lafia', PASS)).status).toBe(200);
  });

  test('a lock and its audit entry are saved together or not at all', async () => {
    const { email } = await t.createTeacher(lafia.as, 4);
    const original = AuditEntry.create;
    AuditEntry.create = async () => { throw new Error('audit store is down'); };
    try {
      for (let i = 0; i < 6; i += 1) expect((await attempt(email, 'lafia', 'wrong-password')).status).toBe(500);
      expect((await attempt(email, 'lafia', PASS)).status).toBe(500);
    } finally {
      AuditEntry.create = original;
    }
    expect((await attempt(email, 'lafia', PASS)).status).toBe(200);
  });

  test('a suspended account loses access at once, not when its token expires', async () => {
    expect((await t.call('GET', '/school/classes', teacher.as)).status).toBe(200);
    await User.updateOne({ _id: teacher.id }, { status: 'suspended' });
    expect((await t.call('GET', '/school/classes', teacher.as)).status).toBe(401);
  });

  test('a suspended school loses access at once', async () => {
    const jos = await t.createSchool(platform, 'Jos International', 'jos');
    await School.updateOne({ slug: 'jos' }, { status: 'suspended' });
    expect((await t.call('GET', '/school/dashboard', jos.as)).status).toBe(401);
  });

  test('forged, expired, unsigned and foreign tokens are refused', async () => {
    const sub = lafia.admin.id;
    const claims = { subject: sub, issuer: 'yss-api', audience: 'yss' };
    const { sid } = jwt.decode(lafia.as.token);
    const tokens = [
      jwt.sign({ sid }, 'some-other-secret', claims),
      jwt.sign({ sid }, t.env.jwtSecret, { ...claims, expiresIn: -10 }),
      jwt.sign({ sid }, '', { ...claims, algorithm: 'none' }),
      jwt.sign({ sid }, t.env.jwtSecret, { ...claims, audience: 'something-else' }),
      jwt.sign({}, t.env.jwtSecret, claims),
      jwt.sign({ sid: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, t.env.jwtSecret, claims),
      'not-a-token',
    ];
    for (const token of tokens) {
      expect((await t.call('GET', '/school/dashboard', { token, slug: 'lafia' })).status).toBe(401);
    }
  });
});
