/**
 * Reads and checks every environment variable in one place.
 *
 * In production the app refuses to start when a required secret is missing
 * or weak, or when a testing setting is on without an explicit allow flag.
 */
const PLACEHOLDERS = ['change-this', 'changeme', 'example', 'your-secret'];

const EMAIL_PROVIDERS = ['brevo', 'resend', 'test'];

const flag = (value) => value === 'true';

function positiveInt(source, name, fallback, problems) {
  const raw = source[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    problems.push(`${name} must be a whole number.`);
    return fallback;
  }
  return value;
}

export function loadEnv(source = process.env) {
  const problems = [];
  const nodeEnv = source.NODE_ENV || '';
  const isProduction = nodeEnv === 'production';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    problems.push('NODE_ENV must be set to development, test or production.');
  }

  const env = {
    nodeEnv,
    isProduction,
    port: positiveInt(source, 'PORT', 4000, problems),
    mongoUri: source.MONGODB_URI || '',
    jwtSecret: source.JWT_SECRET || '',
    jwtMinutes: positiveInt(source, 'JWT_MINUTES', 15, problems),
    sessionHours: positiveInt(source, 'SESSION_HOURS', 12, problems),
    corsOrigins: (source.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxyHops: positiveInt(source, 'TRUST_PROXY_HOPS', 0, problems),
    apiRateLimit: positiveInt(source, 'API_RATE_LIMIT_PER_MINUTE', 600, problems),
    loginRateLimit: positiveInt(source, 'LOGIN_FAILURE_LIMIT', 30, problems),
    signupsOpen: source.SIGNUPS_OPEN === undefined || source.SIGNUPS_OPEN === '' || flag(source.SIGNUPS_OPEN),
    signupLimit: positiveInt(source, 'SIGNUP_LIMIT_PER_HOUR', 10, problems),
    // WhatsApp numbers for support, such as 2348012345678. Never sent to the web app.
    supportChats: (source.SUPPORT_WHATSAPP || '').split(',').map((s) => s.trim()).filter(Boolean),
    // Empty means no email is sent. `test` keeps emails in memory, for tests.
    emailProvider: (source.EMAIL_PROVIDER || '').trim().toLowerCase(),
    emailApiKey: (source.EMAIL_API_KEY || '').trim(),
    emailFrom: (source.EMAIL_FROM || '').trim(),
    demoMode: flag(source.DEMO_MODE),
    logLevel: source.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
  };

  if (!env.mongoUri) problems.push('MONGODB_URI is missing.');
  if (env.jwtSecret.length < 32) {
    problems.push('JWT_SECRET is missing or shorter than 32 characters. Create one with: openssl rand -hex 32');
  } else if (PLACEHOLDERS.some((p) => env.jwtSecret.toLowerCase().includes(p))) {
    problems.push('JWT_SECRET is still the example value. Create one with: openssl rand -hex 32');
  }
  if (env.jwtMinutes < 1 || env.jwtMinutes > 60) problems.push('JWT_MINUTES must be between 1 and 60.');
  if (env.sessionHours < 1 || env.sessionHours > 168) problems.push('SESSION_HOURS must be between 1 and 168.');
  if (env.apiRateLimit < 1) problems.push('API_RATE_LIMIT_PER_MINUTE must be at least 1.');
  if (env.loginRateLimit < 1) problems.push('LOGIN_FAILURE_LIMIT must be at least 1.');
  if (env.signupLimit < 1) problems.push('SIGNUP_LIMIT_PER_HOUR must be at least 1. To stop new schools, set SIGNUPS_OPEN=false.');
  if (env.supportChats.length > 4 || env.supportChats.some((n) => !/^[1-9]\d{9,14}$/.test(n))) {
    problems.push('SUPPORT_WHATSAPP must be up to four numbers with the country code and no + or spaces, separated by commas.');
  }
  if (env.emailProvider) {
    if (!EMAIL_PROVIDERS.includes(env.emailProvider)) problems.push('EMAIL_PROVIDER must be brevo or resend. Leave it empty to send no email.');
    if (env.emailProvider !== 'test' && env.emailApiKey.length < 16) problems.push('EMAIL_API_KEY is missing. It comes from your email provider.');
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.emailFrom)) problems.push('EMAIL_FROM must be the address emails come from, such as hello@example.com.');
    if (env.corsOrigins.length === 0) problems.push('CORS_ORIGINS is needed for the links in emails.');
    if (isProduction && env.emailProvider === 'test') problems.push('EMAIL_PROVIDER=test is only for tests.');
  }
  if (env.corsOrigins.includes('*')) problems.push('CORS_ORIGINS must list exact addresses, not *.');

  if (isProduction) {
    if (env.corsOrigins.length === 0) problems.push('CORS_ORIGINS is missing. List the web app address.');
    if (env.corsOrigins.some((o) => !/^https:\/\/[a-z0-9.-]+$/.test(o) || o.includes('localhost'))) {
      problems.push('CORS_ORIGINS must be https addresses with no path, such as https://app.example.com.');
    }
    if (new Set(env.jwtSecret).size < 10 || env.jwtSecret.includes('unit-tests-only')) {
      problems.push('JWT_SECRET is too easy to guess. Create one with: openssl rand -hex 32');
    }
    if (!source.TRUST_PROXY_HOPS) {
      problems.push('TRUST_PROXY_HOPS is missing. Without it, everyone may seem to share one address. See DEPLOY.md.');
    }
    if (env.apiRateLimit > 10_000) problems.push('API_RATE_LIMIT_PER_MINUTE is too high to protect anything.');
    if (env.loginRateLimit > 500) problems.push('LOGIN_FAILURE_LIMIT is too high to protect anything.');
    if (env.signupLimit > 100) problems.push('SIGNUP_LIMIT_PER_HOUR is too high to protect anything.');
    if (env.logLevel === 'silent') problems.push('LOG_LEVEL must not be silent.');
    if (env.demoMode && !flag(source.ALLOW_DEMO_IN_PRODUCTION)) {
      problems.push('DEMO_MODE is on in production. Turn it off, or set ALLOW_DEMO_IN_PRODUCTION=true on a demo server.');
    }
  }

  if (problems.length > 0) {
    throw new Error(`The settings are not safe to start with:\n- ${problems.join('\n- ')}`);
  }
  return Object.freeze(env);
}
