import { mongoose } from '../config/database.js';
import { testDataFlag } from './plugins.js';

const { ObjectId } = mongoose.Schema.Types;

/** All money is kept in whole kobo, so nothing is ever lost to rounding. */
const kobo = { type: Number, required: true, validate: Number.isSafeInteger };
const line = new mongoose.Schema({ name: { type: String, required: true, trim: true }, amount: kobo }, { _id: false });

/** FeePlan: what one class pays for one term. New invoices are copied from it. */
const feePlanSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  yearId: { type: ObjectId, ref: 'AcademicYear', required: true },
  term: { type: Number, enum: [1, 2, 3], required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  items: [line],
  // What the fees were before each change.
  changes: [new mongoose.Schema({ items: [line], by: { type: ObjectId, ref: 'User' }, at: Date }, { _id: false })],
}, { timestamps: true });
feePlanSchema.index({ schoolId: 1, yearId: 1, term: 1, classId: 1 }, { unique: true });
feePlanSchema.plugin(testDataFlag);

export const INVOICE_CANCEL_REASONS = ['mistake', 'left_school', 'free_place'];

/**
 * Invoice: what one student owes for one term, with its own copy of the fees.
 * `paid` always equals the payments that were not cancelled. What it said
 * before stays in `changes`. An invoice is cancelled, never deleted.
 */
const invoiceSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  number: { type: Number, required: true },
  yearId: { type: ObjectId, ref: 'AcademicYear', required: true },
  term: { type: Number, enum: [1, 2, 3], required: true },
  studentId: { type: ObjectId, ref: 'Student', required: true },
  classId: { type: ObjectId, ref: 'Class', required: true },
  // A discount is a line below zero.
  lines: [line],
  total: kobo,
  paid: { ...kobo, default: 0 },
  changes: [new mongoose.Schema({ total: kobo, lines: [line], by: { type: ObjectId, ref: 'User' }, at: Date }, { _id: false })],
  revision: { type: Number, default: 1 },
  cancelled: { type: Boolean, default: false },
  cancellation: {
    type: new mongoose.Schema({
      reason: { type: String, enum: INVOICE_CANCEL_REASONS, required: true },
      by: { type: ObjectId, ref: 'User', required: true },
      at: { type: Date, required: true },
    }, { _id: false }),
    default: null,
  },
}, { timestamps: true });
invoiceSchema.index({ schoolId: 1, number: 1 }, { unique: true });
invoiceSchema.index(
  { schoolId: 1, yearId: 1, term: 1, studentId: 1 }, { unique: true, partialFilterExpression: { cancelled: false } },
);
invoiceSchema.index({ schoolId: 1, studentId: 1 });
invoiceSchema.index({ schoolId: 1, yearId: 1, term: 1, classId: 1 });
invoiceSchema.plugin(testDataFlag);

export const PAYMENT_METHODS = ['cash', 'transfer', 'pos', 'cheque'];
export const CANCEL_REASONS = ['wrong_amount', 'wrong_student', 'twice', 'not_received', 'refunded'];

/** Payment: money the school says it received. Mistakes are cancelled, never changed or deleted. */
const paymentSchema = new mongoose.Schema({
  schoolId: { type: ObjectId, ref: 'School', required: true },
  invoiceId: { type: ObjectId, ref: 'Invoice', required: true },
  receiptNo: { type: Number, required: true },
  amount: kobo,
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  paidOn: { type: String, required: true },
  // Made up by the app for each form, so sending it twice records it once.
  key: { type: String, required: true },
  recordedBy: { type: ObjectId, ref: 'User', required: true },
  cancelled: {
    type: new mongoose.Schema({
      reason: { type: String, enum: CANCEL_REASONS, required: true },
      by: { type: ObjectId, ref: 'User', required: true },
      at: { type: Date, required: true },
    }, { _id: false }),
    default: null,
  },
}, { timestamps: true });
paymentSchema.index({ schoolId: 1, receiptNo: 1 }, { unique: true });
paymentSchema.index({ schoolId: 1, key: 1 }, { unique: true });
paymentSchema.index({ schoolId: 1, invoiceId: 1 });
paymentSchema.plugin(testDataFlag);

export const FeePlan = mongoose.model('FeePlan', feePlanSchema);
export const Invoice = mongoose.model('Invoice', invoiceSchema);
export const Payment = mongoose.model('Payment', paymentSchema);
