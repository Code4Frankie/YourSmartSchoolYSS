import { expect, test } from '@playwright/test';
import { readMoney, showMoney } from '../../web/public/js/money.js';
import { checkPage } from './checks.js';
import { api, makeSchool, PASSWORD, signIn, startYear } from './helpers.js';

test('money is read and shown exactly', () => {
  for (const [text, kobo] of [['25,000', 2_500_000], ['₦25 000.5', 2_500_050], ['0.07', 7], ['-5,000', -500_000], ['1234567.89', 123_456_789]]) {
    expect(readMoney(text)).toBe(kobo);
  }
  for (const text of ['', 'ten', '25,00', '1.234', '5e3', '25.000,00', '1,2345', '1234,567']) expect(readMoney(text)).toBeNaN();
  expect([0, 2_500_000, 2_500_050, -500_000].map(showMoney)).toEqual(['₦0', '₦25,000', '₦25,000.50', '-₦5,000']);
});

test('from fees to a printed receipt that a parent can open @wide', async ({ page, browser }, info) => {
  const school = await makeSchool();
  await startYear(school);
  const [alpha] = school.students;
  const link = await api('POST', `/school/students/${alpha.id}/parents`, { ...school.admin, body: { name: 'Ngozi Alpha', email: 'mum@home.test' } });
  const first = await api('POST', '/auth/login', { body: { email: 'mum@home.test', password: link.temporaryPassword, schoolSlug: school.slug } });
  await api('POST', '/auth/password', {
    token: first.token, slug: school.slug, body: { currentPassword: link.temporaryPassword, newPassword: PASSWORD },
  });

  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  await page.goto('/#/fees');
  await page.getByRole('link', { name: 'Set fees, Primary 4' }).click();
  await page.getByLabel('Fee 1').fill('Tuition');
  await page.getByLabel('Amount 1 (₦)').fill('fifty');
  await page.getByRole('button', { name: 'Save fees' }).click();
  await expect(page.getByRole('alert')).toContainText('Check the amount for Tuition');
  await page.getByLabel('Amount 1 (₦)').fill('50,000');
  await page.getByRole('button', { name: 'Add a line' }).click();
  await page.getByLabel('Fee 2').fill('Books');
  await page.getByLabel('Amount 2 (₦)').fill('7500');
  await expect(page.getByText('Total ₦57,500')).toBeVisible();
  await checkPage(page, 'Fees, Primary 4');
  await page.getByRole('button', { name: 'Save fees' }).click();
  await page.getByRole('button', { name: 'Make invoices, Primary 4' }).click();
  await expect(page.getByRole('dialog')).toContainText('3 students in Primary 4 will get an invoice for ₦57,500');
  await page.getByRole('button', { name: 'Make invoices', exact: true }).last().click();
  await expect(page.getByText('3 invoices. ₦0 received of ₦172,500.')).toBeVisible();
  await checkPage(page, 'Fees');

  await page.getByRole('link', { name: 'Invoices, Primary 4' }).click();
  await checkPage(page, 'Invoices');
  await page.getByRole('link', { name: 'Alpha, Test, invoice INV-00001' }).click();
  await page.getByText('Change this invoice').click();
  await page.getByRole('button', { name: 'Add a line' }).click();
  await page.getByLabel('Fee 3').fill('Staff discount');
  await page.getByLabel('Amount 3 (₦)').fill('-7,500');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('₦50,000 left', { exact: true })).toBeVisible();
  await expect(page.getByText(/₦57,500 until/)).toBeVisible();

  // The answer to the first try is lost. Sending it again must not pay twice.
  let lost = false;
  await page.route('**/payments', async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort();
  });
  const pay = async (amount) => {
    await page.getByLabel('Amount received (₦)').fill(amount);
    await page.getByRole('button', { name: 'Record payment' }).click();
  };
  await pay('60,000');
  await expect(page.getByRole('alert')).toContainText('Only ₦50,000 is left to pay.');
  await pay('20,000');
  await expect(page.getByRole('alert')).toContainText('No connection');
  // Changed after the lost answer: it says so, and shows what was saved.
  await page.getByLabel('How it was paid').selectOption('Bank transfer');
  await page.getByText('Change this invoice').click();
  await page.getByLabel('Fee 1').fill('Tuition and exams');
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('The first payment was saved.')).toBeVisible();
  await expect(page.getByLabel('Fee 1')).toHaveValue('Tuition and exams'); // typing elsewhere is kept
  await page.getByLabel('Fee 1').fill('Tuition');
  await expect(page.getByText('₦30,000 left', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /RCT-/ })).toHaveCount(1);

  await pay('30,000');
  await expect(page.getByRole('link', { name: 'RCT-00002' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Payments' })).toBeFocused();
  await page.getByRole('button', { name: 'Cancel RCT-00002' }).click();
  await page.getByLabel('Why?').selectOption('Recorded twice');
  await page.getByRole('button', { name: 'Cancel payment' }).click();
  await expect(page.getByText('Cancelled: Recorded twice')).toBeVisible();
  await expect(page.getByText('₦30,000 left', { exact: true })).toBeVisible();
  await checkPage(page, 'Invoice INV-00001');

  const parent = await (await browser.newContext(info.project.use)).newPage();
  await signIn(parent, 'mum@home.test', school.slug);
  await parent.getByRole('link', { name: 'Alpha, Test Primary 4' }).click();
  await parent.getByRole('link', { name: /₦50,000/ }).click();
  await expect(parent.getByRole('button', { name: 'Record payment' })).toBeHidden();
  await checkPage(parent, 'Invoice INV-00001');
  await parent.getByRole('link', { name: 'RCT-00001' }).click();
  await expect(parent.getByRole('article', { name: 'Receipt for Alpha, Test' })).toContainText('₦20,000');
  await checkPage(parent, 'Receipt');
  await parent.emulateMedia({ media: 'print' });
  await expect(parent.getByRole('navigation', { name: 'Main' })).toBeHidden();
  const pdf = (await parent.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});
