import { Class, Subject, Teaching, User } from '../models/index.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';

const sameName = (err) => (isDuplicateKey(err) ? conflict('That subject already exists.') : err);

export const listSubjects = (schoolId) => Subject.find({ schoolId }).sort({ name: 1 });

export async function createSubject(context, schoolId, { name }) {
  try {
    return await withAudit(context, async (session, audit) => {
      const [subject] = await Subject.create([{ schoolId, name, isTest: context.isTest }], { session });
      await audit({ action: 'subject.created', entity: 'Subject', entityId: subject._id });
      return subject;
    });
  } catch (err) {
    throw sameName(err);
  }
}

export async function renameSubject(context, schoolId, subjectId, { name }) {
  try {
    return await withAudit(context, async (session, audit) => {
      const subject = await Subject.findOneAndUpdate(
        { _id: subjectId, schoolId }, { $set: { name } }, { returnDocument: 'after', session },
      );
      if (!subject) throw notFound('We could not find that subject.');
      await audit({ action: 'subject.updated', entity: 'Subject', entityId: subject._id, changedFields: ['name'] });
      return subject;
    });
  } catch (err) {
    throw sameName(err);
  }
}

const summary = (t) => ({ subjectId: String(t.subjectId), teacherId: t.teacherId ? String(t.teacherId) : null });

export async function listClassSubjects(schoolId, classId) {
  if (!(await Class.exists({ _id: classId, schoolId }))) throw notFound('We could not find that class.');
  return (await Teaching.find({ schoolId, classId }).lean()).map(summary);
}

/** Replaces a class's list of subjects. Scores already entered are kept. */
export async function setClassSubjects(context, schoolId, classId, subjects) {
  return withAudit(context, async (session, audit) => {
    // Changing the class makes two of these at once wait for each other.
    const cls = await Class.findOneAndUpdate({ _id: classId, schoolId }, { $set: { updatedAt: new Date() } }, { session });
    if (!cls) throw notFound('We could not find that class.');

    const subjectIds = subjects.map((s) => s.subjectId);
    const teacherIds = [...new Set(subjects.map((s) => s.teacherId).filter(Boolean))];
    if (await Subject.countDocuments({ _id: { $in: subjectIds }, schoolId }).session(session) !== subjectIds.length) {
      throw badRequest('One of those subjects was not found in your school.');
    }
    const teachers = await User.countDocuments({ _id: { $in: teacherIds }, schoolId, role: 'teacher', status: 'active' })
      .session(session);
    if (teachers !== teacherIds.length) throw badRequest('One of those teachers was not found in your school.');

    await Teaching.deleteMany({ schoolId, classId }, { session });
    if (subjects.length > 0) {
      await Teaching.insertMany(
        subjects.map((s) => ({ ...s, schoolId, classId, isTest: context.isTest })), { session },
      );
    }
    await audit({
      action: 'class.subjects_changed', entity: 'Class', entityId: cls._id, count: subjects.length,
    });
    return subjects;
  });
}
