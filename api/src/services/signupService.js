import { createHash } from 'node:crypto';
import { School, SchoolRequest, User } from '../models/index.js';
import { AppError, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { codeFrom, hashPassword } from '../utils/passwords.js';
import { stillAllowed } from './accountService.js';
import { withAudit } from './auditService.js';

export const PENDING_DAYS = 90;
const DECIDED_DAYS = 30;
const MOST_WAITING = 500;
const MOST_FROM_ONE_ADDRESS = 10; // several schools can share one, through a phone network
const inDays = (days) => new Date(Date.now() + days * 86_400_000);

export const hashReference = (reference) => createHash('sha256').update(reference).digest('hex');

/**
 * A school asks to join. The answer is the same whether or not the school or
 * the email is known already: only the platform admin sees that. The person
 * chooses their password now, so nothing secret has to be sent to them later.
 * The code is made from `key`, a random value from the form, so sending the
 * same form again after a lost answer finds the first request.
 */
export async function requestSchool(env, context, { schoolName, contactName, email, phone, password, key }) {
  const closed = () => new AppError(403, 'SIGN_UPS_CLOSED', 'We are not taking new schools right now. Please try again later.');
  if (!env.signupsOpen) throw closed();
  const reference = codeFrom(key); // 16 characters, easy to copy down
  const referenceHash = hashReference(reference);
  if (await SchoolRequest.exists({ referenceHash })) return reference;
  if (await SchoolRequest.countDocuments({ status: 'pending' }) >= MOST_WAITING) throw closed();
  const { sourceRef } = context;
  if (await SchoolRequest.countDocuments({ status: 'pending', sourceRef }) >= MOST_FROM_ONE_ADDRESS) {
    throw new AppError(429, 'TOO_MANY_REQUESTS', 'Too many schools have asked from this internet connection. Please try another one, or wait until we have answered.');
  }
  const passwordHash = await hashPassword(password);
  try {
    await withAudit(context, async (session, audit) => {
      const [request] = await SchoolRequest.create([{
        schoolName, contactName, email, phone, passwordHash, referenceHash, sourceRef, expiresAt: inDays(PENDING_DAYS),
      }], { session });
      await audit({ action: 'signup.received', entity: 'SchoolRequest', entityId: request._id });
    });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err; // the same form, sent twice at once
  }
  return reference;
}

export async function readAnswer(reference) {
  const request = await SchoolRequest.findOne({ referenceHash: hashReference(reference), expiresAt: { $gt: new Date() } }).lean();
  if (!request) throw notFound('We could not find that request. Check the code, or send your request again.');
  return { status: request.status, schoolName: request.schoolName, slug: request.slug };
}

/** A short name made from the school's name, for the admin to accept or change. */
export const suggestSlug = (name) => name.normalize('NFKD').toLowerCase().replace(/\p{M}|['’.]/gu, '')
  .replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');

/** Marks requests that look like another one, or like a school that is here already. */
async function findAlike(requests) {
  const sameLetters = { locale: 'en', strength: 2 }; // "Lafia" and "LAFIA" are the same
  const names = requests.map((r) => r.schoolName);
  const [schools, others] = await Promise.all([
    School.find({ name: { $in: names } }).collation(sameLetters).select('name').lean(),
    SchoolRequest.find({ status: 'pending', $or: [{ email: { $in: requests.map((r) => r.email) } }, { schoolName: { $in: names } }] })
      .collation(sameLetters).select('email schoolName').lean(),
  ]);
  const same = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'accent' }) === 0;
  return (r) => ({
    known: schools.some((s) => same(s.name, r.schoolName)),
    repeated: others.some((o) => String(o._id) !== String(r._id) && (same(o.email, r.email) || same(o.schoolName, r.schoolName))),
  });
}

export async function listRequests({ status, page, limit }) {
  const query = { status };
  const [requests, total] = await Promise.all([
    SchoolRequest.find(query).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    SchoolRequest.countDocuments(query),
  ]);
  const alike = status === 'pending' ? await findAlike(requests) : () => ({});
  return {
    requests: requests.map((r) => ({
      id: String(r._id), schoolName: r.schoolName, contactName: r.contactName, email: r.email, phone: r.phone,
      status: r.status, slug: r.slug ?? suggestSlug(r.schoolName), createdAt: r.createdAt, ...alike(r),
    })),
    total, page, limit,
  };
}

const decide = (requestId, change, session) => SchoolRequest.findOneAndUpdate(
  { _id: requestId, status: 'pending', expiresAt: { $gt: new Date() } },
  { $set: { ...change, expiresAt: inDays(DECIDED_DAYS) }, $unset: { passwordHash: '' } },
  { session, returnDocument: 'before' },
).select('+passwordHash');
const gone = () => notFound('We could not find that request. It may have been answered already.');

/** Lets a school in: the school, its first admin and the answer are saved together. */
export async function approveRequest(context, requestId, { slug }) {
  try {
    return await withAudit(context, async (session, audit) => {
      await stillAllowed(context, session);
      const request = await decide(requestId, { status: 'approved', slug }, session);
      if (!request) throw gone();
      const { isTest } = request;
      const [school] = await School.create([{
        name: request.schoolName, slug, isTest, contact: { name: request.contactName, phone: request.phone },
      }], { session });
      const [admin] = await User.create([{
        schoolId: school._id, name: request.contactName, email: request.email, passwordHash: request.passwordHash, role: 'school_admin', isTest,
      }], { session });
      await audit({ schoolId: school._id, action: 'school.created', entity: 'School', entityId: school._id });
      await audit({ schoolId: school._id, action: 'user.created', entity: 'User', entityId: admin._id });
      await audit({ action: 'signup.approved', entity: 'SchoolRequest', entityId: request._id });
      return school;
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('A school with that short name already exists. Choose another short name.');
    throw err;
  }
}

export async function declineRequest(context, requestId) {
  await withAudit(context, async (session, audit) => {
    await stillAllowed(context, session);
    if (!(await decide(requestId, { status: 'declined' }, session))) throw gone();
    await audit({ action: 'signup.declined', entity: 'SchoolRequest', entityId: requestId });
  });
}
