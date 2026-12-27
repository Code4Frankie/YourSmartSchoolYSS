import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

// The people who run the platform: the super admin (everything), the schools
// admin (lets schools in and looks after them) and support (only looks).
export const PLATFORM_ROLES = ['platform_admin', 'platform_schools', 'platform_support'];
// Those of them who may let schools in and change them.
export const SCHOOLS_TEAM = ['platform_admin', 'platform_schools'];
export const ROLES = [...PLATFORM_ROLES, 'school_admin', 'teacher', 'parent'];

/**
 * User: emails are unique within a school, not across the platform, so two
 * schools can each have their own admin@theirschool.com. Platform accounts
 * have schoolId = null and are unique among themselves.
 */
const userSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
  name: { type: String, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, required: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  // Set when someone else chose the password: only changing it is allowed.
  mustChangePassword: { type: Boolean, default: false },
  lastSignInAt: { type: Date, default: null },
  failedLogins: { type: Number, default: 0, select: false },
  lockedUntil: { type: Date, default: null, select: false },
}, { timestamps: true });

userSchema.index(
  { schoolId: 1, email: 1 },
  { unique: true, partialFilterExpression: { schoolId: { $type: 'objectId' } } },
);
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { schoolId: null } },
);
userSchema.plugin(cleanJson);
userSchema.plugin(testDataFlag);

export const User = mongoose.model('User', userSchema);
