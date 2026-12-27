import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

/**
 * SchoolRequest: a school that asked to join, until the platform admin
 * decides. It holds the contact person's details, so it removes itself:
 * see expiresAt.
 */
const schoolRequestSchema = new mongoose.Schema({
  schoolName: { type: String, required: true, trim: true },
  contactName: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  // The password they chose. It moves to their account when they are let in.
  passwordHash: { type: String, select: false },
  // Stands for the code they use to see the answer. The code is never kept.
  referenceHash: { type: String, required: true, select: false },
  // Stands for the internet address it came from, so that one place cannot fill the list.
  sourceRef: { type: String, default: null, select: false },
  status: { type: String, enum: ['pending', 'approved', 'declined'], default: 'pending' },
  slug: { type: String, default: null },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

schoolRequestSchema.index({ referenceHash: 1 }, { unique: true });
schoolRequestSchema.index({ status: 1, createdAt: 1 });
schoolRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schoolRequestSchema.plugin(cleanJson);
schoolRequestSchema.plugin(testDataFlag);

export const SchoolRequest = mongoose.model('SchoolRequest', schoolRequestSchema);
