import { Attendance, AuditEntry, Class, School, Student, User } from '../models/index.js';

export const id = '001-initial-indexes';

/** Creates the uniqueness rules and the indexes that keep lists fast. */
export async function up() {
  for (const model of [School, User, Class, Student, Attendance, AuditEntry]) {
    await model.createIndexes();
  }
}
