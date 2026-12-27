import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

/**
 * AuditEntry: who did what, when and from where. It holds references, field
 * names and counts only, never the values themselves. Entries can be added
 * but not changed or removed through the app.
 */
const auditEntrySchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorRole: { type: String, default: null },
  action: { type: String, required: true },
  entity: { type: String, default: null },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  changedFields: { type: [String], default: undefined },
  count: { type: Number, default: undefined },
  // A keyed code standing for the caller's address. The same address gives
  // the same code, but the address cannot be read back from it.
  sourceRef: { type: String, default: null },
  requestId: { type: String, default: null },
}, { timestamps: { createdAt: 'at', updatedAt: false } });

auditEntrySchema.index({ schoolId: 1, at: -1 });
auditEntrySchema.index({ action: 1, at: -1 });
auditEntrySchema.index({ requestId: 1 });

const refuse = () => { throw new Error('Audit entries cannot be changed or removed.'); };
auditEntrySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne',
    'deleteOne', 'deleteMany', 'findOneAndDelete', 'bulkWrite'],
  refuse,
);
auditEntrySchema.pre('save', function onlyNew() { if (!this.isNew) refuse(); });
auditEntrySchema.plugin(testDataFlag);

export const AuditEntry = mongoose.model('AuditEntry', auditEntrySchema);
