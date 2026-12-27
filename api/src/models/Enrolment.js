import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

/**
 * Enrolment: which class a student was in during a school year. It stays
 * after they move up, so old results and registers can be understood.
 */
const enrolmentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  yearId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
}, { timestamps: true });

enrolmentSchema.index({ schoolId: 1, yearId: 1, studentId: 1 }, { unique: true });
enrolmentSchema.index({ schoolId: 1, studentId: 1 });
enrolmentSchema.plugin(testDataFlag);

export const Enrolment = mongoose.model('Enrolment', enrolmentSchema);
