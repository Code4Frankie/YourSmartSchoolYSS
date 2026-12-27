import request from 'supertest';
import { AuditEntry, mongoose, Student } from '../../src/models/index.js';
import { startTestApp } from '../helpers/testApp.js';

const PERSONAL = ['Zainab', 'Okonkwo', 'Ngozi', '0803', 'lafia.test', 'yss.test', 'Fever', 'ADM-7788', 'Lafia Academy', '127.0.0.1'];
let t, lafia, teacher, cls, student;

beforeAll(async () => {
  t = await startTestApp();
  lafia = await t.createSchool(await t.createPlatformAdmin(), 'Lafia Academy', 'lafia');
  teacher = await t.createTeacher(lafia.as, 1);
  cls = await t.createClass(lafia.as, 'Primary 4');
  await t.call('PATCH', `/school/classes/${cls.id}/teacher`, { ...lafia.as, body: { teacherId: teacher.id } });
  student = await t.createStudent(lafia.as, {
    admissionNo: 'ADM-7788', firstName: 'Zainab', lastName: 'Okonkwo', guardianName: 'Ngozi Okonkwo',
    guardianPhone: '08030000000', classId: cls.id,
  });
  await t.call('PATCH', `/school/students/${student.id}`, { ...lafia.as, body: { guardianPhone: '08031111111' } });
  await t.call('POST', '/school/attendance', {
    ...teacher.as, body: { classId: cls.id, date: '2026-10-12', records: [{ studentId: student.id, status: 'absent', note: 'Fever' }] },
  });
  await t.call('GET', '/school/students', { ...lafia.as, query: { search: 'Zainab' } });
  await t.call('GET', '/school/Zainab', lafia.as);
  await t.call('POST', '/auth/login', { body: { email: 'Ngozi@lafia.test', password: 'wrong-password', schoolSlug: 'lafia' } });
});
afterAll(() => t?.stop());

test('every state change leaves an audit entry with who, what, when and from where', async () => {
  const entries = await AuditEntry.find().lean();
  const actions = new Set(entries.map((e) => e.action));
  for (const action of ['school.created', 'user.created', 'class.created', 'class.teacher_changed', 'student.created',
    'student.updated', 'attendance.recorded', 'auth.signed_in', 'auth.sign_in_failed']) {
    expect(actions).toContain(action);
  }
  const updated = entries.find((e) => e.action === 'student.updated');
  expect(String(updated.entityId)).toBe(student.id);
  expect(String(updated.actorId)).toBe(lafia.admin.id);
  expect(String(updated.schoolId)).toBe(lafia.school.id);
  expect(updated.changedFields).toEqual(['guardianPhone']);
  expect(updated.at).toBeInstanceOf(Date);
  expect(updated.sourceRef).toMatch(/^[0-9a-f]{16}$/);
  expect(updated.requestId).toBeTruthy();
});

test('audit entries hold no personal data', async () => {
  const text = JSON.stringify(await AuditEntry.find().lean());
  for (const value of PERSONAL) expect(text).not.toContain(value);
});

test('audit entries cannot be changed or removed', async () => {
  await expect(AuditEntry.updateOne({}, { action: 'x' })).rejects.toThrow(/cannot be changed/);
  await expect(AuditEntry.deleteMany({})).rejects.toThrow(/cannot be changed/);
  await expect(AuditEntry.bulkWrite([{ deleteMany: { filter: {} } }])).rejects.toThrow(/cannot be changed/);
  const entry = await AuditEntry.findOne();
  entry.action = 'x';
  await expect(entry.save()).rejects.toThrow(/cannot be changed/);
});

test('a change is undone when its audit entry cannot be saved', async () => {
  const original = AuditEntry.create;
  AuditEntry.create = async () => { throw new Error('audit store is down for Zainab'); };
  try {
    const res = await t.call('POST', '/school/students', {
      ...lafia.as, body: { admissionNo: 'LOST-1', firstName: 'Not', lastName: 'Saved' },
    });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ errorCode: 'SERVER_ERROR', message: 'Something went wrong on our side. Please try again.' });
  } finally {
    AuditEntry.create = original;
  }
  expect(await Student.countDocuments({ admissionNo: 'LOST-1' })).toBe(0);
});

test('logs hold no personal data, even for searches and unexpected errors', () => {
  const text = t.logs.join('');
  expect(text).toContain('"route":"/school/students/:id"');
  expect(text).toContain('unexpected error');
  for (const value of PERSONAL) expect(text).not.toContain(value);
});

test('errors always have one shape and never quote what was typed', async () => {
  const bad = await t.call('POST', '/school/students', {
    ...lafia.as, body: { admissionNo: 'A', firstName: 'B', lastName: 'C', guardianPhone: 'Zainab' },
  });
  expect(bad.body).toEqual({ errorCode: 'INVALID_REQUEST', message: 'Please check: guardianPhone is not in the right format.' });

  const unknown = await t.call('POST', '/school/classes', { ...lafia.as, body: { name: 'A', level: 'ss', 'Zainab 0803': 1 } });
  expect(unknown.body.message).toBe('Please check: the request has a field we do not accept.');

  const unsafe = await request(t.app).post('/api/v1/auth/login').set('Content-Type', 'application/json')
    .send('{"email":"a@b.test","password":"x","__proto__":{"a":1}}');
  expect(unsafe.status).toBe(400);

  const broken = await request(t.app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
  expect(broken.status).toBe(400);
  expect(Object.keys(broken.body).sort()).toEqual(['errorCode', 'message']);

  const badAddress = await request(t.app).get('/api/v1/school/students/%E0%A4%A')
    .set('Authorization', `Bearer ${lafia.as.token}`);
  expect(badAddress.status).toBe(400);
  expect(Object.keys(badAddress.body).sort()).toEqual(['errorCode', 'message']);
});

test('routes that take no query or body refuse one', async () => {
  for (const path of ['/school/dashboard', '/school/classes', '/school/users/teachers', `/school/students/${student.id}`]) {
    expect((await t.call('GET', path, { ...lafia.as, query: { junk: '1' } })).status).toBe(400);
  }
});

test('only listed web addresses may call the API from a browser', async () => {
  const from = (origin) => request(t.app).get('/health').set('Origin', origin);
  expect((await from('https://app.example.test')).headers['access-control-allow-origin']).toBe('https://app.example.test');
  expect((await from('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
});

test('health checks report demo mode and the database', async () => {
  expect((await request(t.app).get('/health')).body).toEqual({ status: 'ok', demoMode: false });
  expect((await request(t.app).get('/health/ready')).status).toBe(200);
  expect(mongoose.connection.readyState).toBe(1);
});
