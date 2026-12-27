import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

/**
 * Attendance: one record per student per school day. The date is kept as
 * YYYY-MM-DD text, so a time zone can never move it to another day.
 */
const attendanceSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  status: { type: String, enum: ['present', 'absent', 'late', 'excused'], required: true },
  note: { type: String, trim: true, maxlength: 255 },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

attendanceSchema.index({ schoolId: 1, studentId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ schoolId: 1, classId: 1, date: 1 });
attendanceSchema.plugin(cleanJson);
attendanceSchema.plugin(testDataFlag);

export const Attendance = mongoose.model('Attendance', attendanceSchema);
