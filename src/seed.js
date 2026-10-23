/**
 * Creates the platform super-admin account. Run once, after the database
 * is first set up. This is the only account ever created outside the
 * normal school-creation flow, since a platform admin has no school.
 *
 * Usage: node src/seed.js
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const { connectDB, User, mongoose } = require('./models');

async function seed() {
  await connectDB();

  const email = (process.env.PLATFORM_ADMIN_EMAIL || 'platform-admin@yoursmartschool.com').toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD || 'ChangeMe123!';

  const existing = await User.findOne({ email, schoolId: null });
  if (existing) {
    console.log('Platform admin already exists:', email);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({
    schoolId: null,
    email,
    passwordHash,
    role: 'platform_admin',
    status: 'active',
  });

  console.log('Platform admin created:', email);
  console.log('Set PLATFORM_ADMIN_EMAIL / PLATFORM_ADMIN_PASSWORD in .env to control these values.');
}

seed()
  .then(() => mongoose.connection.close())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
