import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { api, makeSchool, PASSWORD, PLATFORM_EMAIL } from './helpers.js';

const signInAsPlatform = async (page, email, password = PASSWORD) => {
  await page.goto('/#/sign-in');
  await page.getByLabel('I manage the YourSmartSchool platform').check();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
};
const person = (page, name) => page.getByRole('region', { name });

test('the super admin adds a support person, who sees the schools and changes nothing @wide', async ({ page, browser }, info) => {
  const email = `support-${info.project.name}-${info.repeatEachIndex}@team.test`;
  const name = `Support Person ${info.project.name}${info.repeatEachIndex}`;
  const { slug } = await makeSchool();
  await signInAsPlatform(page, PLATFORM_EMAIL);
  await page.getByRole('link', { name: 'Team' }).first().click();
  await checkPage(page, 'Team');
  await expect(page.getByText('This is you.')).toBeVisible();
  const adding = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add to the team' }) });
  await adding.getByLabel('Full name').fill(name);
  await adding.getByLabel('Email').fill(email);
  await adding.getByRole('button', { name: 'Add to the team' }).click();
  const first = await page.getByRole('dialog').locator('.password').textContent();
  await page.getByRole('button', { name: 'I have written it down' }).click();
  await expect(person(page, name)).toContainText('Has a temporary password');

  const other = await (await browser.newContext(info.project.use)).newPage();
  await signInAsPlatform(other, email, first);
  await expect(other.getByRole('heading', { name: 'Choose your own password' })).toBeVisible();
  await api('POST', '/auth/login', { body: { email, password: first } }).then(({ token }) => (
    api('POST', '/auth/password', { token, body: { currentPassword: first, newPassword: PASSWORD } })));
  const support = await (await browser.newContext(info.project.use)).newPage();
  await signInAsPlatform(support, email);
  await checkPage(support, 'Schools');
  await expect(support.getByRole('heading', { name: 'Add a school' })).toHaveCount(0);
  for (const hidden of ['Team', 'Alerts', 'Audit log']) await expect(support.getByRole('link', { name: hidden })).toHaveCount(0);
  await support.getByLabel('Name').fill(slug);
  await support.getByRole('button', { name: 'Search' }).click();
  await support.getByRole('row').filter({ hasText: slug }).getByRole('link').click();
  await checkPage(support, 'Lafia Test Academy');
  await expect(support.getByRole('button', { name: /Save status|Reset|Suspend/ })).toHaveCount(0);
  await support.goto('/#/team');
  await expect(support.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  // Another role signs them out, and gives them its buttons.
  await person(page, name).getByLabel('Role').selectOption({ label: 'Schools admin' });
  await person(page, name).getByRole('button', { name: 'Save role' }).click();
  await expect(page.getByText(`${name} is now Schools admin`)).toBeVisible();
  await support.goto('/#/requests');
  await expect(support.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await signInAsPlatform(support, email);
  await expect(support.getByRole('heading', { name: 'Add a school' })).toBeVisible();

  await page.getByRole('button', { name: `Suspend ${name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(person(page, name)).toContainText('Suspended');
});
