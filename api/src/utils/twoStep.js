import {
  createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual,
} from 'node:crypto';
import { temporaryPassword } from './passwords.js';

/** Codes from an authenticator app: six digits that change every 30 seconds (RFC 6238). */
const STEP_MS = 30_000;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function toBase32(bytes) {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{1,5}/g).map((five) => BASE32[parseInt(five.padEnd(5, '0'), 2)]).join('');
}

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  const at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const stepNow = (now = Date.now()) => Math.floor(now / STEP_MS);

/** The step a code belongs to, or null. A clock may be half a minute off. */
export function findStep(secret, code, now = Date.now()) {
  const step = stepNow(now);
  return [step, step - 1, step + 1].find((s) => timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) ?? null;
}

export const newSecret = () => randomBytes(20);
const keyOf = (env) => Buffer.from(hkdfSync('sha256', env.jwtSecret, '', 'yss two-step', 32));

/** Scrambles a secret for one account, so a copy of the database cannot make codes. */
export function seal(env, userId, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(env), iv).setAAD(Buffer.from(String(userId)));
  return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString('base64');
}

/** Null when it was sealed for someone else, or before JWT_SECRET changed. */
export function unseal(env, userId, sealed) {
  try {
    const all = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', keyOf(env), all.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(String(userId)));
    decipher.setAuthTag(all.subarray(-16));
    return Buffer.concat([decipher.update(all.subarray(12, -16)), decipher.final()]);
  } catch {
    return null;
  }
}

/** Backup codes are random and long, so a quick hash is enough. */
export const newBackupCodes = () => Array.from({ length: 8 }, () => temporaryPassword().slice(0, 14));
export const hashBackupCode = (code) => createHash('sha256').update(`backup:${code}`).digest('hex');
