import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

const ObjectId = mongoose.Schema.Types.ObjectId;

/**
 * ScoreSheet: one class, one subject, one term. It keeps its own copy of the
 * score parts and grades, so changing the school's settings later never
 * changes an old result. A locked sheet cannot be changed.
 */
const scoreSheetSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  yearId: { type: ObjectId, ref: 'AcademicYear', required: true },
  term: { type: Number, enum: [1, 2, 3], required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  subjectId: { type: ObjectId, ref: 'Subject', required: true },
  parts: [new mongoose.Schema({ name: String, max: Number }, { _id: false })],
  grades: [new mongoose.Schema({ from: Number, grade: String, remark: String }, { _id: false })],
  // values line up with parts. null means not entered, which is not zero.
  scores: [new mongoose.Schema({ studentId: { type: ObjectId, ref: 'Student' }, values: [Number] }, { _id: false })],
  locked: { type: Boolean, default: false },
  revision: { type: Number, default: 1 },
}, { timestamps: true });
scoreSheetSchema.index({ schoolId: 1, yearId: 1, term: 1, classId: 1, subjectId: 1 }, { unique: true });
scoreSheetSchema.plugin(testDataFlag);

/**
 * FinalReports: the report cards of one class and term, as they were when
 * every subject was locked. Moves, leavers, new years and new settings never
 * change them. Unlocking sets `open`: the cards are drafts again, but the list
 * of students is kept, so a child who has moved since is not left out when the
 * class is locked once more. Names are not kept here.
 */
const finalReportsSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  yearId: { type: ObjectId, ref: 'AcademicYear', required: true },
  term: { type: Number, enum: [1, 2, 3], required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  open: { type: Boolean, default: false },
  studentIds: [{ type: ObjectId, ref: 'Student' }],
  parts: { type: [mongoose.Schema.Types.Mixed], required: true },
  grades: { type: [mongoose.Schema.Types.Mixed], required: true },
  cards: { type: [mongoose.Schema.Types.Mixed], required: true },
}, { timestamps: true });
finalReportsSchema.index({ schoolId: 1, yearId: 1, term: 1, classId: 1 }, { unique: true });
finalReportsSchema.index({ schoolId: 1, studentIds: 1 });
finalReportsSchema.plugin(testDataFlag);

/** TermRemark: what the class teacher and the head write on a report card. */
const termRemarkSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  yearId: { type: ObjectId, ref: 'AcademicYear', required: true },
  term: { type: Number, enum: [1, 2, 3], required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  teacher: { type: String, trim: true, maxlength: 300 },
  head: { type: String, trim: true, maxlength: 300 },
}, { timestamps: true });
termRemarkSchema.index({ schoolId: 1, yearId: 1, term: 1, studentId: 1 }, { unique: true });
termRemarkSchema.plugin(testDataFlag);

export const ScoreSheet = mongoose.model('ScoreSheet', scoreSheetSchema);
export const FinalReports = mongoose.model('FinalReports', finalReportsSchema);
export const TermRemark = mongoose.model('TermRemark', termRemarkSchema);
