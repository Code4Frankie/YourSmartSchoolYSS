import { Alert, AuditEntry, User } from '../../src/models/index.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, boss, bossId;
const add = (role, email, as = boss) => t.call('POST', '/platform/team', { ...as, body: { name: 'Team Person', email, role } });
const change = (id, what, body, as = boss) => t.call('PATCH', `/platform/team/${id}/${what}`, { ...as, body });
/** Adds someone, and signs them in after they chose a password. */
async function join(role, email) {
  const { body: { member, temporaryPassword } } = await add(role, email);
  const token = await t.login(email, undefined, temporaryPassword);
  const changed = await t.call('POST', '/auth/password', { token, body: { currentPassword: temporaryPassword, newPassword: PASS } });
  return { id: member.id, as: { token: changed.body.token } };
}

beforeAll(async () => {
  t = await startTestApp();
  boss = { token: await t.createPlatformAdmin() };
  bossId = String((await User.findOne({ email: 'platform@yss.test' }))._id);
});
afterAll(() => t?.stop());

test('someone added must choose a password first, and then has only their role', async () => {
  const { status, body } = await add('platform_schools', 'schools@yss.test');
  expect(status).toBe(201);
  expect(body.member).toMatchObject({ role: 'platform_schools', status: 'active', mustChangePassword: true });
  const token = await t.login('schools@yss.test', undefined, body.temporaryPassword);
  expect((await t.call('GET', '/platform/schools', { token })).body.errorCode).toBe('PASSWORD_CHANGE_REQUIRED');

  const schools = { token: (await t.call('POST', '/auth/password', { token, body: { currentPassword: body.temporaryPassword, newPassword: PASS } })).body.token };
  const made = await t.call('POST', '/platform/schools', { ...schools, body: { name: 'New School', slug: 'new-school', adminEmail: 'a@new.test' } });
  expect(made.status).toBe(201);
  expect((await add('platform_admin', 'friend@yss.test', schools)).status).toBe(403);

  const support = await join('platform_support', 'support@yss.test');
  const { id } = made.body.school;
  expect((await t.call('GET', `/platform/schools/${id}`, support.as)).status).toBe(200);
  expect((await t.call('PATCH', `/platform/schools/${id}/status`, { ...support.as, body: { status: 'suspended' } })).status).toBe(403);
  expect((await t.call('GET', '/school/students', { ...support.as, slug: 'new-school' })).status).toBe(403);
});

test('the same email twice, a school role and unknown fields are refused', async () => {
  expect((await add('platform_support', 'platform@yss.test')).status).toBe(409);
  for (const role of ['school_admin', 'teacher', 'parent', 'owner', '']) expect((await add(role, 'x@yss.test')).status).toBe(400);
  expect((await t.call('POST', '/platform/team', { ...boss, body: { name: 'X Y', email: 'x@yss.test', role: 'platform_support', schoolId: null } })).status).toBe(400);
  expect(await User.exists({ email: 'x@yss.test' })).toBeNull();
});

test('a new role works at once, and signs the person out', async () => {
  const person = await join('platform_admin', 'mover@yss.test');
  expect((await t.call('GET', '/platform/team', person.as)).status).toBe(200);
  expect((await change(person.id, 'role', { role: 'platform_support' })).body.member.role).toBe('platform_support');
  expect((await t.call('GET', '/platform/team', person.as)).status).toBe(401);
  const again = { token: await t.login('mover@yss.test') };
  expect((await t.call('GET', '/platform/team', again)).status).toBe(403);

  expect((await change(person.id, 'status', { status: 'suspended' })).status).toBe(200);
  expect((await t.call('GET', '/platform/schools', again)).status).toBe(401);
  expect(await t.login('mover@yss.test')).toBeUndefined();
});

test('nobody can change, suspend or reset themselves, or reach school accounts here', async () => {
  expect((await change(bossId, 'role', { role: 'platform_support' })).status).toBe(409);
  expect((await change(bossId, 'status', { status: 'suspended' })).status).toBe(409);
  expect((await t.call('POST', `/platform/team/${bossId}/reset-password`, boss)).status).toBe(409);

  const { admin } = await t.createSchool(boss.token, 'Lafia Academy', 'lafia');
  expect((await change(admin.id, 'role', { role: 'platform_admin' })).status).toBe(404);
  expect((await change(admin.id, 'status', { status: 'suspended' })).status).toBe(404);
  expect((await t.call('POST', `/platform/team/${admin.id}/reset-password`, boss)).status).toBe(404);
  expect((await t.call('GET', '/platform/team', boss)).body.team.map((m) => m.email)).not.toContain('admin@lafia.test');
});

test('two super admins removing each other at once leaves one', async () => {
  for (let round = 0; round < 5; round += 1) {
    const [a, b] = [await join('platform_admin', `a${round}@yss.test`), await join('platform_admin', `b${round}@yss.test`)];
    const results = await Promise.all([
      change(b.id, 'status', { status: 'suspended' }, a.as), change(a.id, 'role', { role: 'platform_support' }, b.as),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await User.countDocuments({ _id: { $in: [a.id, b.id] }, role: 'platform_admin', status: 'active' })).toBe(1);
  }
});

test('two super admins who reset each other at once: only one can', async () => {
  const [a, b] = [await join('platform_admin', 'ra@yss.test'), await join('platform_admin', 'rb@yss.test')];
  const reset = (id, as) => t.call('POST', `/platform/team/${id}/reset-password`, as);
  const results = await Promise.all([reset(b.id, a.as), reset(a.id, b.as)]);
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
});

test('someone suspended a moment ago cannot finish a change to a school', async () => {
  const person = await join('platform_schools', 'leaver@yss.test');
  const { school, admin } = await t.createSchool(boss.token, 'Leaving Academy', 'leaving');
  const [suspended, reset] = await Promise.all([
    change(person.id, 'status', { status: 'suspended' }),
    t.call('POST', `/platform/schools/${school.id}/admins/${admin.id}/reset-password`, person.as),
  ]);
  expect(suspended.status).toBe(200);
  expect([401, 403]).toContain(reset.status);
});

test('a reset gives a password to change, and every change is in the audit log and the alerts', async () => {
  const person = await join('platform_support', 'reset@yss.test');
  const alerts = await Alert.countDocuments({ kind: 'team_changed' });
  const { body: { temporaryPassword } } = await t.call('POST', `/platform/team/${person.id}/reset-password`, boss);
  expect((await t.call('GET', '/platform/schools', person.as)).status).toBe(401);
  expect(await t.login('reset@yss.test', undefined, temporaryPassword)).toBeTruthy();
  expect(await Alert.countDocuments({ kind: 'team_changed' })).toBe(alerts + 1);

  const entries = await AuditEntry.find({ entityId: person.id }).lean();
  expect(entries.map((e) => e.action)).toEqual(expect.arrayContaining(['team.added', 'team.made_support', 'user.password_reset']));
  expect(JSON.stringify(entries) + t.logs.join('')).not.toMatch(/reset@yss|Team Person/);

  await User.updateOne({ _id: bossId }, { name: 'The Boss' });
  const { body } = await t.call('GET', '/platform/audit', { ...boss, query: { action: 'team.added' } });
  expect(body.entries[0]).toMatchObject({ actor: { name: 'The Boss', role: 'platform_admin' }, entity: { id: person.id, name: 'Team Person' } });
});
