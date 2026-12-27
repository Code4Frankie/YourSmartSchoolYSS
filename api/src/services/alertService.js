import { describeError } from '../config/logger.js';
import { Alert, AuditEntry, PLATFORM_ROLES, SchoolRequest } from '../models/index.js';
import { notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';

const WINDOW_MS = 15 * 60_000;
const FAILURES_FROM_ONE_ADDRESS = 10;
const LOCKED_IN_ONE_SCHOOL = 3;
const ROWS_TAKEN_OUT = 100;
const SCHOOLS_WAITING = 50;
const DAY_MS = 24 * 60 * 60_000;
const WHOLE_LISTS = ['students.exported', 'parents.exported'];
const FAILURES = ['auth.sign_in_failed', 'auth.account_locked', 'auth.password_change_failed'];

/** Waits for alert work. A problem there is logged, and never changes the answer. */
export const quietly = (req, work) => work.catch((err) => {
  req.log.error({ requestId: req.requestId, err: describeError(err) }, 'alert failed');
});

/**
 * Raises an alert. A burst that already has one keeps it, with a higher
 * count, and the alert opens again if someone had marked it as seen.
 */
export async function raiseAlert(log, { kind, key, count = 1, schoolId = null, sourceRef = null, isTest }) {
  const period = Math.floor(Date.now() / WINDOW_MS);
  const burst = { kind, key: String(key), period };
  const { matchedCount } = await Alert.updateOne(
    { ...burst, count: { $lt: count } },
    { $set: { count, status: 'open' } },
  );
  if (!matchedCount) {
    await Alert.updateOne(
      burst,
      { $setOnInsert: { count, schoolId, sourceRef, status: 'open', ...(isTest && { isTest }) } },
      { upsert: true },
    );
  }
  log.warn({ alert: kind, schoolId: schoolId ?? undefined, sourceRef, count }, 'security alert');
}

/** Warns the super admin, once a day, when many schools wait for an answer. */
export async function checkWaitingSchools(log) {
  const count = await SchoolRequest.countDocuments({ status: 'pending' });
  if (count < SCHOOLS_WAITING) return;
  if (await Alert.exists({ kind: 'many_signups', at: { $gt: new Date(Date.now() - DAY_MS) } })) return;
  await raiseAlert(log, { kind: 'many_signups', key: 'platform', count });
}

/** Looks for a burst after each wrong password. */
export async function checkFailedSignIn(log, { sourceRef, schoolId, actorRole, requestId, isTest }) {
  const at = { $gte: new Date(Date.now() - WINDOW_MS) };
  const [failures, locked, lockedNow] = await Promise.all([
    AuditEntry.countDocuments({ action: { $in: FAILURES }, sourceRef, at }),
    AuditEntry.countDocuments({ action: 'auth.account_locked', schoolId, at }),
    AuditEntry.exists({ action: 'auth.account_locked', requestId, at }),
  ]);
  if (failures >= FAILURES_FROM_ONE_ADDRESS) {
    await raiseAlert(log, { kind: 'failed_sign_ins', key: sourceRef, count: failures, sourceRef });
  }
  if (schoolId && locked >= LOCKED_IN_ONE_SCHOOL) {
    await raiseAlert(log, { kind: 'accounts_locked', key: schoolId, count: locked, schoolId, isTest });
  }
  if (lockedNow && [...PLATFORM_ROLES, 'school_admin'].includes(actorRole)) {
    await raiseAlert(log, { kind: 'admin_locked', key: requestId, schoolId, sourceRef, isTest });
  }
}

/**
 * Tells the school when one person takes out a lot of data in a day, or
 * everyone's contact details, however small the school is.
 */
export async function checkExports(log, { schoolId, actorId, sourceRef, isTest }) {
  const at = { $gte: new Date(Date.now() - DAY_MS) };
  const taken = await AuditEntry.find({ schoolId, actorId, action: /\.exported$/, at }).select('action count').lean();
  const count = taken.reduce((sum, e) => sum + e.count, 0);
  const everyone = taken.some((e) => WHOLE_LISTS.includes(e.action) && e.count > 0);
  if (everyone || count >= ROWS_TAKEN_OUT) await raiseAlert(log, { kind: 'bulk_export', key: actorId, count, schoolId, sourceRef, isTest });
}

/** `scope` is { schoolId } for a school, or {} for the platform. */
export async function listAlerts(scope, { status, page, limit }) {
  const query = { ...scope, ...(status && { status }) };
  const [alerts, total] = await Promise.all([
    Alert.find(query).sort({ at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Alert.countDocuments(query),
  ]);
  return { alerts, total, page, limit };
}

export async function markAlertSeen(context, scope, alertId) {
  return withAudit(context, async (session, audit) => {
    const alert = await Alert.findOneAndUpdate(
      { _id: alertId, ...scope },
      { $set: { status: 'seen', seenBy: context.actorId } },
      { returnDocument: 'after', session },
    );
    if (!alert) throw notFound('We could not find that alert.');
    await audit({ action: 'alert.seen', entity: 'Alert', entityId: alert._id });
    return alert;
  });
}
