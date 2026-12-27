import { createHash, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';

const COST = 12;

export const hashPassword = (password) => bcrypt.hash(password, COST);

// Compared against when no account matches, so a wrong email takes as long
// to answer as a wrong password.
const dummyHash = bcrypt.hashSync('no-account-has-this-password', COST);

export async function checkPassword(password, passwordHash) {
  // An imported account has a quicker hash. The full work is done beside it,
  // so the time taken does not show that the account exists.
  const quick = passwordHash && bcrypt.getRounds(passwordHash) < COST;
  const [matches] = await Promise.all([
    bcrypt.compare(password, passwordHash || dummyHash),
    quick && bcrypt.compare(password, dummyHash),
  ]);
  return Boolean(passwordHash) && matches;
}

/**
 * For temporary passwords made by temporaryPassword() only. They are random
 * and far too long to guess, so a quick hash is safe, and a file with 500
 * people does not keep the server busy for a minute.
 */
export const hashTemporary = (password) => bcrypt.hash(password, 8);

// No letters or digits that are easily mixed up when read aloud or copied.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** A code that is easy to copy, made from a random key. The same key always gives the same code. */
export function codeFrom(key) {
  const letters = [...createHash('sha256').update(key).digest().subarray(0, 16)].map((byte) => LETTERS[byte % LETTERS.length]).join('');
  return letters.match(/.{4}/g).join('-');
}

/** A random password an admin can read out, such as k7mq-xw3p-9rta-hd4n. */
export function temporaryPassword() {
  const group = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return Array.from({ length: 4 }, group).join('-');
}
