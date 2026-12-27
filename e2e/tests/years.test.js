import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { api, makeSchool, signIn } from './helpers.js';

const Y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date()).slice(0, 4));
const OLD = [[`${Y - 2}-09-10`, `${Y - 2}-12-15`], [`${Y - 1}-01-08`, `${Y - 1}-03-30`], [`${Y - 1}-04-20`, `${Y - 1}-07-20`]];
// Today is always in the second term, or on the last day of the year in the third.
const NOW = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]];

const fillTerms = async (page, terms) => {
  for (const [i, name] of ['First term', 'Second term', 'Third term'].entries()) {
    const term = page.getByRole('group', { name });
    await term.getByLabel('First day').fill(terms[i][0]);
    await term.getByLabel('Last day').fill(terms[i][1]);
  }
};

test('a school moves into a new year @wide', async ({ page }) => {
  const school = await makeSchool();
  const { class: next } = await api('POST', '/school/classes', { ...school.admin, body: { name: 'Primary 5', level: 'primary' } });
  await signIn(page, 'admin@school.test', school.slug);

  // The first year: nobody moves.
  await page.getByRole('link', { name: 'Set up your school year' }).click();
  await checkPage(page, 'School year');
  await page.getByLabel('Year', { exact: true }).fill(`${Y - 2}/${Y - 1}`);
  await page.getByRole('button', { name: 'Add school year' }).click();
  await expect(page.getByRole('alert')).toContainText('fill in both dates for the first term');
  await fillTerms(page, OLD);
  await page.getByRole('button', { name: 'Add school year' }).click();
  await page.getByRole('link', { name: `Start ${Y - 2}/${Y - 1}` }).click();
  await expect(page.getByText('Nobody changes class.')).toBeVisible();
  await page.getByRole('button', { name: `Start ${Y - 2}/${Y - 1}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Current year', { exact: true })).toBeVisible();

  // The next one: Primary 4 goes up, except one student.
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue(`${Y - 1}/${Y}`);
  await fillTerms(page, NOW);
  await page.getByRole('button', { name: 'Add school year' }).click();
  await page.getByRole('link', { name: `Start ${Y - 1}/${Y}` }).click();
  const primary4 = page.getByRole('region', { name: 'Primary 4' });
  await expect(primary4.getByRole('combobox')).toHaveValue(next.id);
  await primary4.getByText('Students repeating').click();
  await primary4.getByLabel('Bravo, Test').check();
  await checkPage(page, `Start ${Y - 1}/${Y}`);
  await page.getByRole('button', { name: `Start ${Y - 1}/${Y}` }).click();
  await expect(page.getByRole('alert')).toContainText('Choose what happens to Primary 5.');
  await page.getByRole('region', { name: 'Primary 5' }).getByRole('combobox').selectOption('graduate');
  await page.getByRole('button', { name: `Start ${Y - 1}/${Y}` }).click();
  await expect(page.getByRole('dialog')).toContainText('1 student repeats');
  await page.getByRole('dialog').getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('2 moved, 1 stayed and 0 graduated.')).toBeVisible();

  const { students } = await api('GET', '/school/students', school.admin);
  const inPrimary5 = students.filter((s) => s.classId === next.id).map((s) => s.lastName);
  expect(inPrimary5).toEqual(['Alpha', 'Charlie']);
  await page.goto(`/#/students/${school.students[0].id}`);
  await expect(page.getByText(`${Y - 1}/${Y}: Primary 5`)).toBeVisible();
  await expect(page.getByText(`${Y - 2}/${Y - 1}: Primary 4`)).toBeVisible();

  // Registers follow the terms.
  await page.goto(`/#/attendance/${next.id}/${Y - 1}-12-25`);
  await expect(page.getByText('This day is not in a school term')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save register' })).toBeHidden();
  await page.goto('/#/attendance');
  await page.getByRole('link', { name: 'Primary 5' }).click();
  await expect(page.getByText(new RegExp(`(Second|Third) term, ${Y - 1}/${Y}`))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save register' })).toBeVisible();

  await page.goto('/#/years');
  await page.getByRole('link', { name: `Change term dates for ${Y - 1}/${Y}` }).click();
  await checkPage(page, `Term dates for ${Y - 1}/${Y}`);
});

test('a class gets a section', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'admin@school.test', school.slug);
  await page.getByRole('link', { name: 'Classes', exact: true }).click();
  await page.getByRole('link', { name: 'Change Primary 4' }).click();
  await checkPage(page, 'Primary 4');
  await page.getByLabel('Section (optional)').fill('A');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('link', { name: 'Change Primary 4A' })).toBeVisible();
});
