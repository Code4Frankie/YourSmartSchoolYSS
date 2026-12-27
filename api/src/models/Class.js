import { mongoose } from '../config/database.js';
import { cleanJson, testDataFlag } from './plugins.js';

/**
 * Class: a group of students, e.g. "Primary 4" or "JSS 2". classTeacherId
 * is the one teacher who may take attendance for it, besides school admins.
 */
const classSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  name: { type: String, required: true, trim: true },
  level: { type: String, enum: ['nursery', 'primary', 'jss', 'ss'], required: true },
  classTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

// "Primary 4" exists everywhere, so names are unique per school only.
classSchema.index({ schoolId: 1, name: 1 }, { unique: true });
classSchema.plugin(cleanJson);
classSchema.plugin(testDataFlag);

export const Class = mongoose.model('Class', classSchema);
