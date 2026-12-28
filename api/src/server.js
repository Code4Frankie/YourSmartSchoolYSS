import 'dotenv/config';
import { createApp } from './app.js';
import { connectDB, mongoose } from './config/database.js';
import { loadEnv } from './config/env.js';
import { createLogger, describeError } from './config/logger.js';
import { backgroundDone } from './services/emailService.js';
import { runMigrations } from './migrations/index.js';

async function start() {
  const env = loadEnv();
  const logger = createLogger(env.logLevel);
  if (env.demoMode) logger.warn('DEMO MODE IS ON. Do not enter real information about anyone.');

  try {
    await connectDB(env.mongoUri);
    const applied = await runMigrations();
    logger.info({ applied }, 'database ready');
  } catch (err) {
    logger.fatal({ err: describeError(err) }, 'could not prepare the database');
    process.exit(1);
  }

  const server = createApp({ env, logger }).listen(env.port, () => logger.info({ port: env.port }, 'listening'));

  const stop = () => {
    server.close(async () => {
      await backgroundDone();
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

start().catch((err) => {
  // Only a settings problem reaches here. Its message names settings, not values.
  console.error(err.message);
  process.exit(1);
});
