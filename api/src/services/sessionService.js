import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { OPEN_SCHOOL_STATUSES, School, Session, User } from '../models/index.js';
import { signToken } from './tokenService.js';

const GRACE_MS = 60_000;
const hash = (secret) => createHash('sha256').update(secret).digest('hex');
const same = (a, b) => Boolean(a && b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Loads an account and its school if both may be used right now. Answers
 * null for anything suspended, or test accounts outside demo mode.
 */
export async function loadAccount(env, userId) {
  const user = await User.findOne({ _id: userId, status: 'active' })
    .select('name email role schoolId isTest mustChangePassword').lean();
  if (!user || (user.isTest && !env.demoMode)) return null;
  // Only a platform admin may have no school. Anything else is refused.
  if ((user.role === 'platform_admin') !== (user.schoolId === null)) return null;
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
    },
    school: school ? { name: school.name, slug: school.slug } : null,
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
    familyHash: hash(family),
    renewalHash: hash(secret),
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
 * Swaps a renewal token for a new pair. Each works once. An older one used
 * again suggests a copy was stolen, so the session is ended for everyone
 * holding it. Only the one before is allowed, for a minute, in case an
 * answer was lost. The app must therefore renew one request at a time.
 *
 * Answers { result }, { reused: session } or {}.
 */
export async function renewSession(env, renewalToken) {
  const [sessionId, family, given] = renewalToken.split('.');
  const givenHash = hash(given);
  const now = new Date();
  const session = await Session.findOne({ _id: sessionId, endedAt: null, expiresAt: { $gt: now } }).lean();
  if (!session || !same(hash(family), session.familyHash)) return {};

  const isCurrent = same(givenHash, session.renewalHash);
  const isPrevious = same(givenHash, session.previousHash);
  const answerWasLost = isPrevious && now - session.renewedAt <= GRACE_MS;
  if (!isCurrent && !answerWasLost) return { reused: session };

  const account = await loadAccount(env, session.userId);
  if (!account || startedBeforeClosure(session, account.school)) return {};

  const secret = newSecret(32);
  const renewed = await Session.findOneAndUpdate(
    { _id: session._id, endedAt: null, renewalHash: session.renewalHash },
    { $set: { renewalHash: hash(secret), previousHash: givenHash, renewedAt: isCurrent ? now : session.renewedAt } },
    { returnDocument: 'after' },
  ).lean();
  if (!renewed) return { busy: true };
  return { result: { ...tokens(env, renewed, family, secret), ...describeAccount(account) } };
}

/** Ends sessions. Pass `only` to end just one device's. */
export async function endSessions(userIds, dbSession, { only } = {}) {
  const query = { userId: { $in: [userIds].flat() }, endedAt: null };
  if (only) query._id = only;
  const { modifiedCount } = await Session.updateMany(query, { $set: { endedAt: new Date() } }, { session: dbSession });
  return modifiedCount;
}
