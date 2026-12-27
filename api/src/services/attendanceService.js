import { Attendance, Student } from '../models/index.js';
import { badRequest } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { findClassInScope } from './classService.js';

export async function recordAttendance(context, schoolId, user, { classId, date, records }) {
  return withAudit(context, async (session, audit) => {
    const cls = await findClassInScope(schoolId, user, classId, session);

    // Every student must belong to this school and this class.
    const ids = records.map((r) => r.studentId);
    const found = await Student.countDocuments({ _id: { $in: ids }, schoolId, classId: cls._id }).session(session);
    if (found !== ids.length) throw badRequest('One or more students are not in this class.');

    // A student who has changed class keeps their old register as it was. The
    // new class teacher can neither overwrite it nor read its note.
    const elsewhere = await Attendance.exists({
      schoolId, date, studentId: { $in: ids }, classId: { $ne: cls._id },
    }).session(session);
    if (elsewhere) {
      throw badRequest('One or more of these students already have attendance for that day in another class.');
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
    return { recorded: records.length };
  });
}

export async function getClassAttendance(schoolId, user, { classId, date }) {
  const cls = await findClassInScope(schoolId, user, classId);
  return Attendance.find({ schoolId, classId: cls._id, date }).sort({ studentId: 1 });
}
