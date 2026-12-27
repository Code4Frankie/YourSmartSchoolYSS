import { AcademicYear, Attendance, Class, Invoice, ParentLink, Payment, ScoreSheet, Student, Subject, User } from '../models/index.js';
import { notFound } from '../utils/errors.js';
import { writeAudit } from './auditService.js';
import { describeInvoices } from './feeService.js';
import { gradeOf } from './gradingService.js';
import { requireYear } from './resultService.js';

/**
 * Lists to take out, as a header and rows. The web app turns them into a
 * spreadsheet. Notes on registers, passwords and ids are never included.
 */
const byName = { lastName: 1, firstName: 1, _id: 1 };
const labels = async (schoolId) => new Map((await Class.find({ schoolId })).map((c) => [c.id, c.label]));
const allStudents = (schoolId) => Student.find({ schoolId }).sort(byName).lean();
const who = (s) => [s.admissionNo, s.lastName, s.firstName];
const naira = (kobo) => kobo / 100;

async function students(schoolId) {
  const [list, classOf] = [await allStudents(schoolId), await labels(schoolId)];
  return {
    columns: ['Admission number', 'Last name', 'First name', 'Class', 'Date of birth', 'Gender', 'Guardian name', 'Guardian phone', 'Status'],
    rows: list.map((s) => [
      ...who(s), classOf.get(String(s.classId)) ?? '', s.dateOfBirth?.toISOString().slice(0, 10) ?? '', s.gender ?? '',
      s.guardianName ?? '', s.guardianPhone ?? '', s.status,
    ]),
  };
}

async function parents(schoolId) {
  const [links, people, list] = [
    await ParentLink.find({ schoolId }).lean(),
    await User.find({ schoolId, role: 'parent' }).select('name email').sort({ name: 1, _id: 1 }).lean(),
    new Map((await allStudents(schoolId)).map((s) => [String(s._id), s])),
  ];
  const linksOf = Map.groupBy(links, (l) => String(l.parentId));
  return {
    columns: ['Admission number', 'Parent name', 'Parent email', 'Student'],
    rows: people.flatMap((p) => (linksOf.get(String(p._id)) ?? []).map((l) => {
      const s = list.get(String(l.studentId));
      return [s.admissionNo, p.name, p.email, `${s.lastName}, ${s.firstName}`];
    })),
  };
}

async function teachers(schoolId) {
  const people = await User.find({ schoolId, role: 'teacher' }).select('name email status').sort({ name: 1, _id: 1 }).lean();
  return { columns: ['Name', 'Email', 'Status'], rows: people.map((p) => [p.name, p.email, p.status]) };
}

async function results(schoolId, year, term) {
  const [sheets, subjects, classOf, list] = [
    await ScoreSheet.find({ schoolId, yearId: year._id, term }).lean(),
    await Subject.find({ schoolId }).sort({ name: 1 }).lean(),
    await labels(schoolId),
    await allStudents(schoolId),
  ];
  const nameOf = new Map(subjects.map((s) => [String(s._id), s.name]));
  const parts = [...new Set(sheets.flatMap((s) => s.parts.map((p) => p.name)))];
  const found = new Map(list.map((s) => [String(s._id), []]));
  for (const sheet of sheets) {
    for (const { studentId, values } of sheet.scores.filter((s) => s.values.some((v) => v !== null))) {
      const { total, grade } = gradeOf(sheet, values);
      const scoreOf = new Map(sheet.parts.map((p, i) => [p.name, values[i]]));
      found.get(String(studentId)).push([
        classOf.get(String(sheet.classId)), nameOf.get(String(sheet.subjectId)), ...parts.map((p) => scoreOf.get(p) ?? ''),
        total ?? '', grade ?? '', sheet.locked ? 'yes' : 'no',
      ]);
    }
  }
  return {
    columns: ['Admission number', 'Last name', 'First name', 'Class', 'Subject', ...parts, 'Total', 'Grade', 'Locked'],
    rows: list.flatMap((s) => found.get(String(s._id)).sort((a, b) => a[1].localeCompare(b[1])).map((r) => [...who(s), ...r])),
  };
}

async function attendance(schoolId, year, term) {
  const { startsOn, endsOn } = year.terms[term - 1];
  const counts = await Attendance.aggregate([
    { $match: { schoolId, date: { $gte: startsOn, $lte: endsOn } } },
    { $group: { _id: { student: '$studentId', status: '$status' }, days: { $sum: 1 } } },
  ]);
  const daysOf = new Map(counts.map((c) => [`${c._id.student} ${c._id.status}`, c.days]));
  const marks = ['present', 'late', 'absent', 'excused'];
  const [list, classOf] = [await allStudents(schoolId), await labels(schoolId)];
  return {
    columns: ['Admission number', 'Last name', 'First name', 'Class now', 'Present', 'Late', 'Absent', 'Excused'],
    rows: list.map((s) => [...who(s), classOf.get(String(s.classId)) ?? '', ...marks.map((m) => daysOf.get(`${s._id} ${m}`) ?? 0)])
      .filter((r) => r.slice(4).some((n) => n > 0)),
  };
}

const invoiceNo = (n) => `INV-${String(n).padStart(5, '0')}`;

async function invoices(schoolId, year, term) {
  const list = await Invoice.find({ schoolId, yearId: year._id, term }).sort({ number: 1 }).lean();
  return {
    columns: ['Invoice', 'Admission number', 'Last name', 'First name', 'Class', 'Total', 'Paid', 'Left to pay', 'Cancelled'],
    rows: (await describeInvoices(schoolId, list)).map((i) => [
      invoiceNo(i.number), ...who(i.student), i.class, naira(i.total), naira(i.paid), i.cancelled ? 0 : naira(i.total - i.paid), i.cancelled ? 'yes' : 'no',
    ]),
  };
}

async function payments(schoolId, year, term) {
  const list = await Invoice.find({ schoolId, yearId: year._id, term }).lean();
  const invoiceOf = new Map((await describeInvoices(schoolId, list)).map((i) => [i.id, i]));
  const paid = await Payment.find({ schoolId, invoiceId: { $in: list.map((i) => i._id) } }).sort({ receiptNo: 1 }).lean();
  return {
    columns: ['Receipt', 'Day paid', 'Invoice', 'Admission number', 'Last name', 'First name', 'Class', 'Amount', 'How', 'Cancelled', 'Reason'],
    rows: paid.map((p) => {
      const i = invoiceOf.get(String(p.invoiceId));
      return [
        `RCT-${String(p.receiptNo).padStart(5, '0')}`, p.paidOn, invoiceNo(i.number), ...who(i.student), i.class, naira(p.amount), p.method,
        p.cancelled ? 'yes' : 'no', p.cancelled?.reason ?? '',
      ];
    }),
  };
}

const LISTS = { students, parents, teachers, results, attendance, invoices, payments };

/** Makes one list. It is written to the audit log before it leaves. */
export async function exportList(context, schoolId, { list, yearId, term }) {
  const year = yearId ? await AcademicYear.findOne({ _id: yearId, schoolId, status: { $ne: 'planned' } }).lean()
    : term && await requireYear(schoolId);
  if (yearId && !year) throw notFound('We could not find that school year.');
  const made = await LISTS[list](schoolId, year, term);
  await writeAudit(context, { action: `${list}.exported`, entity: 'School', entityId: schoolId, count: made.rows.length });
  return made;
}
