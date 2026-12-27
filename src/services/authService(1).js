const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User, School } = require('../models');

/**
 * Logs a user in. Email is only unique WITHIN a school (see User model),
 * so for school-level accounts the caller must say which school they mean
 * via schoolSlug. Platform admins have no school, so they omit it.
 */
async function login({ email, password, schoolSlug }) {
  let schoolId = null;

  if (schoolSlug) {
    const school = await School.findOne({ slug: schoolSlug.toLowerCase() });
    if (!school) {
      return { error: 'Unknown school.' };
    }
    if (school.status === 'suspended' || school.status === 'archived') {
      return { error: 'This school account is not currently active.' };
    }
    schoolId = school._id;
  }

  const user = await User.findOne({ email: email.toLowerCase(), schoolId });
  if (!user) {
    return { error: 'Incorrect email or password.' };
  }

  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  if (!passwordOk) {
    return { error: 'Incorrect email or password.' };
  }

  if (user.status !== 'active') {
    return { error: 'This account has been suspended.' };
  }

  const token = jwt.sign(
    { userId: String(user._id), schoolId: user.schoolId ? String(user.schoolId) : null, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  return {
    token,
    user: { id: user._id, email: user.email, role: user.role, schoolId: user.schoolId },
  };
}

module.exports = { login };
