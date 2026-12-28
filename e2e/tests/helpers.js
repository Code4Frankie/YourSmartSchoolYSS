import { randomUUID } from 'node:crypto';

export const PASSWORD = 'Correct-Horse-Battery-9';
export const PLATFORM_EMAIL = 'platform@yss.test';
// Set E2E_PORT to run two sets of browser tests side by side.
export const WEB_PORT = Number(process.env.E2E_PORT ?? 3100);
export const API_PORT = WEB_PORT + 1000;
export const MAIL_PORT = WEB_PORT + 2000;
const API = `http://localhost:${API_PORT}/api/v1`;

/** Calls the API directly, to set a test up or to check what was saved. */
export async function api(method, path, { token, slug, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(slug && { 'X-School-Slug': slug }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status} ${data?.errorCode}`);
  return data;
}

/** Signs in and, for a new account, replaces the first password. */
async function firstSignIn(email, schoolSlug, password) {
  const { token } = await api('POST', '/auth/login', { body: { email, password, schoolSlug } });
  const changed = await api('POST', '/auth/password', { token, slug: schoolSlug, body: { currentPassword: password, newPassword: PASSWORD } });
  return { token: changed.token, slug: schoolSlug };
}

/** A new school with an admin, a teacher, one class and three students. */
export async function makeSchool() {
  const slug = `school-${randomUUID().slice(0, 8)}`;
  const { token } = await api('POST', '/auth/login', { body: { email: PLATFORM_EMAIL, password: PASSWORD } });
  const made = await api('POST', '/platform/schools', { token, body: { name: 'Lafia Test Academy', slug, adminEmail: 'admin@school.test' } });
  const admin = await firstSignIn('admin@school.test', slug, made.temporaryPassword);

  const added = await api('POST', '/school/users/teachers', { ...admin, body: { name: 'Test Teacher', email: 'teacher@school.test' } });
  const teacher = await firstSignIn('teacher@school.test', slug, added.temporaryPassword);
  const { class: cls } = await api('POST', '/school/classes', { ...admin, body: { name: 'Primary 4', level: 'primary' } });
  await api('PATCH', `/school/classes/${cls.id}/teacher`, { ...admin, body: { teacherId: added.teacher.id } });
  const students = [];
  for (const [i, lastName] of ['Alpha', 'Bravo', 'Charlie'].entries()) {
    const body = { admissionNo: `T-00${i + 1}`, firstName: 'Test', lastName, classId: cls.id };
    students.push((await api('POST', '/school/students', { ...admin, body })).student);
  }
  return { slug, admin, teacher, cls, students };
}

export async function signIn(page, email, slug, password = PASSWORD) {
  await page.goto('/#/sign-in');
  await fillSignIn(page, email, slug, password);
}

/** Uses the form already on screen, so work still running in the page goes on. */
export async function fillSignIn(page, email, slug, password = PASSWORD) {
  await page.getByLabel('School short name').fill(slug);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

const lagosDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' });
export const today = () => lagosDay.format(new Date());

/** Starts a school year that today is in, and answers the term. */
export async function startYear({ admin }) {
  const Y = Number(today().slice(0, 4));
  const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
    .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));
  const { year } = await api('POST', '/school/years', { ...admin, body: { name: `${Y - 1}/${Y}`, terms } });
  await api('POST', `/school/years/${year.id}/start`, { ...admin, body: {} });
  return (await api('GET', '/school/dashboard', admin)).today.term;
}
