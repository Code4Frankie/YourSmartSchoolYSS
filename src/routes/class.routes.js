const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const { resolveTenant } = require('../middleware/tenantContext');
const classService = require('../services/classService');

const router = express.Router();

const createSchema = z.object({
  name: z.string().min(1),
  level: z.enum(['nursery', 'primary', 'jss', 'ss']),
});
const assignSchema = z.object({ teacherId: z.string().min(1).nullable() });

router.post('/', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }
  try {
    const cls = await classService.createClass(req.user.schoolId, parsed.data);
    res.status(201).json({ class: cls });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A class with that name already exists.' });
    throw err;
  }
});

// Admins: every class. Teachers: only the classes they teach.
router.get('/', requireAuth, resolveTenant, requireRole('school_admin', 'teacher'), async (req, res) => {
  const classes = await classService.listClasses(req.user.schoolId, req.user);
  res.json({ classes });
});

router.patch('/:id/teacher', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }
  const result = await classService.assignClassTeacher(req.user.schoolId, req.params.id, parsed.data.teacherId);
  if (result.notFound) return res.status(404).json({ error: result.error });
  if (result.error) return res.status(400).json({ error: result.error });
  res.json({ class: result.class });
});

module.exports = router;
