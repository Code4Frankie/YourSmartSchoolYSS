import { User } from '../models/index.js';
import { notFound } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { endSessions } from './sessionService.js';

/** The accounts each kind of admin may manage. Never their own kind. */
export const MANAGED_BY_SCHOOL = ['teacher', 'parent'];
export const MANAGED_BY_PLATFORM = ['school_admin'];

const missing = () => notFound('We could not find that account.');

/**
 * Gives an account a new temporary password, shown once. It signs the person
 * out everywhere, unlocks the account, and must be changed at next sign-in.
 */
export async function resetPassword(context, { schoolId, userId, roles }) {
  if (!(await User.exists({ _id: userId, schoolId, role: { $in: roles } }))) throw missing();
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await withAudit({ ...context, schoolId }, async (session, audit) => {
    const { matchedCount } = await User.updateOne(
      { _id: userId, schoolId, role: { $in: roles } },
      { $set: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null } },
      { session },
    );
    if (!matchedCount) throw missing();
    await endSessions(userId, session);
    await audit({ action: 'user.password_reset', entity: 'User', entityId: userId });
  });
  return password;
}

/** Suspends or reactivates an account. Suspending signs the person out. */
export async function setAccountStatus(context, { schoolId, userId, roles, status }) {
  return withAudit({ ...context, schoolId }, async (session, audit) => {
    const user = await User.findOneAndUpdate(
      { _id: userId, schoolId, role: { $in: roles } },
      { $set: { status } },
      { returnDocument: 'after', session },
    );
    if (!user) throw missing();
    if (status !== 'active') await endSessions(userId, session);
    await audit({
      action: status === 'active' ? 'user.reactivated' : 'user.suspended',
      entity: 'User', entityId: userId, changedFields: ['status'],
    });
    return user;
  });
}

export const accountSummary = (user) => ({
  id: user.id, name: user.name, email: user.email, role: user.role, status: user.status,
  mustChangePassword: Boolean(user.mustChangePassword), lastSignInAt: user.lastSignInAt ?? null,
});
