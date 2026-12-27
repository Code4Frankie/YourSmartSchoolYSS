import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

export const ROLES = ['platform_admin', 'school_admin', 'teacher', 'parent'];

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
