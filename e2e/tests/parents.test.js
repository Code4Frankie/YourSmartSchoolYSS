import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { api, makeSchool, PASSWORD, signIn } from './helpers.js';

const Y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date()).slice(0, 4));
const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
  .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));

/** A school whose class has final results, so there is a report card to open. */
async function schoolWithResults() {
  const school = await makeSchool();
  const { admin, cls, students } = school;
  const { year } = await api('POST', '/school/years', { ...admin, body: { name: `${Y - 1}/${Y}`, terms } });
  await api('POST', `/school/years/${year.id}/start`, { ...admin, body: {} });
  const { term } = (await api('GET', '/school/dashboard', admin)).today;
  const { subject } = await api('POST', '/school/subjects', { ...admin, body: { name: 'Mathematics' } });
  await api('PUT', `/school/classes/${cls.id}/subjects`, { ...admin, body: { subjects: [{ subjectId: subject.id, teacherId: null }] } });
  const scores = students.map((s) => ({ studentId: s.id, values: [20, 15, 45] }));
  await api('PUT', '/school/results/sheet', { ...admin, body: { classId: cls.id, subjectId: subject.id, term, revision: 0, scores } });
  await api('PUT', '/school/results/lock', { ...admin, body: { classId: cls.id, term, locked: true } });
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
  await api('POST', '/school/attendance', { ...admin, body: { classId: cls.id, date, records: students.map((s) => ({ studentId: s.id, status: 'late' })) } });
  return school;
}

test('a parent is linked, agrees, switches child and opens a report card @wide', async ({ page, browser }, info) => {
  const school = await schoolWithResults();
  const [alpha, bravo] = school.students;
  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();

  const link = async (student, name) => {
    await page.goto(`/#/students/${student.id}`);
    await expect(page.getByRole('heading', { name: `${student.lastName}, Test` })).toBeVisible();
    await page.getByLabel("Parent's full name").fill(name);
    await page.getByLabel("Parent's email").fill('Mum@Home.test');
    await page.getByRole('button', { name: 'Link parent' }).click();
  };
  await link(alpha, 'Ngozi Alpha');
  // The student's own form keeps what is typed while a parent is linked.
  await page.locator('[name=guardianPhone]').evaluate((e) => { e.value = '08030000000'; });
  const password = await page.locator('.password').textContent();
  await page.getByRole('button', { name: 'I have written it down' }).click();
  await expect(page.getByRole('button', { name: 'Unlink Ngozi Alpha' })).toBeVisible();
  await expect(page.locator('[name=guardianPhone]')).toHaveValue('08030000000');
  await checkPage(page, 'Alpha, Test');

  // The same email again shows whose account it is before linking.
  await link(bravo, 'Somebody');
  await expect(page.getByRole('dialog')).toContainText('mum@home.test belongs to Ngozi Alpha');
  await page.getByRole('button', { name: 'Link this parent' }).click();
  await expect(page.getByRole('button', { name: 'Unlink Ngozi Alpha' })).toBeVisible();

  await page.goto('/#/parents');
  await expect(page.getByRole('link', { name: 'Bravo, Test' })).toBeVisible();
  await checkPage(page, 'Parents');

  await page.goto('/#/announcements');
  await page.getByLabel('For', { exact: true }).selectOption('Parents of Primary 4');
  await page.getByLabel('Title').fill('Open day');
  await page.getByLabel('Message').fill('Friday at 10.\nPlease bring a chair.');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('article', { name: 'Open day' })).toContainText('Parents of Primary 4');
  await checkPage(page, 'Announcements');

  await api('POST', '/school/announcements', { ...school.admin, body: { title: 'Mistake', text: 'Oops', audience: 'everyone' } });
  await page.reload();
  await page.getByLabel('Message').fill('Half written');
  await page.getByRole('button', { name: 'Take down Mistake' }).click();
  await page.getByRole('button', { name: 'Take down', exact: true }).click();
  await expect(page.getByText('Taken down', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Message')).toHaveValue('Half written');

  const parent = await (await browser.newContext(info.project.use)).newPage();
  await signIn(parent, 'mum@home.test', school.slug, password);
  await parent.getByLabel('Current password').fill(password);
  await parent.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await parent.getByLabel('New password again').fill(PASSWORD);
  await parent.getByRole('button', { name: 'Save password' }).click();
  await expect(parent.getByRole('article', { name: 'Open day' })).toContainText('Please bring a chair.');
  await checkPage(parent, 'Your children');
  await parent.getByRole('button', { name: 'I agree, for Alpha, Test' }).click();
  await expect(parent.getByRole('button', { name: 'I agree, for Alpha, Test' })).toBeHidden();

  await parent.getByRole('link', { name: /Alpha, Test/ }).click();
  await expect(parent.getByText('days late')).toBeVisible();
  await expect(parent.getByText('Given', { exact: true })).toBeVisible();
  await checkPage(parent, 'Alpha, Test');
  await parent.getByLabel('Child', { exact: true }).selectOption('Bravo, Test');
  await expect(parent.getByRole('heading', { name: 'Bravo, Test' })).toBeVisible();
  await parent.getByRole('link', { name: /term/ }).click();
  const card = parent.getByRole('article', { name: 'Report card for Bravo, Test' });
  await expect(card).toContainText('80%');
  await checkPage(parent, 'Report card');
  await expect(parent.getByText('Alpha')).toBeHidden();

  // Unlinking closes the door straight away.
  await page.goto(`/#/students/${bravo.id}`);
  await page.getByRole('button', { name: 'Leave' }).click(); // the half-written message
  await page.getByRole('button', { name: 'Unlink Ngozi Alpha' }).click();
  await page.getByRole('button', { name: 'Unlink', exact: true }).click();
  await expect(page.getByText('No parent is linked yet.')).toBeVisible();
  await parent.reload();
  await expect(parent.getByText('We could not find that student.')).toBeVisible();

  await page.goto(`/#/students/${alpha.id}`);
  await expect(page.getByText(/Given .* online by Ngozi Alpha/)).toBeVisible();
});
