const express = require('express');
const { z } = require('zod');
const authService = require('../services/authService');

const router = express.Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  schoolSlug: z.string().optional(), // omitted for platform_admin login
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() });
  }

  const result = await authService.login(parsed.data);
  if (result.error) {
    return res.status(401).json({ error: result.error });
  }
  res.json(result);
});

module.exports = router;
