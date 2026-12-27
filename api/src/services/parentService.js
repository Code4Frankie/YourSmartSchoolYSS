import { Class, Consent, ParentLink, Student, User } from '../models/index.js';
import { AppError, badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { containing } from '../utils/text.js';
import { accountSummary } from './accountService.js';
import { withAudit } from './auditService.js';

/**
 * The version of the consent wording shown to parents. Change it, and the one
 * in the web app (views/family.js), whenever the wording changes. It is a
 * draft until a qualified person has approved it.
 */
export const CONSENT_WORDING = '2026-12-draft';

const missingStudent = () => notFound('We could not find that student.');
const byName = { lastName: 1, firstName: 1, _id: 1 };

async function requireStudent(schoolId, studentId, session = null) {
  const student = await Student.findOne({ _id: studentId, schoolId }).session(session).lean();
  if (!student) throw missingStudent();
  return student;
}

/** Parent accounts with their children, for the school admin. */
export async function listParents(schoolId, { search, page, limit }) {
  const query = { schoolId, role: 'parent' };
  if (search) query.$or = [{ name: containing(search) }, { email: containing(search) }];
  const [parents, total] = await Promise.all([
    User.find(query).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(query),
  ]);
  const links = await ParentLink.find({ schoolId, parentId: { $in: parents.map((p) => p._id) } }).lean();
  const students = await Student.find({ schoolId, _id: { $in: links.map((l) => l.studentId) } })
    .select('firstName lastName').sort(byName).lean();
  return {
    parents: parents.map((parent) => {
      const own = new Set(links.filter((l) => String(l.parentId) === parent.id).map((l) => String(l.studentId)));
      return {
        ...accountSummary(parent),
        children: students.filter((s) => own.has(String(s._id)))
          .map((s) => ({ id: String(s._id), firstName: s.firstName, lastName: s.lastName })),
      };
    }),
    total,
    page,
    limit,
  };
}

/** A student's parents, and every consent decision, for the school admin. */
export async function getFamily(schoolId, studentId) {
  await requireStudent(schoolId, studentId);
  const [links, consents] = await Promise.all([
    ParentLink.find({ schoolId, studentId }).lean(),
    Consent.find({ schoolId, studentId }).sort({ at: -1, _id: -1 }).lean(),
  ]);
  const [parents, people] = await Promise.all([
    User.find({ schoolId, role: 'parent', _id: { $in: links.map((l) => l.parentId) } }).sort({ name: 1, _id: 1 }),
    User.find({ schoolId, _id: { $in: consents.map((c) => c.recordedBy) } }).select('name').lean(),
  ]);
  const nameOf = new Map(people.map((p) => [String(p._id), p.name ?? null]));
  return {
    parents: parents.map(accountSummary),
    consent: consents.map((c) => ({
      decision: c.decision, how: c.how, wording: c.wording, at: c.at, by: nameOf.get(String(c.recordedBy)) ?? null,
    })),
  };
}

/**
 * Links a parent to a student: an existing account by its id, or a new one by
 * name and email. An email that is already used is refused, so the admin sees
 * whose account it is before anyone is given access to a child.
 */
export async function linkParent(context, schoolId, studentId, { parentId, name, email }) {
  await requireStudent(schoolId, studentId);
  const password = parentId ? undefined : temporaryPassword();
  const passwordHash = password && await hashPassword(password);
  try {
    return await withAudit(context, async (session, audit) => {
      let parent;
      if (parentId) {
        parent = await User.findOne({ _id: parentId, schoolId, role: 'parent' }).session(session);
        if (!parent) throw badRequest('That parent was not found in your school.');
      } else {
        const known = await User.findOne({ schoolId, email }).select('role').session(session).lean();
        if (known?.role === 'parent') throw new AppError(409, 'PARENT_EXISTS', 'A parent in your school already uses that email.');
        if (known) throw conflict('Someone on your staff uses that email. A parent account needs a different one.');
        [parent] = await User.create(
          [{ schoolId, name, email, passwordHash, role: 'parent', mustChangePassword: true, isTest: context.isTest }], { session },
        );
        await audit({ action: 'user.created', entity: 'User', entityId: parent._id });
      }
      await ParentLink.create([{ schoolId, parentId: parent._id, studentId, isTest: context.isTest }], { session });
      await audit({ action: 'parent.linked', entity: 'Student', entityId: studentId });
      return { parent: accountSummary(parent), temporaryPassword: password };
    });
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw parentId ? conflict('That parent is already linked to this student.')
        : new AppError(409, 'PARENT_EXISTS', 'Someone in your school already uses that email.');
    }
    throw err;
  }
}

/** The parent stops seeing the student at once. Their account stays. */
export async function unlinkParent(context, schoolId, studentId, parentId) {
  return withAudit(context, async (session, audit) => {
    const { deletedCount } = await ParentLink.deleteOne({ schoolId, studentId, parentId }, { session });
    if (!deletedCount) throw notFound('We could not find that parent for this student.');
    await audit({ action: 'parent.unlinked', entity: 'Student', entityId: studentId });
  });
}

/**
 * A parent decides for their own child. An admin records a signed form. A
 * parent can only agree to the wording in use now, and must have seen it.
 */
export async function recordConsent(context, schoolId, user, studentId, { decision, wording }) {
  const online = user.role === 'parent';
  return withAudit(context, async (session, audit) => {
    if (online) await findChild(schoolId, user, studentId, session);
    else await requireStudent(schoolId, studentId, session);
    if (online && decision === 'given' && wording !== CONSENT_WORDING) {
      throw new AppError(409, 'WORDING_CHANGED', 'The wording has changed. The page will open again with the new one. Please read it first.');
    }
    await Consent.create([{
      schoolId, studentId, decision, how: online ? 'online' : 'paper',
      wording: online ? CONSENT_WORDING : 'paper form', recordedBy: user.userId, isTest: context.isTest,
    }], { session });
    await audit({ action: `consent.${decision}`, entity: 'Student', entityId: studentId });
  });
}

/** A child of this parent. Any other student gets the same answer as none. */
export async function findChild(schoolId, user, studentId, session = null) {
  const linked = await ParentLink.exists({ schoolId, parentId: user.userId, studentId }).session(session);
  const student = linked && await Student.findOne({ _id: studentId, schoolId, status: { $ne: 'archived' } })
    .select('firstName lastName admissionNo classId status').session(session).lean();
  if (!student) throw missingStudent();
  return student;
}

/** Everything a parent's first page needs. */
export async function listChildren(schoolId, user) {
  const ids = await ParentLink.distinct('studentId', { schoolId, parentId: user.userId });
  const students = await Student.find({ schoolId, _id: { $in: ids }, status: { $ne: 'archived' } })
    .select('firstName lastName admissionNo classId status').sort(byName).lean();
  const classes = await Class.find({ schoolId, _id: { $in: students.map((s) => s.classId).filter(Boolean) } });
  const consents = await Consent.find({ schoolId, studentId: { $in: ids } }).sort({ at: -1, _id: -1 }).lean();
  const classOf = new Map(classes.map((c) => [c.id, c.label]));
  return {
    children: students.map((s) => ({
      id: String(s._id),
      firstName: s.firstName,
      lastName: s.lastName,
      admissionNo: s.admissionNo,
      class: classOf.get(String(s.classId)) ?? null,
      status: s.status,
      consent: consents.find((c) => String(c.studentId) === String(s._id))?.decision ?? null,
    })),
  };
}
