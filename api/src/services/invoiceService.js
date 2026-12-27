import { Invoice, Payment, Student, User } from '../models/index.js';
import { schoolToday } from '../utils/dates.js';
import { AppError, badRequest, isDuplicateKey, notFound } from '../utils/errors.js';
import { containing } from '../utils/text.js';
import { withAudit } from './auditService.js';
import { addUp, describeInvoices, plain, takeNumbers } from './feeService.js';
import { findChild } from './parentService.js';

const missing = () => notFound('We could not find that invoice.');

/** Invoices for the school admin, by class, term, name, and whether money is owed. */
export async function listInvoices(schoolId, { yearId, term, classId, state, search, page, limit }) {
  const query = { schoolId, cancelled: state === 'cancelled' };
  if (yearId) query.yearId = yearId;
  if (term) query.term = term;
  if (classId) query.classId = classId;
  if (state === 'owing') query.$expr = { $lt: ['$paid', '$total'] };
  if (state === 'paid') query.$expr = { $gte: ['$paid', '$total'] };
  if (search) {
    const text = containing(search);
    query.studentId = { $in: await Student.distinct('_id', { schoolId, $or: [{ firstName: text }, { lastName: text }, { admissionNo: text }] }) };
  }
  const [invoices, total] = await Promise.all([
    Invoice.find(query).sort({ number: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Invoice.countDocuments(query),
  ]);
  return { invoices: await describeInvoices(schoolId, invoices), total, page, limit };
}

/**
 * One student's invoices, newest first. A parent sees their own child's, with
 * the cancelled ones, because they are the best check that nothing is hidden.
 */
export async function listStudentInvoices(schoolId, user, studentId) {
  if (user.role === 'parent') await findChild(schoolId, user, studentId);
  else if (!(await Student.exists({ _id: studentId, schoolId }))) throw notFound('We could not find that student.');
  const invoices = await Invoice.find({ schoolId, studentId }).sort({ number: -1 }).lean();
  return describeInvoices(schoolId, invoices);
}

/** One invoice with its payments. Who recorded what is for the school only. */
export async function getInvoice(school, user, invoiceId) {
  const schoolId = school._id;
  const parent = user.role === 'parent';
  const invoice = await Invoice.findOne({ _id: invoiceId, schoolId }).lean();
  if (!invoice) throw missing();
  if (parent) await findChild(schoolId, user, invoice.studentId).catch(() => { throw missing(); });

  const payments = await Payment.find({ schoolId, invoiceId: invoice._id }).sort({ receiptNo: 1 }).lean();
  const people = parent ? [] : await User.find({
    schoolId, _id: { $in: [
      ...payments.flatMap((p) => [p.recordedBy, p.cancelled?.by]), ...invoice.changes.map((c) => c.by), invoice.cancellation?.by,
    ].filter(Boolean) },
  }).select('name').lean();
  const nameOf = new Map(people.map((p) => [String(p._id), p.name ?? null]));
  const by = (id) => (parent ? {} : { by: nameOf.get(String(id)) ?? null });
  const stopped = (c) => c && { reason: c.reason, at: c.at, ...by(c.by) };
  const [described] = await describeInvoices(schoolId, [invoice]);
  return {
    school: { name: school.name },
    ...described,
    revision: invoice.revision,
    cancellation: stopped(invoice.cancellation) ?? null,
    lines: plain(invoice.lines),
    payments: payments.map((p) => ({
      id: String(p._id),
      receiptNo: p.receiptNo,
      amount: p.amount,
      method: p.method,
      paidOn: p.paidOn,
      recordedAt: p.createdAt,
      ...by(p.recordedBy),
      cancelled: stopped(p.cancelled),
    })),
    changes: invoice.changes.map((c) => ({ total: c.total, lines: plain(c.lines), at: c.at, ...by(c.by) })),
  };
}

async function findOpen(schoolId, invoiceId, session) {
  const invoice = await Invoice.findOne({ _id: invoiceId, schoolId }).session(session);
  if (!invoice) throw missing();
  if (invoice.cancelled) throw badRequest('That invoice was cancelled.', 'INVOICE_CANCELLED');
  return invoice;
}

/** Changes one student's invoice, for example to add a discount or a bus fee. */
export async function changeLines(context, schoolId, user, invoiceId, { lines, revision }) {
  return withAudit(context, async (session, audit) => {
    const invoice = await findOpen(schoolId, invoiceId, session);
    if (invoice.revision !== revision) {
      throw new AppError(409, 'INVOICE_CHANGED', 'This invoice has changed since you opened it. Open it again to see it.');
    }
    const total = addUp(lines);
    if (total < 0) throw badRequest('The discounts are more than the fees.');
    if (total < invoice.paid) throw badRequest('The new total is less than what has already been paid.');
    invoice.changes.push({ total: invoice.total, lines: plain(invoice.lines), by: user.userId, at: new Date() });
    invoice.set({ lines, total, revision: revision + 1 });
    await invoice.save({ session });
    await audit({ action: 'invoice.updated', entity: 'Invoice', entityId: invoice._id, changedFields: ['lines'] });
  });
}

/** Only an invoice nothing was paid on. The student can then get a new one. */
export async function cancelInvoice(context, schoolId, user, invoiceId, { reason }) {
  return withAudit(context, async (session, audit) => {
    const invoice = await findOpen(schoolId, invoiceId, session);
    if (invoice.paid > 0) throw badRequest('Money has been paid on this invoice. Cancel the payments first.');
    invoice.set({
      cancelled: true, cancellation: { reason, by: user.userId, at: new Date() }, revision: invoice.revision + 1,
    });
    await invoice.save({ session });
    await audit({ action: 'invoice.cancelled', entity: 'Invoice', entityId: invoice._id });
  });
}

const alreadyPaid = () => new AppError(
  409, 'PAYMENT_EXISTS', 'The first payment was saved. Check the list before you record another one.',
);

/** Records money received. The same `key` twice is the same payment. */
export async function recordPayment(context, schoolId, user, invoiceId, { amount, method, paidOn, key }) {
  const [year, ...rest] = schoolToday().split('-');
  if (paidOn < [year - 1, ...rest].join('-')) throw badRequest('That day is more than a year ago. Please check it.');
  try {
    return await withAudit(context, async (session, audit) => {
      const invoice = await findOpen(schoolId, invoiceId, session);
      const before = await Payment.findOne({ schoolId, key }).session(session).lean();
      if (before) {
        const same = String(before.invoiceId) === invoice.id && before.amount === amount
          && before.method === method && before.paidOn === paidOn && !before.cancelled;
        if (!same) throw alreadyPaid();
        return { id: String(before._id), receiptNo: before.receiptNo };
      }
      if (amount > invoice.total - invoice.paid) {
        throw badRequest('That is more than what is left to pay on this invoice.', 'TOO_MUCH');
      }
      invoice.set({ paid: invoice.paid + amount, revision: invoice.revision + 1 });
      await invoice.save({ session });
      const receiptNo = await takeNumbers(schoolId, 'receipt', 1, session);
      const [payment] = await Payment.create([{
        schoolId, invoiceId: invoice._id, receiptNo, amount, method, paidOn, key, recordedBy: user.userId, isTest: context.isTest,
      }], { session });
      await audit({ action: 'payment.recorded', entity: 'Invoice', entityId: invoice._id });
      return { id: payment.id, receiptNo };
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw alreadyPaid();
    throw err;
  }
}

/** Takes a payment back off its invoice. The payment stays, marked cancelled. */
export async function cancelPayment(context, schoolId, user, paymentId, { reason }) {
  return withAudit(context, async (session, audit) => {
    const payment = await Payment.findOne({ _id: paymentId, schoolId }).session(session);
    if (!payment) throw notFound('We could not find that payment.');
    if (payment.cancelled) throw badRequest('That payment is already cancelled.', 'PAYMENT_CANCELLED');
    payment.cancelled = { reason, by: user.userId, at: new Date() };
    await payment.save({ session });
    const invoice = await Invoice.findOne({ _id: payment.invoiceId, schoolId }).session(session);
    invoice.set({ paid: invoice.paid - payment.amount, revision: invoice.revision + 1 });
    await invoice.save({ session });
    await audit({ action: 'payment.cancelled', entity: 'Invoice', entityId: invoice._id });
  });
}
