import jwt from 'jsonwebtoken';

const CLAIMS = { issuer: 'yss-api', audience: 'yss' };
const isId = (value) => /^[0-9a-f]{24}$/.test(value);

/** A short-lived token that names the account and the session it belongs to. */
export function signToken(env, userId, sessionId) {
  return jwt.sign({ sid: String(sessionId) }, env.jwtSecret, {
    ...CLAIMS, algorithm: 'HS256', subject: String(userId), expiresIn: `${env.jwtMinutes}m`,
  });
}

/** Returns { userId, sessionId }, or null when missing, forged or expired. */
export function verifyToken(env, token) {
  try {
    const { sub, sid } = jwt.verify(token, env.jwtSecret, { ...CLAIMS, algorithms: ['HS256'] });
    return isId(sub) && isId(sid) ? { userId: sub, sessionId: sid } : null;
  } catch {
    return null;
  }
}
