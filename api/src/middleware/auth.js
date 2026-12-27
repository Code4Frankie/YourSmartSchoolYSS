import { openSession } from '../services/sessionService.js';
import { verifyToken } from '../services/tokenService.js';
import { AppError, forbidden, signInRequired } from '../utils/errors.js';

/**
 * Checks the token, then the session, account and school in the database on
 * every request. The role and school come from the database, not from the
 * token, so signing out, a suspension or a role change works immediately.
 */
export function requireAuth(env, { beforePasswordChange = false } = {}) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const claims = header.startsWith('Bearer ') ? verifyToken(env, header.slice(7)) : null;
    const account = claims && await openSession(env, claims);
    if (!account) throw signInRequired();

    const { user, school } = account;
    req.account = account;
    req.school = school;
    req.user = {
      userId: String(user._id),
      sessionId: claims.sessionId,
      schoolId: user.schoolId ? String(user.schoolId) : null,
      role: user.role,
    };
    if (user.mustChangePassword && !beforePasswordChange) {
      throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please choose your own password before you continue.');
    }
    next();
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };
}
