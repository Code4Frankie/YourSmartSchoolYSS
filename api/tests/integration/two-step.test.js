import { AuditEntry, User } from '../../src/models/index.js';
import { codeAt, stepNow } from '../../src/utils/twoStep.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, boss;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bytes = (key) => Buffer.from([...key].map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0')).join('').match(/.{8}/g).map((b) => parseInt(b, 2)));
const code = (key, later = 0) => codeAt(bytes(key), stepNow() + later);
const enter = (email, more = {}, slug) => t.call('POST', '/auth/login', { body: { email, password: PASS, ...(slug && { schoolSlug: slug }), ...more } });
/** Turns it on, and forgets which codes were used so that a test need not wait. */
async function turnOn(as, email) {
  const { body: { key } } = await t.call('POST', '/auth/two-step', { ...as, body: { currentPassword: PASS } });
  const res = await t.call('POST', '/auth/two-step/on', { ...as, body: { code: code(key) } });
  await User.updateOne({ email }, { 'twoStep.lastStep': 0 });
  return { key, status: res.status, backupCodes: res.body.backupCodes };
}

beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '500' });
  boss = { token: await t.createPlatformAdmin() };
});
afterAll(() => t?.stop());

test('after it is on, a password alone is not enough, and each code works once', async () => {
  const email = 'platform@yss.test';
  const other = { token: await t.login(email) };
  expect((await t.call('POST', '/auth/two-step', { ...boss, body: { currentPassword: 'wrong' } })).body.errorCode).toBe('CURRENT_PASSWORD_WRONG');
  expect((await t.call('POST', '/auth/two-step/on', { ...boss, body: { code: '123456' } })).body.errorCode).toBe('CODE_WRONG');
  const { key, status, backupCodes } = await turnOn(boss, email);
  expect([status, backupCodes.length, new Set(backupCodes).size]).toEqual([200, 8, 8]);
  expect((await t.call('GET', '/auth/me', other)).status).toBe(401); // other devices are out
  expect((await t.call('GET', '/auth/me', boss)).body.user.twoStep).toBe(true);

  const asked = await enter(email);
  expect([asked.status, asked.body]).toEqual([200, { needsCode: true }]);
  expect((await enter(email, { code: '000000' })).body.errorCode).toBe('CODE_WRONG');
  const now = code(key);
  const twice = await Promise.all([enter(email, { code: now }), enter(email, { code: now })]);
  expect(twice.map((r) => r.status).sort()).toEqual([200, 401]);
  expect((await enter(email, { code: now })).status).toBe(401);

  const backup = await Promise.all([1, 2].map(() => enter(email, { code: backupCodes[0].toUpperCase() })));
  expect(backup.map((r) => r.status).sort()).toEqual([200, 401]);
  expect((await enter(email, { code: backupCodes[1] })).status).toBe(200);
  // Without the right password nothing tells that a code would be needed.
  expect((await enter(email, { password: 'wrong' })).body.errorCode).toBe('SIGN_IN_FAILED');
});

test('wrong codes lock the account, and a locked account is not asked for a code', async () => {
  const token = await t.createPlatformAdmin('locked@yss.test', 'platform_support');
  const { key } = await turnOn({ token }, 'locked@yss.test');
  for (let i = 0; i < 5; i += 1) await enter('locked@yss.test', { code: '000000' });
  expect((await enter('locked@yss.test', { code: code(key) })).body.errorCode).toBe('SIGN_IN_FAILED');
  expect((await enter('locked@yss.test')).body.errorCode).toBe('SIGN_IN_FAILED');
  expect(await AuditEntry.countDocuments({ action: 'auth.account_locked' })).toBe(1);
});

test('asking for a code does not clear earlier wrong tries', async () => {
  const token = await t.createPlatformAdmin('tries@yss.test', 'platform_support');
  await turnOn({ token }, 'tries@yss.test');
  for (let i = 0; i < 4; i += 1) await enter('tries@yss.test', { code: '000000' });
  await enter('tries@yss.test');
  await enter('tries@yss.test', { code: '000000' });
  expect((await User.findOne({ email: 'tries@yss.test' }).select('+lockedUntil')).lockedUntil).toBeTruthy();
});

test('turning it off needs the password and a code, and a lost phone can be helped', async () => {
  const lafia = await t.createSchool(boss.token, 'Lafia Academy', 'lafia');
  const { key, backupCodes } = await turnOn(lafia.as, 'admin@lafia.test');
  const off = (body) => t.call('POST', '/auth/two-step/off', { ...lafia.as, body });
  expect((await off({ currentPassword: 'wrong', code: code(key) })).status).toBe(400);
  expect((await off({ currentPassword: PASS, code: '000000' })).status).toBe(400);
  expect((await off({ currentPassword: PASS, code: backupCodes[3] })).status).toBe(204);
  expect((await enter('admin@lafia.test', {}, 'lafia')).body.token).toBeTruthy();

  await turnOn(lafia.as, 'admin@lafia.test');
  const { admin, school } = lafia;
  const removed = await t.call('POST', `/platform/schools/${school.id}/admins/${admin.id}/two-step/off`, boss);
  expect(removed.body.user.twoStep).toBe(false);
  expect((await t.call('GET', '/auth/me', lafia.as)).status).toBe(401);
  const as = { token: (await enter('admin@lafia.test', {}, 'lafia')).body.token, slug: 'lafia' };
  expect((await t.call('GET', '/school/alerts', as)).body.alerts.map((a) => a.kind)).toContain('two_step_off');

  const teacher = await t.createTeacher(as, 1);
  expect((await t.call('POST', '/auth/two-step', { ...teacher.as, body: { currentPassword: PASS } })).status).toBe(403);
});

test('a password change on another device cannot outlive turning it on', async () => {
  const token = await t.createPlatformAdmin('race@yss.test', 'platform_support');
  const other = { token: await t.login('race@yss.test') };
  const { body: { key } } = await t.call('POST', '/auth/two-step', { token, body: { currentPassword: PASS } });
  const [on, change] = await Promise.all([
    t.call('POST', '/auth/two-step/on', { token, body: { code: code(key) } }),
    t.call('POST', '/auth/password', { ...other, body: { currentPassword: PASS, newPassword: 'Another-Long-Password-7' } }),
  ]);
  // Whichever came first, no session from before the code was asked for is left on the other device.
  const kept = change.body.token ? (await t.call('GET', '/auth/me', change.body)).status : 401;
  if (on.status === 200) expect(kept).toBe(401);
});

test('secrets and codes are not kept or logged as they are', async () => {
  const token = await t.createPlatformAdmin('quiet@yss.test');
  const { key, backupCodes } = await turnOn({ token }, 'quiet@yss.test');
  const kept = JSON.stringify(await User.collection.findOne({ email: 'quiet@yss.test' })) + t.logs.join('') + JSON.stringify(await AuditEntry.find().lean());
  for (const secret of [key, bytes(key).toString('base64'), bytes(key).toString('hex'), ...backupCodes]) expect(kept).not.toContain(secret);
  expect(JSON.stringify((await t.call('GET', '/platform/team', { token })).body)).not.toMatch(/secret|backupCodes|lastStep/);
});
