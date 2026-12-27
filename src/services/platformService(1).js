const bcrypt = require('bcrypt');
const { School, User, mongoose } = require('../models');

/**
 * Creates a new school tenant plus its first school_admin account, in one
 * transaction — a school should never exist without someone able to log
 * into it, and a school_admin user should never exist without a school.
 *
 * Requires MongoDB to be running as a replica set (MongoDB Atlas, even on
 * the free M0 tier, always is; a local standalone mongod is NOT, by
 * default — see README for how to enable a one-node local replica set
 * if you're developing against a local MongoDB rather than Atlas).
 */
async function createSchool({ name, slug, adminEmail, adminPassword }) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const existing = await School.findOne({ slug: slug.toLowerCase() }).session(session);
      if (existing) {
        throw new Error('A school with that slug already exists.');
      }

      const [school] = await School.create(
        [{ name, slug: slug.toLowerCase(), status: 'trial', plan: 'free' }],
        { session }
      );

      const passwordHash = await bcrypt.hash(adminPassword, 10);
      const [admin] = await User.create(
        [{
          schoolId: school._id,
          email: adminEmail.toLowerCase(),
          passwordHash,
          role: 'school_admin',
          status: 'active',
        }],
        { session }
      );

      result = { school, admin };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { createSchool };
