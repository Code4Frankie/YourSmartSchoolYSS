import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, PASSWORD, PLATFORM_EMAIL, signIn, today, WEB_PORT } from './helpers.js';

// The smallest phone, a tablet, and a computer. 320 is also what someone
// sees who makes a computer's text four times as large.
const WIDTHS = [320, 768, 1280];
const SLUG = 'demo-school';

/** Every screen of a role, with a full demo school behind it. */
async function screens(role) {
  const as = { slug: SLUG, token: (await api('POST', '/auth/login', { body: { email: `${role}@demo.test`, password: PASSWORD, schoolSlug: SLUG } })).token };
  const get = (path) => api('GET', path, as);
  if (role === 'parent') {
    const { children: [child] } = await get('/school/children');
    const { reports: [report] } = await get(`/school/children/${child.id}`);
    const { invoices: [invoice] } = await get(`/school/students/${child.id}/invoices`);
    return ['/', `/child/${child.id}`, `/child/${child.id}/report/${report.yearId}/${report.term}`, `/invoices/${invoice.id}`, '/announcements', '/account', '/password'];
  }
  const { classes: [cls] } = await get('/school/classes');
  const { sheets: [sheet] } = await get('/school/results?term=2');
  const marks = `/results/${sheet.classId}/${sheet.subjectId}`;
  const shared = [`/attendance/${cls.id}/${today()}`, '/results', `${marks}/1`, `${marks}/2`, `/reports/${cls.id}/1`, '/announcements', '/account'];
  if (role === 'teacher') return ['/', ...shared];
  const { students: [student] } = await get('/school/students');
  const { subjects: [subject] } = await get('/school/subjects');
  const { years: [year] } = await get('/school/years');
  const { invoices } = await get('/school/invoices?state=paid');
  const { invoice: { payments: [payment] } } = await get(`/school/invoices/${invoices[0].id}`);
  return ['/', '/more', '/students', '/students/new', `/students/${student.id}`, '/classes', `/classes/${cls.id}`, '/attendance', ...shared,
    '/subjects', `/subjects/${subject.id}`, '/marking', '/teachers', '/parents', '/years', `/years/${year.id}`,
    '/fees', `/fees/${cls.id}/2`, '/invoices', `/invoices/${invoices[0].id}`, `/invoices/${invoices[0].id}/receipts/${payment.id}`,
    '/school', '/two-step', '/data', '/data/students', '/data/teachers', '/data/parents', '/alerts', '/audit'];
}

async function look(page, paths) {
  const problems = [];
  for (const path of paths) {
    await page.goto(`/#${path}`);
    await page.waitForFunction((hash) => window.location.hash === hash && document.querySelector('main h1'), `#${path}`);
    await page.waitForLoadState('networkidle');
    const title = await page.getByRole('heading', { level: 1 }).textContent();
    if (['Page not found', 'We could not open this page', 'No connection'].includes(title)) problems.push(`${path}: ${title}`);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const { violations } = await new AxeBuilder({ page }).options({ rules: { 'target-size': { enabled: true } } }).analyze();
      problems.push(...violations.map((v) => `${path} at ${width}: ${v.id} ${v.nodes[0].html.slice(0, 160)}`));
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (extra > 0) problems.push(`${path} at ${width}: ${extra} pixels too wide`);
    }
  }
  expect(problems).toEqual([]);
}

test('the page for visitors is accessible and fits @only-wide', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.locator('.opening').waitFor({ state: 'detached' });
  await look(page, ['/', '/sign-in', '/join', '/forgotten', '/reset']);
});

for (const role of ['admin', 'teacher', 'parent']) {
  test(`every screen for the role ${role} is accessible and fits @only-wide`, async ({ page }) => {
    test.setTimeout(240_000);
    const paths = await screens(role);
    await signIn(page, `${role}@demo.test`, SLUG);
    await expect(page.getByRole('banner')).toBeVisible();
    await look(page, paths);
  });
}

test('every screen of the platform admin is accessible and fits @only-wide', async ({ page }) => {
  test.setTimeout(120_000);
  const { token } = await api('POST', '/auth/login', { body: { email: PLATFORM_EMAIL, password: PASSWORD } });
  const { schools: [school] } = await api('GET', '/platform/schools?search=demo', { token });
  await page.goto('/#/sign-in');
  await page.getByLabel('I manage the YourSmartSchool platform').check();
  await page.getByLabel('Email').fill(PLATFORM_EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('banner')).toBeVisible();
  await look(page, ['/', '/requests', `/schools/${school.id}`, '/team', '/alerts', '/audit', '/account', '/two-step']);
});

const worker = join(tmpdir(), `yss-browser-tests-${WEB_PORT}`, 'sw.js');
/** Puts a newer version of the web app online, and waits until this page has fetched it. */
const release = async (page, n) => {
  appendFileSync(worker, `\n// newer ${n}`);
  await page.evaluate(() => new Promise((done) => {
    window.isOld = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true });
    navigator.serviceWorker.getRegistration().then((r) => r.update());
  }));
};
const openWithWorker = async (page) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
};
const isOld = (page) => page.evaluate(() => Boolean(window.isOld));

test('a newer version opens at the next link, and never while someone is busy @only-wide', async ({ page }) => {
  await openWithWorker(page);
  await signIn(page, 'admin@demo.test', SLUG);
  await page.getByRole('link', { name: 'Students', exact: true }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Students' }).waitFor();
  await page.goto('/#/students/new');
  await page.getByLabel('First name').fill('half typed');
  await release(page, 1);
  await page.waitForTimeout(500);
  await expect(page.getByLabel('First name')).toHaveValue('half typed');
  expect(await isOld(page)).toBe(true);
  await page.getByRole('link', { name: 'Classes', exact: true }).first().click();
  await page.waitForFunction(() => !window.isOld);
  await expect(page.getByRole('heading', { level: 1, name: 'Classes' })).toBeVisible();
});

test('a parent whose app shows an older consent wording gets the new one @only-wide', async ({ page }) => {
  await openWithWorker(page);
  await signIn(page, 'parent@demo.test', SLUG);
  await page.route('**/consent', (route) => route.fulfill({ status: 409, json: { errorCode: 'WORDING_CHANGED', message: 'The wording has changed.' } }));
  await page.evaluate(() => { window.isOld = true; });
  await page.getByRole('button', { name: /^I agree/ }).first().click();
  await page.waitForFunction(() => !window.isOld);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
