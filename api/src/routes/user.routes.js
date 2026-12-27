import { auditContext } from '../middleware/requestContext.js';
import { accountSummary, MANAGED_BY_SCHOOL, resetPassword, setAccountStatus } from '../services/accountService.js';
import * as userService from '../services/userService.js';
import { idParams } from '../validators/common.js';
import { accountStatusBody, createTeacherBody } from '../validators/user.validator.js';

const roles = ['school_admin'];
const target = (req) => ({ schoolId: req.user.schoolId, userId: req.valid.params.id, roles: MANAGED_BY_SCHOOL });

export const userRoutes = [
  {
    method: 'POST',
    path: '/school/users/teachers',
    roles,
    validate: { body: createTeacherBody },
    async handler(req, res) {
      const { teacher, temporaryPassword } = await userService.createTeacher(auditContext(req), req.user.schoolId, req.valid.body);
      res.status(201).json({ teacher: accountSummary(teacher), temporaryPassword });
    },
  },
  {
    method: 'GET',
    path: '/school/users/teachers',
    roles,
    async handler(req, res) {
      const teachers = await userService.listTeachers(req.user.schoolId);
      res.json({ teachers: teachers.map(accountSummary) });
    },
  },
  {
    method: 'POST',
    path: '/school/users/:id/reset-password',
    roles,
    validate: { params: idParams },
    async handler(req, res) {
      res.json({ temporaryPassword: await resetPassword(auditContext(req), target(req)) });
    },
  },
  {
    method: 'PATCH',
    path: '/school/users/:id/status',
    roles,
    validate: { params: idParams, body: accountStatusBody },
    async handler(req, res) {
      const user = await setAccountStatus(auditContext(req), { ...target(req), status: req.valid.body.status });
      res.json({ user: accountSummary(user) });
    },
  },
];
