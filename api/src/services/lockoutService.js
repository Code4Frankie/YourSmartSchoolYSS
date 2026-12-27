import { User } from '../models/index.js';

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

/** Matches an account that is not locked right now. */
export const notLocked = (now) => ({ $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] });

/**
 * Counts one wrong password, in one step, so tries sent at the same moment
 * all count. Answers whether this one locked the account.
 */
export async function countFailure(userId, now, session) {
  const lockEnd = new Date(now.getTime() + LOCK_MINUTES * 60_000);
  const failures = { $add: [{ $ifNull: ['$failedLogins', 0] }, 1] };
  const user = await User.findOneAndUpdate(
    { _id: userId, ...notLocked(now) },
    [{
      $set: {
        failedLogins: { $cond: [{ $gte: [failures, MAX_FAILURES] }, 0, failures] },
        lockedUntil: { $cond: [{ $gte: [failures, MAX_FAILURES] }, lockEnd, null] },
      },
    }],
    { returnDocument: 'after', updatePipeline: true, timestamps: false, session },
  ).select('+lockedUntil');
  return Boolean(user?.lockedUntil);
}
