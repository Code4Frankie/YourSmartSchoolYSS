import { createHash, randomBytes } from 'node:crypto';
import { OPEN_SCHOOL_STATUSES, PasswordReset, School, User } from '../models/index.js';
import { badRequest } from '../utils/errors.js';
import { hashPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { inBackground, sendEmail, webAddress } from './emailService.js';
import { endSessions } from './sessionService.js';

const MINUTES = 60;
const MOST_AN_HOUR = 3;
const hash = (text) => createHash('sha256').update(text).digest('hex');
const gone = () => badRequest('This link has run out or was used already. Ask for a new one.', 'LINK_GONE');
const auditOf = (context, user) => ({ ...context, actorId: user._id, actorRole: user.role, schoolId: user.schoolId });

/** The account a link may be for. Test accounts have invented addresses, so they never get one. */
async function openAccount(query) {
  const user = await User.findOne({ ...query, status: 'active', isTest: { $ne: true } }).select('+passwordHash email role schoolId twoStepOn').lean();
  if (!user) return null;
  const open = user.schoolId === null || await School.exists({ _id: user.schoolId, status: { $in: OPEN_SCHOOL_STATUSES } });
  return open ? user : null;
}

/** Sends a link if the account exists. The caller has been answered already, and learns nothing. */
export async function sendLink(context, { email, schoolSlug }) {
  const school = schoolSlug ? await School.findOne({ slug: schoolSlug }).select('name').lean() : null;
  if (schoolSlug && !school) return;
  const user = await openAccount({ email, schoolId: school?._id ?? null });
  if (!user) return;
  const token = randomBytes(32).toString('base64url');
  const sent = await withAudit(auditOf(context, user), async (session, audit) => {
    // Writing to the account makes requests sent at the same moment take turns, so each is counted.
    await User.updateOne({ _id: user._id }, { $set: { linkAskedAt: new Date() } }, { timestamps: false, session });
    const lastHour = { userId: user._id, createdAt: { $gt: new Date(Date.now() - 60 * 60_000) } };
    if (await PasswordReset.countDocuments(lastHour).session(session) >= MOST_AN_HOUR) return false;
    await PasswordReset.create([{
      userId: user._id, tokenHash: hash(token), mark: hash(user.passwordHash), expiresAt: new Date(Date.now() + MINUTES * 60_000),
    }], { session });
    await audit({ action: 'auth.link_sent', entity: 'User', entityId: user._id });
    return true;
  });
  if (!sent) return;
  await sendEmail([user.email], {
    subject: 'Choose a new password',
    text: `Someone asked for a new password for your account${school ? ` at ${school.name}` : ''}. If it was you, choose one here within ${MINUTES} minutes: ${webAddress(`/reset?code=${token}`)}\n\nIf it was not you, do nothing. Your password stays as it is.`,
  });
}

export async function finish(context, { token, newPassword }) {
  const link = await PasswordReset.findOne({ tokenHash: hash(token), usedAt: null, expiresAt: { $gt: new Date() } }).lean();
  const user = link && await openAccount({ _id: link.userId });
  if (!user || hash(user.passwordHash) !== link.mark) throw gone();
  const passwordHash = await hashPassword(newPassword);
  // With two-step sign-in the lock also limits guesses of the code, which this link does not prove.
  const unlock = user.twoStepOn ? {} : { failedLogins: 0, lockedUntil: null };
  await withAudit(auditOf(context, user), async (session, audit) => {
    const { matchedCount: unused } = await PasswordReset.updateOne({ _id: link._id, usedAt: null }, { $set: { usedAt: new Date() } }, { session });
    const { matchedCount } = await User.updateOne(
      { _id: user._id, status: 'active', passwordHash: user.passwordHash, twoStepOn: user.twoStepOn ? true : { $ne: true } },
      { $set: { passwordHash, mustChangePassword: false, ...unlock } },
      { session },
    );
    if (!unused || !matchedCount) throw gone();
    await endSessions(user._id, session);
    await audit({ action: 'auth.password_changed_by_link', entity: 'User', entityId: user._id });
  });
  inBackground(() => sendEmail([user.email], {
    subject: 'Your password was changed',
    text: 'Your password was changed with a link from your email. If it was not you, tell your school office straight away, or a super admin if you are on the platform team.',
  }));
}
