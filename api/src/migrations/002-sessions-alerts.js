import { Alert, AuditEntry, Session } from '../models/index.js';

export const id = '002-sessions-alerts';

export async function up() {
  for (const model of [Session, Alert, AuditEntry]) await model.createIndexes();
}
