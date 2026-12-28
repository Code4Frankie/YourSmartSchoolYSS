import qrcode from 'qrcode-generator';
import { User } from '../models/index.js';
import { AppError, badRequest } from '../utils/errors.js';
import {
  findStep, hashBackupCode, newBackupCodes, newSecret, seal, toBase32, unseal,
} from '../utils/twoStep.js';
import { withAudit } from './auditService.js';
import { countFailure, notLocked } from './lockoutService.js';
import { endSessions } from './sessionService.js';

const wrongCode = () => badRequest('That code did not work. Wait for the next one in your app and try again. After several tries you may need to wait 15 minutes.', 'CODE_WRONG');

/**
 * Checks a code for an account loaded with its `twoStep`. Answers what must
 * still be true, and what to change, when it is used: each code works once.
 */
export function checkCode(env, user, code) {
  if (/^\d{6}$/.test(code)) {
    const secret = unseal(env, user._id, user.twoStep?.secret ?? '');
    const step = secret && findStep(secret, code);
    return step ? { filter: { 'twoStep.lastStep': { $lt: step } }, change: { $set: { 'twoStep.lastStep': step } } } : null;
  }
  const hash = hashBackupCode(code);
  if (!user.twoStep?.backupCodes?.includes(hash)) return null;
  return { filter: { 'twoStep.backupCodes': hash }, change: { $pull: { 'twoStep.backupCodes': hash } } };
}

async function failed(context, userId) {
  await withAudit(context, async (session, audit) => {
    const locked = await countFailure(userId, new Date(), session);
    await audit({ action: locked ? 'auth.account_locked' : 'auth.code_failed' });
  });
  return Object.assign(wrongCode(), { audit: context });
}

/** Step one of turning it on: a secret for the person's app, not in use yet. */
export async function prepare(env, userId, email) {
  const secret = newSecret();
  const { matchedCount } = await User.updateOne(
    { _id: userId, twoStepOn: { $ne: true } }, { $set: { 'twoStep.pending': seal(env, userId, secret) } }, { timestamps: false },
  );
  if (!matchedCount) throw new AppError(409, 'ALREADY_ON', 'Two-step sign-in is already on.');
  const key = toBase32(secret);
  const address = `otpauth://totp/YSS:${encodeURIComponent(email)}?secret=${key}&issuer=YSS`;
  const qr = qrcode(0, 'M');
  qr.addData(address);
  qr.make();
  const size = qr.getModuleCount();
  const picture = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (__, x) => (qr.isDark(y, x) ? '1' : '0')).join(''));
  return { key, address, picture };
}

/** Step two: a code shows that the app works. Every other device is signed out. */
export async function turnOn(env, context, { userId, sessionId }, code) {
  const user = await User.findOne({ _id: userId, twoStepOn: { $ne: true }, ...notLocked(new Date()) }).select('+twoStep').lean();
  const pending = user?.twoStep?.pending;
  const secret = pending && unseal(env, userId, pending);
  const step = secret && findStep(secret, code);
  if (!step) throw await failed(context, userId);
  const backupCodes = newBackupCodes();
  await withAudit(context, async (session, audit) => {
    const { matchedCount } = await User.updateOne(
      { _id: userId, twoStepOn: { $ne: true }, 'twoStep.pending': pending },
      { $set: { twoStepOn: true, twoStep: { secret: pending, lastStep: step, backupCodes: backupCodes.map(hashBackupCode) } } },
      { session },
    );
    if (!matchedCount) throw new AppError(409, 'TRY_AGAIN', 'Please start again.');
    await endSessions(userId, session, { except: sessionId });
    await audit({ action: 'two_step.on', entity: 'User', entityId: userId });
  });
  return backupCodes;
}

/** Needs a code too, so someone who finds the app open cannot turn it off. */
export async function turnOff(env, context, { userId }, code) {
  const user = await User.findOne({ _id: userId, twoStepOn: true, ...notLocked(new Date()) }).select('+twoStep').lean();
  const proof = user && checkCode(env, user, code);
  if (!proof) throw await failed(context, userId);
  await withAudit(context, async (session, audit) => {
    const { matchedCount } = await User.updateOne(
      { _id: userId, twoStepOn: true, ...proof.filter }, { $set: { twoStepOn: false }, $unset: { twoStep: '' } }, { session },
    );
    if (!matchedCount) throw wrongCode();
    await audit({ action: 'two_step.off', entity: 'User', entityId: userId });
  });
}
