import { Attendance, Class, Student, User } from '../models/index.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { describeDay, enrolledIn } from './yearService.js';

const sameName = (err) => (isDuplicateKey(err) ? conflict('A class with that name and section already exists.') : err);

export async function createClass(context, schoolId, details) {
  try {
    return await withAudit(context, async (session, audit) => {
      const [cls] = await Class.create([{ ...details, schoolId, isTest: context.isTest }], { session });
      await audit({ action: 'class.created', entity: 'Class', entityId: cls._id });
      return cls;
    });
  } catch (err) {
    throw sameName(err);
  }
}

export async function updateClass(context, schoolId, classId, updates) {
  try {
    return await withAudit(context, async (session, audit) => {
      const cls = await Class.findOneAndUpdate(
        { _id: classId, schoolId }, { $set: updates }, { returnDocument: 'after', session },
      );
      if (!cls) throw notFound('We could not find that class.');
      await audit({
        action: 'class.updated', entity: 'Class', entityId: cls._id, changedFields: Object.keys(updates),
      });
      return cls;
    });
  } catch (err) {
    throw sameName(err);
  }
}

/** Admins see every class in the school. A teacher sees only their own. */
export async function listClasses(schoolId, user) {
  const query = { schoolId };
  if (user.role === 'teacher') query.classTeacherId = user.userId;
  return Class.find(query).sort({ name: 1, section: 1 });
}

/**
 * Loads a class this person may work with. A class in another school, or one
 * a teacher does not teach, gets the same answer as one that does not exist.
 */
export async function findClassInScope(schoolId, user, classId, session = null) {
  const query = { _id: classId, schoolId };
  if (user.role === 'teacher') query.classTeacherId = user.userId;
  const cls = await Class.findOne(query).session(session);
  if (!cls) throw notFound('We could not find that class.');
  return cls;
}

/**
 * Last year's class was a different group of children, so a teacher cannot
 * look back at it just because they teach the class now.
 */
export async function dayInScope(schoolId, user, date) {
  const day = await describeDay(schoolId, date);
  if (day.state === 'past' && user.role === 'teacher') throw notFound('We could not find that class.');
  return { ...day, hidden: day.earlier && user.role === 'teacher' };
}

/** Who was on a register on an earlier day, or who should have been. */
async function studentsBefore(schoolId, classId, date, day) {
  const onRegister = await Attendance.distinct('studentId', { schoolId, classId, date });
  if (onRegister.length > 0 || !day.term) return onRegister;
  return enrolledIn(schoolId, day.year, { classId });
}

/** The names needed to take a register, and nothing more. */
export async function listClassStudents(schoolId, user, classId, date) {
  const cls = await findClassInScope(schoolId, user, classId);
  let query = { schoolId, classId: cls._id, status: 'active' };
  if (date) {
    const day = await dayInScope(schoolId, user, date);
    if (day.hidden) query = { schoolId, _id: { $in: [] } };
    else if (day.earlier) query = { schoolId, _id: { $in: await studentsBefore(schoolId, cls._id, date, day) } };
  }
  const students = await Student.find(query)
    .select('firstName lastName admissionNo').sort({ lastName: 1, firstName: 1, _id: 1 }).lean();
  return {
    class: { id: cls.id, name: cls.label },
    students: students.map((s) => ({
      id: String(s._id), firstName: s.firstName, lastName: s.lastName, admissionNo: s.admissionNo,
    })),
  };
}

/** Sets the class teacher, or clears it with null. */
export async function assignClassTeacher(context, schoolId, classId, teacherId) {
  return withAudit(context, async (session, audit) => {
    if (teacherId !== null) {
      const teacher = await User.exists({ _id: teacherId, schoolId, role: 'teacher', status: 'active' })
        .session(session);
      if (!teacher) throw badRequest('That teacher was not found in your school.');
    }
    const cls = await Class.findOneAndUpdate(
      { _id: classId, schoolId },
      { $set: { classTeacherId: teacherId } },
      { returnDocument: 'after', session },
    );
    if (!cls) throw notFound('We could not find that class.');
    await audit({
      action: 'class.teacher_changed', entity: 'Class', entityId: cls._id, changedFields: ['classTeacherId'],
    });
    return cls;
  });
}
