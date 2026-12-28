/** Runs the real API on a temporary database, and the web app, for the tests. */
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../api/src/app.js';
import { connectDB } from '../api/src/config/database.js';
import { loadEnv } from '../api/src/config/env.js';
import { createLogger } from '../api/src/config/logger.js';
import { runMigrations } from '../api/src/migrations/index.js';
import { User } from '../api/src/models/index.js';
import { seedDemo } from '../api/src/services/demoService.js';
import { outbox } from '../api/src/services/emailService.js';
import { hashPassword } from '../api/src/utils/passwords.js';
import { serve } from '../web/dev-server.mjs';
import { API_PORT, MAIL_PORT, PASSWORD, PLATFORM_EMAIL, WEB_PORT } from './tests/helpers.js';

const { MongoMemoryReplSet } = createRequire(new URL('../api/package.json', import.meta.url))('mongodb-memory-server');
const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const env = loadEnv({
  NODE_ENV: 'test',
  MONGODB_URI: replset.getUri('yss-browser'),
  JWT_SECRET: randomBytes(32).toString('hex'),
  CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
  API_RATE_LIMIT_PER_MINUTE: '5000',
  SIGNUP_LIMIT_PER_HOUR: '100',
  SUPPORT_WHATSAPP: '2348000000001,2348000000002',
  DEMO_MODE: 'true',
  EMAIL_PROVIDER: 'test',
  EMAIL_FROM: 'hello@yss.test',
});
await connectDB(env.mongoUri);
await runMigrations();
await seedDemo(env, { password: PASSWORD });
await User.create({ schoolId: null, email: PLATFORM_EMAIL, role: 'platform_admin', passwordHash: await hashPassword(PASSWORD) });
createApp({ env, logger: createLogger('error') }).listen(API_PORT);
// The emails the API would have sent, for the tests to read.
createServer((req, res) => res.end(JSON.stringify(outbox))).listen(MAIL_PORT, 'localhost');
await serve({
  port: WEB_PORT, apiUrl: `http://localhost:${API_PORT}`, out: join(tmpdir(), `yss-browser-tests-${WEB_PORT}`), host: 'localhost',
});

const stop = async () => { await replset.stop(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
