import { auditContext } from '../middleware/requestContext.js';
import { accountSummary, MANAGED_BY_PLATFORM, removeTwoStep, resetPassword, setAccountStatus, stillAllowed } from '../services/accountService.js';
import { quietly, raiseAlert } from '../services/alertService.js';
import * as platformService from '../services/platformService.js';
import { idParams } from '../validators/common.js';
import {
  createSchoolBody, listSchoolsQuery, schoolAdminParams, schoolStatusBody,
} from '../validators/platform.validator.js';
import { accountStatusBody } from '../validators/user.validator.js';

const LOOK = ['platform_admin', 'platform_schools', 'platform_support'];
const CHANGE = ['platform_admin', 'platform_schools'];
const target = (req) => ({
  schoolId: req.valid.params.id, userId: req.valid.params.adminId, roles: MANAGED_BY_PLATFORM,
  check: (session) => stillAllowed(auditContext(req), session),
});

export const platformRoutes = [
  {
    method: 'POST',
    path: '/platform/schools',
    roles: CHANGE,
    validate: { body: createSchoolBody },
    async handler(req, res) {
      const { school, admin, temporaryPassword } = await platformService.createSchool(auditContext(req), req.valid.body);
      res.status(201).json({
        school: platformService.schoolSummary(school),
        admin: { id: admin.id, email: admin.email, role: admin.role },
        temporaryPassword,
      });
    },
  },
  {
    method: 'GET',
    path: '/platform/schools',
    roles: LOOK,
    validate: { query: listSchoolsQuery },
    async handler(req, res) {
      res.json(await platformService.listSchools(req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/platform/schools/:id',
    roles: LOOK,
    validate: { params: idParams },
    async handler(req, res) {
      const school = await platformService.getSchool(req.valid.params.id);
      const { name, phone } = school.contact ?? {};
      res.json({ school: { ...platformService.schoolSummary(school), contact: school.contact ? { name, phone } : null } });
    },
  },
  {
    method: 'PATCH',
    path: '/platform/schools/:id/status',
    roles: CHANGE,
    validate: { params: idParams, body: schoolStatusBody },
    async handler(req, res) {
      const school = await platformService.setSchoolStatus(auditContext(req), req.valid.params.id, req.valid.body.status);
      res.json({ school: platformService.schoolSummary(school) });
    },
  },
  {
    method: 'GET',
    path: '/platform/schools/:id/admins',
    roles: LOOK,
    validate: { params: idParams },
    async handler(req, res) {
      const admins = await platformService.listSchoolAdmins(req.valid.params.id);
      res.json({ admins: admins.map(accountSummary) });
    },
  },
  {
    method: 'POST',
    path: '/platform/schools/:id/admins/:adminId/reset-password',
    roles: CHANGE,
    validate: { params: schoolAdminParams },
    async handler(req, res) {
      const schoolId = req.valid.params.id;
      const temporaryPassword = await resetPassword(auditContext(req), target(req));
      // The school sees this, so a reset it did not ask for is noticed.
      await quietly(req, raiseAlert(req.log, { kind: 'admin_password_reset', key: req.requestId, schoolId }));
      res.json({ temporaryPassword });
    },
  },
  {
    method: 'PATCH',
    path: '/platform/schools/:id/admins/:adminId/status',
    roles: CHANGE,
    validate: { params: schoolAdminParams, body: accountStatusBody },
    async handler(req, res) {
      const user = await setAccountStatus(auditContext(req), { ...target(req), status: req.valid.body.status });
      res.json({ user: accountSummary(user) });
    },
  },
  {
    method: 'POST',
    path: '/platform/schools/:id/admins/:adminId/two-step/off',
    roles: CHANGE,
    validate: { params: schoolAdminParams },
    async handler(req, res) {
      const user = await removeTwoStep(auditContext(req), target(req));
      await quietly(req, raiseAlert(req.log, { kind: 'two_step_off', key: req.requestId, schoolId: req.valid.params.id }));
      res.json({ user: accountSummary(user) });
    },
  },
];
