const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');
const { resolveTenant } = require('../middleware/tenantContext');
const studentService = require('../services/studentService');

const router = express.Router();

// Every route here requires resolveTenant to have already run, which
// means req.user.schoolId is guaranteed to match req.tenant — req.user.schoolId
// is what we actually use for queries (it's what's inside the signed JWT).

const createSchema = z.object({
  admissionNo: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['male', 'female']).optional(),
  classId: z.string().min(1).optional(),
  guardianName: z.string().optional(),
  guardianPhone: z.string().optional(),
});

const updateSchema = createSchema.partial().extend({
  status: z.enum(['active', 'graduated', 'transferred', 'suspended', 'archived']).optional(),
});

router.post('/', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }

  try {
    const result = await studentService.createStudent(req.user.schoolId, parsed.data);
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(201).json({ student: result.student });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A student with that admission number already exists.' });
    }
    throw err;
  }
});

router.get('/', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const { search, status, page, limit } = req.query;
  const result = await studentService.listStudents(req.user.schoolId, {
    search,
    status,
    page: page ? Number(page) : 1,
    limit: limit ? Math.min(Number(limit), 100) : 20,
  });
  res.json(result);
});

router.get('/:id', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const student = await studentService.getStudentById(req.user.schoolId, req.params.id);
  if (!student) {
    // Deliberately the same 404 whether the student doesn't exist at all,
    // or exists but belongs to a different school — never reveal which,
    // or a client could use the distinction to probe for other schools'
    // valid IDs.
    return res.status(404).json({ error: 'Student not found.' });
  }
  res.json({ student });
});

router.patch('/:id', requireAuth, resolveTenant, requireRole('school_admin'), async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }

  const result = await studentService.updateStudent(req.user.schoolId, req.params.id, parsed.data);
  if (result.error) return res.status(400).json({ error: result.error });
  if (!result.student) {
    return res.status(404).json({ error: 'Student not found.' });
  }
  res.json({ student: result.student });
});

module.exports = router;
