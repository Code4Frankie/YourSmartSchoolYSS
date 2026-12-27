const { mongoose } = require('../config/database');

/**
 * Attendance — one document per student per school day.
 * `date` is stored as a 'YYYY-MM-DD' string rather than a Date so there
 * is no timezone drift: "2026-10-12" means the same school day for
 * everyone, regardless of server or client timezone.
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

// One record per student per day, per school. Re-recording updates it.
attendanceSchema.index({ schoolId: 1, studentId: 1, date: 1 }, { unique: true });
// The common read: "show me this class on this day".
attendanceSchema.index({ schoolId: 1, classId: 1, date: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
