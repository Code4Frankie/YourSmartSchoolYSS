const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { resolveTenant } = require('../middleware/tenantContext');
const { User, School } = require('../models');

const router = express.Router();

/**
 * The proof-of-concept slice: a school_admin's dashboard. Every query here
 * filters by req.user.schoolId — the value from the verified JWT, not
 * anything the client can influence on this request. resolveTenant has
 * already rejected the request if the X-School-Slug header names a
 * different school than the one in the token.
 */
router.get('/dashboard', requireAuth, resolveTenant, async (req, res) => {
  const school = await School.findById(req.user.schoolId);
  const userCount = await User.countDocuments({ schoolId: req.user.schoolId });

  res.json({
    message: `Dashboard for ${school.name}`,
    school: { id: school._id, name: school.name, slug: school.slug, status: school.status },
    stats: { userCount },
  });
});

module.exports = router;
