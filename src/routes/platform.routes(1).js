const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const platformService = require('../services/platformService');

const router = express.Router();

const createSchoolSchema = z.object({
  name: z.string().min(2),
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens only.'),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(10),
});

// Only a platform_admin may create schools — this is the one route in the
// whole API that legitimately operates across tenants.
router.post('/schools', requireAuth, requireRole('platform_admin'), async (req, res) => {
  const parsed = createSchoolSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }

  try {
    const { school, admin } = await platformService.createSchool(parsed.data);
    res.status(201).json({
      school: { id: school.id, name: school.name, slug: school.slug, status: school.status },
      admin: { id: admin.id, email: admin.email, role: admin.role },
    });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
});

module.exports = router;
