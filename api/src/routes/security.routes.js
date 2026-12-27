import { auditContext } from '../middleware/requestContext.js';
import * as alertService from '../services/alertService.js';
import { listAudit } from '../services/auditService.js';
import { idParams } from '../validators/common.js';
import { listAlertsQuery, listAuditQuery } from '../validators/security.validator.js';

/** The same three routes twice: one school's own, and the whole platform's. */
function routesFor(area, roles, scopeOf, namesOf = scopeOf) {
  return [
    {
      method: 'GET',
      path: `/${area}/audit`,
      roles,
      validate: { query: listAuditQuery },
      async handler(req, res) {
        res.json(await listAudit(scopeOf(req), req.valid.query, { namesOf: namesOf(req) }));
      },
    },
    {
      method: 'GET',
      path: `/${area}/alerts`,
      roles,
      validate: { query: listAlertsQuery },
      async handler(req, res) {
        res.json(await alertService.listAlerts(scopeOf(req), req.valid.query));
      },
    },
    {
      method: 'POST',
      path: `/${area}/alerts/:id/seen`,
      roles,
      validate: { params: idParams },
      async handler(req, res) {
        res.json({ alert: await alertService.markAlertSeen(auditContext(req), scopeOf(req), req.valid.params.id) });
      },
    },
  ];
}

export const securityRoutes = [
  ...routesFor('school', ['school_admin'], (req) => ({ schoolId: req.user.schoolId })),
  // The platform sees every school's trail as ids only. Only its own team is named.
  ...routesFor('platform', ['platform_admin'], () => ({}), () => ({ schoolId: null })),
];
