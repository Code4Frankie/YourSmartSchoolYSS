import { AuditEntry, PasswordReset, User } from '../../src/models/index.js';
import { backgroundDone, outbox } from '../../src/services/emailService.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, platform, lafia;
const NEW = 'Another-Long-Password-7';
const forgotten = async (body) => {
  const res = await t.call('POST', '/auth/forgotten', { body });
  await backgroundDone();
  return res;
};
const linkIn = (message) => /#\/reset\?code=([\w-]{43})/.exec(message.text)[1];
const reset = (token, newPassword = NEW) => t.call('POST', '/auth/reset', { body: { token, newPassword } });

beforeAll(async () => {
  t = await startTestApp({ EMAIL_PROVIDER: 'test', EMAIL_FROM: 'hello@yss.test' });
  platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
});
beforeEach(async () => {
  await backgroundDone();
  outbox.length = 0;
  await PasswordReset.deleteMany({});
});
afterAll(() => t?.stop());

test('a link by email gives a new password once, and signs every device out', async () => {
  const teacher = await t.createTeacher(lafia.as, 1);
  const res = await forgotten({ email: teacher.email, schoolSlug: 'lafia' });
  expect(res.status).toBe(202);
  expect(outbox).toHaveLength(1);
  expect(outbox[0]).toMatchObject({ to: teacher.email, subject: 'Choose a new password' });
  expect(outbox[0].text).toContain('https://app.example.test/#/reset?code=');
  const token = linkIn(outbox[0]);
  expect((await reset(token, 'short')).status).toBe(400);

  const both = await Promise.all([reset(token), reset(token, 'A-Third-Password-88')]);
  expect(both.map((r) => r.status).sort()).toEqual([204, 400]);
  expect((await reset(token)).body.errorCode).toBe('LINK_GONE');
  expect((await t.call('GET', '/auth/me', teacher.as)).status).toBe(401);
  expect(await t.login(teacher.email, 'lafia')).toBeUndefined();
  await backgroundDone();
  expect(outbox[1].subject).toBe('Your password was changed');

  const kept = t.logs.join('') + JSON.stringify(await AuditEntry.find().lean()) + JSON.stringify(await PasswordReset.find().lean());
  expect(kept).not.toContain(token);
  expect(t.logs.join('')).not.toContain(teacher.email);
});

test('the answer is the same for accounts that do not exist, and nothing is sent', async () => {
  const known = await forgotten({ email: 'admin@lafia.test', schoolSlug: 'lafia' });
  outbox.length = 0;
  for (const body of [{ email: 'nobody@lafia.test', schoolSlug: 'lafia' }, { email: 'admin@lafia.test', schoolSlug: 'nowhere' }, { email: 'admin@lafia.test' }]) {
    const res = await forgotten(body);
    expect([res.status, res.body]).toEqual([known.status, known.body]);
  }
  await User.updateOne({ email: 'admin@lafia.test' }, { status: 'suspended' });
  await forgotten({ email: 'admin@lafia.test', schoolSlug: 'lafia' });
  await User.updateOne({ email: 'admin@lafia.test' }, { status: 'active' });
  expect(outbox).toHaveLength(0);
});

test('a link stops working when it is old, or the password or the account changed', async () => {
  const teacher = await t.createTeacher(lafia.as, 2);
  const ask = async () => { outbox.length = 0; await forgotten({ email: teacher.email, schoolSlug: 'lafia' }); return linkIn(outbox[0]); };
  const old = await ask();
  await PasswordReset.updateMany({}, { expiresAt: new Date(0) });
  expect((await reset(old)).status).toBe(400);
  const before = await ask();
  await t.call('POST', `/school/users/${teacher.id}/reset-password`, lafia.as);
  expect((await reset(before)).status).toBe(400);
  const last = await ask();
  await User.updateOne({ _id: teacher.id }, { status: 'suspended' });
  expect((await reset(last)).status).toBe(400);
  await User.updateOne({ _id: teacher.id }, { status: 'active' });
  outbox.length = 0;
  await forgotten({ email: teacher.email, schoolSlug: 'lafia' });
  expect(outbox).toHaveLength(0); // three in this hour already
});

test('used links count towards three an hour, also when asked for at once', async () => {
  const { email } = await t.createTeacher(lafia.as, 3);
  const ask = () => t.call('POST', '/auth/forgotten', { body: { email, schoolSlug: 'lafia' } });
  await ask();
  await backgroundDone();
  expect((await reset(linkIn(outbox[0]))).status).toBe(204);
  await Promise.all(Array.from({ length: 6 }, ask));
  await backgroundDone();
  expect(outbox.filter((m) => m.subject === 'Choose a new password')).toHaveLength(3);
});

test('a link does not get past two-step sign-in', async () => {
  await User.updateOne({ email: 'platform@yss.test' }, { twoStepOn: true, twoStep: { secret: 'x', lastStep: 1, backupCodes: [] } });
  await forgotten({ email: 'platform@yss.test' });
  expect((await reset(linkIn(outbox[0]), PASS)).status).toBe(204);
  expect((await t.call('POST', '/auth/login', { body: { email: 'platform@yss.test', password: PASS } })).body).toEqual({ needsCode: true });
  // A new password does not give more tries at the code.
  const wrongCode = () => t.call('POST', '/auth/login', { body: { email: 'platform@yss.test', password: PASS, code: '000000' } });
  for (let i = 0; i < 5; i += 1) await wrongCode();
  await backgroundDone();
  outbox.length = 0;
  await forgotten({ email: 'platform@yss.test' });
  expect((await reset(linkIn(outbox.find((m) => m.subject === 'Choose a new password')), PASS)).status).toBe(204);
  expect((await wrongCode()).body.errorCode).toBe('SIGN_IN_FAILED');
  await User.updateOne({ email: 'platform@yss.test' }, { twoStepOn: false, failedLogins: 0, lockedUntil: null });
  platform = await t.login('platform@yss.test');
});

test('admins get one email an hour for each kind of alert, without details', async () => {
  const { id } = lafia.admin;
  for (let i = 0; i < 2; i += 1) await t.call('POST', `/platform/schools/${lafia.school.id}/admins/${id}/reset-password`, { token: platform });
  await backgroundDone();
  const alerts = outbox.filter((m) => m.subject.startsWith('Security alert'));
  expect(alerts.map((m) => [m.to, m.subject])).toEqual([['admin@lafia.test', "Security alert: The platform reset an admin's password"]]);

  const key = () => `aaaaaaaa-bbbb-4ccc-8ddd-${String(Math.random()).slice(2, 14).padEnd(12, '0')}`;
  const body = { schoolName: 'Asking School', contactName: 'Ada Applicant', email: 'ada@asking.test', phone: '08030000000', password: PASS };
  for (let i = 0; i < 2; i += 1) await t.call('POST', '/signups', { body: { ...body, key: key() } });
  await backgroundDone();
  const requests = outbox.filter((m) => m.subject === 'A school asks to join');
  expect(requests.map((m) => m.to)).toEqual(['platform@yss.test']);
  expect(requests[0].text).not.toMatch(/Asking|Ada|0803/);
});
