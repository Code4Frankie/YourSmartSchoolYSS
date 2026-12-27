import { createHmac, randomUUID } from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';

/**
 * Gives each request an id, and logs one line when it finishes. The line
 * holds the route pattern (/school/students/:id), never the real address,
 * because a search can contain a student's name.
 */
export function requestContext(env, logger) {
  const key = createHmac('sha256', env.jwtSecret).update('yss-source-ref').digest();
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    req.log = logger;
    req.requestId = randomUUID();
    // One IPv6 customer holds a whole block of addresses, so the block is used.
    const source = req.ip ? ipKeyGenerator(req.ip) : 'unknown';
    req.sourceRef = createHmac('sha256', key).update(source).digest('hex').slice(0, 16);
    res.setHeader('X-Request-Id', req.requestId);

    res.on('finish', () => {
      logger.info({
        requestId: req.requestId,
        method: req.method,
        route: req.routePattern || 'unmatched',
        status: res.statusCode,
        ms: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6),
        userId: req.user?.userId,
        schoolId: req.user?.schoolId ?? undefined,
      }, 'request');
    });
    next();
  };
}

/** Who and where, for an audit entry. */
export function auditContext(req) {
  return {
    actorId: req.user?.userId ?? null,
    actorRole: req.user?.role ?? null,
    schoolId: req.user?.schoolId ?? null,
    sourceRef: req.sourceRef,
    requestId: req.requestId,
    isTest: req.school?.isTest,
  };
}
