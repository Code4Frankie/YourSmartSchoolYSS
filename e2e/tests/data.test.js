import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { decode, makeCsv, parseCsv, readDate, readPhone, toRecords } from '../../web/public/js/csv.js';
import { checkPage } from './checks.js';
import { api, makeSchool, signIn } from './helpers.js';

const file = (text, name = 'list.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const downloaded = async (page, press) => {
  const [saved] = await Promise.all([page.waitForEvent('download'), press()]);
  return parseCsv(readFileSync(await saved.path(), 'utf8'));
};

test('reads what Excel and Google Sheets write', () => {
  expect(parseCsv('\uFEFFA;B\r\n"x; ""y""";2\r\n')).toEqual([['A', 'B'], ['x; "y"', '2'], ['']]);
  expect(parseCsv('A,B\n"two\nlines", b ')).toEqual([['A', 'B'], ['two\nlines', 'b']]);
  expect(() => parseCsv('A\n"open')).toThrow(/quotation/);
  expect(() => parseCsv('A,B\n"x" y,1')).toThrow('line 2');
  const fields = [{ name: 'a', title: 'A' }];
  expect(() => toRecords(parseCsv('A\nx, Jr'), fields)).toThrow('Line 2');
  expect(() => toRecords(parseCsv('A,\nx,1'), fields)).toThrow('Line 2');
  expect(toRecords(parseCsv('A,,\nx,,\n'), fields).records).toEqual([{ a: 'x' }]);
  expect(toRecords(parseCsv('A,B\nx,"1\ny,2"\nz,3'), fields).broken).toBe(2);
  expect(decode(new Uint8Array([0xC1, 0x64, 0x65]))).toBe('Áde');
  expect(['5/1/2016', '05-01-2016', '2016-01-05', 'May'].map(readDate)).toEqual(['2016-01-05', '2016-01-05', '2016-01-05', 'May']);
  expect(['8031234567', '08031234567', '+2348031234567'].map(readPhone)).toEqual(['08031234567', '08031234567', '+2348031234567']);
});

test('a name can never become a formula, and comes back the same', () => {
  const names = ['=HYPERLINK("http://x")', '+1', '@x', '-2', 'O\'Neil, "A"'];
  const text = makeCsv(['Name', 'Amount'], names.map((n) => [n, -5]));
  for (const line of text.split('\r\n').slice(1, 5)) expect(line).toMatch(/^"?'/);
  expect(text).toContain(',-5');
  const { records } = toRecords(parseCsv(text), [{ name: 'name', title: 'Name' }]);
  expect(records.map((r) => r.name)).toEqual(names);
});

test('students and parents come in from files, and lists go out @wide', async ({ page }) => {
  const school = await makeSchool();
  await signIn(page, 'admin@school.test', school.slug);
  await expect(page.getByText('active students')).toBeVisible();
  await page.goto('/#/data');
  await checkPage(page, 'Import and export');
  await page.getByRole('link', { name: 'Students', exact: true }).last().click();
  await checkPage(page, 'Bring in students');
  const sample = await downloaded(page, () => page.getByRole('button', { name: 'Download a sample file' }).click());
  expect(sample[0]).toContain('Admission number');

  const choose = (text, name) => page.getByLabel('Your file').setInputFiles(file(text, name));
  await choose('x', 'list.xlsx');
  await expect(page.getByRole('alert')).toContainText('This is a workbook');
  await choose('Surname,First name\nA,B');
  await expect(page.getByRole('alert')).toContainText('These columns are missing: Admission number');
  await choose('Adm no,Surname,First name,Class,Religion\nN-1,Musa,Amina,Primary 4,secret\n\nN-2,Musa,Bala,Primary 9,secret\n');
  await expect(page.getByText('not sent anywhere: Religion')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'This class does not exist' })).toContainText('4');
  await checkPage(page, 'Bring in students');
  await choose('Adm no,Surname,First name,Class,DOB,Phone\nN-1,Musa,Amina,Primary 4,5/1/2016,8031234567\nN-2,Musa,Bala,primary 4,,\n');
  await expect(page.getByText('2 rows checked, and all are fine.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Amina' })).toContainText('5 January 2016');
  await page.getByRole('button', { name: 'Bring in 2 rows' }).click();
  await expect(page.getByText('Done. 2 rows brought in.')).toBeVisible();
  const { students: [amina] } = await api('GET', '/school/students?search=Amina', school.admin);
  expect(amina).toMatchObject({ classId: school.cls.id, guardianPhone: '08031234567', dateOfBirth: '2016-01-05T00:00:00.000Z' });

  await page.goto('/#/data/parents');
  await expect(page.getByRole('heading', { name: 'Bring in parents' })).toBeVisible();
  await choose('Admission number,Parent name,Parent email\nN-1,Ngozi Musa,ngozi@home.test\nN-2,Ngozi Musa,ngozi@home.test\n');
  await expect(page.getByRole('row').filter({ hasText: 'ngozi@home.test' })).toContainText('Musa, Amina (N-1); Musa, Bala (N-2)');
  await page.getByRole('button', { name: 'Bring in 2 rows' }).click();
  await expect(page.getByText('Done. 2 rows brought in.')).toBeVisible();
  // The passwords are shown only once, so leaving is asked about.
  await page.getByRole('link', { name: 'Back to import and export' }).click();
  await page.getByRole('button', { name: 'Stay here' }).click();
  await choose('x');
  await page.getByRole('button', { name: 'Stay here' }).click();
  const [, [name, email, password]] = await downloaded(page, () => page.getByRole('button', { name: 'Download the passwords' }).click());
  expect([name, email]).toEqual(['Ngozi Musa', 'ngozi@home.test']);
  await api('POST', '/auth/login', { body: { email, password, schoolSlug: school.slug } });

  await choose('Admission number,Parent name,Parent email\nT-001,Somebody,ngozi@home.test\n');
  await expect(page.getByRole('row').filter({ hasText: 'Ngozi Musa' })).toContainText('Alpha, Test (T-001)');
  await expect(page.getByText('The name in your file is different')).toBeVisible();
  await checkPage(page, 'Bring in parents');
  await page.getByRole('button', { name: 'Bring in 1 row' }).click();
  await page.getByRole('button', { name: 'Yes, link them' }).click();
  await expect(page.getByText('Done. 1 row brought in.')).toBeVisible();

  // The answer is lost after the parent was saved. New passwords can be made.
  await choose('Admission number,Parent name,Parent email\nT-001,Bola Ade,bola@home.test\n');
  await expect(page.getByRole('button', { name: 'Bring in 1 row' })).toBeVisible();
  await page.route('**/school/import/parents', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Bring in 1 row' }).click();
  await expect(page.getByRole('alert')).toContainText('we cannot tell if this was saved');
  await page.getByText('Lost the passwords?', { exact: true }).click();
  await page.getByRole('button', { name: 'Make new passwords' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make new passwords' }).click();
  const again = await downloaded(page, () => page.getByRole('button', { name: 'Download the passwords' }).click());
  expect(again.slice(1).map((r) => r[0])).toContain('Bola Ade');

  await page.getByRole('link', { name: 'Back to import and export' }).click();
  await page.getByLabel('List').selectOption('Parents and their children');
  const list = await downloaded(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(list.filter((r) => r[1] === 'Ngozi Musa').map((r) => r[0]).sort()).toEqual(['N-1', 'N-2', 'T-001']);
});
