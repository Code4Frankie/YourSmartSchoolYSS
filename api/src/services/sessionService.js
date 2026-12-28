import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { OPEN_SCHOOL_STATUSES, PLATFORM_ROLES, School, Session, User } from '../models/index.js';
import { signToken } from './tokenService.js';

// Keyed with JWT_SECRET, so changing that setting ends every session.
const hash = (env, secret) => createHmac('sha256', env.jwtSecret).update(`session:${secret}`).digest('hex');
const same = (a, b) => Boolean(a && b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Loads an account and its school if both may be used right now. Answers
 * null for anything suspended, or test accounts outside demo mode.
 */
export async function loadAccount(env, userId) {
  const user = await User.findOne({ _id: userId, status: 'active' })
    .select('name email role schoolId isTest mustChangePassword twoStepOn').lean();
  if (!user || (user.isTest && !env.demoMode)) return null;
  // Only the platform's own team may have no school. Anything else is refused.
  if (PLATFORM_ROLES.includes(user.role) !== (user.schoolId === null)) return null;
  if (!user.schoolId) return { user, school: null };

  const school = await School.findOne({ _id: user.schoolId, status: { $in: OPEN_SCHOOL_STATUSES } });
  if (!school || (school.isTest && !env.demoMode)) return null;
  return { user, school };
}

/** What the web app needs to know about the signed-in person. */
export function describeAccount({ user, school }) {
  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      mustChangePassword: Boolean(user.mustChangePassword),
      twoStep: Boolean(user.twoStepOn),
    },
    school: school ? { name: school.name, slug: school.slug, profile: school.profile?.version ?? null } : null,
  };
}

const newSecret = (bytes) => randomBytes(bytes).toString('base64url');
const startedBeforeClosure = (session, school) => (
  Boolean(school?.sessionsValidFrom) && session.createdAt < school.sessionsValidFrom
);

const tokens = (env, session, family, secret) => ({
  token: signToken(env, session.userId, session._id),
  expiresInMinutes: env.jwtMinutes,
  renewalToken: `${session._id}.${family}.${secret}`,
  sessionEndsAt: session.expiresAt,
});

export async function startSession(env, user, dbSession) {
  const family = newSecret(16);
  const secret = newSecret(32);
  const now = new Date();
  const [session] = await Session.create([{
    userId: user._id,
    familyHash: hash(env, family),
    renewalHash: hash(env, secret),
    renewedAt: now,
    expiresAt: new Date(now.getTime() + env.sessionHours * 3_600_000),
    isTest: user.isTest,
  }], { session: dbSession });
  return tokens(env, session, family, secret);
}

/** Loads the account behind a session, or null if either may not be used. */
export async function openSession(env, { sessionId, userId }) {
  const [session, account] = await Promise.all([
    Session.findOne({ _id: sessionId, userId, endedAt: null, expiresAt: { $gt: new Date() } }).lean(),
    loadAccount(env, userId),
  ]);
  return session && account && !startedBeforeClosure(session, account.school) ? account : null;
}

/**
 * Swaps a renewal token for the next one. The app makes up a random part
 * and sends it along, so if the answer is lost on a poor connection it can
 * send exactly the same request again, however much later. An older token
 * with a different random part means someone else holds a copy, so the
 * session is ended for everyone.
 *
 * Answers { result }, { reused: session } or {}.
 */
export async function renewSession(env, { renewalToken, nextSecret }) {
  const [sessionId, family, given] = renewalToken.split('.');
  const givenHash = hash(env, given);
  const now = new Date();
  const session = await Session.findOne({ _id: sessionId, endedAt: null, expiresAt: { $gt: now } }).lean();
  if (!session || !same(hash(env, family), session.familyHash)) return {};

  const isCurrent = same(givenHash, session.renewalHash);
  const isPrevious = same(givenHash, session.previousHash);
  // The token being spent is mixed in. Otherwise a thief could choose a secret
  // already in use, put the session back as it was, and never be noticed.
  const next = createHash('sha256').update(`${given}.${nextSecret}`).digest('base64url');
  const nextHash = hash(env, next);
  const answerWasLost = isPrevious && same(nextHash, session.renewalHash);
  if (!isCurrent && !answerWasLost) return { reused: session };

  const account = await loadAccount(env, session.userId);
  if (!account || startedBeforeClosure(session, account.school)) return {};

  if (isCurrent) {
    const { matchedCount } = await Session.updateOne(
      { _id: session._id, endedAt: null, renewalHash: session.renewalHash },
      { $set: { renewalHash: nextHash, previousHash: givenHash, renewedAt: now } },
    );
    if (!matchedCount) return { busy: true };
  }
  return { result: { ...tokens(env, session, family, next), ...describeAccount(account) } };
}

/** Ends sessions. Pass `only` to end just one device's, or `except` to keep one. */
export async function endSessions(userIds, dbSession, { only, except } = {}) {
  const query = { userId: { $in: [userIds].flat() }, endedAt: null };
  if (only) query._id = only;
  if (except) query._id = { $ne: except };
  const { modifiedCount } = await Session.updateMany(query, { $set: { endedAt: new Date() } }, { session: dbSession });
  return modifiedCount;
}
