/** Creates a demo school with invented data. Works only with DEMO_MODE=true. */
import 'dotenv/config';
import { connectDB, mongoose } from '../src/config/database.js';
import { loadEnv } from '../src/config/env.js';
import { runMigrations } from '../src/migrations/index.js';
import { seedDemo } from '../src/services/demoService.js';

try {
  const env = loadEnv();
  await connectDB(env.mongoUri);
  await runMigrations();
  const result = await seedDemo(env);
  if (result.created) {
    console.log(`Demo school created. School: ${result.slug}. Accounts: ${result.accounts.join(', ')}.`);
    console.log(`Password for all of them, shown only this once: ${result.password}`);
  } else {
    console.log(result.renamed ? 'The demo school already exists. It now has its new names.' : 'The demo school already exists. Nothing changed.');
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
