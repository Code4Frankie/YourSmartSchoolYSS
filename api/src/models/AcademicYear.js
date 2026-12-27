import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

const day = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };

/**
 * AcademicYear: a school year with its three terms, in order. At most one is
 * current, and that rule is kept by the database.
 */
const academicYearSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  name: { type: String, required: true, match: /^\d{4}\/\d{4}$/ },
  terms: [new mongoose.Schema({ startsOn: day, endsOn: day }, { _id: false })],
  status: { type: String, enum: ['planned', 'current', 'closed'], default: 'planned' },
}, { timestamps: true });

academicYearSchema.index({ schoolId: 1, name: 1 }, { unique: true });
academicYearSchema.index({ schoolId: 1 }, {
  name: 'one_current_year', unique: true, partialFilterExpression: { status: 'current' },
});
academicYearSchema.plugin(testDataFlag);

export const AcademicYear = mongoose.model('AcademicYear', academicYearSchema);
