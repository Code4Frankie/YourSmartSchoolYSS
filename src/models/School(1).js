const { mongoose } = require('../config/database');

/**
 * School — the tenant document. Every other tenant-owned collection
 * points back here via a schoolId field. A null schoolId on a User means
 * "platform-level account" (the super-admin), never a regular school user.
 */
const schoolSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  slug: {
    // Used for tenant resolution (subdomain or login-time selector) —
    // e.g. "casmiah" -> casmiah.yoursmartschool.com in production.
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  status: {
    type: String,
    enum: ['trial', 'active', 'suspended', 'archived'],
    default: 'trial',
  },
  plan: {
    type: String,
    default: 'free',
  },
}, { timestamps: true });

module.exports = mongoose.model('School', schoolSchema);
