import { mongoose, OPEN_SCHOOL_STATUSES, School, User } from '../models/index.js';
import { AppError, badRequest, signInRequired } from '../utils/errors.js';
import { checkPassword, hashPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { countFailure, notLocked } from './lockoutService.js';
import { describeAccount, endSessions, renewSession, startSession } from './sessionService.js';

// One answer for every failure: wrong password, unknown email, unknown or
// suspended school, suspended account, locked account.
const signInFailed = () => new AppError(
  401,
  'SIGN_IN_FAILED',
  'Those sign-in details did not work. Check them and try again. After several tries you may need to wait 15 minutes.',
);

// Lets the route look for a burst of failures.
const withAuditContext = (err, who) => Object.assign(err, { audit: who });

export async function login(env, context, { email, password, schoolSlug }) {
  const now = new Date();
  const school = schoolSlug
    ? await School.findOne({ slug: schoolSlug, status: { $in: OPEN_SCHOOL_STATUSES } }).lean()
    : null;

  // Without a school name only platform accounts can match. When nothing
  // matches, the same steps still run against an id that belongs to nobody,
  // so the time taken does not show whether an account or school exists.
  const nobody = new mongoose.Types.ObjectId();
  const schoolId = schoolSlug ? school?._id ?? nobody : null;
  const user = await User.findOne({ email, schoolId })
    .select('+passwordHash email name role status schoolId isTest mustChangePassword');

  const passwordOk = await checkPassword(password, user?.passwordHash);
  const testAccount = Boolean(user?.isTest || school?.isTest);
  const allowed = passwordOk && user.status === 'active' && (!testAccount || env.demoMode);
  const who = {
    ...context,
    actorId: user?._id ?? null,
    actorRole: user?.role ?? null,
    schoolId: school?._id ?? null,
    isTest: testAccount || undefined,
  };

  // The lock counter, the session and the audit entry are saved together.
  const tokens = await withAudit(who, async (session, audit) => {
    if (allowed) {
      // Refuses a correct password while the account is locked, and one that
      // was changed or reset while this sign-in was being checked.
      const { matchedCount } = await User.updateOne(
        { _id: user._id, status: 'active', passwordHash: user.passwordHash, ...notLocked(now) },
        { $set: { failedLogins: 0, lockedUntil: null, lastSignInAt: now } },
        { timestamps: false, session },
      );
      await audit({ action: matchedCount ? 'auth.signed_in' : 'auth.sign_in_failed' });
      return matchedCount ? startSession(env, user, session) : null;
    }
    const locked = await countFailure(passwordOk ? nobody : user?._id ?? nobody, now, session);
    await audit({ action: locked ? 'auth.account_locked' : 'auth.sign_in_failed' });
    return null;
  });

  if (!tokens) throw withAuditContext(signInFailed(), who);
  return { ...tokens, ...describeAccount({ user, school }) };
}

/** Swaps a renewal token for a new pair of tokens. */
export async function renew(env, context, request) {
  const { result, reused, busy } = await renewSession(env, request);
  if (result) return result;
  if (busy) throw new AppError(409, 'TRY_AGAIN', 'Please try that again.');
  if (reused) {
    const owner = await User.findById(reused.userId).select('role schoolId isTest').lean();
    const who = {
      ...context,
      actorId: reused.userId,
      actorRole: owner?.role ?? null,
      schoolId: owner?.schoolId ?? null,
      isTest: owner?.isTest,
    };
    const count = await withAudit(who, async (session, audit) => {
      const ended = await endSessions(reused.userId, session, { only: reused._id });
      if (ended) await audit({ action: 'auth.renewal_reused', entity: 'User', entityId: reused.userId });
      return ended;
    });
    if (count) throw Object.assign(signInRequired(), { reusedBy: who });
  }
  throw signInRequired();
}

export async function logout(context, user, { everywhere }) {
  await withAudit(context, async (session, audit) => {
    const count = await endSessions(user.userId, session, everywhere ? {} : { only: user.sessionId });
    await audit({ action: everywhere ? 'auth.signed_out_everywhere' : 'auth.signed_out', count });
  });
}

/**
 * Changes the person's own password. Every session ends, this one too, and
 * a new one starts, so a copied token stops working as well.
 */
export async function changePassword(env, context, user, { currentPassword, newPassword }) {
  const now = new Date();
  const wrong = () => badRequest(
    'Your current password is not right. After several tries you may need to wait 15 minutes.',
    'CURRENT_PASSWORD_WRONG',
  );
  const account = await User.findOne({ _id: user.userId, ...notLocked(now) }).select('+passwordHash isTest');
  if (!(await checkPassword(currentPassword, account?.passwordHash))) {
    await withAudit(context, async (session, audit) => {
      const locked = await countFailure(user.userId, now, session);
      await audit({ action: locked ? 'auth.account_locked' : 'auth.password_change_failed' });
    });
    throw withAuditContext(wrong(), context);
  }
  if (currentPassword === newPassword) throw badRequest('Choose a password you are not using now.', 'PASSWORD_UNCHANGED');

  const passwordHash = await hashPassword(newPassword);
  return withAudit(context, async (session, audit) => {
    // Checked again here, because wrong guesses sent at the same moment may
    // have locked the account, or an admin may have reset or suspended it.
    const { matchedCount } = await User.updateOne(
      { _id: user.userId, status: 'active', passwordHash: account.passwordHash, ...notLocked(new Date()) },
      { $set: { passwordHash, mustChangePassword: false, failedLogins: 0, lockedUntil: null } },
      { session },
    );
    if (!matchedCount) throw wrong();
    await endSessions(user.userId, session);
    await audit({ action: 'auth.password_changed', entity: 'User', entityId: user.userId });
    return startSession(env, account, session);
  });
}
