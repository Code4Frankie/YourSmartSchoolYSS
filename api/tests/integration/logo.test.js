import { AuditEntry, School, SchoolLogo } from '../../src/models/index.js';
import { makePng } from '../helpers/png.js';
import { startTestApp } from '../helpers/testApp.js';

let t, lafia, jos;
const png = makePng(16, 16).toString('base64');
beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos Academy', 'jos');
});
afterAll(() => t?.stop());

test('a school saves its logo, everyone there sees it, and no other school does', async () => {
  const nothing = { version: null, address: '', phone: '', motto: '', logo: null };
  expect((await t.call('GET', '/school/profile', lafia.as)).body).toEqual(nothing);
  const { status, body: { version } } = await t.call('PUT', '/school/logo', { ...lafia.as, body: { png } });
  expect(status).toBe(200);
  const teacher = await t.createTeacher(lafia.as, 1);
  const seen = (await t.call('GET', '/school/profile', teacher.as)).body;
  expect(seen.version).toBe(version);
  expect(Buffer.from(seen.logo, 'base64').subarray(1, 4).toString()).toBe('PNG');
  expect((await t.call('GET', '/auth/me', teacher.as)).body.school.profile).toBe(version);
  expect((await t.call('GET', '/school/profile', jos.as)).body).toEqual(nothing);

  const again = await t.call('PUT', '/school/logo', { ...lafia.as, body: { png } });
  expect(again.body.version).not.toBe(version);
  expect((await t.call('DELETE', '/school/logo', lafia.as)).body.logo).toBeNull();
  expect((await t.call('DELETE', '/school/logo', lafia.as)).status).toBe(200);
  expect(await AuditEntry.countDocuments({ action: /^school.logo/, schoolId: lafia.school.id })).toBe(3);
});

test('what is not a small picture is refused', async () => {
  for (const bad of [Buffer.from('<svg/>').toString('base64'), makePng(300, 300).toString('base64'), '%%%', 'A'.repeat(200_004), 5, null]) {
    expect((await t.call('PUT', '/school/logo', { ...lafia.as, body: { png: bad } })).status).toBe(400);
  }
  expect(await SchoolLogo.countDocuments()).toBe(0);
});

test('a school saves its address, phone and motto, and each can be left empty', async () => {
  const save = (body) => t.call('PUT', '/school/profile', { ...jos.as, body });
  const details = { address: '1 Test Road, Jos', phone: '0803 000 0000', motto: 'Learn and serve' };
  const first = await save(details);
  expect(first.body).toMatchObject(details);
  expect((await save(details)).body.version).toBe(first.body.version); // nothing changed
  expect((await save({ ...details, motto: '' })).body).toMatchObject({ motto: '', address: details.address });
  for (const wrong of [{ phone: 'call me' }, { address: 'x'.repeat(201) }, { motto: 'two\nlines' }, { name: 'Other' }]) {
    expect((await save({ ...details, ...wrong })).status).toBe(400);
  }
  const entries = await AuditEntry.find({ action: 'school.details_changed' }).lean();
  expect(entries.map((e) => e.changedFields.join())).toEqual(expect.arrayContaining(['address,phone,motto', 'motto']));
  expect(entries).toHaveLength(2);
  expect(JSON.stringify(entries) + t.logs.join('')).not.toMatch(/Test Road|serve/);
  expect((await School.findOne({ slug: 'lafia' }).lean()).profile?.address).toBeUndefined();
});
