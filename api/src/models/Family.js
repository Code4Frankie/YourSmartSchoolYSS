import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

const { ObjectId } = mongoose.Schema.Types;

/** ParentLink: this parent account may see this student. */
const parentLinkSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  parentId: { type: ObjectId, ref: 'User', required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
}, { timestamps: true });
parentLinkSchema.index({ schoolId: 1, parentId: 1, studentId: 1 }, { unique: true });
parentLinkSchema.index({ schoolId: 1, studentId: 1 });
parentLinkSchema.plugin(testDataFlag);

export const CONSENT_DECISIONS = ['given', 'withdrawn'];

/**
 * Consent: one line for each decision about keeping a student's records.
 * Lines are only ever added, so the history stays whole. The newest counts.
 */
const consentSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  decision: { type: String, enum: CONSENT_DECISIONS, required: true },
  // online: the parent chose it here. paper: the school holds a signed form.
  how: { type: String, enum: ['online', 'paper'], required: true },
  // Which wording was agreed to.
  wording: { type: String, required: true },
  recordedBy: { type: ObjectId, ref: 'User', required: true },
  at: { type: Date, default: Date.now },
});
consentSchema.index({ schoolId: 1, studentId: 1, at: -1 });
consentSchema.plugin(testDataFlag);

export const AUDIENCES = ['everyone', 'parents', 'teachers'];

/** Announcement: a notice from the school. It is taken down, never deleted. */
const announcementSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  title: { type: String, required: true, trim: true },
  text: { type: String, required: true, trim: true },
  audience: { type: String, enum: AUDIENCES, required: true },
  // For the parents of one class only, in the year it was written.
  classId: { type: ObjectId, ref: 'Class', default: null },
  yearId: { type: ObjectId, ref: 'AcademicYear', default: null },
  postedBy: { type: ObjectId, ref: 'User', required: true },
  takenDownAt: { type: Date, default: null },
}, { timestamps: true });
announcementSchema.index({ schoolId: 1, createdAt: -1 });
announcementSchema.plugin(cleanJson);
announcementSchema.plugin(testDataFlag);

export const ParentLink = mongoose.model('ParentLink', parentLinkSchema);
export const Consent = mongoose.model('Consent', consentSchema);
export const Announcement = mongoose.model('Announcement', announcementSchema);
