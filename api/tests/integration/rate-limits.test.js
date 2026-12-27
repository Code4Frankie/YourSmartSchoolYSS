import request from 'supertest';
import { PASS, startTestApp } from '../helpers/testApp.js';

let t;
beforeAll(async () => {
  t = await startTestApp({ LOGIN_FAILURE_LIMIT: '3', API_RATE_LIMIT_PER_MINUTE: '20' });
  await t.createPlatformAdmin();
});
afterAll(() => t?.stop());

const attempt = (password) => t.call('POST', '/auth/login', { body: { email: 'platform@yss.test', password } });

test('limits failed sign-ins from one address, without counting successful ones', async () => {
  for (let i = 0; i < 5; i += 1) expect((await attempt(PASS)).status).toBe(200);
  for (let i = 0; i < 3; i += 1) expect((await attempt('wrong-password')).status).toBe(401);
  const limited = await attempt(PASS);
  expect(limited.status).toBe(429);
  expect(Object.keys(limited.body).sort()).toEqual(['errorCode', 'message']);
});

test('limits health checks separately', async () => {
  const statuses = [];
  for (let i = 0; i < 21; i += 1) statuses.push((await request(t.app).get('/health')).status);
  expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
  expect(statuses.at(-1)).toBe(429);
});

test('limits all requests from one address', async () => {
  const statuses = [];
  for (let i = 0; i < 20; i += 1) statuses.push((await t.call('GET', '/school/dashboard')).status);
  expect(statuses.at(-1)).toBe(429);
});
