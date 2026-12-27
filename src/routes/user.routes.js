const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const { resolveTenant } = require('../middleware/tenantContext');
const userService = require('../services/userService');

const router = express.Router();

const teacherSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(10),
});

router.post('/teachers', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const parsed = teacherSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }
  try {
    const user = await userService.createTeacher(req.user.schoolId, parsed.data);
    res.status(201).json({ teacher: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'An account with that email already exists.' });
    throw err;
  }
});

router.get('/teachers', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const teachers = await userService.listTeachers(req.user.schoolId);
  res.json({ teachers });
});

module.exports = router;
