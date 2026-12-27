import { AcademicYear, Class, Enrolment, School, Student } from '../models/index.js';
import { schoolToday } from '../utils/dates.js';
import { AppError, badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';

// Suspended students are still in the school, so they move up as well.
const IN_SCHOOL = ['active', 'suspended'];

export const yearSummary = (year) => ({
  id: String(year._id),
  name: year.name,
  status: year.status,
  terms: year.terms.map(({ startsOn, endsOn }, i) => ({ number: i + 1, startsOn, endsOn })),
});

const firstDay = (year) => year.terms[0].startsOn;
const lastDay = (year) => year.terms.at(-1).endsOn;

export async function listYears(schoolId) {
  const years = await AcademicYear.find({ schoolId }).sort({ name: -1 }).lean();
  return years.map(yearSummary);
}

/** The term today is in, or the latest one that has started. Null without a year. */
export async function currentTerm(schoolId, session = null) {
  const year = await AcademicYear.findOne({ schoolId, status: 'current' }).session(session).lean();
  if (!year) return null;
  const today = schoolToday();
  const term = Math.max(1, year.terms.filter((t) => t.startsOn <= today).length);
  const { startsOn, endsOn } = year.terms[term - 1];
  return { yearId: year._id, year: year.name, term, startsOn, endsOn };
}

const termOn = (year, date) => year.terms.findIndex((t) => t.startsOn <= date && date <= t.endsOn) + 1 || null;

/**
 * What kind of school day a date is:
 *  open     a register can be taken
 *  break    not in a term
 *  past     in an earlier year, or before the school kept years here
 * `earlier` is true for any day before the current year. The class held other
 * children then, so a teacher may not look at it. A school that has not set
 * up its year yet can use any date.
 */
export async function describeDay(schoolId, date, session = null) {
  const years = await AcademicYear.find({ schoolId, status: { $ne: 'planned' } }).session(session).lean();
  const current = years.find((y) => y.status === 'current');
  if (!current) return { state: 'open', year: null, term: null, earlier: false };

  if (date >= firstDay(current)) {
    const term = termOn(current, date);
    return { state: term ? 'open' : 'break', year: current.name, term, earlier: false };
  }
  const closed = years.filter((y) => y.status === 'closed');
  if (closed.length > 0 && closed.every((y) => date > lastDay(y))) {
    return { state: 'break', year: current.name, term: null, earlier: true };
  }
  const then = closed.find((y) => firstDay(y) <= date && date <= lastDay(y));
  return { state: 'past', year: then?.name ?? null, term: then ? termOn(then, date) : null, earlier: true };
}

export const findYearByName = (schoolId, name, session = null) => (
  AcademicYear.findOne({ schoolId, name }).session(session).lean()
);

/** The students who were in a class, or anywhere in the school, in a named year. */
export async function enrolledIn(schoolId, yearName, { classId, session = null } = {}) {
  const year = await findYearByName(schoolId, yearName, session);
  return Enrolment.distinct('studentId', { schoolId, yearId: year._id, ...(classId && { classId }) }).session(session);
}

export const yearClosed = () => badRequest(
  'That day is before the current school year, so its register can no longer be changed.', 'YEAR_CLOSED',
);
export const notInTerm = () => badRequest(
  'That day is not in a school term. A school admin can check the term dates under School year.', 'NOT_IN_TERM',
);

function checkTerms(name, terms) {
  const [from, to] = name.split('/');
  let before = '';
  for (const [i, { startsOn, endsOn }] of terms.entries()) {
    if (startsOn > endsOn) throw badRequest(`Term ${i + 1} ends before it starts.`);
    if (startsOn <= before) throw badRequest(`Term ${i + 1} must start after term ${i} ends.`);
    before = endsOn;
  }
  if (firstDay({ terms }) < `${from}-01-01` || lastDay({ terms }) > `${to}-12-31`) {
    throw badRequest(`The term dates must be in ${from} or ${to}.`);
  }
}

async function checkNoOverlap(schoolId, year, session) {
  const others = await AcademicYear.find({ schoolId, _id: { $ne: year._id } }).session(session).lean();
  const clash = others.find((other) => firstDay(other) <= lastDay(year) && firstDay(year) <= lastDay(other));
  if (clash) throw badRequest(`These dates overlap with ${clash.name}.`);
}

const sameName = (err) => (isDuplicateKey(err) ? conflict('That school year already exists.') : err);

export async function createYear(context, schoolId, { name, terms }) {
  checkTerms(name, terms);
  try {
    return await withAudit(context, async (session, audit) => {
      const year = new AcademicYear({ schoolId, name, terms, isTest: context.isTest });
      await checkNoOverlap(schoolId, year, session);
      await year.save({ session });
      await audit({ action: 'year.created', entity: 'AcademicYear', entityId: year._id });
      return yearSummary(year);
    });
  } catch (err) {
    throw sameName(err);
  }
}

async function findYear(schoolId, yearId, session) {
  const year = await AcademicYear.findOne({ _id: yearId, schoolId }).session(session);
  if (!year) throw notFound('We could not find that school year.');
  return year;
}

/** Changes the term dates. A closed year stays as it was. */
export async function updateTerms(context, schoolId, yearId, { terms }) {
  return withAudit(context, async (session, audit) => {
    const year = await findYear(schoolId, yearId, session);
    if (year.status === 'closed') throw badRequest('That school year is closed and cannot be changed.', 'YEAR_CLOSED');
    checkTerms(year.name, terms);
    year.terms = terms;
    await checkNoOverlap(schoolId, year, session);
    await year.save({ session });
    await audit({ action: 'year.updated', entity: 'AcademicYear', entityId: year._id, changedFields: ['terms'] });
    return yearSummary(year);
  });
}

/** Makes changes that call this wait for each other, one school at a time. */
export const waitTurn = (schoolId, session) => (
  School.updateOne({ _id: schoolId }, { $inc: { turns: 1 } }, { session, timestamps: false })
);

/** Records which class a student is in for the current year, if there is one. */
export async function placeStudent({ schoolId, _id: studentId, classId, status, isTest }, session) {
  // No class now does not erase the class they were in earlier this year.
  if (!classId || !IN_SCHOOL.includes(status)) return;
  await waitTurn(schoolId, session);
  const year = await AcademicYear.findOne({ schoolId, status: 'current' }).session(session).lean();
  if (!year) return;
  await Enrolment.updateOne(
    { schoolId, yearId: year._id, studentId },
    { $set: { classId, ...(isTest && { isTest }) } },
    { upsert: true, session },
  );
}

/** Each year a student has been here, with their class, newest first. */
export async function studentHistory(schoolId, studentId) {
  const enrolments = await Enrolment.find({ schoolId, studentId }).lean();
  const [years, classes] = await Promise.all([
    AcademicYear.find({ schoolId, _id: { $in: enrolments.map((e) => e.yearId) } }).lean(),
    Class.find({ schoolId, _id: { $in: enrolments.map((e) => e.classId) } }),
  ]);
  const yearOf = new Map(years.map((y) => [String(y._id), y.name]));
  const classOf = new Map(classes.map((c) => [c.id, c.label]));
  return enrolments
    .map((e) => ({ year: yearOf.get(String(e.yearId)), class: classOf.get(String(e.classId)) }))
    .sort((a, b) => b.year.localeCompare(a.year));
}

/**
 * Closes the current year and starts the next one. `classes` says where each
 * class goes: it moves to another class, stays, or graduates. Students listed
 * in `staying` repeat their class. Everything happens together or not at all.
 */
export async function startYear(context, schoolId, yearId, { classes: plan, staying }) {
  return withAudit(context, async (session, audit) => {
    await waitTurn(schoolId, session);
    const next = await findYear(schoolId, yearId, session);
    if (next.status !== 'planned') throw badRequest('That school year has already started.');
    const current = await AcademicYear.findOne({ schoolId, status: 'current' }).session(session);
    if (current) {
      if (firstDay(next) <= lastDay(current)) throw badRequest(`${next.name} must come after ${current.name}.`);
      if (schoolToday() <= lastDay(current)) {
        throw badRequest(`${current.name} has not ended. If it finished early, change its last day first.`, 'YEAR_NOT_ENDED');
      }
    }

    const classes = await Class.find({ schoolId }).session(session);
    const known = new Map(classes.map((c) => [c.id, c]));
    const steps = new Map(plan.map((p) => [p.classId, p]));
    const students = await Student.find({ schoolId, status: { $in: IN_SCHOOL }, classId: { $ne: null } })
      .select('classId').session(session).lean();

    // The first year only records where everyone is.
    if (!current && plan.length > 0) throw badRequest('Nobody moves class when the first school year starts.');
    for (const { classId, toClassId } of plan) {
      if (!known.has(classId) || (toClassId && !known.has(toClassId))) {
        throw badRequest('One of those classes was not found in your school.');
      }
    }
    if (current) {
      const missed = students.find((s) => !steps.has(String(s.classId)));
      if (missed) {
        throw new AppError(400, 'CLASS_NOT_PLANNED', `Choose what happens to ${known.get(String(missed.classId)).label}.`);
      }
    }
    const inSchool = new Set(students.map((s) => String(s._id)));
    if (staying.some((id) => !inSchool.has(id))) throw badRequest('One of the students who stay was not found in a class.');

    // Worked out from where everyone is now, before anything moves, so nobody
    // can go up twice when one class moves into the next.
    const repeats = new Set(staying);
    const moves = new Map();
    const graduates = [];
    const enrolments = [];
    for (const student of students) {
      const from = String(student.classId);
      const step = steps.get(from);
      const stays = !step || step.then === 'stay' || repeats.has(String(student._id));
      if (!stays && step.then === 'graduate') {
        graduates.push(student._id);
        continue;
      }
      const to = stays ? from : step.toClassId;
      if (to !== from) moves.set(to, [...(moves.get(to) ?? []), student._id]);
      enrolments.push({ schoolId, yearId: next._id, studentId: student._id, classId: to, isTest: context.isTest });
    }

    for (const [classId, ids] of moves) {
      await Student.updateMany({ schoolId, _id: { $in: ids } }, { $set: { classId } }, { session });
    }
    if (graduates.length > 0) {
      await Student.updateMany(
        { schoolId, _id: { $in: graduates } }, { $set: { status: 'graduated', classId: null } }, { session },
      );
    }
    if (enrolments.length > 0) await Enrolment.insertMany(enrolments, { session });

    // The old year closes first, because only one may be current.
    if (current) {
      current.status = 'closed';
      await current.save({ session });
    }
    next.status = 'current';
    await next.save({ session });
    await audit({ action: 'year.started', entity: 'AcademicYear', entityId: next._id, count: students.length });

    const moved = [...moves.values()].reduce((sum, ids) => sum + ids.length, 0);
    return {
      year: yearSummary(next),
      moved,
      graduated: graduates.length,
      stayed: students.length - moved - graduates.length,
    };
  });
}
