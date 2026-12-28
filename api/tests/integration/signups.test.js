import { randomUUID } from 'node:crypto';
import { Alert, AuditEntry, School, SchoolRequest, User } from '../../src/models/index.js';
import { suggestSlug } from '../../src/services/signupService.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t, platform;
const form = {
  schoolName: "St. Mary's Test College", contactName: 'Ada Applicant', email: 'ada@applicant.test', phone: '0803 000 0000', password: PASS,
};
const ask = (changes = {}) => t.call('POST', '/signups', { body: { ...form, key: randomUUID(), ...changes } });
const answer = async (reference) => (await t.call('POST', '/signups/status', { body: { reference } }));
const waiting = async (status) => (await t.call('GET', '/platform/signups', { ...platform, query: status ? { status } : {} })).body;
const approve = (id, slug) => t.call('POST', `/platform/signups/${id}/approve`, { ...platform, body: { slug } });

beforeAll(async () => {
  t = await startTestApp({ SIGNUP_LIMIT_PER_HOUR: '40', SUPPORT_WHATSAPP: '2348000000001, 2348000000002' });
  platform = { token: await t.createPlatformAdmin() };
});
beforeEach(() => SchoolRequest.deleteMany({}));
afterAll(() => t?.stop());

test('a school asks, is let in, and its admin signs in with the password they chose', async () => {
  const res = await ask();
  expect(res.status).toBe(201);
  const { reference } = res.body;
  expect(res.body).toEqual({ reference: expect.stringMatching(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/) });
  expect((await answer(reference)).body).toEqual({ status: 'pending', schoolName: form.schoolName, slug: null });
  expect(await t.login(form.email, 'st-marys-test-college')).toBeUndefined();

  const list = await waiting();
  expect(list).toMatchObject({ total: 1, requests: [{ schoolName: form.schoolName, phone: form.phone, slug: 'st-marys-test-college' }] });
  expect(JSON.stringify(list)).not.toMatch(/hash|\$2b/i);
  expect((await t.call('GET', '/platform/schools', platform)).body.waiting).toBe(1);

  const { status, body: { school } } = await approve(list.requests[0].id, 'st-marys');
  expect(status).toBe(201);
  expect(school).toMatchObject({ name: form.schoolName, slug: 'st-marys', status: 'trial' });
  expect((await answer(reference)).body).toEqual({ status: 'approved', schoolName: form.schoolName, slug: 'st-marys' });
  expect((await t.call('GET', `/platform/schools/${school.id}`, platform)).body.school.contact).toEqual({ name: form.contactName, phone: form.phone });

  const token = await t.login(form.email, 'st-marys');
  const as = { token, slug: 'st-marys' };
  const home = await t.call('GET', '/school/dashboard', as);
  expect(home.status).toBe(200); // no forced password change: they chose it themselves
  expect(home.body.setup).toEqual({ year: false, register: false, subjects: false, fees: false, parents: false });
  expect(JSON.stringify(home.body)).not.toContain(form.phone);

  const kept = await SchoolRequest.findOne().select('+passwordHash').lean();
  expect(kept.passwordHash).toBeUndefined();
  expect(kept.expiresAt - Date.now()).toBeLessThan(31 * 86_400_000);
  expect((await approve(list.requests[0].id, 'again')).status).toBe(404);
});

test('two people deciding at once make one school', async () => {
  await ask({ email: 'race@applicant.test' });
  const { requests: [{ id }] } = await waiting();
  const results = await Promise.all([approve(id, 'race-one'), approve(id, 'race-two'), t.call('POST', `/platform/signups/${id}/decline`, platform)]);
  expect(results.filter((r) => r.status < 300)).toHaveLength(1);
  expect(await School.countDocuments({ slug: /^race-/ })).toBe(await User.countDocuments({ email: 'race@applicant.test' }));
});

test('a short name that is taken changes nothing, and another can be chosen', async () => {
  await School.create({ name: 'First', slug: 'taken' });
  const { body: { reference } } = await ask({ email: 'second@applicant.test' });
  const { requests: [{ id }] } = await waiting();
  expect((await approve(id, 'taken')).status).toBe(409);
  expect((await approve(id, 'www')).status).toBe(400);
  expect((await answer(reference)).body.status).toBe('pending');
  expect((await approve(id, 'not-taken')).status).toBe(201);
  expect(await t.login('second@applicant.test', 'not-taken')).toBeTruthy();
});

test('a declined school cannot sign in, and its password is gone', async () => {
  const { body: { reference } } = await ask({ email: 'no@applicant.test' });
  const { requests: [{ id }] } = await waiting();
  expect((await t.call('POST', `/platform/signups/${id}/decline`, platform)).status).toBe(204);
  expect((await answer(reference)).body).toEqual({ status: 'declined', schoolName: form.schoolName, slug: null });
  expect((await SchoolRequest.findById(id).select('+passwordHash').lean()).passwordHash).toBeUndefined();
  expect((await waiting('declined')).total).toBe(1);
  expect(await User.exists({ email: 'no@applicant.test' })).toBeNull();
});

test('the answer never shows whether a school or email is already here', async () => {
  const lafia = await t.createSchool(platform.token, 'Lafia Academy', 'lafia');
  const known = await ask({ schoolName: 'Lafia Academy', email: lafia.admin.email });
  const unknown = await ask({ schoolName: 'Nobody Knows', email: 'new@applicant.test' });
  expect([known.status, Object.keys(known.body)]).toEqual([unknown.status, Object.keys(unknown.body)]);
  // A code that belongs to nobody, and one that ran out, get the same answer.
  const none = await answer('aaaa-bbbb-cccc-dddd');
  await SchoolRequest.updateMany({}, { expiresAt: new Date(0) });
  const old = await answer(known.body.reference);
  expect([none.status, none.body]).toEqual([404, old.body]);
});

test('the same form sent again finds the first request, and look-alikes are marked', async () => {
  await School.create({ name: 'Here Already', slug: 'here-already' });
  const key = randomUUID();
  const again = () => ask({ key, schoolName: 'Twice Sent' });
  const [first, second] = await Promise.all([again(), again()]);
  expect([first.status, second.status, (await again()).body]).toEqual([201, 201, first.body]);
  expect(second.body).toEqual(first.body);
  expect(await waiting()).toMatchObject({ total: 1, requests: [{ known: false, repeated: false }] });

  await ask({ schoolName: 'TWICE sent', email: 'other@applicant.test' });
  await ask({ schoolName: 'HERE already', email: 'third@applicant.test' });
  expect((await waiting()).requests.map((r) => [r.known, r.repeated])).toEqual([[false, true], [false, true], [true, false]]);
});

test('one place cannot fill the list, and many waiting raise an alert', async () => {
  const filler = (sourceRef) => (_, i) => ({ ...form, sourceRef, referenceHash: `${sourceRef}-${i}`, expiresAt: new Date(Date.now() + 86_400_000) });
  await SchoolRequest.insertMany(Array.from({ length: 49 }, filler('elsewhere')));
  expect(await Alert.exists({ kind: 'many_signups' })).toBeNull();
  await Promise.all([ask(), ask()]);
  expect(await Alert.findOne({ kind: 'many_signups' }).lean()).toMatchObject({ count: expect.any(Number), schoolId: null });
  const { sourceRef } = await SchoolRequest.findOne({ sourceRef: { $ne: 'elsewhere' } }).select('+sourceRef').lean();
  await SchoolRequest.insertMany(Array.from({ length: 8 }, filler(sourceRef)));
  expect((await ask()).body.message).toContain('from this internet connection');
  expect(await SchoolRequest.countDocuments()).toBe(59);
});

test('bad and unknown fields are refused', async () => {
  for (const bad of [{ phone: 'call me' }, { password: 'short' }, { email: 'x' }, { schoolName: '' }, { slug: 'mine' }, { status: 'approved' }, { nin: '12345678901' }, { key: 'guessable' }]) {
    expect((await ask(bad)).status).toBe(400);
  }
  expect((await t.call('POST', '/signups/status', { body: { reference: { $ne: null } } })).status).toBe(400);
  expect(await SchoolRequest.countDocuments()).toBe(0);
});

test('nothing personal is logged or audited', async () => {
  const text = t.logs.join('') + JSON.stringify(await AuditEntry.find({ action: /signup|school|user/ }).lean());
  expect(text).toContain('signup.approved');
  for (const value of ['Ada', 'applicant.test', '0803 000', '0803000', "Mary's"]) expect(text).not.toContain(value);
});

test('too many requests from one address are stopped', async () => {
  let last;
  for (let i = 0; i < 40; i += 1) last = await ask({ phone: '' });
  expect(last.status).toBe(429);
});

test('support chats open WhatsApp, and only the number of chats is told', async () => {
  expect((await t.call('GET', '/support')).body).toEqual({ chats: 2, joining: true, email: false });
  const res = await t.call('GET', '/support/2/chat');
  expect(res.status).toBe(302);
  expect(res.headers.location).toMatch(/^https:\/\/wa\.me\/2348000000002\?text=Hello%20YourSmartSchool%20Support/);
  expect((await t.call('GET', '/support/3/chat')).status).toBe(404);
  expect((await t.call('GET', '/support/0/chat')).status).toBe(400);
  expect(t.logs.join('')).not.toContain('2348000000002');
});

test('short names are made from any school name', () => {
  expect(suggestSlug("Queen’s École & Sons (Jos) Ltd.")).toBe('queens-ecole-sons-jos-ltd');
  expect(suggestSlug('x'.repeat(39) + ' yz')).toBe('x'.repeat(39));
  expect(suggestSlug('***')).toBe('');
});
