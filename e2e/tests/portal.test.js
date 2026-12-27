import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { api, fillSignIn, makeSchool, PASSWORD, PLATFORM_EMAIL, signIn, WEB_PORT } from './helpers.js';

const problems = [];
test.beforeEach(({ context }) => {
  problems.length = 0;
  context.on('weberror', (e) => problems.push(String(e.error())));
  context.on('console', (m) => { if (/Content Security Policy/.test(m.text())) problems.push(m.text()); });
});
test.afterEach(() => { expect(problems).toEqual([]); });

const temporaryPassword = async (page) => {
  const password = await page.locator('dialog .password').textContent();
  await page.getByRole('button', { name: 'I have written it down' }).click();
  return password;
};
const choosePassword = async (page, current) => {
  await page.getByLabel('Current password').fill(current);
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
};
const mark = (page, student, choice) => page.getByRole('group', { name: student }).getByText(choice, { exact: true }).click();
const namesOnDevice = (page) => page.evaluate(() => new Promise((done) => {
  const open = indexedDB.open('yss');
  open.onsuccess = () => {
    const all = open.result.transaction('lists').objectStore('lists').getAll();
    all.onsuccess = () => { open.result.close(); done(JSON.stringify(all.result)); };
  };
}));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
const savedMarks = async (school) => {
  const { records } = await api('GET', `/school/attendance?classId=${school.cls.id}&date=${today()}`, school.admin);
  return school.students.map((s) => records.find((r) => r.studentId === s.id)?.status);
};
const openRegister = async (page, school) => {
  await signIn(page, 'teacher@school.test', school.slug);
  await page.getByRole('link', { name: 'Primary 4' }).click();
  await expect(page.getByRole('heading', { name: 'Primary 4' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
};

test('a school is set up from nothing @wide', async ({ page, browser }, info) => {
  const slug = `new-school-${info.project.name}`;
  await page.goto('/#/sign-in');
  await checkPage(page, 'Sign in');
  await page.getByLabel('I manage the YourSmartSchool platform').check();
  await page.getByLabel('Email').fill(PLATFORM_EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await checkPage(page, 'Schools');
  await page.getByLabel('School name').fill('New School');
  await page.getByLabel('Short name').fill(slug);
  await page.getByLabel("First admin's email").fill('head@new.test');
  await page.getByRole('button', { name: 'Add school' }).click();
  const adminPassword = await temporaryPassword(page);
  await checkPage(page, 'New School');
  await expect(page.getByText('Has a temporary password')).toBeVisible();
  await page.goto('/#/audit');
  await checkPage(page, 'Audit log');
  await page.goto('/#/alerts');
  await checkPage(page, 'Security alerts');

  const admin = await (await browser.newContext(info.project.use)).newPage();
  await signIn(admin, 'head@new.test', slug, adminPassword);
  await checkPage(admin, 'Choose your own password');
  await admin.goto('/#/students'); // no way round it
  await checkPage(admin, 'Choose your own password');
  await choosePassword(admin, adminPassword);

  await admin.goto('/#/');
  await checkPage(admin, 'Welcome');
  await admin.getByRole('link', { name: 'Add your teachers' }).click();
  await admin.getByLabel('Full name').fill('Ada Test');
  await admin.getByLabel('Email').fill('ada@new.test');
  await admin.getByRole('button', { name: 'Add teacher' }).click();
  await temporaryPassword(admin);
  await expect(admin.getByText('ada@new.test')).toBeVisible();
  await checkPage(admin, 'Teachers');

  await admin.goto('/#/classes');
  await expect(admin.getByRole('heading', { name: 'Add a class' })).toBeVisible();
  await admin.getByLabel('Name').fill('JSS 2');
  await admin.getByLabel('Level').selectOption('jss');
  await admin.getByRole('button', { name: 'Add class' }).click();
  await admin.getByLabel('Class teacher for JSS 2').selectOption('Ada Test');
  await expect(admin.getByText('Class teacher for JSS 2 saved.')).toBeVisible();
  await admin.getByRole('link', { name: 'Skip to content' }).press('Enter');
  await expect(admin.getByRole('main')).toBeFocused();
  await checkPage(admin, 'Classes');

  // What someone types is shown as text, never run.
  const nasty = '<img src=x onerror=alert(1)>';
  await admin.goto('/#/students');
  await admin.getByRole('link', { name: 'Add student' }).click();
  await checkPage(admin, 'Add student');
  await admin.getByRole('button', { name: 'Add student' }).click();
  await expect(admin.getByRole('alert')).toBeFocused();
  await admin.getByLabel('Admission number').fill('N-1');
  await admin.getByLabel('First name').fill(nasty);
  await admin.getByLabel('Last name').fill('Student');
  await admin.getByLabel('Class', { exact: true }).selectOption('JSS 2');
  await admin.getByRole('button', { name: 'Add student' }).click();
  await admin.getByRole('link', { name: `Student, ${nasty}` }).click();
  await admin.getByLabel('First name').fill('Bola');
  await admin.getByLabel('Status').selectOption('suspended');
  await admin.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin.getByText('No students match.')).toBeVisible();
  await checkPage(admin, 'Students');
  await admin.getByLabel('Status').selectOption('');
  await admin.getByRole('button', { name: 'Search' }).click();
  await expect(admin.getByRole('link', { name: 'Student, Bola' })).toBeVisible();

  await admin.goto('/#/audit');
  await expect(admin.getByText('Changed: first name, status')).toBeVisible();
  await checkPage(admin, 'Audit log');
  await expect(admin.getByRole('main')).not.toContainText('Bola');
  await admin.goto('/#/alerts');
  await checkPage(admin, 'Security alerts');
  await admin.goto('/#/more');
  await checkPage(admin, 'More');
  await admin.goto('/#/account');
  await checkPage(admin, 'Your account');
});

test('a teacher takes a register @wide', async ({ page, browser }, info) => {
  const school = await makeSchool();
  await openRegister(page, school);
  await mark(page, 'Bravo, Test', 'Absent');
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByRole('alert')).toContainText('2 students are not marked yet');
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await checkPage(page, 'Primary 4');
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByText('Register saved.')).toBeVisible();
  expect(await savedMarks(school)).toEqual(['present', 'absent', 'present']);

  // The school admin's first page counts them.
  const admin = await (await browser.newContext(info.project.use)).newPage();
  await signIn(admin, 'admin@school.test', school.slug);
  await expect(admin.getByText('2 of 3 students are here')).toBeVisible();
  await checkPage(admin, 'Welcome');
  await admin.close();

  // Screens for admins are not there for a teacher.
  await page.goto('/#/students');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('a register taken without a connection is sent later', async ({ page, context }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('No connection. Your marks will be saved')).toBeVisible();
  await mark(page, 'Alpha, Test', 'Late');
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Attendance' })).toBeVisible();
  await page.reload();
  await checkPage(page, 'Attendance');
  expect(await savedMarks(school)).toEqual([undefined, undefined, undefined]);

  await context.setOffline(false);
  await expect(page.getByText('Waiting registers have been sent.')).toBeVisible();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeHidden();
  expect(await savedMarks(school)).toEqual(['late', 'present', 'present']);
});

test('two people save the same register, and nothing is replaced unseen', async ({ page, context }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Attendance' })).toBeVisible();
  const records = school.students.map((s) => ({ studentId: s.id, status: 'absent' }));
  await api('POST', '/school/attendance', { ...school.admin, body: { classId: school.cls.id, date: today(), records } });

  await context.setOffline(false);
  await expect(page.getByText('Needs you to look', { exact: true })).toBeVisible();
  expect(await savedMarks(school)).toEqual(['absent', 'absent', 'absent']);
  await page.getByRole('link', { name: /^Primary 4, / }).click();
  await expect(page.getByText('Alpha, Test: absent')).toBeVisible();
  await checkPage(page, 'Primary 4');
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByText('Register saved.')).toBeVisible();
  expect(await savedMarks(school)).toEqual(['present', 'present', 'present']);
});

const waitForOffline = async (page, context, school) => {
  await openRegister(page, school);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Attendance' })).toBeVisible();
};
const officeSaves = (school, record) => api('POST', '/school/attendance', { ...school.admin,
  body: { classId: school.cls.id, date: today(), records: school.students.map((s) => ({ studentId: s.id, ...record })) } });

test('saving again before the clash is shown does not replace the school\'s register', async ({ page, context }) => {
  const school = await makeSchool();
  await waitForOffline(page, context, school);
  await officeSaves(school, { status: 'absent', note: 'From the office' });
  await page.goto(`/#/attendance/${school.cls.id}/${today()}`);
  await expect(page.getByText('No connection. Your marks')).toBeVisible();
  // The app sends the waiting register by itself. Held back here, so that the click comes first.
  let letGo;
  const clicked = new Promise((done) => { letGo = done; });
  await page.route('**/school/attendance', async (route) => { if (route.request().method() === 'POST') await clicked; await route.continue(); });
  await context.setOffline(false);
  await page.reload();
  await page.getByRole('button', { name: 'Save register' }).click();
  letGo();
  await expect(page.getByText('Alpha, Test: absent, note: From the office')).toBeVisible();
  expect(await savedMarks(school)).toEqual(['absent', 'absent', 'absent']);
  await page.getByRole('button', { name: 'Keep what the school has' }).click();
  await expect(page.getByText('Someone else has changed')).toBeHidden();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeHidden();
});

test('a clash in notes alone is shown', async ({ page, context }) => {
  const school = await makeSchool();
  await waitForOffline(page, context, school);
  await officeSaves(school, { status: 'present', note: 'Left at noon' });
  await context.setOffline(false);
  await page.getByRole('link', { name: /^Primary 4, / }).click();
  await expect(page.getByText('Alpha, Test: present, note: Left at noon')).toBeVisible();
});

test('a register for a class that has moved to someone else can be seen and removed', async ({ page, context }) => {
  const school = await makeSchool();
  await waitForOffline(page, context, school);
  await api('PATCH', `/school/classes/${school.cls.id}/teacher`, { ...school.admin, body: { teacherId: null } });
  await context.setOffline(false);
  await expect(page.getByText('Needs you to look', { exact: true })).toBeVisible();
  await page.getByRole('region', { name: 'Registers on this device' }).getByRole('link').click();
  await checkPage(page, 'This register cannot be sent');
  await expect(page.getByRole('row', { name: /Bravo, Test/ })).toContainText('present');
  await page.getByRole('button', { name: 'Remove from this device' }).click();
  await expect(page.getByRole('link', { name: '1 not sent' })).toBeHidden();
});

test('a waiting register is never sent as the next person on the phone', async ({ page, context }) => {
  const school = await makeSchool();
  await waitForOffline(page, context, school);
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(Date.now() - 86_400_000));
  await page.goto(`/#/attendance/${school.cls.id}/${yesterday}`);
  await expect(page.getByText('3 of 3 still to mark')).toBeVisible();
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await expect(page.getByRole('link', { name: '2 not sent' })).toBeVisible();

  let release;
  const gate = new Promise((done) => { release = done; });
  const sent = [];
  await page.route('**/school/attendance', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sent.push(route.request().postDataJSON().date);
    const response = await route.fetch();
    await gate;
    return route.fulfill({ response });
  });
  await context.setOffline(false);
  await expect.poll(() => sent.length).toBe(1);
  await page.getByRole('link', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out and lose them' }).click();
  await fillSignIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  release();
  await page.waitForTimeout(1000);
  expect(sent.length).toBe(1);
});

test('a slow save does not disturb the next register', async ({ page }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  let release;
  const gate = new Promise((done) => { release = done; });
  await page.route('**/school/attendance', async (route) => {
    if (route.request().method() === 'POST') await gate;
    return route.continue();
  });
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await page.goto(`/#/attendance/${school.cls.id}/2026-01-15`);
  await expect(page.getByText('3 of 3 still to mark')).toBeVisible();
  await mark(page, 'Bravo, Test', 'Late');
  release();
  await expect(page.getByText('Register saved.')).toBeVisible();
  await expect(page.getByText('2 of 3 still to mark')).toBeVisible();
});

test('names still loading at sign-out are not kept', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'teacher@school.test', school.slug);
  await expect(page.getByRole('link', { name: 'Primary 4' })).toBeVisible();
  let release;
  const gate = new Promise((done) => { release = done; });
  await page.route('**/classes/*/students', async (route) => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  await page.getByRole('link', { name: 'Primary 4' }).click();
  await page.getByRole('link', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await fillSignIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  release();
  await page.waitForTimeout(1000);
  expect(await namesOnDevice(page)).not.toContain('Bravo');
});

test('signing out everywhere never claims success when it failed', async ({ page }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  await page.route('**/auth/logout', (route) => route.fulfill({
    status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, json: { errorCode: 'TOO_MANY_REQUESTS', message: 'Too many tries. Please wait.' },
  }));
  await page.getByRole('link', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign out on all devices' }).click();
  await expect(page.getByText('Too many tries. Please wait.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
});

test('children\'s names stay out of the browser history', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'admin@school.test', school.slug);
  await page.getByRole('link', { name: 'Students', exact: true }).click();
  await page.getByLabel('Name or admission number').fill('Bravo');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('link', { name: 'Alpha, Test' })).toBeHidden();
  expect(page.url()).not.toContain('Bravo');
  await page.getByRole('link', { name: 'Bravo, Test' }).click();
  await expect(page.getByRole('heading', { name: 'Bravo, Test' })).toBeVisible();
  expect(await page.title()).toBe('Student | YSS');
});

test('signing out removes names, and warns about unsent registers', async ({ page, context }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  expect(await namesOnDevice(page)).toContain('Bravo');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Mark the rest present' }).click();
  await page.getByRole('button', { name: 'Save register' }).click();
  await page.getByRole('link', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('One register is saved only on this device');
  await page.getByRole('button', { name: 'Stay signed in' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out and lose them' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await namesOnDevice(page)).toBe('[]');
  expect(await page.evaluate(() => localStorage.getItem('yss.session'))).toBeNull();
});

test('an ended session removes names and asks for a new sign-in', async ({ page }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('yss.session'));
    localStorage.setItem('yss.session', JSON.stringify({ ...session, sessionEndsAt: '2020-01-01T00:00:00Z' }));
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await namesOnDevice(page)).toBe('[]');
});

test('someone about to be signed out is told in time to save', async ({ page }) => {
  await page.clock.install();
  const school = await makeSchool();
  await openRegister(page, school);
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('yss.session'));
    const sessionEndsAt = new Date(Date.now() + 9 * 60_000).toISOString();
    localStorage.setItem('yss.session', JSON.stringify({ ...session, sessionEndsAt }));
  });
  await page.clock.runFor(61_000);
  const warning = page.getByText(/You will be signed out at .* Please save your work/);
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(warning).toBeHidden();
});

test('a lost answer while renewing does not sign the person out', async ({ page }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  let lost = 0;
  await page.route('**/auth/renew', async (route) => {
    if (lost > 0) return route.continue();
    lost += 1;
    await route.fetch(); // the API answers, but the phone never hears it
    return route.abort();
  });
  await page.reload();
  await expect(page.getByText('No connection. Your marks')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Primary 4' })).toBeVisible();
  await expect(page.getByText('No connection. Your marks')).toBeHidden();
  expect(lost).toBe(1);
});

test('several tabs opened at once stay signed in', async ({ page, context }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  const tabs = await Promise.all([1, 2, 3, 4].map(() => context.newPage()));
  await Promise.all(tabs.map((tab) => tab.goto('/')));
  for (const tab of tabs) await expect(tab.getByText("Take today's register")).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Primary 4' })).toBeVisible();
  const { total } = await api('GET', '/school/alerts', school.admin);
  expect(total).toBe(0);
});

test('nothing from the API is kept in the offline file store', async ({ page }) => {
  const school = await makeSchool();
  await openRegister(page, school);
  const kept = await page.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url);
    return urls;
  });
  expect(kept.length).toBeGreaterThan(10);
  expect(kept.filter((url) => !url.startsWith(`http://localhost:${WEB_PORT}/`))).toEqual([]);
});

test('signing out from the top of a page asks first when marks are not saved @only-wide', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'teacher@school.test', school.slug);
  await page.getByRole('link', { name: /Primary 4/ }).first().click();
  await page.getByText('Present', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Stay here' }).click();
  await expect(page.getByRole('group', { name: /Alpha/ })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
