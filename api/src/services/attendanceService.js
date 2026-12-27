import { Attendance, Student } from '../models/index.js';
import { AppError, badRequest } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { dayInScope, findClassInScope } from './classService.js';
import { describeDay, enrolledIn, findYearByName, notInTerm, yearClosed } from './yearService.js';

/**
 * A mark for the state of a register: it changes each time one is saved, and
 * is null when nothing is saved yet.
 */
function versionOf(saved) {
  if (saved.length === 0) return null;
  return new Date(Math.max(...saved.map((r) => r.updatedAt.getTime()))).toISOString();
}

const isSame = (saved, records) => {
  const byStudent = new Map(saved.map((r) => [String(r.studentId), r]));
  return records.every((r) => {
    const old = byStudent.get(r.studentId);
    return old && old.status === r.status && (old.note || '') === (r.note || '');
  });
};

/**
 * Whether a teacher took registers for this class in that year. Someone who
 * has only just been given the class may not write about last year's children.
 */
async function taughtThen(schoolId, user, classId, yearName, session) {
  const year = yearName && await findYearByName(schoolId, yearName, session);
  return year && Attendance.exists({
    schoolId, classId, recordedBy: user.userId, date: { $gte: year.terms[0].startsOn, $lte: year.terms.at(-1).endsOn },
  }).session(session);
}

/**
 * Saves a register. `lastSeen` is the version the person was looking at. If
 * someone has saved a different one since, nothing is changed. That matters
 * for registers taken offline and sent hours later.
 */
export async function recordAttendance(context, schoolId, user, { classId, date, records, lastSeen }) {
  return withAudit(context, async (session, audit) => {
    const cls = await findClassInScope(schoolId, user, classId, session);
    const day = await describeDay(schoolId, date, session);
    const ids = records.map((r) => r.studentId);
    const saved = await Attendance.find({ schoolId, classId: cls._id, date }).session(session).lean();
    const version = versionOf(saved);

    if (day.state === 'break') throw notInTerm();
    if (day.state === 'past') {
      // A phone may have been offline when the year closed. Its register can
      // still fill a gap, but nothing already saved for that year can change.
      const isTeacher = user.role === 'teacher';
      if (isTeacher && !(await taughtThen(schoolId, user, cls._id, day.year, session))) throw yearClosed();
      if (saved.length > 0 && isSame(saved, records)) return { recorded: records.length, version };
      if (saved.length > 0 || !day.term) throw yearClosed();
      const enrolled = new Set((await enrolledIn(schoolId, day.year, {
        session, ...(isTeacher && { classId: cls._id }),
      })).map(String));
      if (!ids.every((id) => enrolled.has(id))) throw badRequest('One or more students were not in this class that year.');
    } else {
      // Every student must belong to this school and this class.
      const found = await Student.countDocuments({ _id: { $in: ids }, schoolId, classId: cls._id }).session(session);
      if (found !== ids.length) throw badRequest('One or more students are not in this class.');
    }

    // A student who has changed class keeps their old register as it was. The
    // new class teacher can neither overwrite it nor read its note.
    const elsewhere = await Attendance.exists({
      schoolId, date, studentId: { $in: ids }, classId: { $ne: cls._id },
    }).session(session);
    if (elsewhere) {
      throw badRequest('One or more of these students already have attendance for that day in another class.');
    }

    if (lastSeen !== undefined && lastSeen !== version) {
      // The same register sent twice, after a lost answer, is fine.
      if (isSame(saved, records)) return { recorded: records.length, version };
      throw new AppError(409, 'REGISTER_CHANGED', 'Someone else has changed this register since you opened it.');
    }

    await Attendance.bulkWrite(records.map((r) => {
      // Saving the same day again replaces the record, including its note.
      const update = { $set: { classId: cls._id, status: r.status, recordedBy: user.userId } };
      if (r.note) update.$set.note = r.note;
      else update.$unset = { note: '' };
      if (context.isTest) update.$set.isTest = true;
      return { updateOne: { filter: { schoolId, studentId: r.studentId, date }, update, upsert: true } };
    }), { session });

    await audit({ action: 'attendance.recorded', entity: 'Class', entityId: cls._id, count: records.length });
    const after = await Attendance.find({ schoolId, classId: cls._id, date })
      .select('updatedAt').session(session).lean();
    return { recorded: records.length, version: versionOf(after) };
  });
}

export async function getClassAttendance(schoolId, user, { classId, date }) {
  const cls = await findClassInScope(schoolId, user, classId);
  const { hidden, ...day } = await dayInScope(schoolId, user, date);
  const records = hidden ? [] : await Attendance.find({ schoolId, classId: cls._id, date }).sort({ studentId: 1 });
  const canSave = day.state === 'open' || (day.state === 'past' && Boolean(day.term) && records.length === 0);
  return { records, version: versionOf(records), day: { ...day, canSave } };
}
