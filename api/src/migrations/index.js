import { mongoose } from '../config/database.js';
import * as initialIndexes from './001-initial-indexes.js';
import * as sessionsAlerts from './002-sessions-alerts.js';
import * as academicYears from './003-academic-years.js';
import * as results from './004-results.js';
import * as parents from './005-parents.js';
import * as fees from './006-fees.js';
import * as schoolRequests from './007-school-requests.js';
import * as logosResets from './008-logos-resets.js';

/**
 * Migrations run in order, once each. Every migration must also be safe to
 * run twice, because two servers may start at the same moment.
 */
export const migrations = [initialIndexes, sessionsAlerts, academicYears, results, parents, fees, schoolRequests, logosResets];

export async function runMigrations() {
  const done = mongoose.connection.collection('migrations');
  const applied = [];
  for (const migration of migrations) {
    if (await done.findOne({ _id: migration.id })) continue;
    await migration.up();
    await done.updateOne({ _id: migration.id }, { $setOnInsert: { at: new Date() } }, { upsert: true });
    applied.push(migration.id);
  }
  return applied;
}
