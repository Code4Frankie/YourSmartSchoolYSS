import {
  AcademicYear, Attendance, Class, Enrolment, FinalReports, ScoreSheet, Student, Subject, Teaching, TermRemark,
} from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { findClassInScope } from './classService.js';
import { getGrading, gradeOf, termRules } from './gradingService.js';
import { requireYear, resultsLocked } from './resultService.js';
import { waitTurn } from './yearService.js';

const NAMES = 'firstName lastName admissionNo';
const byName = { lastName: 1, firstName: 1, _id: 1 };

/** Admins may open any year. A teacher sees the current one only. */
async function findYear(schoolId, user, yearId, session = null) {
  const query = { schoolId, _id: yearId, status: { $ne: 'planned' } };
  if (user.role === 'teacher') query.status = 'current';
  const year = yearId ? await AcademicYear.findOne(query).session(session).lean() : await requireYear(schoolId, session);
  if (!year) throw notFound('We could not find that school year.');
  return year;
}

/** 1st, 2nd, 2nd, 4th: students with the same average share a place. */
function rank(cards) {
  const averages = cards.map((c) => c.average).filter((a) => a !== null);
  return (average) => (average === null ? null : averages.filter((a) => a > average).length + 1);
}

async function countAttendance(schoolId, year, term, studentIds, session) {
  const { startsOn, endsOn } = year.terms[term - 1];
  const rows = await Attendance.aggregate([
    { $match: { schoolId, studentId: { $in: studentIds }, date: { $gte: startsOn, $lte: endsOn } } },
    { $group: {
      _id: '$studentId', days: { $sum: 1 }, present: { $sum: { $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0] } },
    } },
  ]).session(session);
  return new Map(rows.map((r) => [String(r._id), { present: r.present, days: r.days }]));
}

/**
 * Whose report cards belong to which class. Every student has at most one
 * class for a term, even if they changed class:
 *  1. the class whose final cards include them
 *  2. the class whose final cards included them before it was unlocked
 *  3. the class they are in, unless its cards are already final without them
 *  4. a class that has scores for them
 */
async function findHomes(schoolId, year, term, session = null) {
  const when = { schoolId, yearId: year._id, term };
  const [records, sheets, enrolments] = [
    await FinalReports.find(when).select('classId studentIds open').sort({ updatedAt: -1 }).session(session).lean(),
    await ScoreSheet.find(when).select('classId scores').sort({ _id: 1 }).session(session).lean(),
    await Enrolment.find({ schoolId, yearId: year._id }).select('classId studentId').session(session).lean(),
  ];
  const holder = (list) => {
    const map = new Map();
    for (const r of list) for (const id of r.studentIds) if (!map.has(String(id))) map.set(String(id), String(r.classId));
    return map;
  };
  const final = holder(records.filter((r) => !r.open));
  const reopened = holder(records.filter((r) => r.open));
  const closed = new Set(records.filter((r) => !r.open).map((r) => String(r.classId)));
  const enrolled = new Map(enrolments.map((e) => [String(e.studentId), String(e.classId)]));
  const scored = new Map();
  const marked = new Set();
  for (const sheet of sheets) {
    for (const { studentId, values } of sheet.scores) {
      const id = String(studentId);
      if (values.every((v) => v === null)) continue;
      marked.add(id);
      if (!closed.has(String(sheet.classId)) && !scored.has(id)) scored.set(id, String(sheet.classId));
    }
  }
  const homeOf = (id) => {
    if (final.has(id)) return final.get(id);
    if (reopened.has(id)) return reopened.get(id);
    return closed.has(enrolled.get(id)) ? scored.get(id) : enrolled.get(id) ?? scored.get(id);
  };
  const known = [...new Set([...enrolled.keys(), ...scored.keys(), ...reopened.keys()])];
  return {
    homeOf,
    listFor: (classId) => known.filter((id) => homeOf(id) === classId),
    wasFinal: (id) => reopened.has(id),
    // In this class with scores, but on nobody's cards for the term.
    leftOut: (classId) => [...enrolled.keys()].filter((id) => enrolled.get(id) === classId && marked.has(id) && !homeOf(id)),
  };
}

/** Works the report cards out from the scores as they are now. */
async function buildCards(schoolId, cls, year, term, session = null) {
  const homes = await findHomes(schoolId, year, term, session);
  const listed = homes.listFor(cls.id);
  const query = { schoolId, _id: { $in: listed } };
  // Students who have left are not on new cards, only on ones they were on before.
  if (year.status === 'current') query.$or = [{ status: { $in: ['active', 'suspended'] } }, { _id: { $in: listed.filter(homes.wasFinal) } }];

  const students = await Student.find(query).select(NAMES).sort(byName).session(session).lean();
  const ids = students.map((s) => s._id);
  const sheets = await ScoreSheet.find({ schoolId, yearId: year._id, term, 'scores.studentId': { $in: ids } }).session(session).lean();
  // This class first, then any class a student was in earlier the same term.
  const isHere = (sheet) => String(sheet.classId) === cls.id;
  const ordered = [...sheets.filter(isHere), ...sheets.filter((sheet) => !isHere(sheet))];
  const subjects = await Subject.find({ schoolId }).session(session).lean();
  const remarks = await TermRemark.find({ schoolId, yearId: year._id, term, studentId: { $in: ids } }).session(session).lean();
  const attendance = await countAttendance(schoolId, year, term, ids, session);
  const { showPosition } = await getGrading(schoolId, session);
  const subjectOf = new Map(subjects.map((s) => [String(s._id), s.name]));
  const remarkOf = new Map(remarks.map((r) => [String(r.studentId), r]));

  const cards = ids.map(String).map((id) => {
    const seen = new Set();
    const results = ordered.flatMap((sheet) => {
      const values = sheet.scores.find((s) => String(s.studentId) === id)?.values;
      if (!values || values.every((v) => v === null) || seen.has(String(sheet.subjectId))) return [];
      seen.add(String(sheet.subjectId));
      return [{ subject: subjectOf.get(String(sheet.subjectId)), values, ...gradeOf(sheet, values) }];
    }).sort((a, b) => a.subject.localeCompare(b.subject));
    const done = results.filter((r) => r.total !== null);
    const sum = done.reduce((total, r) => total + r.total, 0);
    return {
      studentId: id,
      results,
      average: done.length > 0 ? Math.round((sum / done.length) * 10) / 10 : null,
      attendance: attendance.get(id) ?? { present: 0, days: 0 },
      remarks: { teacher: remarkOf.get(id)?.teacher ?? '', head: remarkOf.get(id)?.head ?? '' },
    };
  });
  const placeOf = rank(cards);
  const { parts, grades } = await termRules(schoolId, year._id, term, session);
  return {
    parts: parts.map(({ name, max }) => ({ name, max })),
    grades: grades.map(({ from, grade, remark }) => ({ from, grade, remark })),
    cards: cards.map((c) => ({ ...c, position: showPosition ? placeOf(c.average) : null, classSize: cards.length })),
  };
}

const nameOf = ({ _id, firstName, lastName, admissionNo }) => ({ id: String(_id), firstName, lastName, admissionNo });

/** The answer the report card page is drawn from, for staff and for parents. */
export function describeReport({ school, cls, year, term, built: { parts, grades, cards }, final, students, leftOut = [] }) {
  const studentOf = new Map(students.map((s) => [String(s._id), s]));
  return {
    school: { name: school.name },
    class: { id: cls.id, name: cls.label },
    year: { id: String(year._id), name: year.name, current: year.status === 'current' },
    term,
    parts,
    grades,
    final,
    leftOut: leftOut.map(nameOf),
    cards: cards.map(({ studentId, ...card }) => ({ student: nameOf(studentOf.get(String(studentId))), ...card })),
  };
}

/** Every report card for a class and term: the final ones, or drafts. */
export async function listReports(school, user, { classId, term, yearId }) {
  const schoolId = school._id;
  const cls = await findClassInScope(schoolId, user, classId);
  const year = await findYear(schoolId, user, yearId);
  const final = await FinalReports.findOne({ schoolId, yearId: year._id, term, classId: cls._id, open: false }).lean();
  const { parts, grades, cards } = final ?? await buildCards(schoolId, cls, year, term);

  const missing = final ? (await findHomes(schoolId, year, term)).leftOut(cls.id) : [];
  const students = await Student.find({ schoolId, _id: { $in: [...cards.map((c) => c.studentId), ...missing] } })
    .select(`${NAMES} status`).lean();
  const leftOut = students.filter((s) => missing.includes(String(s._id)) && s.status === 'active');
  return describeReport({ school, cls, year, term, built: { parts, grades, cards }, final: Boolean(final), students, leftOut });
}

/**
 * Locks or unlocks one subject, or every subject of a class, for a term.
 * Once every subject is locked the report cards become final, and are kept
 * exactly as they are.
 */
export async function setLocked(context, schoolId, user, { classId, subjectId, term, yearId, locked }) {
  return withAudit(context, async (session, audit) => {
    await waitTurn(schoolId, session);
    const year = await findYear(schoolId, user, yearId, session);
    if (year.status === 'closed' && !locked) {
      throw badRequest('That school year is closed, so its results cannot be unlocked.', 'YEAR_CLOSED');
    }
    const cls = await findClassInScope(schoolId, user, classId, session);
    const where = { schoolId, yearId: year._id, term, classId: cls._id };
    const started = await ScoreSheet.find(where).select('subjectId').session(session).lean();
    if (started.length === 0) throw badRequest('There are no scores to lock yet.');

    // Subjects nobody has marked are locked too, or a teacher could still
    // add scores to a report card that is final.
    const taught = (await Teaching.distinct('subjectId', { schoolId, classId: cls._id }).session(session)).map(String);
    const have = new Set(started.map((s) => String(s.subjectId)));
    const wanted = year.status === 'current' ? taught : [];
    if (locked) {
      const missing = wanted.filter((id) => !have.has(id) && (!subjectId || id === subjectId.toLowerCase()));
      const rules = await termRules(schoolId, year._id, term, session);
      for (const id of missing) {
        await ScoreSheet.create([{ ...where, ...rules, subjectId: id, scores: [], isTest: context.isTest }], { session });
      }
    }
    const { modifiedCount } = await ScoreSheet.updateMany(
      { ...where, ...(subjectId && { subjectId }) }, { $set: { locked } }, { session },
    );

    const sheets = await ScoreSheet.find(where).select('subjectId locked').session(session).lean();
    const lockedIds = new Set(sheets.filter((s) => s.locked).map((s) => String(s.subjectId)));
    const isFinal = sheets.every((s) => s.locked) && wanted.every((id) => lockedIds.has(id));
    const already = await FinalReports.exists({ ...where, open: false }).session(session);
    if (isFinal && !already) {
      const built = await buildCards(schoolId, cls, year, term, session);
      await FinalReports.updateOne(where, {
        $set: {
          ...built, studentIds: built.cards.map((c) => c.studentId), open: false, ...(context.isTest && { isTest: true }),
        },
      }, { upsert: true, session });
    } else if (!isFinal && !locked) {
      await FinalReports.updateOne({ ...where, open: false }, { $set: { open: true } }, { session });
    }
    await audit({
      action: locked ? 'results.locked' : 'results.unlocked', entity: 'Class', entityId: cls._id, count: modifiedCount,
    });
    return { changed: modifiedCount, final: isFinal || Boolean(already && locked) };
  });
}

/** The class teacher writes one remark and the school admin the other. */
export async function setRemark(context, schoolId, user, { studentId, term, remark }) {
  return withAudit(context, async (session, audit) => {
    await waitTurn(schoolId, session);
    const year = await requireYear(schoolId, session);
    const student = await Student.findOne({ _id: studentId, schoolId }).select('classId').session(session).lean();
    // Teachers write only on cards they can see: those of their own class.
    const home = student && (await findHomes(schoolId, year, term, session)).homeOf(String(student._id));
    const query = { _id: home ?? student?.classId, schoolId };
    if (user.role === 'teacher') query.classTeacherId = user.userId;
    if (!query._id || !(await Class.exists(query).session(session))) throw notFound('We could not find that student.');

    const kept = { schoolId, yearId: year._id, term, studentIds: studentId, open: false };
    if (await FinalReports.exists(kept).session(session)) throw resultsLocked();

    const field = user.role === 'teacher' ? 'teacher' : 'head';
    await TermRemark.updateOne(
      { schoolId, yearId: year._id, term, studentId },
      { $set: { [field]: remark, ...(context.isTest && { isTest: true }) } },
      { upsert: true, session },
    );
    await audit({ action: 'results.remark_saved', entity: 'Student', entityId: studentId });
  });
}
