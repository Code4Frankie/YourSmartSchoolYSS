import { User } from '../models/index.js';
import { conflict, isDuplicateKey } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';

/** The role is fixed here, so a school admin can never create another admin. */
export async function createTeacher(context, schoolId, { name, email, password }) {
  const madeUp = password ? undefined : temporaryPassword();
  const passwordHash = await hashPassword(password ?? madeUp);
  try {
    return await withAudit(context, async (session, audit) => {
      const [teacher] = await User.create(
        [{ schoolId, name, email, passwordHash, role: 'teacher', mustChangePassword: true, isTest: context.isTest }],
        { session },
      );
      await audit({ action: 'user.created', entity: 'User', entityId: teacher._id });
      return { teacher, temporaryPassword: madeUp };
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('An account with that email already exists in your school.');
    throw err;
  }
}

export async function listTeachers(schoolId) {
  return User.find({ schoolId, role: 'teacher' }).sort({ name: 1, _id: 1 });
}
