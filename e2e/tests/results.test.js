import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { api, makeSchool, signIn } from './helpers.js';

const Y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date()).slice(0, 4));
const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
  .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));

test('from subjects to printed report cards @wide', async ({ page, browser }, info) => {
  const school = await makeSchool();
  const { year } = await api('POST', '/school/years', { ...school.admin, body: { name: `${Y - 1}/${Y}`, terms } });
  await api('POST', `/school/years/${year.id}/start`, { ...school.admin, body: {} });

  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  await page.goto('/#/subjects');
  await expect(page.getByRole('heading', { name: 'Add a subject' })).toBeVisible();
  for (const name of ['Mathematics', 'English']) {
    await page.getByLabel('Name').fill(name);
    await page.getByRole('button', { name: 'Add subject' }).click();
    await expect(page.getByRole('link', { name })).toBeVisible();
  }
  await checkPage(page, 'Subjects');
  await page.getByRole('link', { name: 'Scores and grades' }).click();
  await checkPage(page, 'Scores and grades');
  await page.getByLabel('Part 1 marks').fill('30');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText('They add up to 110 now.');
  await page.getByRole('link', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Leave' }).click();

  await page.goto(`/#/classes/${school.cls.id}`);
  await checkPage(page, 'Primary 4');
  await page.getByLabel('Mathematics', { exact: true }).check();
  await page.getByLabel('Mathematics teacher').selectOption('Test Teacher');
  await page.getByRole('button', { name: 'Save subjects' }).click();
  await expect(page.getByText('Subjects for Primary 4 saved.')).toBeVisible();

  const teacher = await (await browser.newContext(info.project.use)).newPage();
  await signIn(teacher, 'teacher@school.test', school.slug);
  await teacher.getByRole('link', { name: 'Results' }).click();
  await checkPage(teacher, 'Results');
  await teacher.getByRole('link', { name: 'Mathematics, Primary 4' }).click();
  const scores = async (name, values) => {
    const boxes = teacher.getByRole('group', { name }).getByRole('textbox');
    for (const [i, value] of values.entries()) await boxes.nth(i).fill(value);
  };
  await scores('Alpha, Test', ['18', '17.5', '50']);
  await expect(teacher.getByText('Total 85.5')).toBeVisible();
  await scores('Bravo, Test', ['25', '', '']);
  await checkPage(teacher, 'Mathematics, Primary 4');
  await teacher.getByRole('button', { name: 'Save scores' }).click();
  await expect(teacher.getByRole('alert')).toContainText('Check First test for Bravo, Test. It must be a number from 0 to 20.');

  // Leaving by accident does not lose what was typed.
  await teacher.getByRole('link', { name: 'Attendance' }).click();
  await teacher.getByRole('button', { name: 'Stay here' }).click();
  await teacher.goBack();
  await teacher.getByRole('button', { name: 'Stay here' }).click();
  await expect(teacher.getByText('Total 85.5')).toBeVisible();
  await scores('Bravo, Test', ['10', '10', '30']);

  // A score typed while the others are being sent is not lost either.
  let release;
  const sending = new Promise((resolve) => { release = resolve; });
  await teacher.route('**/school/results/sheet', async (route) => {
    if (route.request().method() === 'PUT') await sending;
    await route.continue();
  });
  const sent = teacher.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/results/sheet'));
  await teacher.getByRole('button', { name: 'Save scores' }).click();
  await sent;
  await scores('Bravo, Test', ['10', '10', '31']);
  release();
  await teacher.getByRole('button', { name: 'Stay here' }).click();
  await expect(teacher.getByText('Total 51')).toBeVisible();
  await teacher.unroute('**/school/results/sheet');
  await teacher.getByRole('button', { name: 'Save scores' }).click();
  await expect(teacher.getByText('2 of 3')).toBeVisible();

  await teacher.getByRole('link', { name: 'Report cards, Primary 4' }).click();
  await teacher.getByLabel('Your remark for Alpha, Test').fill('A pleasure to teach');
  await teacher.getByLabel('Your remark for Bravo, Test').fill('Not saved yet');
  await teacher.getByRole('button', { name: 'Save remark for Alpha, Test' }).click();
  await expect(teacher.getByText('Remark saved.')).toBeVisible();
  await teacher.getByLabel('Term').selectOption('First term');
  await teacher.getByRole('button', { name: 'Stay here' }).click();
  await expect(teacher.getByLabel('Your remark for Bravo, Test')).toHaveValue('Not saved yet');

  await page.goto('/#/results');
  await page.getByRole('button', { name: 'Lock all subjects, Primary 4' }).click();
  await expect(page.getByRole('dialog')).toContainText('1 score is not complete');
  await page.getByRole('button', { name: 'Lock anyway' }).click();
  await expect(page.getByText('Locked', { exact: true })).toBeVisible();
  await checkPage(page, 'Results');
  await page.getByRole('link', { name: 'Report cards, Primary 4' }).click();
  await checkPage(page, 'Report cards, Primary 4');
  const alpha = page.getByRole('article', { name: 'Report card for Alpha, Test' });
  await expect(alpha).toContainText('85.5%');
  await expect(alpha).toContainText('1 of 3');
  await expect(alpha).toContainText('A pleasure to teach');
  await expect(page.getByText('Draft')).toBeHidden();

  // One card for each sheet of paper, without the menus.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  const pdf = (await page.pdf({ format: 'A4', path: process.env.SHOTS && `${process.env.SHOTS}/${info.project.name}.pdf` })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(3);

  await teacher.reload();
  await teacher.goto(`/#/results/${school.cls.id}/${await subjectId(school)}/${await term(school)}`);
  await expect(teacher.getByText('These results are locked.')).toBeVisible();
});

const subjectId = async (school) => (await api('GET', '/school/subjects', school.admin)).subjects.find((s) => s.name === 'Mathematics').id;
const term = async (school) => (await api('GET', '/school/dashboard', school.admin)).today.term;
