import { Class, Student } from '../models/index.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { containing } from '../utils/text.js';
import { withAudit } from './auditService.js';
import { placeStudent } from './yearService.js';

/**
 * Every function takes schoolId and uses it in every query. That is the
 * security boundary between schools, so there is deliberately no function
 * that finds a student by id alone.
 */

async function checkClass(schoolId, classId, session) {
  if (!classId) return;
  if (!(await Class.exists({ _id: classId, schoolId }).session(session))) {
    throw badRequest('That class was not found in your school.');
  }
}

export async function createStudent(context, schoolId, data) {
  try {
    return await withAudit(context, async (session, audit) => {
      await checkClass(schoolId, data.classId, session);
      const [student] = await Student.create([{ ...data, schoolId, isTest: context.isTest }], { session });
      await placeStudent(student, session);
      await audit({ action: 'student.created', entity: 'Student', entityId: student._id });
      return student;
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A student with that admission number already exists.');
    throw err;
  }
}

export async function listStudents(schoolId, { search, status, classId, page, limit }) {
  const query = { schoolId };
  if (status) query.status = status;
  if (classId) query.classId = classId;
  if (search) {
    const text = containing(search);
    query.$or = [{ firstName: text }, { lastName: text }, { admissionNo: text }];
  }
  const [students, total] = await Promise.all([
    Student.find(query).sort({ lastName: 1, firstName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Student.countDocuments(query),
  ]);
  return { students, total, page, limit };
}

export async function getStudent(schoolId, studentId) {
  const student = await Student.findOne({ _id: studentId, schoolId });
  if (!student) throw notFound('We could not find that student.');
  return student;
}

export async function updateStudent(context, schoolId, studentId, updates) {
  return withAudit(context, async (session, audit) => {
    // Looked up first, so another school's student is always "not found",
    // whatever else is wrong with the request.
    if (!(await Student.exists({ _id: studentId, schoolId }).session(session))) {
      throw notFound('We could not find that student.');
    }
    await checkClass(schoolId, updates.classId, session);
    const student = await Student.findOneAndUpdate(
      { _id: studentId, schoolId },
      { $set: updates },
      { returnDocument: 'after', runValidators: true, session },
    );
    // A student who comes back counts as placed too.
    if ('classId' in updates || 'status' in updates) await placeStudent(student, session);
    await audit({
      action: 'student.updated', entity: 'Student', entityId: student._id, changedFields: Object.keys(updates),
    });
    return student;
  });
}
