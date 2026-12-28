import { rateLimit } from 'express-rate-limit';

const tooMany = (req, res) => res.status(429).json({
  errorCode: 'TOO_MANY_REQUESTS',
  message: 'Too many tries. Please wait a few minutes and try again.',
});

const shared = { standardHeaders: 'draft-8', legacyHeaders: false, handler: tooMany };

/** A ceiling on all requests from one address. */
export const apiLimiter = (env) => rateLimit({ ...shared, windowMs: 60_000, limit: env.apiRateLimit });

/**
 * A ceiling on failed sign-ins from one address. Successful ones do not
 * count, because a whole school often shares a single internet address.
 */
export const loginLimiter = (env) => rateLimit({
  ...shared, windowMs: 15 * 60_000, limit: env.loginRateLimit, skipSuccessfulRequests: true,
});

/** A ceiling on emails for forgotten passwords from one address. A school may share one. */
export const linkLimiter = () => rateLimit({ ...shared, windowMs: 60 * 60_000, limit: 20 });

/** A ceiling on schools asking to join from one address. */
export const signupLimiter = (env) => rateLimit({ ...shared, windowMs: 60 * 60_000, limit: env.signupLimit });
