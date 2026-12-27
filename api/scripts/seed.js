/** Creates the first platform admin. Run once, after the database is set up. */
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
  console.log(created ? 'Platform admin created.' : 'That platform admin already exists. Nothing changed.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
