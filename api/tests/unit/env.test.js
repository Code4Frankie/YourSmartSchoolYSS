import { randomBytes } from 'node:crypto';
import { loadEnv } from '../../src/config/env.js';

const good = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db/yss',
  JWT_SECRET: randomBytes(32).toString('hex'),
  CORS_ORIGINS: 'https://app.example.test, https://www.example.test',
  TRUST_PROXY_HOPS: '3',
};

test('accepts safe production settings', () => {
  const env = loadEnv(good);
  expect(env.corsOrigins).toEqual(['https://app.example.test', 'https://www.example.test']);
  expect(env.demoMode).toBe(false);
});

test.each([
  ['no database', { MONGODB_URI: '' }, /MONGODB_URI/],
  ['no secret', { JWT_SECRET: undefined }, /JWT_SECRET/],
  ['a short secret', { JWT_SECRET: 'short' }, /JWT_SECRET/],
  ['the example secret', { JWT_SECRET: 'change-this-to-a-long-random-string' }, /JWT_SECRET/],
  ['no web address', { CORS_ORIGINS: '' }, /CORS_ORIGINS/],
  ['an open web address', { CORS_ORIGINS: '*' }, /CORS_ORIGINS/],
  ['demo mode', { DEMO_MODE: 'true' }, /DEMO_MODE/],
  ['no proxy setting', { TRUST_PROXY_HOPS: undefined }, /TRUST_PROXY_HOPS/],
  ['a bad number', { PORT: 'abc' }, /PORT/],
  ['no rate limit', { API_RATE_LIMIT_PER_MINUTE: '0' }, /API_RATE_LIMIT/],
  ['a sign-in that lasts for ever', { SESSION_HOURS: '100000' }, /SESSION_HOURS/],
  ['a very long token', { JWT_MINUTES: '100000' }, /JWT_MINUTES/],
  ['an environment that is not set', { NODE_ENV: undefined }, /NODE_ENV/],
  ['a repeated-letter secret', { JWT_SECRET: 'a'.repeat(40) }, /JWT_SECRET/],
  ['the secret from the tests', { JWT_SECRET: 'unit-tests-only-0123456789abcdef0123456789' }, /JWT_SECRET/],
  ['a local web address', { CORS_ORIGINS: 'http://localhost:3000' }, /CORS_ORIGINS/],
  ['a meaningless rate limit', { LOGIN_FAILURE_LIMIT: '99999999' }, /LOGIN_FAILURE_LIMIT/],
  ['logs turned off', { LOG_LEVEL: 'silent' }, /LOG_LEVEL/],
  ['an unknown environment', { NODE_ENV: 'prod' }, /NODE_ENV/],
])('refuses to start with %s', (_, change, problem) => {
  expect(() => loadEnv({ ...good, ...change })).toThrow(problem);
});

test('new schools can ask to join unless that is turned off', () => {
  expect(loadEnv(good).signupsOpen).toBe(true);
  expect(loadEnv({ ...good, SIGNUPS_OPEN: 'false' }).signupsOpen).toBe(false);
});

test('email needs a known provider, a key and an address, and the test one never goes live', () => {
  const email = { EMAIL_PROVIDER: 'brevo', EMAIL_API_KEY: 'k'.repeat(20), EMAIL_FROM: 'hello@example.com' };
  expect(loadEnv(good).emailProvider).toBe('');
  expect(loadEnv({ ...good, ...email }).emailProvider).toBe('brevo');
  for (const change of [{ EMAIL_PROVIDER: 'other' }, { EMAIL_API_KEY: '' }, { EMAIL_FROM: 'hello' }, { EMAIL_PROVIDER: 'test' }]) {
    expect(() => loadEnv({ ...good, ...email, ...change })).toThrow(/EMAIL_/);
  }
});

test('support numbers need the country code', () => {
  expect(loadEnv(good).supportChats).toEqual([]);
  expect(loadEnv({ ...good, SUPPORT_WHATSAPP: '2348000000001,2348000000002' }).supportChats).toHaveLength(2);
  expect(() => loadEnv({ ...good, SUPPORT_WHATSAPP: '08000000001' })).toThrow(/SUPPORT_WHATSAPP/);
});

test('allows demo mode in production only with the explicit flag', () => {
  expect(loadEnv({ ...good, DEMO_MODE: 'true', ALLOW_DEMO_IN_PRODUCTION: 'true' }).demoMode).toBe(true);
});

test('the refusal message never shows the secret', () => {
  try {
    loadEnv({ ...good, JWT_SECRET: 'tiny-secret' });
  } catch (err) {
    expect(err.message).not.toContain('tiny-secret');
  }
  expect.assertions(1);
});
