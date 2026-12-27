import { badRequest, notFound } from '../utils/errors.js';

/**
 * Checks that the school named in the request is the signed-in person's own.
 * The name comes from the X-School-Slug header today, and will come from the
 * web address (lafia.yoursmartschool.com) later.
 *
 * Another school gets exactly the same answer as a school that does not
 * exist. Queries never use this header: they use the account's own schoolId.
 */
export function resolveTenant(req, res, next) {
  const slug = req.headers['x-school-slug'];
  if (!slug) throw badRequest('Please say which school this is for (X-School-Slug header).', 'SCHOOL_REQUIRED');
  if (!req.school || req.school.slug !== String(slug).trim().toLowerCase()) {
    throw notFound('We could not find that school.');
  }
  next();
}
