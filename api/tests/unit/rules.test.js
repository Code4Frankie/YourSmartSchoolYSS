import { describeError } from '../../src/config/logger.js';
import { buildRouter } from '../../src/routes/index.js';
import { isRealDate, schoolToday } from '../../src/utils/dates.js';
import { newPassword, slug } from '../../src/validators/common.js';
import { createSchoolBody } from '../../src/validators/platform.validator.js';

const env = { jwtSecret: 'x', loginRateLimit: 5 };
const handler = () => {};

test('a route must name its roles or say it is public', () => {
  expect(() => buildRouter(env, [{ method: 'GET', path: '/x', handler }])).toThrow(/must list its roles/);
  expect(() => buildRouter(env, [{ method: 'GET', path: '/x', roles: [], handler }])).toThrow(/must list its roles/);
  expect(() => buildRouter(env, [{ method: 'GET', path: '/x', public: true, roles: ['teacher'], handler }])).toThrow(/cannot be public/);
});

test('dates must exist', () => {
  expect(isRealDate('2028-02-29')).toBe(true);
  for (const bad of ['2026-02-29', '2026-02-31', '2026-13-01', '2026-1-1', '']) expect(isRealDate(bad)).toBe(false);
});

test('the school day follows Nigerian time', () => {
  expect(schoolToday(new Date('2026-10-11T23:30:00Z'))).toBe('2026-10-12');
});

test('passwords longer than bcrypt can use are refused', () => {
  expect(newPassword().validate('a'.repeat(72)).error).toBeUndefined();
  expect(newPassword().validate('a'.repeat(73)).error).toBeDefined();
  expect(newPassword().validate('é'.repeat(40)).error).toBeDefined();
});

test('school short names are safe for a web address, and platform names are reserved', () => {
  expect(slug().validate('lafia-academy').error).toBeUndefined();
  for (const bad of ['-x', 'x-', 'a b', 'a.b', 'a--b']) expect(slug().validate(bad).error).toBeDefined();
  const school = { name: 'Any', adminEmail: 'a@b.test', adminPassword: 'long-enough-1' };
  expect(createSchoolBody.validate({ ...school, slug: 'admin' }).error).toBeDefined();
});

test('error descriptions leave the message out', () => {
  const described = describeError(new Error('duplicate key: { firstName: "Zainab" }'));
  expect(JSON.stringify(described)).not.toContain('Zainab');
  expect(described.stack.length).toBeGreaterThan(0);
});
