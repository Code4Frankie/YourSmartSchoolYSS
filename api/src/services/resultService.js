import { AcademicYear, Class, FinalReports, ScoreSheet, Student, Subject, Teaching } from '../models/index.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { gradeOf, termRules } from './gradingService.js';
import { waitTurn } from './yearService.js';

export const resultsLocked = () => new AppError(409, 'RESULTS_LOCKED', 'These results are locked. Ask a school admin to unlock them.');

/** The current year, which is the only one whose results can change. */
export async function requireYear(schoolId, session = null) {
  const year = await AcademicYear.findOne({ schoolId, status: 'current' }).session(session).lean();
  if (!year) throw badRequest('Set up and start a school year first.', 'NO_SCHOOL_YEAR');
  return year;
}

/** Checks that the class takes the subject, and that a teacher teaches it. */
async function findTeaching(schoolId, user, { classId, subjectId }, session = null) {
  const query = { schoolId, classId, subjectId };
  if (user.role === 'teacher') query.teacherId = user.userId;
  const [teaching, cls, subject] = await Promise.all([
    Teaching.findOne(query).session(session).lean(),
    Class.findOne({ _id: classId, schoolId }).session(session),
    Subject.findOne({ _id: subjectId, schoolId }).session(session),
  ]);
  if (!teaching || !cls || !subject) throw notFound('We could not find that subject in that class.');
  return { cls, subject };
}

/** Every class and subject this person enters scores for, with progress. */
export async function listSheets(schoolId, user, { term }) {
  const year = await requireYear(schoolId);
  const query = { schoolId };
  if (user.role === 'teacher') query.teacherId = user.userId;
  const teaching = await Teaching.find(query).lean();
  const [classes, subjects, sheets, students] = await Promise.all([
    Class.find({ schoolId, _id: { $in: teaching.map((t) => t.classId) } }),
    Subject.find({ schoolId }).lean(),
    // The database picks out who is complete, because sending every score of a
    // school here takes most of the time.
    ScoreSheet.aggregate([
      { $match: { schoolId: year.schoolId, yearId: year._id, term, classId: { $in: teaching.map((t) => t.classId) } } },
      { $project: {
        classId: 1,
        subjectId: 1,
        locked: 1,
        started: { $gt: [{ $size: '$scores' }, 0] },
        complete: { $map: { input: { $filter: { input: '$scores', cond: { $not: [{ $in: [null, '$$this.values'] }] } } }, in: '$$this.studentId' } },
      } },
    ]),
    Student.find({ schoolId, status: 'active', classId: { $in: teaching.map((t) => t.classId) } }).select('classId').lean(),
  ]);
  const key = (x) => `${x.classId}|${x.subjectId}`;
  const classOf = new Map(classes.map((c) => [c.id, c.label]));
  const subjectOf = new Map(subjects.map((s) => [String(s._id), s.name]));
  const sheetOf = new Map(sheets.map((s) => [key(s), s]));
  const presentIn = Map.groupBy(students, (s) => String(s.classId));
  const present = (classId) => new Set((presentIn.get(String(classId)) ?? []).map((s) => String(s._id)));
  return {
    year: year.name,
    term,
    sheets: teaching.map((t) => {
      const sheet = sheetOf.get(key(t));
      const here = present(t.classId);
      return {
        classId: String(t.classId),
        class: classOf.get(String(t.classId)),
        subjectId: String(t.subjectId),
        subject: subjectOf.get(String(t.subjectId)),
        students: here.size,
        complete: (sheet?.complete ?? []).filter((studentId) => here.has(String(studentId))).length,
        started: Boolean(sheet?.started),
        locked: Boolean(sheet?.locked),
      };
    }).sort((a, b) => a.class.localeCompare(b.class, 'en', { numeric: true }) || a.subject.localeCompare(b.subject)),
  };
}

const describeSheet = ({ sheet, current, cls, subject, year, term, students }) => {
  const valuesOf = new Map((sheet?.scores ?? []).map((s) => [String(s.studentId), s.values]));
  const rules = sheet ?? current;
  return {
    class: { id: cls.id, name: cls.label },
    subject: { id: subject.id, name: subject.name },
    year: year.name,
    term,
    parts: rules.parts.map(({ name, max }) => ({ name, max })),
    locked: Boolean(sheet?.locked),
    revision: sheet?.revision ?? 0,
    students: students.map((s) => {
      const values = valuesOf.get(String(s._id)) ?? rules.parts.map(() => null);
      return {
        id: String(s._id), firstName: s.firstName, lastName: s.lastName, admissionNo: s.admissionNo, values, ...gradeOf(rules, values),
      };
    }),
  };
};

const NAMES = 'firstName lastName admissionNo';
const byName = { lastName: 1, firstName: 1, _id: 1 };

const hasScore = ({ values }) => values.some((v) => v !== null);

export async function getSheet(schoolId, user, { classId, subjectId, term }) {
  const [year, { cls, subject }] = [await requireYear(schoolId), await findTeaching(schoolId, user, { classId, subjectId })];
  const [sheet, current] = await Promise.all([
    ScoreSheet.findOne({ schoolId, yearId: year._id, term, classId, subjectId }).lean(),
    termRules(schoolId, year._id, term),
  ]);
  // Someone who has moved since is still here if they have scores, so that a
  // mistake can be corrected.
  const scored = (sheet?.scores ?? []).filter(hasScore).map((s) => s.studentId);
  const students = await Student.find({ schoolId, $or: [{ classId, status: 'active' }, { _id: { $in: scored } }] })
    .select(NAMES).sort(byName).lean();
  return describeSheet({ sheet, current, cls, subject, year, term, students });
}

const isSame = (sheet, scores) => {
  const saved = new Map(sheet.scores.map((s) => [String(s.studentId), JSON.stringify([...s.values])]));
  return scores.every((s) => saved.get(s.studentId) === JSON.stringify(s.values));
};

/**
 * Saves scores. `revision` is the one the person was looking at, so two
 * people can never undo each other's work without seeing it.
 */
export async function saveSheet(context, schoolId, user, { classId, subjectId, term, revision, scores }) {
  return withAudit(context, async (session, audit) => {
    const year = await requireYear(schoolId, session);
    const { cls } = await findTeaching(schoolId, user, { classId, subjectId }, session);
    const where = { schoolId, yearId: year._id, term, classId, subjectId };
    const sheet = await ScoreSheet.findOne(where).session(session)
      ?? new ScoreSheet({ ...where, ...(await termRules(schoolId, year._id, term, session)), revision: 0, isTest: context.isTest });
    const isFinal = await FinalReports.exists({ schoolId, yearId: year._id, term, classId: cls._id, open: false }).session(session);
    if (sheet.locked || isFinal) throw resultsLocked();
    if (sheet.revision !== revision) {
      // The same scores sent twice, after a lost answer, are fine.
      if (isSame(sheet, scores)) return { revision: sheet.revision };
      throw new AppError(409, 'SCORES_CHANGED', 'Someone else has changed these scores since you opened them. Open the page again to see them.');
    }

    const { parts } = sheet;
    for (const { values } of scores) {
      if (values.length !== parts.length) throw badRequest('The score parts have changed. Open the page again.');
      const wrong = values.findIndex((v, i) => v !== null && v > parts[i].max);
      if (wrong !== -1) throw badRequest(`A score for ${parts[wrong].name} is more than ${parts[wrong].max}.`);
    }
    const ids = scores.map((s) => s.studentId);
    const before = new Set(sheet.scores.filter(hasScore).map((s) => String(s.studentId)));
    const added = ids.filter((id) => !before.has(id));
    if (await Student.countDocuments({ _id: { $in: added }, schoolId, classId: cls._id }).session(session) !== added.length) {
      throw badRequest('One or more students are not in this class.');
    }

    // Scores of a student who has left the class are kept.
    const sent = new Set(ids);
    sheet.scores = [...sheet.scores.filter((s) => !sent.has(String(s.studentId))), ...scores];
    sheet.revision += 1;
    await sheet.save({ session });
    // Makes a change to the marking settings and the first scores wait for each other.
    if (sheet.revision === 1) await waitTurn(schoolId, session);
    await audit({ action: 'results.saved', entity: 'ScoreSheet', entityId: sheet._id, count: scores.length });
    return { revision: sheet.revision };
  });
}
