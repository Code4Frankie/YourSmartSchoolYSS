import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

const ObjectId = mongoose.Schema.Types.ObjectId;

/** Subject: "Mathematics", once for each school. */
const subjectSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  name: { type: String, required: true, trim: true },
}, { timestamps: true });
subjectSchema.index({ schoolId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
subjectSchema.plugin(cleanJson);
subjectSchema.plugin(testDataFlag);

/** Teaching: a class takes a subject, and one teacher enters its scores. */
const teachingSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  subjectId: { type: ObjectId, ref: 'Subject', required: true },
  teacherId: { type: ObjectId, ref: 'User', default: null },
}, { timestamps: true });
teachingSchema.index({ schoolId: 1, classId: 1, subjectId: 1 }, { unique: true });
teachingSchema.index({ schoolId: 1, teacherId: 1 });
teachingSchema.plugin(testDataFlag);

export const Subject = mongoose.model('Subject', subjectSchema);
export const Teaching = mongoose.model('Teaching', teachingSchema);
