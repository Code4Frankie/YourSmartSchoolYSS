import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

/** SchoolLogo: one small picture for each school, kept apart so that loading a school stays quick. */
const schoolLogoSchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
  png: { type: Buffer, required: true },
}, { timestamps: true });

schoolLogoSchema.index({ schoolId: 1 }, { unique: true });
schoolLogoSchema.plugin(testDataFlag);

export const SchoolLogo = mongoose.model('SchoolLogo', schoolLogoSchema);
