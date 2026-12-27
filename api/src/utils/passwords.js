import { randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';

const COST = 12;

export const hashPassword = (password) => bcrypt.hash(password, COST);

// Compared against when no account matches, so a wrong email takes as long
// to answer as a wrong password.
const dummyHash = bcrypt.hashSync('no-account-has-this-password', COST);

export async function checkPassword(password, passwordHash) {
  const matches = await bcrypt.compare(password, passwordHash || dummyHash);
  return Boolean(passwordHash) && matches;
}

// No letters or digits that are easily mixed up when read aloud or copied.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** A random password an admin can read out, such as k7mq-xw3p-9rta-hd4n. */
export function temporaryPassword() {
  const group = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return Array.from({ length: 4 }, group).join('-');
}
