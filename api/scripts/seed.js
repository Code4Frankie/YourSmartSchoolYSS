/** Creates the first super admin. Run once, after the database is set up. */
import 'dotenv/config';
import { connectDB, mongoose } from '../src/config/database.js';
import { runMigrations } from '../src/migrations/index.js';
import { seedPlatformAdmin } from '../src/services/seedService.js';

try {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing.');
  await connectDB(process.env.MONGODB_URI);
  await runMigrations();
  const { created } = await seedPlatformAdmin({
    adminEmail: process.env.PLATFORM_ADMIN_EMAIL,
    adminPassword: process.env.PLATFORM_ADMIN_PASSWORD,
  });
  console.log(created ? 'Super admin created.' : 'An account with that email already exists. Nothing changed. If nobody can sign in as super admin, use another email.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
