import { AuditEntry, mongoose, User } from '../models/index.js';

/** Adds one audit entry. Pass ids, field names and counts, never values. */
export async function writeAudit(context, entry, session = null) {
  await AuditEntry.create([{ ...context, ...entry }], { session });
}

/**
 * Runs a change and its audit entry together: both are saved, or neither is.
 * `work` receives the session and a function that records the entry.
 */
export async function withAudit(context, work) {
  return mongoose.connection.transaction(async (session) => (
    work(session, (entry) => writeAudit(context, entry, session))
  ));
}

// Nigeria is one hour ahead of UTC all year.
const startOfDay = (date) => new Date(`${date}T00:00:00+01:00`);
const DAY_MS = 86_400_000;

/**
 * Reads the audit trail, newest first. `scope` is { schoolId } for a school,
 * or {} for the platform. Names are looked up only now, for the screen, and
 * only for the people in `namesOf`. They are never stored in the trail.
 */
export async function listAudit(scope, { action, actorId, entityId, from, to, page, limit }, { namesOf }) {
  const query = { ...scope };
  if (action) query.action = action;
  if (actorId) query.actorId = actorId;
  if (entityId) query.entityId = entityId;
  if (from) query.at = { $gte: startOfDay(from) };
  if (to) query.at = { ...query.at, $lt: new Date(startOfDay(to).getTime() + DAY_MS) };

  const [entries, total] = await Promise.all([
    AuditEntry.find(query).sort({ at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditEntry.countDocuments(query),
  ]);

  const names = new Map();
  const people = entries.flatMap((e) => [e.actorId, e.entity === 'User' && e.entityId]);
  const ids = [...new Set(people.filter(Boolean).map(String))];
  for (const user of await User.find({ _id: { $in: ids }, ...namesOf }).select('name email').lean()) {
    names.set(String(user._id), user.name || user.email);
  }
  return {
    entries: entries.map((e) => ({
      id: String(e._id),
      at: e.at,
      action: e.action,
      actor: e.actorId ? { id: String(e.actorId), role: e.actorRole, name: names.get(String(e.actorId)) ?? null } : null,
      entity: e.entity ? { type: e.entity, id: e.entityId ? String(e.entityId) : null, name: names.get(String(e.entityId)) ?? null } : null,
      schoolId: e.schoolId ? String(e.schoolId) : null,
      changedFields: e.changedFields ?? [],
      count: e.count ?? null,
      sourceRef: e.sourceRef,
      requestId: e.requestId,
    })),
    total,
    page,
    limit,
  };
}
