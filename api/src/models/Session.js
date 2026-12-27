import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

/**
 * Session: one signed-in device. Only a hash of the renewal token is kept,
 * so nobody can sign in with what is stored here. Ending a session takes
 * effect at the next request.
 */
const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Part of every renewal token this session gives out, and never changes.
  // It tells an old genuine token apart from a made-up one.
  familyHash: { type: String, required: true },
  renewalHash: { type: String, required: true },
  // The one before, accepted briefly in case an answer was lost on the way.
  previousHash: { type: String, default: null },
  renewedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  endedAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.plugin(testDataFlag);

export const Session = mongoose.model('Session', sessionSchema);
