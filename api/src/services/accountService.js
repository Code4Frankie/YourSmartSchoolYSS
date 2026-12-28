import { SCHOOLS_TEAM, User } from '../models/index.js';
import { forbidden, notFound } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { endSessions } from './sessionService.js';

/** The accounts each kind of admin may manage. Never their own kind. */
export const MANAGED_BY_SCHOOL = ['teacher', 'parent'];
export const MANAGED_BY_PLATFORM = ['school_admin'];

const noCheck = async () => {};

/**
 * Makes sure, at the moment of a change, that the person from the platform's
 * team making it still has the role for it. It writes to their account, so of
 * two people who remove each other at once, MongoDB lets only one through.
 */
export async function stillAllowed(context, session, roles = SCHOOLS_TEAM) {
  const { matchedCount } = await User.updateOne(
    { _id: context.actorId, schoolId: null, role: { $in: roles }, status: 'active', mustChangePassword: { $ne: true } },
    { $currentDate: { updatedAt: true } }, { session },
  );
  if (!matchedCount) throw forbidden();
}

const missing = () => notFound('We could not find that account.');

/**
 * Gives an account a new temporary password, shown once. It signs the person
 * out everywhere, unlocks the account, and must be changed at next sign-in.
 * `check` runs with the change, and stops it by throwing.
 */
export async function resetPassword(context, { schoolId, userId, roles, check = noCheck }) {
  if (!(await User.exists({ _id: userId, schoolId, role: { $in: roles } }))) throw missing();
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await withAudit({ ...context, schoolId }, async (session, audit) => {
    await check(session);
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
export async function setAccountStatus(context, { schoolId, userId, roles, status, check = noCheck }) {
  return withAudit({ ...context, schoolId }, async (session, audit) => {
    await check(session);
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

/** For someone who lost their phone and their backup codes. They are signed out, and can set it up again. */
export async function removeTwoStep(context, { schoolId, userId, roles, check = noCheck }) {
  return withAudit({ ...context, schoolId }, async (session, audit) => {
    await check(session);
    const user = await User.findOneAndUpdate(
      { _id: userId, schoolId, role: { $in: roles } },
      { $set: { twoStepOn: false }, $unset: { twoStep: '' } },
      { returnDocument: 'after', session },
    );
    if (!user) throw missing();
    await endSessions(userId, session);
    await audit({ action: 'two_step.removed', entity: 'User', entityId: userId });
    return user;
  });
}

export const accountSummary = (user) => ({
  id: user.id, name: user.name, email: user.email, role: user.role, status: user.status,
  mustChangePassword: Boolean(user.mustChangePassword), lastSignInAt: user.lastSignInAt ?? null,
  twoStep: Boolean(user.twoStepOn),
});
