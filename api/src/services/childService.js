import { AcademicYear, Attendance, Class, FinalReports } from '../models/index.js';
import { notFound } from '../utils/errors.js';
import { findChild } from './parentService.js';
import { describeReport } from './reportService.js';

const RECENT_DAYS = 30;

/**
 * One child, for their parent: attendance this term, and which report cards
 * are ready. Notes that teachers write on a register are not included.
 */
export async function getChild(schoolId, user, studentId, term) {
  const student = await findChild(schoolId, user, studentId);
  const cls = student.classId && await Class.findOne({ _id: student.classId, schoolId });

  const days = { schoolId, studentId: student._id };
  if (term) days.date = { $gte: term.startsOn, $lte: term.endsOn };
  const marks = await Attendance.find(days).select('date status').sort({ date: -1 }).lean();
  const count = (status) => marks.filter((m) => m.status === status).length;

  const reports = await FinalReports.find({ schoolId, studentIds: student._id, open: false }).select('yearId term').lean();
  const years = await AcademicYear.find({ schoolId, _id: { $in: reports.map((r) => r.yearId) } }).select('name').lean();
  const yearOf = new Map(years.map((y) => [String(y._id), y.name]));
  return {
    student: {
      id: String(student._id), firstName: student.firstName, lastName: student.lastName,
      admissionNo: student.admissionNo, class: cls?.label ?? null, status: student.status,
    },
    attendance: {
      term: term?.term ?? null,
      year: term?.year ?? null,
      days: marks.length,
      present: count('present'),
      late: count('late'),
      absent: count('absent'),
      excused: count('excused'),
      notPresent: marks.filter((m) => m.status !== 'present').slice(0, RECENT_DAYS).map(({ date, status }) => ({ date, status })),
    },
    reports: reports.map((r) => ({ yearId: String(r.yearId), year: yearOf.get(String(r.yearId)), term: r.term }))
      .sort((a, b) => b.year.localeCompare(a.year) || b.term - a.term),
  };
}

/** One final report card. A draft, or a card that was unlocked, is not found. */
export async function getChildReport(school, user, studentId, { yearId, term }) {
  const student = await findChild(school._id, user, studentId);
  const final = await FinalReports.findOne({ schoolId: school._id, yearId, term, studentIds: student._id, open: false }).lean();
  const own = final?.cards.filter((c) => String(c.studentId) === String(student._id));
  if (!own?.length) throw notFound('That report card is not ready.');
  const [cls, year] = await Promise.all([
    Class.findOne({ _id: final.classId, schoolId: school._id }),
    AcademicYear.findOne({ _id: yearId, schoolId: school._id }).lean(),
  ]);
  return describeReport({ school, cls, year, term, built: { ...final, cards: own }, final: true, students: [student] });
}
