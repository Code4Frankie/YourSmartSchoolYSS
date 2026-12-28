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
  // Goes up with each change that must wait its turn, such as placing a student
  // while a year starts, or a remark while results are locked.
  turns: { type: Number, default: undefined },
  // The last invoice and receipt numbers used.
  counters: { type: new mongoose.Schema({ invoice: Number, receipt: Number }, { _id: false }), default: undefined },
  // How scores are made up. Unset means the defaults in gradingService.
  grading: {
    type: new mongoose.Schema({
      parts: [new mongoose.Schema({ name: String, max: Number }, { _id: false })],
      grades: [new mongoose.Schema({ from: Number, grade: String, remark: String }, { _id: false })],
      showPosition: Boolean,
    }, { _id: false }),
    default: undefined,
  },
  // Whom the platform calls, for example before resetting an admin's password.
  contact: { type: new mongoose.Schema({ name: String, phone: String }, { _id: false }), default: undefined },
  // What stands at the top of papers. `version` changes with every change,
  // the logo's too, so devices know when to fetch it again.
  profile: {
    type: new mongoose.Schema({ address: String, phone: String, motto: String, version: String }, { _id: false }),
    default: undefined,
  },
  plan: { type: String, default: 'free' },
}, { timestamps: true });

schoolSchema.index({ slug: 1 }, { unique: true });
schoolSchema.plugin(cleanJson);
schoolSchema.plugin(testDataFlag);

export const OPEN_SCHOOL_STATUSES = ['trial', 'active'];
export const School = mongoose.model('School', schoolSchema);
