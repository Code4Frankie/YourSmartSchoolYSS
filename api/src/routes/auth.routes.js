import { auditContext } from '../middleware/requestContext.js';
import { PLATFORM_ROLES, ROLES } from '../models/index.js';
import * as alertService from '../services/alertService.js';
import * as authService from '../services/authService.js';
import * as emailService from '../services/emailService.js';
import * as forgottenService from '../services/forgottenService.js';
import { describeAccount } from '../services/sessionService.js';
import * as twoStepService from '../services/twoStepService.js';
import { AppError } from '../utils/errors.js';
import {
  changePasswordBody, forgottenBody, loginBody, logoutBody, prepareBody, renewBody, resetBody, turnOffBody, turnOnBody,
} from '../validators/auth.validator.js';

// The accounts that reach the most. Teachers and parents often share a phone or have no app.
const TWO_STEP = [...PLATFORM_ROLES, 'school_admin'];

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
  {
    method: 'POST',
    path: '/auth/forgotten',
    public: true,
    limitLinks: true,
    validate: { body: forgottenBody },
    async handler(req, res) {
      if (!emailService.emailIsOn()) throw new AppError(403, 'NO_EMAIL', 'This cannot be done by email yet. Ask your school office to reset your password.');
      const context = auditContext(req);
      emailService.inBackground(() => forgottenService.sendLink(context, req.valid.body));
      res.status(202).json({ message: 'If there is an account with that email, a link is on its way.' });
    },
  },
  {
    method: 'POST',
    path: '/auth/reset',
    public: true,
    limitFailures: true,
    validate: { body: resetBody },
    async handler(req, res) {
      await forgottenService.finish(auditContext(req), req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'POST',
    path: '/auth/two-step',
    roles: TWO_STEP,
    limitFailures: true,
    validate: { body: prepareBody },
    async handler(req, res, env) {
      const account = await watchFailures(req, authService.provePassword(auditContext(req), req.user, req.valid.body.currentPassword));
      res.json(await twoStepService.prepare(env, req.user.userId, account.email));
    },
  },
  {
    method: 'POST',
    path: '/auth/two-step/on',
    roles: TWO_STEP,
    limitFailures: true,
    validate: { body: turnOnBody },
    async handler(req, res, env) {
      res.json({ backupCodes: await watchFailures(req, twoStepService.turnOn(env, auditContext(req), req.user, req.valid.body.code)) });
    },
  },
  {
    method: 'POST',
    path: '/auth/two-step/off',
    roles: TWO_STEP,
    limitFailures: true,
    validate: { body: turnOffBody },
    async handler(req, res, env) {
      const { currentPassword, code } = req.valid.body;
      await watchFailures(req, authService.provePassword(auditContext(req), req.user, currentPassword));
      await watchFailures(req, twoStepService.turnOff(env, auditContext(req), req.user, code));
      res.status(204).end();
    },
  },
];
