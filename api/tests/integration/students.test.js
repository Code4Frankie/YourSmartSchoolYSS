import { startTestApp } from '../helpers/testApp.js';

let t, lafia, jos, amina;

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  amina = await t.createStudent(lafia.as, {
    admissionNo: 'STU-001', gender: 'female', dateOfBirth: '2016-03-09', guardianPhone: '+234 803 000 0000',
  });
});
afterAll(() => t?.stop());

const create = (as, body) => t.call('POST', '/school/students', { ...as, body: { firstName: 'Bello', lastName: 'Ahmed', ...body } });

describe('Students', () => {
  test('a school admin can create a student', () => {
    expect(amina).toMatchObject({ firstName: 'Amina', admissionNo: 'STU-001', status: 'active' });
    expect(amina.schoolId).toBeUndefined();
  });

  test("another school's list is empty", async () => {
    const res = await t.call('GET', '/school/students', jos.as);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ students: [], total: 0 });
  });

  test("fetching another school's student by real id looks like a missing one", async () => {
    const real = await t.call('GET', `/school/students/${amina.id}`, jos.as);
    const missing = await t.call('GET', '/school/students/aaaaaaaaaaaaaaaaaaaaaaaa', jos.as);
    expect(real.status).toBe(404);
    expect(real.body).toEqual(missing.body);
  });

  test("another school's student cannot be updated", async () => {
    const res = await t.call('PATCH', `/school/students/${amina.id}`, { ...jos.as, body: { firstName: 'Hacked' } });
    expect(res.status).toBe(404);
    const after = await t.call('GET', `/school/students/${amina.id}`, lafia.as);
    expect(after.body.student.firstName).toBe('Amina');
  });

  test('an admin can fetch and update their own student', async () => {
    const res = await t.call('PATCH', `/school/students/${amina.id}`, { ...lafia.as, body: { status: 'suspended' } });
    expect(res.status).toBe(200);
    expect(res.body.student.status).toBe('suspended');
  });

  test('two schools can use the same admission number, but one school cannot use it twice', async () => {
    expect((await create(jos.as, { admissionNo: 'STU-001' })).status).toBe(201);
    const again = await create(lafia.as, { admissionNo: 'STU-001' });
    expect(again.status).toBe(409);
    expect(again.body.errorCode).toBe('ALREADY_EXISTS');
  });

  test('search finds matches, and treats special characters as plain text', async () => {
    await create(lafia.as, { admissionNo: 'STU-002' });
    const find = (search) => t.call('GET', '/school/students', { ...lafia.as, query: { search } });
    expect((await find('bello')).body.students.map((s) => s.firstName)).toEqual(['Bello']);
    expect((await find('.*')).body.total).toBe(0);
  });

  test.each([
    ['a limit of 0', { limit: '0' }],
    ['a huge limit', { limit: '100000' }],
    ['a page that is not a number', { page: 'abc' }],
    ['a database operator', 'status[$ne]=active'],
    ['a repeated search', 'search=a&search=b'],
    ['a null character', 'search=x%00y'],
    ['an unknown filter', 'schoolId=x'],
  ])('the list refuses %s', async (_, query) => {
    const res = await t.call('GET', '/school/students', { ...lafia.as, query });
    expect(res.status).toBe(400);
  });

  test('a badly formed id is a clean 404', async () => {
    expect((await t.call('GET', '/school/students/not-an-id', lafia.as)).status).toBe(404);
  });

  test('the admission number cannot be changed silently', async () => {
    const res = await t.call('PATCH', `/school/students/${amina.id}`, { ...lafia.as, body: { admissionNo: 'NEW' } });
    expect(res.status).toBe(400);
  });

  test('a birth date in the future is refused', async () => {
    expect((await create(lafia.as, { admissionNo: 'X', dateOfBirth: '2999-01-01' })).status).toBe(400);
  });

  // constraints.md lists what the system must never hold.
  test.each(['nin', 'bvn', 'fingerprint', 'religion', 'ethnicity', 'politicalViews', 'medicalNotes', 'cardNumber', 'bankAccount'])(
    'refuses to collect %s', async (field) => {
      const res = await create(lafia.as, { admissionNo: `NC-${field}`, [field]: 'anything' });
      expect(res.status).toBe(400);
      expect((await t.call('GET', '/school/students', { ...lafia.as, query: { search: `NC-${field}` } })).body.total).toBe(0);
    },
  );
});
