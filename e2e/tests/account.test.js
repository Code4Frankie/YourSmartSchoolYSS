import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { codeAt, stepNow } from '../../api/src/utils/twoStep.js';
import { api, fillSignIn, MAIL_PORT, makeSchool, PASSWORD, signIn, startYear } from './helpers.js';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const codeFor = (key, later = 0) => codeAt(
  Buffer.from([...key].map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0')).join('').match(/.{8}/g).map((b) => parseInt(b, 2))), stepNow() + later,
);
const accessible = async (page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id} ${v.nodes[0].html}`)).toEqual([]);

test('the eye shows and hides a password @wide', async ({ page }) => {
  await page.goto('/#/sign-in');
  const box = page.getByLabel('Password');
  await box.fill('something typed');
  await expect(box).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(box).toHaveAttribute('type', 'text');
  await expect(box).toHaveValue('something typed');
  await accessible(page);
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(box).toHaveAttribute('type', 'password');
  // Sending the form hides it too.
  await page.getByRole('button', { name: 'Show password' }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(box).toHaveAttribute('type', 'password');
});

test('two-step sign-in: set up, sign in with a code and a backup code, turn off @wide', async ({ page }) => {
  const { slug } = await makeSchool();
  await signIn(page, 'admin@school.test', slug);
  await expect(page.getByRole('banner')).toBeVisible();
  await page.goto('/#/account');
  await page.getByRole('link', { name: 'Two-step sign-in' }).click();
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Set it up' }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await accessible(page);
  const key = (await page.locator('.password').textContent()).replaceAll(' ', '');
  await page.getByLabel('Six-digit code from the app').fill('000000');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('alert')).toContainText('did not work');
  await page.getByLabel('Six-digit code from the app').fill(codeFor(key));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.locator('.codes li')).toHaveCount(8);
  await accessible(page);
  const backup = await page.locator('.codes li').first().textContent();
  await page.getByRole('button', { name: 'I have written them down' }).click();
  await expect(page.getByRole('definition').filter({ hasText: /^On$/ })).toBeVisible();

  await page.getByRole('main').getByRole('button', { name: 'Sign out', exact: true }).click();
  await fillSignIn(page, 'admin@school.test', slug);
  await expect(page.getByLabel('Code from your app')).toBeFocused();
  await accessible(page);
  await page.getByLabel('Code from your app').fill(backup);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('banner')).toBeVisible();

  await page.goto('/#/two-step');
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByLabel('Code from the app').fill(codeFor(key, 1)); // the code of now was used to turn it on
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('definition').filter({ hasText: /^Off$/ })).toBeVisible();
});

test('a link by email leads to a new password @wide', async ({ page }) => {
  const { slug } = await makeSchool();
  const email = `forgetful-${slug}@school.test`;
  const { admin } = { admin: (await api('POST', '/auth/login', { body: { email: 'admin@school.test', password: PASSWORD, schoolSlug: slug } })) };
  await api('POST', '/school/users/teachers', { token: admin.token, slug, body: { name: 'Forgetful Teacher', email } });

  await page.goto('/#/sign-in');
  await page.getByRole('link', { name: 'Forgotten your password?' }).click();
  await page.getByLabel('School short name').fill(slug);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByRole('heading', { name: 'Look in your email' })).toBeFocused();
  let message;
  await expect.poll(async () => {
    message = (await (await fetch(`http://localhost:${MAIL_PORT}`)).json()).find((m) => m.to === email);
    return Boolean(message);
  }).toBe(true);
  await page.goto(/http\S+#\/reset\S+/.exec(message.text)[0]);
  await expect(page).toHaveURL(/#\/reset$/); // the code does not stay in the address
  // Leaving the page forgets the link, for the sake of a shared device.
  await page.getByRole('link', { name: 'Ask for a new one' }).click();
  await page.goto('/#/reset');
  await expect(page.getByRole('heading', { name: 'Open the link again' })).toBeVisible();
  await page.goto(`/#/reset?code=${'x'.repeat(43)}`); // an older link still open in the same tab
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.goto(`/${/#\/reset\S+/.exec(message.text)[0]}`);
  await expect(page).toHaveURL(/#\/reset$/);
  await page.getByLabel('New password', { exact: true }).fill('A-Brand-New-Password-3');
  await page.getByLabel('New password again').fill('A-Brand-New-Password-3');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await fillSignIn(page, email, slug, 'A-Brand-New-Password-3');
  await expect(page.getByRole('banner')).toBeVisible();
});

test('a slow answer about one school never reaches the next person', async ({ page }) => {
  const [first, second] = [await makeSchool(), await makeSchool()];
  await api('PUT', '/school/profile', { ...first.admin, body: { address: 'First Road', phone: '', motto: 'First motto' } });
  let answer;
  const held = new Promise((done) => { answer = done; });
  await page.route('**/school/profile', async (route) => {
    if (route.request().headers()['x-school-slug'] === first.slug) await held;
    await route.continue().catch(() => {});
  });
  await signIn(page, 'teacher@school.test', first.slug);
  await expect(page.getByRole('banner')).toBeVisible();
  await page.goto('/#/account');
  await page.getByRole('main').getByRole('button', { name: 'Sign out', exact: true }).click();
  await fillSignIn(page, 'teacher@school.test', second.slug);
  await expect(page.getByRole('banner')).toBeVisible();
  answer();
  await page.waitForTimeout(1000);
  const kept = await page.evaluate(() => JSON.stringify(localStorage));
  expect(kept).toContain(second.slug);
  expect(kept).not.toMatch(/First (Road|motto)/);
});

test('a school adds its logo and details, and they stand on its papers @wide', async ({ page }) => {
  const school = await makeSchool();
  const term = await startYear(school);
  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByRole('banner').locator('.letters')).toHaveText('LT');
  await page.goto('/#/school');
  await expect(page.locator('.letterhead .letters')).toHaveText('LT');
  // A big JPEG photo, made here so that no picture has to be kept with the tests.
  const photo = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 });
    const pen = canvas.getContext('2d');
    const dots = pen.createImageData(1600, 1200);
    for (let i = 0; i < dots.data.length; i += 1) dots.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    pen.putImageData(dots, 0, 0);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  const logo = page.getByLabel('Picture of your logo');
  await logo.setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await page.getByRole('button', { name: 'Save logo' }).click();
  await expect(page.getByRole('alert')).toContainText('could not open that picture');
  await logo.setInputFiles({ name: 'logo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await page.getByRole('button', { name: 'Save logo' }).click();
  await expect(page.getByRole('banner').locator('img.school-mark')).toBeVisible();
  await page.getByLabel('Address (optional)').fill('1 Test Road, Lafia');
  await page.getByLabel('Phone (optional)').fill('0800 000 0000');
  await page.getByLabel('Motto (optional)').fill('Learn and serve');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.locator('.letterhead')).toContainText('Learn and serve');
  await accessible(page);

  await page.goto(`/#/reports/${school.cls.id}/${term}`);
  const paper = page.getByRole('article').first();
  await expect(paper).toContainText('1 Test Road, Lafia · 0800 000 0000');
  expect(await paper.locator('img.school-mark').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await page.emulateMedia({ media: 'print' });
  await expect(paper.locator('img.school-mark')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  await page.goto('/#/school');
  await page.getByRole('button', { name: 'Remove logo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove logo' }).click();
  await expect(page.getByRole('banner').locator('.letters')).toHaveText('LT');
});
