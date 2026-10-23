/**
 * MongoDB connection, via Mongoose.
 *
 * Local dev / production both use a real MongoDB connection string —
 * unlike the earlier SQLite-for-dev approach, MongoDB doesn't have a
 * zero-setup embedded file mode, so MONGODB_URI must point at something
 * real: a local mongod, or a free MongoDB Atlas cluster (recommended —
 * see README). Automated tests use mongodb-memory-server instead (see
 * tests/setup.js), which spins up a real, temporary mongod per test run.
 */
const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  }
  await mongoose.connect(uri);
  return mongoose.connection;
}

module.exports = { mongoose, connectDB };
