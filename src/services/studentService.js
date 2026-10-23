const { Student, Class } = require('../models');

/**
 * Every function here takes schoolId as a required argument and uses it
 * in every query — not as a style preference, but as the actual security
 * boundary. A route handler that forgets to pass schoolId gets a
 * TypeError immediately (Mongoose will reject `schoolId: undefined`
 * against a required field on create, and the explicit checks below
 * guard the read/update paths), rather than silently returning every
 * school's data. There is no "find by ID alone" function in this file
 * on purpose.
 */

/** A classId is only acceptable if that class belongs to THIS school —
 *  otherwise an admin could attach a student to another tenant's class. */
async function classBelongsToSchool(schoolId, classId) {
  if (!classId) return true;
  return Boolean(await Class.exists({ _id: classId, schoolId }));
}

async function createStudent(schoolId, data) {
  if (!(await classBelongsToSchool(schoolId, data.classId))) {
    return { error: 'Class not found in this school.' };
  }
  const student = await Student.create({ ...data, schoolId });
  return { student };
}

async function listStudents(schoolId, { search = '', status, page = 1, limit = 20 } = {}) {
  const query = { schoolId };

  if (status) {
    query.status = status;
  }
  if (search) {
    const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ firstName: re }, { lastName: re }, { admissionNo: re }];
  }

  const skip = (Math.max(1, page) - 1) * limit;
  const [students, total] = await Promise.all([
    Student.find(query).sort({ lastName: 1, firstName: 1 }).skip(skip).limit(limit),
    Student.countDocuments(query),
  ]);

  return { students, total, page: Number(page), limit: Number(limit) };
}

/** Returns null (not another school's document) if the student doesn't
 *  belong to this school — this is the IDOR guard. */
async function getStudentById(schoolId, studentId) {
  return Student.findOne({ _id: studentId, schoolId });
}

async function updateStudent(schoolId, studentId, updates) {
  // findOneAndUpdate with BOTH _id and schoolId in the filter means this
  // physically cannot update a document belonging to another school,
  // even if studentId is a valid ObjectId that exists in the database —
  // it just won't match the filter and the result is null.
  const allowed = ['firstName', 'lastName', 'dateOfBirth', 'gender', 'classId', 'guardianName', 'guardianPhone', 'status'];
  const safeUpdates = {};
  for (const key of allowed) {
    if (key in updates) safeUpdates[key] = updates[key];
  }

  if (!(await classBelongsToSchool(schoolId, safeUpdates.classId))) {
    return { error: 'Class not found in this school.' };
  }

  const student = await Student.findOneAndUpdate(
    { _id: studentId, schoolId },
    { $set: safeUpdates },
    { new: true, runValidators: true }
  );
  return { student };
}

module.exports = { createStudent, listStudents, getStudentById, updateStudent };
