const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const { resolveTenant } = require('../middleware/tenantContext');
const attendanceService = require('../services/attendanceService');

const router = express.Router();

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), 'Invalid date.');

const recordSchema = z.object({
  classId: z.string().min(1),
  date: dateString,
  records: z.array(z.object({
    studentId: z.string().min(1),
    status: z.enum(['present', 'absent', 'late', 'excused']),
    note: z.string().max(255).optional(),
  })).min(1).max(500),
});

const statusFor = { not_found: 404, forbidden: 403, invalid: 400 };

router.post('/', requireAuth, resolveTenant, requireRole('school_admin', 'teacher'), async (req, res) => {
  const parsed = recordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }
  const { classId, date, records } = parsed.data;
  const result = await attendanceService.recordAttendance(req.user.schoolId, req.user, classId, date, records);
  if (result.error) return res.status(statusFor[result.code] || 400).json({ error: result.error });
  res.status(201).json({ recorded: result.recorded });
});

router.get('/', requireAuth, resolveTenant, requireRole('school_admin', 'teacher'), async (req, res) => {
  const query = z.object({ classId: z.string().min(1), date: dateString }).safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({ error: 'classId and a date (YYYY-MM-DD) are required.' });
  }
  const result = await attendanceService.getClassAttendance(req.user.schoolId, req.user, query.data.classId, query.data.date);
  if (result.error) return res.status(statusFor[result.code] || 400).json({ error: result.error });
  res.json({ records: result.records });
});

module.exports = router;
