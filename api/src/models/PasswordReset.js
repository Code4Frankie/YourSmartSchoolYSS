import { mongoose } from '../config/database.js';

/**
 * PasswordReset: a link sent by email to choose a new password. Only a hash
 * of the code in the link is kept. `mark` stands for the password it was
 * asked for, so any other change of the password makes the link useless.
 */
const passwordResetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tokenHash: { type: String, required: true },
  mark: { type: String, required: true },
  usedAt: { type: Date, default: null }, // kept until it runs out, so used links count towards the hourly limit
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

passwordResetSchema.index({ tokenHash: 1 }, { unique: true });
passwordResetSchema.index({ userId: 1, createdAt: 1 });
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordReset = mongoose.model('PasswordReset', passwordResetSchema);
