import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

export const STUDENT_STATUSES = ['active', 'graduated', 'transferred', 'suspended', 'archived'];

/**
 * Student: holds the minimum a school needs. See constraints.md for the
 * details that must never be added here.
 */
const studentSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  admissionNo: { type: String, required: true, trim: true },
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, required: true, trim: true },
  dateOfBirth: { type: Date },
  gender: { type: String, enum: ['male', 'female'] },
  // The service checks that the class belongs to the same school.
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
  guardianName: { type: String, trim: true },
  guardianPhone: { type: String, trim: true },
  status: { type: String, enum: STUDENT_STATUSES, default: 'active' },
  enrolledDate: { type: Date, default: Date.now },
}, { timestamps: true });

studentSchema.index({ schoolId: 1, admissionNo: 1 }, { unique: true });
studentSchema.index({ schoolId: 1, lastName: 1, firstName: 1 });
studentSchema.index({ schoolId: 1, classId: 1 });
studentSchema.plugin(cleanJson);
studentSchema.plugin(testDataFlag);

export const Student = mongoose.model('Student', studentSchema);
