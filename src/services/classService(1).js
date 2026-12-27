const { Class, User } = require('../models');

async function createClass(schoolId, { name, level }) {
  return Class.create({ schoolId, name, level });
}

/** Admins see every class in the school; a teacher sees only their own. */
async function listClasses(schoolId, user) {
  const query = { schoolId };
  if (user.role === 'teacher') query.classTeacherId = user.userId;
  return Class.find(query).sort({ name: 1 });
}

async function getClassById(schoolId, classId) {
  return Class.findOne({ _id: classId, schoolId });
}

/** Assign (or clear, with null) the class teacher. The teacher must be an
 *  active teacher account in THIS school — not just any user id. */
async function assignClassTeacher(schoolId, classId, teacherId) {
  if (teacherId !== null) {
    const teacher = await User.findOne({ _id: teacherId, schoolId, role: 'teacher', status: 'active' });
    if (!teacher) return { error: 'Teacher not found in this school.' };
  }
  const cls = await Class.findOneAndUpdate(
    { _id: classId, schoolId },
    { $set: { classTeacherId: teacherId } },
    { new: true }
  );
  if (!cls) return { error: 'Class not found.', notFound: true };
  return { class: cls };
}

module.exports = { createClass, listClasses, getClassById, assignClassTeacher };
