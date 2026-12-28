import { PLATFORM_ROLES, User } from '../models/index.js';
import { AppError, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { removeTwoStep, resetPassword, setAccountStatus, stillAllowed } from './accountService.js';
import { withAudit } from './auditService.js';
import { endSessions } from './sessionService.js';

const TEAM = { schoolId: null, role: { $in: PLATFORM_ROLES } };

// One super admin always remains: see stillAllowed.
const stillInCharge = (context) => (session) => stillAllowed(context, session, ['platform_admin']);
// Kept as the action, so that the audit log shows which role it was.
const MADE = { platform_admin: 'team.made_super_admin', platform_schools: 'team.made_schools_admin', platform_support: 'team.made_support' };

function notYourself(context, userId) {
  if (String(context.actorId) === String(userId)) {
    throw new AppError(409, 'OWN_ACCOUNT', 'You cannot do this to your own account. Ask another super admin.');
  }
}

export const listTeam = () => User.find(TEAM).sort({ createdAt: 1, _id: 1 });

export async function addTeamMember(context, { name, email, role }) {
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  try {
    return await withAudit(context, async (session, audit) => {
      await stillInCharge(context)(session);
      const [member] = await User.create([{ schoolId: null, name, email, role, passwordHash, mustChangePassword: true }], { session });
      await audit({ action: 'team.added', entity: 'User', entityId: member._id });
      await audit({ action: MADE[role], entity: 'User', entityId: member._id });
      return { member, temporaryPassword: password };
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('Someone on the team already has that email.');
    throw err;
  }
}

/** Gives a person another role. They sign in again, so their menu fits it. */
export async function changeRole(context, userId, role) {
  notYourself(context, userId);
  return withAudit(context, async (session, audit) => {
    await stillInCharge(context)(session);
    const member = await User.findOneAndUpdate({ _id: userId, ...TEAM }, { $set: { role } }, { returnDocument: 'after', session });
    if (!member) throw notFound('We could not find that account.');
    await endSessions(userId, session);
    await audit({ action: MADE[role], entity: 'User', entityId: userId, changedFields: ['role'] });
    return member;
  });
}

const one = (context, userId) => ({ schoolId: null, userId, roles: PLATFORM_ROLES, check: stillInCharge(context) });

export async function resetTeamPassword(context, userId) {
  notYourself(context, userId);
  return resetPassword(context, one(context, userId));
}

export async function setTeamStatus(context, userId, status) {
  notYourself(context, userId);
  return setAccountStatus(context, { ...one(context, userId), status });
}

export async function removeTeamTwoStep(context, userId) {
  notYourself(context, userId);
  return removeTwoStep(context, one(context, userId));
}
