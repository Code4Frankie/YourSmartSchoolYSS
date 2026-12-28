import { expect, test } from '@playwright/test';
import { makeSchool, signIn } from './helpers.js';

const title = (page) => page.getByRole('heading', { level: 1, name: 'Run your whole school from one place' });

test('a visitor sees the logo turn for five seconds, once, and then the page @wide', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Welcome to YourSmartSchool (YSS)' })).toBeVisible();
  await page.waitForSelector('.turning');
  // Measured inside the page: it fades out too quickly to be sure of catching it from here.
  const took = await page.evaluate(() => new Promise((done) => {
    const from = performance.now();
    new MutationObserver(() => done(performance.now() - from)).observe(document.querySelector('.opening'), { attributeFilter: ['class'] });
  }));
  expect(took).toBeGreaterThan(4000);
  expect(took).toBeLessThan(6500);
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  const broken = () => page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
  expect(await broken()).toBe(0);

  await page.reload();
  await expect(title(page)).toBeVisible();
  await expect(page.locator('.opening')).toHaveCount(0);
  await page.getByRole('link', { name: 'Sign in to your school' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('link', { name: 'What is YourSmartSchool?' }).click();
  await expect(title(page)).toBeVisible();
});

test('the opening can be skipped, and does not turn for people who want less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForSelector('.turning');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.opening')).toHaveCount(0);
  await page.getByRole('button', { name: 'See what it does' }).click();
  await expect(page.getByRole('heading', { name: 'Made for how a school day really goes' })).toBeInViewport();
});

test('someone signed in never sees it, and an ended session goes to the sign-in page', async ({ page, context }) => {
  const school = await makeSchool();
  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  await page.goto('/#/sign-in');
  await expect(page.getByText('active students')).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('active students')).toBeVisible();
  await expect(page.locator('.opening')).toHaveCount(0);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByText('active students')).toBeVisible();
  await second.goto('/#/account');
  await second.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('.opening')).toHaveCount(0);

  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('yss.session'));
    localStorage.setItem('yss.session', JSON.stringify({ ...session, sessionEndsAt: '2020-01-01T00:00:00Z' }));
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('every page says who makes YSS, and printed papers do not @wide', async ({ page }) => {
  for (const path of ['/#/sign-in', '/#/join']) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Frankiecode Solutions' })).toHaveAttribute('href', 'https://www.frankiecode.org.ng');
    await expect(page.locator('.maker')).toHaveCount(1);
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.maker')).toBeHidden();
});
