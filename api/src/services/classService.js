import { Class, Student, User } from '../models/index.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';

export async function createClass(context, schoolId, { name, level }) {
  try {
    return await withAudit(context, async (session, audit) => {
      const [cls] = await Class.create([{ schoolId, name, level, isTest: context.isTest }], { session });
      await audit({ action: 'class.created', entity: 'Class', entityId: cls._id });
      return cls;
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A class with that name already exists.');
    throw err;
  }
}

/** Admins see every class in the school. A teacher sees only their own. */
export async function listClasses(schoolId, user) {
  const query = { schoolId };
  if (user.role === 'teacher') query.classTeacherId = user.userId;
  return Class.find(query).sort({ name: 1 });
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

/** The names needed to take a register, and nothing more. */
export async function listClassStudents(schoolId, user, classId) {
  const cls = await findClassInScope(schoolId, user, classId);
  const students = await Student.find({ schoolId, classId: cls._id, status: 'active' })
    .select('firstName lastName admissionNo').sort({ lastName: 1, firstName: 1, _id: 1 }).lean();
  return {
    class: { id: cls.id, name: cls.name },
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
