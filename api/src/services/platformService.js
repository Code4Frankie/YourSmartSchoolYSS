import { OPEN_SCHOOL_STATUSES, School, SchoolRequest, User } from '../models/index.js';
import { conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { containing } from '../utils/text.js';
import { stillAllowed } from './accountService.js';
import { withAudit } from './auditService.js';
import { endSessions } from './sessionService.js';

/**
 * Creates a school and its first admin together. A school never exists
 * without someone who can sign in to it.
 */
export async function createSchool(context, { name, slug, adminEmail, adminPassword }) {
  const madeUp = adminPassword ? undefined : temporaryPassword();
  const passwordHash = await hashPassword(adminPassword ?? madeUp);
  try {
    return await withAudit(context, async (session, audit) => {
      await stillAllowed(context, session);
      const [school] = await School.create([{ name, slug }], { session });
      const [admin] = await User.create(
        [{ schoolId: school._id, email: adminEmail, passwordHash, role: 'school_admin', mustChangePassword: true }],
        { session },
      );
      await audit({ schoolId: school._id, action: 'school.created', entity: 'School', entityId: school._id });
      await audit({ schoolId: school._id, action: 'user.created', entity: 'User', entityId: admin._id });
      return { school, admin, temporaryPassword: madeUp };
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A school with that short name already exists.');
    throw err;
  }
}

export const schoolSummary = (school) => ({
  id: school.id, name: school.name, slug: school.slug, status: school.status, createdAt: school.createdAt,
});

export async function listSchools({ search, status, page, limit }) {
  const query = {};
  if (status) query.status = status;
  if (search) query.$or = [{ name: containing(search) }, { slug: containing(search) }];
  const [schools, total, counts, waiting] = await Promise.all([
    School.find(query).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    School.countDocuments(query),
    School.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    SchoolRequest.countDocuments({ status: 'pending' }),
  ]);
  return {
    schools: schools.map(schoolSummary), total, page, limit, counts: Object.fromEntries(counts.map((c) => [c._id, c.count])), waiting,
  };
}

export async function getSchool(schoolId) {
  const school = await School.findById(schoolId);
  if (!school) throw notFound('We could not find that school.');
  return school;
}

export async function listSchoolAdmins(schoolId) {
  await getSchool(schoolId);
  return User.find({ schoolId, role: 'school_admin' }).sort({ email: 1 });
}

/** Closing a school signs everyone in it out. Nothing is deleted. */
export async function setSchoolStatus(context, schoolId, status) {
  return withAudit({ ...context, schoolId }, async (session, audit) => {
    await stillAllowed(context, session);
    const school = await School.findById(schoolId).session(session);
    if (!school) throw notFound('We could not find that school.');
    const isOpen = (value) => OPEN_SCHOOL_STATUSES.includes(value);
    // Also set on reopening: a sign-in under way at the moment of closing
    // could otherwise leave a session that comes back to life.
    if (!isOpen(school.status) || !isOpen(status)) school.sessionsValidFrom = new Date();
    school.status = status;
    await school.save({ session });

    let count;
    if (!isOpen(status)) {
      const userIds = await User.distinct('_id', { schoolId }).session(session);
      count = await endSessions(userIds, session);
    }
    await audit({ action: `school.${status}`, entity: 'School', entityId: schoolId, changedFields: ['status'], count });
    return school;
  });
}
