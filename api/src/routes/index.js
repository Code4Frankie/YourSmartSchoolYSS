import express from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { linkLimiter, loginLimiter, signupLimiter } from '../middleware/rateLimits.js';
import { resolveTenant } from '../middleware/tenantContext.js';
import { validate } from '../middleware/validate.js';
import { attendanceRoutes } from './attendance.routes.js';
import { authRoutes } from './auth.routes.js';
import { classRoutes } from './class.routes.js';
import { dataRoutes } from './data.routes.js';
import { feeRoutes } from './fee.routes.js';
import { parentRoutes } from './parent.routes.js';
import { platformRoutes } from './platform.routes.js';
import { profileRoutes } from './profile.routes.js';
import { resultRoutes } from './result.routes.js';
import { schoolRoutes } from './school.routes.js';
import { securityRoutes } from './security.routes.js';
import { signupRoutes } from './signup.routes.js';
import { studentRoutes } from './student.routes.js';
import { supportRoutes } from './support.routes.js';
import { teamRoutes } from './team.routes.js';
import { userRoutes } from './user.routes.js';
import { yearRoutes } from './year.routes.js';

/**
 * Every route in the API, as data. Each entry must either name its roles or
 * say `public: true`, so a route cannot be left open by forgetting a line.
 * The access-control test walks this same list.
 */
export const routes = [
  ...authRoutes,
  ...signupRoutes,
  ...supportRoutes,
  ...platformRoutes,
  ...teamRoutes,
  ...schoolRoutes,
  ...profileRoutes,
  ...userRoutes,
  ...yearRoutes,
  ...classRoutes,
  ...studentRoutes,
  ...attendanceRoutes,
  ...resultRoutes,
  ...parentRoutes,
  ...feeRoutes,
  ...dataRoutes,
  ...securityRoutes,
];

export function buildRouter(env, table = routes) {
  const router = express.Router();

  for (const route of table) {
    const name = `${route.method} ${route.path}`;
    if (!route.public && !route.roles?.length) throw new Error(`${name} must list its roles or be public.`);
    if (route.public && route.roles) throw new Error(`${name} cannot be public and have roles.`);

    const steps = [(req, res, next) => { req.routePattern = route.path; next(); }];
    if (route.limitFailures) steps.push(loginLimiter(env));
    if (route.limitSignups) steps.push(signupLimiter(env));
    if (route.limitLinks) steps.push(linkLimiter());
    if (!route.public) steps.push(requireAuth(env, route), requireRole(...route.roles));
    if (!route.public && route.path.startsWith('/school/')) steps.push(resolveTenant);
    steps.push(validate(route.validate));
    steps.push((req, res) => route.handler(req, res, env));

    router[route.method.toLowerCase()](route.path, ...steps);
  }
  return router;
}
