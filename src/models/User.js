const { mongoose } = require('../config/database');

/**
 * User — note the unique index is on (schoolId, email) TOGETHER, not on
 * email alone. This is what lets two different schools each have their
 * own admin@theirschool.com without colliding. Platform-level accounts
 * (the super-admin) have schoolId = null.
 *
 * MongoDB's unique index treats null as a single shared value by default
 * (a "sparse"-unaware index would block a second null schoolId user
 * entirely) — the partialFilterExpression below scopes the unique
 * constraint to only documents where schoolId actually exists, so
 * multiple platform-level (schoolId: null) accounts would still collide
 * correctly on email alone, which is the right behavior for that case.
 */
const userSchema = new mongoose.Schema({
  schoolId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    default: null, // null = platform-level account
  },
  name: {
    type: String,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  role: {
    // Kept as a simple enum for this MVP slice. The full roles/permissions
    // collection from the architecture plan replaces this once the core
    // slice is extended — not needed to prove tenant isolation.
    type: String,
    enum: ['platform_admin', 'school_admin', 'teacher', 'parent'],
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'suspended'],
    default: 'active',
  },
}, { timestamps: true });

// The real tenant-isolation constraint for user accounts: unique per school.
userSchema.index(
  { schoolId: 1, email: 1 },
  { unique: true, partialFilterExpression: { schoolId: { $type: 'objectId' } } }
);

// Platform-level accounts (schoolId: null) still need email uniqueness
// among themselves.
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { schoolId: null } }
);

module.exports = mongoose.model('User', userSchema);
