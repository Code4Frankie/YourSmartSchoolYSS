const bcrypt = require('bcrypt');
const { User } = require('../models');

/** School admins create teacher accounts for their own school. The role is
 *  fixed to 'teacher' here — a school admin can never mint another admin or
 *  a platform_admin through this path. */
async function createTeacher(schoolId, { name, email, password }) {
  const passwordHash = await bcrypt.hash(password, 10);
  return User.create({
    schoolId,
    name,
    email: email.toLowerCase(),
    passwordHash,
    role: 'teacher',
    status: 'active',
  });
}

async function listTeachers(schoolId) {
  return User.find({ schoolId, role: 'teacher' }).select('-passwordHash').sort({ name: 1 });
}

module.exports = { createTeacher, listTeachers };
