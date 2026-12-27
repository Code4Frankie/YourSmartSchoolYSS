/**
 * Shows the whole app on this computer with invented data: `npm run demo`.
 * Nothing to set up. The database is temporary and is gone when you stop it.
 */
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/database.js';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { runMigrations } from '../src/migrations/index.js';
import { seedDemo } from '../src/services/demoService.js';
import { seedPlatformAdmin } from '../src/services/seedService.js';
import { serve } from '../../web/dev-server.mjs';

const WEB_PORT = Number(process.env.WEB_PORT || 3000);
const API_PORT = Number(process.env.API_PORT || 4000);
const PLATFORM = 'platform@demo.test';
const web = `http://localhost:${WEB_PORT}`;

console.log('Starting the demo. The first time, this downloads MongoDB (about 400 MB).');
const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const stop = async (code = 0) => { await replset.stop(); process.exit(code); };
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

try {
  const env = loadEnv({
    NODE_ENV: 'development', DEMO_MODE: 'true', LOG_LEVEL: 'error', MONGODB_URI: replset.getUri('yss-demo'),
    JWT_SECRET: randomBytes(32).toString('hex'), CORS_ORIGINS: web,
    SUPPORT_WHATSAPP: process.env.SUPPORT_WHATSAPP,
  });
  await connectDB(env.mongoUri);
  await runMigrations();
  console.log('Adding invented students, results and fees…');
  // Easy to type, and useless anywhere else: it dies with this database.
  const password = `demo-${randomBytes(6).toString('hex')}`;
  await seedDemo(env, { password });
  await seedPlatformAdmin({ adminEmail: PLATFORM, adminPassword: password });
  const listen = (port) => new Promise((done, failed) => {
    // Only this computer can reach it.
    createApp({ env, logger: createLogger(env.logLevel) }).listen(port, '127.0.0.1', (err) => (err ? failed(err) : done()));
  });
  await listen(API_PORT);
  await serve({ port: WEB_PORT, apiUrl: `http://localhost:${API_PORT}`, host: 'localhost', out: join(tmpdir(), 'yss-demo-web') });
  console.log(`
Ready. Open ${web}

  School short name   demo-school
  Password            ${password}
  School admin        admin@demo.test
  Teacher             teacher@demo.test
  Parent              parent@demo.test
  You (tick "I manage the YourSmartSchool platform")   ${PLATFORM}

Leave this window open. Press Ctrl+C to stop. Everything typed is then gone.`);
} catch (err) {
  console.error(err.code === 'EADDRINUSE'
    ? `Something else is already using port ${err.port}. Close it (perhaps another window running the app), then try again.`
    : err.message);
  await stop(1);
}
