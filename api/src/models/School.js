import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

/**
 * School: the tenant record. Every other school-owned collection points
 * back here through its schoolId field.
 */
const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  // Identifies the school in requests, and later in its web address,
  // e.g. "casmiah" -> casmiah.yoursmartschool.com.
  slug: { type: String, required: true, lowercase: true, trim: true },
  status: { type: String, enum: ['trial', 'active', 'suspended', 'archived'], default: 'trial' },
  // Sessions from before this moment stay ended, even after a school reopens.
  sessionsValidFrom: { type: Date, default: null },
  // Goes up each time a student is placed in a class or a year starts. It makes
  // the two wait for each other, so no student is missed.
  placements: { type: Number, default: undefined },
  plan: { type: String, default: 'free' },
}, { timestamps: true });

schoolSchema.index({ slug: 1 }, { unique: true });
schoolSchema.plugin(cleanJson);
schoolSchema.plugin(testDataFlag);

export const OPEN_SCHOOL_STATUSES = ['trial', 'active'];
export const School = mongoose.model('School', schoolSchema);
