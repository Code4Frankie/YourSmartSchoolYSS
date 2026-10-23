const { mongoose } = require('../config/database');

/**
 * Student — the first tenant-owned data record beyond users/schools
 * themselves. Everything else in the "Core school portal" phase (
 * attendance, grades, fees) will reference studentId, so getting this
 * one right — and getting its tenant scoping right — matters more than
 * most.
 *
 * Deliberately scoped down from the full spec: no photo/document
 * uploads and no guardian relationship records yet (that's its own
 * Parent/Guardian module). Class placement is a real reference now.
 */
const studentSchema = new mongoose.Schema({
  schoolId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    required: true,
  },
  admissionNo: {
    type: String,
    required: true,
    trim: true,
  },
  firstName: {
    type: String,
    required: true,
    trim: true,
  },
  lastName: {
    type: String,
    required: true,
    trim: true,
  },
  dateOfBirth: {
    type: Date,
  },
  gender: {
    type: String,
    enum: ['male', 'female'],
  },
  classId: {
    // Real reference to the Class collection. The service layer verifies
    // the class belongs to the SAME school before saving (a school admin
    // must not be able to attach a student to another school's class).
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    default: null,
  },
  guardianName: {
    type: String,
    trim: true,
  },
  guardianPhone: {
    type: String,
    trim: true,
  },
  status: {
    type: String,
    enum: ['active', 'graduated', 'transferred', 'suspended', 'archived'],
    default: 'active',
  },
  enrolledDate: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

// A school can't have two students with the same admission number — but
// two DIFFERENT schools can each have a "STU-001", same pattern as the
// (schoolId, email) constraint on User.
studentSchema.index({ schoolId: 1, admissionNo: 1 }, { unique: true });

// Every list/search query filters by schoolId first — this index makes
// that filter cheap even once a school has thousands of students.
studentSchema.index({ schoolId: 1, lastName: 1, firstName: 1 });

module.exports = mongoose.model('Student', studentSchema);
