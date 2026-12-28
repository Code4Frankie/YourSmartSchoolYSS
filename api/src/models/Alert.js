import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

export const ALERT_KINDS = ['failed_sign_ins', 'accounts_locked', 'admin_locked', 'admin_password_reset', 'session_reused', 'bulk_export', 'many_signups', 'team_changed', 'two_step_off'];

/**
 * Alert: something an admin should look at. Like audit entries, it holds
 * references and counts only. `key` and `period` keep one burst to one alert.
 */
const alertSchema = new mongoose.Schema({
  kind: { type: String, enum: ALERT_KINDS, required: true },
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
  key: { type: String, required: true },
  period: { type: Number, required: true },
  count: { type: Number, default: 1 },
  sourceRef: { type: String, default: null },
  emailedAt: { type: Date, default: undefined },
  status: { type: String, enum: ['open', 'seen'], default: 'open' },
  seenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: { createdAt: 'at', updatedAt: false } });

alertSchema.index({ kind: 1, key: 1, period: 1 }, { unique: true });
alertSchema.index({ schoolId: 1, at: -1 });
alertSchema.plugin(testDataFlag);
alertSchema.set('toJSON', {
  transform: (doc, ret) => ({
    id: String(ret._id), kind: ret.kind, count: ret.count, sourceRef: ret.sourceRef, status: ret.status,
    schoolId: ret.schoolId ? String(ret.schoolId) : null, at: ret.at,
  }),
});

export const Alert = mongoose.model('Alert', alertSchema);
