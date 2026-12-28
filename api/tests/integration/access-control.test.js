import { routes } from '../../src/routes/index.js';
import { User } from '../../src/models/index.js';
import { hashPassword } from '../../src/utils/passwords.js';
import { PASS, startTestApp } from '../helpers/testApp.js';

/**
 * Written out by hand, separately from the route files, so that opening a
 * route to a new role has to be a deliberate change in two places.
 */
const LOOK = ['platform_admin', 'platform_schools', 'platform_support'];
const CHANGE = ['platform_admin', 'platform_schools'];
const EXPECTED = {
  'POST /auth/login': 'public',
  'POST /auth/renew': 'public',
  'POST /auth/logout': [...LOOK, 'school_admin', 'teacher', 'parent'],
  'GET /auth/me': [...LOOK, 'school_admin', 'teacher', 'parent'],
  'POST /auth/password': [...LOOK, 'school_admin', 'teacher', 'parent'],
  'POST /auth/forgotten': 'public',
  'POST /auth/reset': 'public',
  'POST /auth/two-step': [...LOOK, 'school_admin'],
  'POST /auth/two-step/on': [...LOOK, 'school_admin'],
  'POST /auth/two-step/off': [...LOOK, 'school_admin'],
  'POST /signups': 'public',
  'POST /signups/status': 'public',
  'GET /support': 'public without a form',
  'GET /support/:number/chat': 'public',
  'GET /platform/signups': LOOK,
  'POST /platform/signups/:id/approve': CHANGE,
  'POST /platform/signups/:id/decline': CHANGE,
  'POST /platform/schools': CHANGE,
  'GET /platform/schools': LOOK,
  'GET /platform/schools/:id': LOOK,
  'PATCH /platform/schools/:id/status': CHANGE,
  'GET /platform/schools/:id/admins': LOOK,
  'POST /platform/schools/:id/admins/:adminId/reset-password': CHANGE,
  'PATCH /platform/schools/:id/admins/:adminId/status': CHANGE,
  'GET /platform/team': ['platform_admin'],
  'POST /platform/team': ['platform_admin'],
  'PATCH /platform/team/:id/role': ['platform_admin'],
  'PATCH /platform/team/:id/status': ['platform_admin'],
  'POST /platform/team/:id/reset-password': ['platform_admin'],
  'POST /platform/team/:id/two-step/off': ['platform_admin'],
  'POST /platform/schools/:id/admins/:adminId/two-step/off': CHANGE,
  'GET /school/profile': ['school_admin', 'teacher', 'parent'],
  'PUT /school/profile': ['school_admin'],
  'PUT /school/logo': ['school_admin'],
  'DELETE /school/logo': ['school_admin'],
  'GET /platform/audit': ['platform_admin'],
  'GET /platform/alerts': ['platform_admin'],
  'POST /platform/alerts/:id/seen': ['platform_admin'],
  'GET /school/dashboard': ['school_admin'],
  'POST /school/users/teachers': ['school_admin'],
  'GET /school/users/teachers': ['school_admin'],
  'POST /school/users/:id/reset-password': ['school_admin'],
  'PATCH /school/users/:id/status': ['school_admin'],
  'GET /school/audit': ['school_admin'],
  'GET /school/alerts': ['school_admin'],
  'POST /school/alerts/:id/seen': ['school_admin'],
  'POST /school/classes': ['school_admin'],
  'GET /school/classes': ['school_admin', 'teacher'],
  'GET /school/classes/:id/students': ['school_admin', 'teacher'],
  'PATCH /school/classes/:id': ['school_admin'],
  'GET /school/years': ['school_admin', 'teacher'],
  'POST /school/years': ['school_admin'],
  'PATCH /school/years/:id': ['school_admin'],
  'POST /school/years/:id/start': ['school_admin'],
  'GET /school/subjects': ['school_admin'],
  'POST /school/subjects': ['school_admin'],
  'PATCH /school/subjects/:id': ['school_admin'],
  'GET /school/classes/:id/subjects': ['school_admin'],
  'PUT /school/classes/:id/subjects': ['school_admin'],
  'GET /school/grading': ['school_admin'],
  'PUT /school/grading': ['school_admin'],
  'GET /school/results': ['school_admin', 'teacher'],
  'GET /school/results/sheet': ['school_admin', 'teacher'],
  'PUT /school/results/sheet': ['school_admin', 'teacher'],
  'PUT /school/results/lock': ['school_admin'],
  'GET /school/reports': ['school_admin', 'teacher'],
  'PUT /school/reports/remark': ['school_admin', 'teacher'],
  'POST /school/import/students': ['school_admin'],
  'POST /school/import/teachers': ['school_admin'],
  'POST /school/import/parents': ['school_admin'],
  'POST /school/import/passwords': ['school_admin'],
  'POST /school/export': ['school_admin'],
  'GET /school/fees': ['school_admin'],
  'PUT /school/fees': ['school_admin'],
  'POST /school/invoices': ['school_admin'],
  'GET /school/invoices': ['school_admin'],
  'GET /school/invoices/:id': ['school_admin', 'parent'],
  'GET /school/students/:id/invoices': ['school_admin', 'parent'],
  'PUT /school/invoices/:id/lines': ['school_admin'],
  'POST /school/invoices/:id/cancel': ['school_admin'],
  'POST /school/invoices/:id/payments': ['school_admin'],
  'POST /school/payments/:id/cancel': ['school_admin'],
  'GET /school/parents': ['school_admin'],
  'GET /school/students/:id/family': ['school_admin'],
  'POST /school/students/:id/parents': ['school_admin'],
  'DELETE /school/students/:id/parents/:parentId': ['school_admin'],
  'POST /school/students/:id/consent': ['school_admin', 'parent'],
  'GET /school/children': ['parent'],
  'GET /school/children/:id': ['parent'],
  'GET /school/children/:id/report': ['parent'],
  'GET /school/announcements': ['school_admin', 'teacher', 'parent'],
  'POST /school/announcements': ['school_admin'],
  'POST /school/announcements/:id/take-down': ['school_admin'],
  'PATCH /school/classes/:id/teacher': ['school_admin'],
  'POST /school/students': ['school_admin'],
  'GET /school/students': ['school_admin'],
  'GET /school/students/:id': ['school_admin'],
  'PATCH /school/students/:id': ['school_admin'],
  'POST /school/attendance': ['school_admin', 'teacher'],
  'GET /school/attendance': ['school_admin', 'teacher'],
};
const ROLES = ['anonymous', ...LOOK, 'school_admin', 'teacher', 'parent'];

let t;
const callers = {};

beforeAll(async () => {
  t = await startTestApp({ API_RATE_LIMIT_PER_MINUTE: '5000' }); // more calls than a person makes
  callers.platform_admin = { token: await t.createPlatformAdmin(), slug: 'lafia' };
  for (const role of ['platform_schools', 'platform_support']) callers[role] = { token: await t.createPlatformAdmin(`${role}@yss.test`, role), slug: 'lafia' };
  const lafia = await t.createSchool(callers.platform_admin.token, 'Lafia Academy', 'lafia');
  callers.school_admin = lafia.as;
  callers.teacher = (await t.createTeacher(lafia.as, 1)).as;
  await User.create({
    schoolId: lafia.school.id, email: 'parent@lafia.test', role: 'parent', passwordHash: await hashPassword(PASS),
  });
  callers.parent = { token: await t.login('parent@lafia.test', 'lafia'), slug: 'lafia' };
  callers.anonymous = { slug: 'lafia' };
});
afterAll(() => t?.stop());

test('every route is in the expected list, and nothing else is', () => {
  expect(routes.map((r) => `${r.method} ${r.path}`).sort()).toEqual(Object.keys(EXPECTED).sort());
});

const cases = Object.keys(EXPECTED).flatMap((route) => ROLES.map((role) => [route, role]));

test.each(cases)('%s as %s', async (route, role) => {
  const [method, path] = route.split(' ');
  const res = await t.call(method, path.replace(/:\w+/g, 'aaaaaaaaaaaaaaaaaaaaaaaa'), {
    ...callers[role],
    // An unknown field stops sign-out from ending the shared test session.
    ...(path === '/auth/logout' && { body: { probe: true } }),
  });
  if (EXPECTED[route] === 'public') {
    expect(res.status).toBe(400); // reached the form check with an empty form
  } else if (EXPECTED[route] === 'public without a form') {
    expect(res.status).toBe(200);
  } else if (role === 'anonymous') {
    expect(res.status).toBe(401);
  } else if (EXPECTED[route].includes(role)) {
    expect([200, 201, 204, 400, 404]).toContain(res.status);
  } else {
    expect(res.status).toBe(403);
  }
});

test('unknown addresses are refused in the usual shape', async () => {
  const res = await t.call('GET', '/school/secrets', callers.school_admin);
  expect(res.status).toBe(404);
  expect(Object.keys(res.body).sort()).toEqual(['errorCode', 'message']);
});
