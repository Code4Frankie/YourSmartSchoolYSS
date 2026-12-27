import { randomBytes } from 'node:crypto';
import { Alert, AuditEntry, School, Session, User } from '../../src/models/index.js';
import { renewSession } from '../../src/services/sessionService.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

const NEW = 'Another-Good-Password-4';
let t, platform, lafia;

const signIn = async (email, slug, password = PASS) => (
  (await t.call('POST', '/auth/login', { body: { email, password, ...(slug && { schoolSlug: slug }) } })).body
);
const secret = () => randomBytes(32).toString('base64url');
const renew = (renewalToken, nextSecret = secret()) => t.call('POST', '/auth/renew', { body: { renewalToken, nextSecret } });
const me = (token) => t.call('GET', '/auth/me', { token });

beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '1000' });
  platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
});
afterAll(() => t?.stop());

describe('Staying signed in', () => {
  test('a renewal token works once and gives a new pair', async () => {
    const first = await signIn('admin@lafia.test', 'lafia');
    const second = await renew(first.renewalToken);
    expect(second.status).toBe(200);
    expect(second.body.renewalToken).not.toBe(first.renewalToken);
    expect(second.body.school.slug).toBe('lafia');
    expect((await me(second.body.token)).status).toBe(200);
    expect((await renew(second.body.renewalToken)).status).toBe(200);
  });

  test('renewing does not extend the session past its end', async () => {
    const first = await signIn('admin@lafia.test', 'lafia');
    const second = await renew(first.renewalToken);
    expect(second.body.sessionEndsAt).toBe(first.sessionEndsAt);
    await Session.updateOne({ _id: second.body.renewalToken.split('.')[0] }, { expiresAt: new Date(Date.now() - 1) });
    expect((await renew(second.body.renewalToken)).status).toBe(401);
    expect((await me(second.body.token)).status).toBe(401);
  });

  test('a lost answer can be asked for again, even hours later', async () => {
    const first = await signIn('admin@lafia.test', 'lafia');
    const next = secret();
    const lost = await renew(first.renewalToken, next);
    await Session.updateOne({ _id: first.renewalToken.split('.')[0] }, { renewedAt: new Date(Date.now() - 5 * 3_600_000) });
    const again = await renew(first.renewalToken, next);
    expect(again.status).toBe(200);
    expect(again.body.renewalToken).toBe(lost.body.renewalToken);
    expect((await renew(again.body.renewalToken)).status).toBe(200);
  });

  test('the same renewal sent twice at once is safe', async () => {
    const first = await signIn('admin@lafia.test', 'lafia');
    const next = secret();
    const answers = await Promise.all([renew(first.renewalToken, next), renew(first.renewalToken, next)]);
    for (const { status } of answers) expect([200, 409]).toContain(status);
    expect((await renew(first.renewalToken, next)).status).toBe(200);
  });

  test('an old token with a different next one ends the session, for the thief and the owner', async () => {
    const first = await signIn('admin@lafia.test', 'lafia');
    const second = (await renew(first.renewalToken)).body;
    expect((await renew(first.renewalToken)).status).toBe(401);
    expect((await me(second.token)).status).toBe(401);
    expect((await renew(second.renewalToken)).status).toBe(401);
    expect(await AuditEntry.countDocuments({ action: 'auth.renewal_reused', schoolId: lafia.school.id })).toBe(1);
    expect(await Alert.countDocuments({ kind: 'session_reused', schoolId: lafia.school.id })).toBe(1);
  });

  test('a thief cannot escape that by renewing twice', async () => {
    const twice = await signIn('admin@lafia.test', 'lafia');
    const stolen = (await renew((await renew(twice.renewalToken)).body.renewalToken)).body;
    expect((await renew(twice.renewalToken)).status).toBe(401); // the owner comes back
    expect((await me(stolen.token)).status).toBe(401);
  });

  test('a thief cannot put the session back as it was and stay unnoticed', async () => {
    for (const steps of [0, 2]) {
      const owner = await signIn('admin@lafia.test', 'lafia');
      const original = owner.renewalToken.split('.')[2];
      const alerts = () => Alert.countDocuments({ kind: 'session_reused' });
      const before = await alerts();
      let stolen = owner;
      for (let i = 0; i < steps; i += 1) stolen = (await renew(stolen.renewalToken)).body;
      stolen = (await renew(stolen.renewalToken, original)).body;
      expect(stolen.renewalToken).not.toBe(owner.renewalToken);
      expect((await renew(owner.renewalToken)).status).toBe(401);
      expect((await me(stolen.token)).status).toBe(401);
      expect(await alerts()).toBe(before + 1);
    }
  });

  test('changing JWT_SECRET ends every session', async () => {
    const { renewalToken } = await signIn('admin@lafia.test', 'lafia');
    const env = { ...t.env, jwtSecret: randomBytes(32).toString('hex') };
    expect(await renewSession(env, { renewalToken, nextSecret: secret() })).toEqual({});
    expect((await renew(renewalToken)).status).toBe(200);
  });

  test('made-up renewal tokens are refused, without ending the real session', async () => {
    const real = await signIn('admin@lafia.test', 'lafia');
    const fake = `${real.renewalToken.split('.')[0]}.${'A'.repeat(22)}.${'A'.repeat(43)}`;
    expect((await renew(fake)).status).toBe(401);
    expect((await me(real.token)).status).toBe(200);
  });

  test('the database never holds a usable renewal token', async () => {
    const { renewalToken } = await signIn('admin@lafia.test', 'lafia');
    const [, family, current] = renewalToken.split('.');
    const stored = JSON.stringify(await Session.find().lean());
    expect(stored).not.toContain(family);
    expect(stored).not.toContain(current);
  });

  test('a suspended account cannot renew', async () => {
    const teacher = await t.createTeacher(lafia.as, 1);
    const s = await signIn(teacher.email, 'lafia');
    await User.updateOne({ _id: teacher.id }, { status: 'suspended' });
    expect((await renew(s.renewalToken)).status).toBe(401);
  });
});

describe('Signing out', () => {
  test('ends this device only', async () => {
    const [a, b] = [await signIn('admin@lafia.test', 'lafia'), await signIn('admin@lafia.test', 'lafia')];
    expect((await t.call('POST', '/auth/logout', { token: a.token, body: {} })).status).toBe(204);
    expect((await me(a.token)).status).toBe(401);
    expect((await renew(a.renewalToken)).status).toBe(401);
    expect((await me(b.token)).status).toBe(200);
  });

  test('or every device', async () => {
    const teacher = await t.createTeacher(lafia.as, 2);
    const [a, b] = [await signIn(teacher.email, 'lafia'), await signIn(teacher.email, 'lafia')];
    await t.call('POST', '/auth/logout', { token: a.token, body: { everywhere: true } });
    expect((await me(b.token)).status).toBe(401);
  });
});

describe('Changing a password', () => {
  const change = (token, currentPassword, newPassword) => (
    t.call('POST', '/auth/password', { token, body: { currentPassword, newPassword } })
  );

  test('works, and ends every earlier session, even a copy of this one', async () => {
    const teacher = await t.createTeacher(lafia.as, 3);
    const [a, b] = [await signIn(teacher.email, 'lafia'), await signIn(teacher.email, 'lafia')];
    const changed = await change(a.token, PASS, NEW);
    expect(changed.status).toBe(200);
    expect((await me(changed.body.token)).status).toBe(200);
    expect((await me(a.token)).status).toBe(401);
    expect((await renew(a.renewalToken)).status).toBe(401);
    expect((await me(b.token)).status).toBe(401);
    expect((await signIn(teacher.email, 'lafia')).token).toBeUndefined();
    expect((await signIn(teacher.email, 'lafia', NEW)).token).toBeTruthy();
  });

  test('refuses a wrong current password, the same password and a short one', async () => {
    const teacher = await t.createTeacher(lafia.as, 4);
    const wrong = await change(teacher.as.token, 'not-my-password', NEW);
    expect(wrong.status).toBe(400);
    expect(wrong.body.errorCode).toBe('CURRENT_PASSWORD_WRONG');
    expect((await change(teacher.as.token, PASS, PASS)).status).toBe(400);
    expect((await change(teacher.as.token, PASS, 'short')).status).toBe(400);
  });

  test('does nothing if the account is suspended meanwhile', async () => {
    const teacher = await t.createTeacher(lafia.as, 60);
    const changing = change(teacher.as.token, PASS, NEW).then((res) => res);
    await new Promise((done) => { setTimeout(done, 60); }); // password checks take longer than this
    await User.updateOne({ _id: teacher.id }, { status: 'suspended' });
    expect((await changing).status).toBeGreaterThanOrEqual(400);
    await User.updateOne({ _id: teacher.id }, { status: 'active' });
    expect((await signIn(teacher.email, 'lafia')).token).toBeTruthy();
  });

  test('guessing the current password locks the account', async () => {
    const teacher = await t.createTeacher(lafia.as, 5);
    for (let i = 0; i < 5; i += 1) await change(teacher.as.token, `guess-number-${i}`, NEW);
    expect((await change(teacher.as.token, PASS, NEW)).status).toBe(400);
    expect((await signIn(teacher.email, 'lafia')).token).toBeUndefined();
  });

  test('guesses sent all at once cannot beat the lock', async () => {
    const teacher = await t.createTeacher(lafia.as, 6);
    await Promise.all([
      ...Array.from({ length: 20 }, (_, i) => change(teacher.as.token, `guess-number-${i}`, NEW)),
      change(teacher.as.token, PASS, NEW),
    ]);
    const { lockedUntil } = await User.findById(teacher.id).select('+lockedUntil');
    // Either the right one came first, or the lock held. Never both.
    if (lockedUntil) expect((await me(teacher.as.token)).status).toBe(200);
    else expect((await signIn(teacher.email, 'lafia', NEW)).token).toBeTruthy();
  });

  test('locking an admin this way raises an alert', async () => {
    const own = await signIn('admin@lafia.test', 'lafia');
    for (let i = 0; i < 5; i += 1) await change(own.token, `guess-number-${i}`, NEW);
    expect(await Alert.countDocuments({ kind: 'admin_locked', schoolId: lafia.school.id })).toBe(1);
    await User.updateOne({ email: 'admin@lafia.test' }, { lockedUntil: null });
  });
});

describe('First sign-in', () => {
  test('nothing else works until the person chooses their own password', async () => {
    await t.call('POST', '/school/users/teachers', {
      ...lafia.as, body: { name: 'New Teacher', email: 'new@lafia.test', password: PASS },
    });
    const s = await signIn('new@lafia.test', 'lafia');
    expect(s.user.mustChangePassword).toBe(true);
    const as = { token: s.token, slug: 'lafia' };
    const blocked = await t.call('GET', '/school/classes', as);
    expect(blocked.status).toBe(403);
    expect(blocked.body.errorCode).toBe('PASSWORD_CHANGE_REQUIRED');

    const { body } = await t.call('POST', '/auth/password', { token: s.token, body: { currentPassword: PASS, newPassword: NEW } });
    expect((await t.call('GET', '/school/classes', { ...as, token: body.token })).status).toBe(200);
  });
});

test('a sign-in under way while a school closes does not come back to life when it reopens', async () => {
  const jos = await t.createSchool(platform, 'Jos International', 'jos');
  const set = (status) => t.call('PATCH', `/platform/schools/${jos.school.id}/status`, { token: platform, body: { status } });
  await set('suspended');
  // What the race leaves behind: a session saved just after the closure.
  const { _id } = await Session.findOne({ userId: jos.admin.id });
  await Session.collection.updateOne({ _id }, { $set: { endedAt: null, createdAt: new Date() } });
  await set('active');
  expect((await t.call('GET', '/school/dashboard', jos.as)).status).toBe(401);
  expect((await School.findById(jos.school.id)).sessionsValidFrom).toBeInstanceOf(Date);
  expect((await signIn('admin@jos.test', 'jos')).token).toBeTruthy();
});
