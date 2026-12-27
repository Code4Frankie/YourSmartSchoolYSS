import { auditContext } from '../middleware/requestContext.js';
import * as yearService from '../services/yearService.js';
import { idParams } from '../validators/common.js';
import { createYearBody, startYearBody, updateTermsBody } from '../validators/year.validator.js';

const roles = ['school_admin'];

export const yearRoutes = [
  {
    method: 'GET',
    path: '/school/years',
    roles: ['school_admin', 'teacher'],
    async handler(req, res) {
      res.json({ years: await yearService.listYears(req.user.schoolId) });
    },
  },
  {
    method: 'POST',
    path: '/school/years',
    roles,
    validate: { body: createYearBody },
    async handler(req, res) {
      const year = await yearService.createYear(auditContext(req), req.user.schoolId, req.valid.body);
      res.status(201).json({ year });
    },
  },
  {
    method: 'PATCH',
    path: '/school/years/:id',
    roles,
    validate: { params: idParams, body: updateTermsBody },
    async handler(req, res) {
      const year = await yearService.updateTerms(
        auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body,
      );
      res.json({ year });
    },
  },
  {
    method: 'POST',
    path: '/school/years/:id/start',
    roles,
    validate: { params: idParams, body: startYearBody },
    async handler(req, res) {
      res.json(await yearService.startYear(auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body));
    },
  },
];
