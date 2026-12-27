import { AcademicYear, Class, FeePlan, Invoice, School, Student, User } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { requireYear } from './resultService.js';

export const addUp = (lines) => lines.reduce((sum, l) => sum + l.amount, 0);
export const plain = (lines) => lines.map(({ name, amount }) => ({ name, amount }));

/** Takes the next `count` numbers for this school. Answers the first one. */
export async function takeNumbers(schoolId, counter, count, session) {
  const school = await School.findOneAndUpdate(
    { _id: schoolId }, { $inc: { [`counters.${counter}`]: count } }, { returnDocument: 'after', session, timestamps: false },
  ).select('counters').lean();
  return school.counters[counter] - count + 1;
}

/** Each class with its fees for a term of the current year, and how much has come in. */
export async function listFees(schoolId, { term }) {
  const year = await requireYear(schoolId);
  const where = { schoolId, yearId: year._id, term };
  const [classes, plans, invoices, students] = await Promise.all([
    Class.find({ schoolId }).sort({ name: 1, section: 1 }),
    FeePlan.find(where).lean(),
    Invoice.find({ ...where, cancelled: false }).select('classId studentId total paid').lean(),
    Student.find({ schoolId, status: { $in: ['active', 'suspended'] }, classId: { $ne: null } }).select('classId').lean(),
  ]);
  const planOf = new Map(plans.map((p) => [String(p.classId), p]));
  const people = await User.find({ schoolId, _id: { $in: plans.flatMap((p) => p.changes.map((c) => c.by)) } }).select('name').lean();
  const nameOf = new Map(people.map((p) => [String(p._id), p.name ?? null]));
  const billed = new Set(invoices.map((i) => String(i.studentId)));
  const sum = (list, name) => list.reduce((total, i) => total + i[name], 0);
  return {
    year: year.name,
    term,
    total: sum(invoices, 'total'),
    paid: sum(invoices, 'paid'),
    classes: classes.map((cls) => {
      const own = invoices.filter((i) => String(i.classId) === cls.id);
      return {
        id: cls.id,
        name: cls.label,
        items: plain(planOf.get(cls.id)?.items ?? []),
        changes: (planOf.get(cls.id)?.changes ?? []).map((c) => ({
          items: plain(c.items), at: c.at, by: nameOf.get(String(c.by)) ?? null,
        })),
        invoices: own.length,
        withoutInvoice: students.filter((s) => String(s.classId) === cls.id && !billed.has(String(s._id))).length,
        total: sum(own, 'total'),
        paid: sum(own, 'paid'),
      };
    }),
  };
}

async function requireClass(schoolId, classId, session) {
  const cls = await Class.findOne({ _id: classId, schoolId }).session(session);
  if (!cls) throw notFound('We could not find that class.');
  return cls;
}

/** Sets what a class pays. Invoices already made keep the fees they have. */
export async function setFees(context, schoolId, user, { classId, term, items }) {
  return withAudit(context, async (session, audit) => {
    const cls = await requireClass(schoolId, classId, session);
    const year = await requireYear(schoolId, session);
    const where = { schoolId, yearId: year._id, term, classId: cls._id };
    const plan = await FeePlan.findOne(where).session(session) ?? new FeePlan({ ...where, isTest: context.isTest });
    if (plan.items.length > 0) plan.changes.push({ items: plain(plan.items), by: user.userId, at: new Date() });
    plan.items = items;
    await plan.save({ session });
    await audit({ action: 'fees.updated', entity: 'Class', entityId: cls._id, count: items.length });
  });
}

/**
 * Makes an invoice for each student in the class who has none this term.
 * Doing it again only adds students who joined since.
 */
export async function makeInvoices(context, schoolId, { classId, term }) {
  return withAudit(context, async (session, audit) => {
    const cls = await requireClass(schoolId, classId, session);
    const year = await requireYear(schoolId, session);
    const where = { schoolId, yearId: year._id, term };
    const plan = await FeePlan.findOne({ ...where, classId: cls._id }).session(session).lean();
    if (!plan?.items.length) throw badRequest('Set the fees for this class first.');

    const billed = await Invoice.distinct('studentId', { ...where, cancelled: false }).session(session);
    const students = await Student.find({
      schoolId, classId: cls._id, status: { $in: ['active', 'suspended'] }, _id: { $nin: billed },
    }).select('_id').sort({ lastName: 1, firstName: 1, _id: 1 }).session(session).lean();
    if (students.length === 0) return { created: 0 };

    const first = await takeNumbers(schoolId, 'invoice', students.length, session);
    const lines = plain(plan.items);
    await Invoice.create(students.map((s, i) => ({
      ...where, classId: cls._id, studentId: s._id, number: first + i, lines, total: addUp(lines), isTest: context.isTest,
    })), { session, ordered: true });
    await audit({ action: 'invoices.created', entity: 'Class', entityId: cls._id, count: students.length });
    return { created: students.length };
  });
}

/** Names and places for a list of invoices, looked up together. */
export async function describeInvoices(schoolId, invoices) {
  const ids = (name) => invoices.map((i) => i[name]);
  const [students, classes, years] = await Promise.all([
    Student.find({ schoolId, _id: { $in: ids('studentId') } }).select('firstName lastName admissionNo').lean(),
    Class.find({ schoolId, _id: { $in: ids('classId') } }),
    AcademicYear.find({ schoolId, _id: { $in: ids('yearId') } }).select('name').lean(),
  ]);
  const studentOf = new Map(students.map((s) => [String(s._id), s]));
  const classOf = new Map(classes.map((c) => [c.id, c.label]));
  const yearOf = new Map(years.map((y) => [String(y._id), y.name]));
  return invoices.map((i) => {
    const { _id, firstName, lastName, admissionNo } = studentOf.get(String(i.studentId));
    return {
      id: String(i._id),
      number: i.number,
      student: { id: String(_id), firstName, lastName, admissionNo },
      class: classOf.get(String(i.classId)),
      year: yearOf.get(String(i.yearId)),
      term: i.term,
      total: i.total,
      paid: i.paid,
      cancelled: i.cancelled,
      at: i.createdAt,
    };
  });
}
