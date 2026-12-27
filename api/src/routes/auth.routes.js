import { auditContext } from '../middleware/requestContext.js';
import { ROLES } from '../models/index.js';
import * as alertService from '../services/alertService.js';
import * as authService from '../services/authService.js';
import { describeAccount } from '../services/sessionService.js';
import { changePasswordBody, loginBody, logoutBody, renewBody } from '../validators/auth.validator.js';

/** Checks for signs of an attack after a failure, then passes the failure on. */
async function watchFailures(req, work) {
  try {
    return await work;
  } catch (err) {
    if (err.audit) await alertService.quietly(req, alertService.checkFailedSignIn(req.log, err.audit));
    if (err.reusedBy) {
      const { schoolId, sourceRef, isTest } = err.reusedBy;
      const alert = { kind: 'session_reused', key: req.requestId, schoolId, sourceRef, isTest };
      await alertService.quietly(req, alertService.raiseAlert(req.log, alert));
    }
    throw err;
  }
}

export const authRoutes = [
  {
    method: 'POST',
    path: '/auth/login',
    public: true,
    limitFailures: true,
    validate: { body: loginBody },
    async handler(req, res, env) {
      res.json(await watchFailures(req, authService.login(env, auditContext(req), req.valid.body)));
    },
  },
  {
    method: 'POST',
    path: '/auth/renew',
    public: true, // a renewal token cannot be guessed, so the general limit is enough
    validate: { body: renewBody },
    async handler(req, res, env) {
      res.json(await watchFailures(req, authService.renew(env, auditContext(req), req.valid.body)));
    },
  },
  {
    method: 'POST',
    path: '/auth/logout',
    roles: ROLES,
    beforePasswordChange: true,
    validate: { body: logoutBody },
    async handler(req, res) {
      await authService.logout(auditContext(req), req.user, req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'GET',
    path: '/auth/me',
    roles: ROLES,
    beforePasswordChange: true,
    async handler(req, res) {
      res.json(describeAccount(req.account));
    },
  },
  {
    method: 'POST',
    path: '/auth/password',
    roles: ROLES,
    beforePasswordChange: true,
    limitFailures: true,
    validate: { body: changePasswordBody },
    async handler(req, res, env) {
      const change = authService.changePassword(env, auditContext(req), req.user, req.valid.body);
      res.json(await watchFailures(req, change));
    },
  },
];
