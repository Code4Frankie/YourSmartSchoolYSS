import { expect, test } from '@playwright/test';
import { checkPage } from './checks.js';
import { fillSignIn, makeSchool, PASSWORD, PLATFORM_EMAIL, signIn } from './helpers.js';

const answered = (page, name) => page.getByRole('region', { name });
const signInAsPlatform = async (page) => {
  await page.goto('/#/sign-in');
  await page.getByLabel('I manage the YourSmartSchool platform').check();
  await page.getByLabel('Email').fill(PLATFORM_EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Schools' })).toBeVisible();
};
const ask = async (page, name, email) => {
  await page.goto('/#/join');
  await page.getByLabel('School name').fill(name);
  await page.getByLabel('Your name').fill('Ada Test');
  await page.getByLabel('Your email').fill(email);
  await page.getByLabel('Your phone number').fill('08030000000');
  await page.getByLabel('Choose a password').fill(PASSWORD);
  await page.getByLabel('The password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('heading', { name: 'We have your request' })).toBeVisible();
  return page.locator('.password').textContent();
};

test('a school joins from the landing page and is shown its first steps @wide', async ({ page, browser }, info) => {
  const name = `Joining School ${info.project.name}`;
  const slug = `joining-school-${info.project.name}`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.locator('.opening').waitFor({ state: 'detached' });
  await page.getByRole('link', { name: 'Add your school' }).first().click();
  const chat = page.getByRole('link', { name: 'Chat with Support 2' });
  await expect(chat).toBeVisible();
  expect(await page.content()).not.toMatch(/234800|wa\.me/); // the numbers are not in the page
  await checkPage(page, 'Add your school');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('alert')).toContainText('Please fill in every box.');
  await ask(page, name, 'ada@joining.test');
  await checkPage(page, 'We have your request');
  await page.getByRole('button', { name: 'Look again' }).click();
  await expect(page.getByText('No answer yet.')).toBeVisible();

  const platform = await (await browser.newContext(info.project.use)).newPage();
  await signInAsPlatform(platform);
  await platform.getByRole('link', { name: /asking to join/ }).click();
  await checkPage(platform, 'Schools asking to join');
  await expect(answered(platform, name).getByLabel('Short name')).toHaveValue(slug);
  await answered(platform, name).getByRole('button', { name: 'Let this school in' }).click();
  await expect(platform.getByText(`can now sign in with the short name ${slug}`)).toBeVisible();
  await expect(answered(platform, name)).toHaveCount(0);

  await page.reload();
  await checkPage(page, `${name} is in`);
  // Told the short name by phone, they sign in without that page. The code still goes.
  await page.goto('/#/sign-in');
  await page.getByLabel('School short name').fill(slug);
  await fillSignIn(page, 'ada@joining.test', slug);
  await expect(page.getByText('0 of 5 done')).toBeVisible();
  await checkPage(page, 'Welcome, Ada Test');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('yss.request'))).toBeNull();
  await page.getByRole('link', { name: 'Add your teachers' }).click();
  await page.getByLabel('Full name').fill('Bola Test');
  await page.getByLabel('Email').fill('bola@joining.test');
  await page.getByRole('button', { name: 'Add teacher' }).click();
  await page.getByRole('button', { name: 'I have written it down' }).click();
  await page.goto('/#/');
  await expect(page.getByText('1 of 5 done')).toBeVisible();
});

test('a school that is turned down sees it on another device with its code', async ({ page, browser }) => {
  const code = await ask(page, 'Unwanted School', 'no@joining.test');
  const platform = await (await browser.newContext()).newPage();
  await signInAsPlatform(platform);
  await platform.goto('/#/requests');
  await answered(platform, 'Unwanted School').getByRole('button', { name: 'Turn down' }).click();
  await platform.getByRole('dialog').getByRole('button', { name: 'Turn down' }).click();
  await expect(answered(platform, 'Unwanted School')).toHaveCount(0);

  const other = await (await browser.newContext()).newPage();
  await other.goto('/#/join');
  await other.getByText('I have a request code').click();
  await other.getByLabel('Request code').fill('aaaa-bbbb-cccc-dddd');
  await other.getByRole('button', { name: 'See the answer' }).click();
  await expect(other.getByRole('alert')).toContainText('could not find that request');
  await other.getByLabel('Request code').fill(` ${code.toUpperCase()}`.trim());
  await other.getByRole('button', { name: 'See the answer' }).click();
  await expect(other.getByRole('heading', { name: 'We could not add your school' })).toBeVisible();
  await other.getByRole('button', { name: 'Ask again' }).click();
  await expect(other.getByLabel('School name')).toBeVisible();
});

test('a lost answer does not make a second request, and the code is not thrown away by accident', async ({ page }) => {
  let lost = 0;
  await page.route('**/signups', async (route) => {
    lost += 1;
    if (lost > 1) return route.continue();
    await route.fetch(); // it reaches the school, and the answer does not come back
    return route.abort();
  });
  await page.goto('/#/join');
  await page.getByLabel('School name').fill('Lost Answer School');
  await page.getByLabel('Your name').fill('Ada Test');
  await page.getByLabel('Your email').fill('lost@joining.test');
  await page.getByLabel('Your phone number').fill('08030000000');
  await page.getByLabel('Choose a password').fill(PASSWORD);
  await page.getByLabel('The password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('alert')).toContainText('No connection');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('heading', { name: 'We have your request' })).toBeVisible();
  const code = await page.locator('.password').textContent();
  await page.getByRole('button', { name: 'Ask for another school' }).click();
  await expect(page.getByRole('dialog')).toContainText(code);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.password')).toHaveText(code);

  await signInAsPlatform(page);
  await page.goto('/#/requests');
  await expect(answered(page, 'Lost Answer School')).toHaveCount(1);
});

test('when no new schools are taken, the page says so and shows no form', async ({ page }) => {
  await page.route('**/support', (route) => route.fulfill({ json: { chats: 0, joining: false }, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/#/join');
  await expect(page.getByText('We are not taking new schools right now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send request' })).toHaveCount(0);
});

test('the logo turns while a slow page loads, and after signing in, and then goes', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.locator('.loader')).toContainText('Opening your school');
  await expect(page.getByText('active students')).toBeVisible();
  await expect(page.locator('.loader')).toHaveCount(0);

  let open;
  const gate = new Promise((done) => { open = done; });
  await page.route('**/school/students?*', async (route) => { await gate; await route.continue(); });
  await page.getByRole('link', { name: 'Students', exact: true }).first().click();
  await expect(page.locator('.loader')).toContainText('Loading');
  // Someone who does not want to wait can go elsewhere.
  await page.getByRole('link', { name: 'Classes', exact: true }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Classes' })).toBeVisible();
  await expect(page.locator('.loader')).toHaveCount(0);
  open();
  await page.context().setOffline(true);
  await page.getByRole('link', { name: 'Students', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'No connection' })).toBeVisible();
  await expect(page.locator('.loader')).toHaveCount(0);
});

test('a wrong password takes the logo away again', async ({ page }) => {
  await page.route('**/auth/login', async (route) => { await new Promise((r) => { setTimeout(r, 700); }); await route.continue(); });
  await signIn(page, 'nobody@school.test', 'no-school');
  await expect(page.locator('.loader')).toContainText('Signing you in');
  await expect(page.getByRole('alert')).toContainText('did not work');
  await expect(page.locator('.loader')).toHaveCount(0);
});
