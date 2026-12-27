const { mongoose } = require('../config/database');

/**
 * Class — a grouping of students (e.g. "Primary 4", "JSS 2"). Replaces
 * the free-text Student.className placeholder with a real record so
 * attendance, grades and timetables can all point at it.
 *
 * classTeacherId is the one teacher allowed to record attendance for
 * this class (besides school admins).
 */
const classSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  name: { type: String, required: true, trim: true },
  level: { type: String, enum: ['nursery', 'primary', 'jss', 'ss'], required: true },
  classTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

// Class names are unique per school, not globally ("Primary 4" exists everywhere).
classSchema.index({ schoolId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Class', classSchema);
