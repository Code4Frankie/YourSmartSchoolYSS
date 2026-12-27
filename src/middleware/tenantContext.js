const { School } = require('../models');

/**
 * Resolves which school a request claims to be acting on — in production
 * this comes from the subdomain (lafia.yoursmartschool.com); for this
 * dev/test setup it comes from an X-School-Slug header, which stands in
 * for subdomain resolution without requiring real DNS in local dev.
 *
 * Critically: if the authenticated user (from requireAuth, which must run
 * first) does NOT belong to the resolved school, this rejects the request
 * outright — a school_admin for School A can never act on School B's data,
 * even if they correctly guess or edit School B's slug/ID in the request.
 * Platform admins (schoolId = null) are exempt, since managing schools
 * across tenants is their entire job.
 *
 * Note the String() conversion below: req.user.schoolId comes out of the
 * JWT as a plain string (JSON has no ObjectId type), while school._id is
 * a Mongoose ObjectId — comparing them with !== would always be true even
 * when they represent the same document, silently breaking this check.
 */
async function resolveTenant(req, res, next) {
  const slug = req.headers['x-school-slug'];

  if (!slug) {
    return res.status(400).json({ error: 'Missing school context (X-School-Slug header).' });
  }

  const school = await School.findOne({ slug: slug.toLowerCase() });
  if (!school) {
    return res.status(404).json({ error: 'Unknown school.' });
  }

  if (req.user && req.user.role !== 'platform_admin' && req.user.schoolId !== String(school._id)) {
    // This is the tenant-isolation boundary. Logged in as School A's
    // admin but asking about School B -> rejected, full stop.
    return res.status(403).json({ error: 'You do not have access to this school.' });
  }

  req.tenant = school;
  next();
}

module.exports = { resolveTenant };
