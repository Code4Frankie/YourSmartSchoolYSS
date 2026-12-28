import { PasswordReset, SchoolLogo } from '../models/index.js';

export const id = '008-logos-resets';

export async function up() {
  await PasswordReset.createIndexes();
  await SchoolLogo.createIndexes();
}
