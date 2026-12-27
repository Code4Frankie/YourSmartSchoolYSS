import { AcademicYear, Attendance, Class, FeePlan, Invoice, ParentLink, Student, Teaching, User } from '../models/index.js';
import { schoolToday } from '../utils/dates.js';
import { currentTerm, describeDay } from './yearService.js';

/** Totals for the school admin's first screen. */
export async function getDashboard(school) {
  const schoolId = school._id;
  const date = schoolToday();
  const [inClasses, teachers, classes, today, marks, term, ...begun] = await Promise.all([
    Student.aggregate([{ $match: { schoolId, status: 'active' } }, { $group: { _id: '$classId', count: { $sum: 1 } } }]),
    User.countDocuments({ schoolId, role: 'teacher', status: 'active' }),
    Class.find({ schoolId }).sort({ name: 1, section: 1 }),
    describeDay(schoolId, date),
    Attendance.aggregate([
      { $match: { schoolId, date } }, { $group: { _id: { cls: '$classId', status: '$status' }, count: { $sum: 1 } } },
    ]),
    currentTerm(schoolId),
    // What a new school has set up so far, for its first steps.
    AcademicYear.exists({ schoolId, status: { $ne: 'planned' } }), Attendance.exists({ schoolId }), Teaching.exists({ schoolId }),
    FeePlan.exists({ schoolId }), ParentLink.exists({ schoolId }),
  ]);
  const sum = (list) => list.reduce((total, x) => total + x.count, 0);
  const isHere = (m) => ['present', 'late'].includes(m._id.status);
  const [bills] = term ? await Invoice.aggregate([
    { $match: { schoolId, yearId: term.yearId, term: term.term, cancelled: false } },
    { $group: { _id: null, total: { $sum: '$total' }, paid: { $sum: '$paid' } } },
  ]) : [];
  return {
    school: { id: String(schoolId), name: school.name, slug: school.slug, status: school.status },
    stats: { students: sum(inClasses), teachers, classes: classes.length },
    setup: Object.fromEntries(['year', 'register', 'subjects', 'fees', 'parents'].map((name, i) => [name, Boolean(begun[i])])),
    today,
    classes: classes.map((cls) => {
      const own = marks.filter((m) => String(m._id.cls) === cls.id);
      return {
        id: cls.id, name: cls.label, students: sum(inClasses.filter((c) => String(c._id) === cls.id)), marked: sum(own), here: sum(own.filter(isHere)),
      };
    }),
    // In kobo. Null until there is an invoice this term.
    fees: bills ? { term: term.term, total: bills.total, paid: bills.paid } : null,
  };
}
