import { describeError } from '../config/logger.js';
import { Alert, AuditEntry, PLATFORM_ROLES, SCHOOLS_TEAM, SchoolRequest, User } from '../models/index.js';
import { notFound } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { emailIsOn, inBackground, sendEmail, webAddress } from './emailService.js';

const WINDOW_MS = 15 * 60_000;
const FAILURES_FROM_ONE_ADDRESS = 10;
const LOCKED_IN_ONE_SCHOOL = 3;
const ROWS_TAKEN_OUT = 100;
const SCHOOLS_WAITING = 50;
const DAY_MS = 24 * 60 * 60_000;
const WHOLE_LISTS = ['students.exported', 'parents.exported'];
const FAILURES = ['auth.sign_in_failed', 'auth.account_locked', 'auth.password_change_failed', 'auth.code_failed'];

const HOUR_MS = 60 * 60_000;
// What an email about each alert is called. The details stay in the app.
const TITLES = {
  failed_sign_ins: 'Many failed sign-ins from one place',
  accounts_locked: 'Several accounts were locked',
  admin_locked: 'An admin account was locked',
  admin_password_reset: "The platform reset an admin's password",
  two_step_off: "The platform turned off an admin's two-step sign-in",
  session_reused: 'A copied sign-in was stopped',
  bulk_export: 'A lot of data was taken out',
  many_signups: 'Many schools are waiting for an answer',
  team_changed: 'The platform team changed',
};

/** Emails the admins who can see an alert, at most once an hour for each kind. */
async function emailAlert({ _id, kind, schoolId, isTest }) {
  if (isTest) return;
  const recent = { kind, schoolId, emailedAt: { $gt: new Date(Date.now() - HOUR_MS) } };
  if (await Alert.exists(recent)) return;
  await Alert.updateOne({ _id }, { $set: { emailedAt: new Date() } });
  const admins = await User.find({ schoolId, role: schoolId ? 'school_admin' : 'platform_admin', status: 'active', isTest: { $ne: true } }).select('email').lean();
  await sendEmail(admins.map((a) => a.email), {
    subject: `Security alert: ${TITLES[kind]}`,
    text: `${TITLES[kind]}.\n\nSign in and open Alerts to see what to do: ${webAddress('/alerts')}\n\nYou get at most one email an hour about the same kind of alert.`,
  });
}

let lastRequestEmail = 0;
/** Tells the people who let schools in, at most once an hour. */
export function emailSchoolRequest() {
  if (!emailIsOn() || Date.now() - lastRequestEmail < HOUR_MS) return;
  lastRequestEmail = Date.now();
  inBackground(async () => {
    const team = await User.find({ schoolId: null, role: { $in: SCHOOLS_TEAM }, status: 'active' }).select('email').lean();
    await sendEmail(team.map((a) => a.email), {
      subject: 'A school asks to join',
      text: `A school has asked to join. See who it is, and call before you let it in: ${webAddress('/requests')}\n\nYou get at most one of these emails an hour, so more schools may be waiting.`,
    });
  });
}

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
    const { upsertedId } = await Alert.updateOne(
      burst,
      { $setOnInsert: { count, schoolId, sourceRef, status: 'open', ...(isTest && { isTest }) } },
      { upsert: true },
    );
    if (upsertedId && emailIsOn()) inBackground(() => emailAlert({ _id: upsertedId, kind, schoolId, isTest }));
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
