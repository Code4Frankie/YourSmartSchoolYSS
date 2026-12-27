import pino from 'pino';

/**
 * Structured logs. Never pass names, emails, phone numbers, request bodies
 * or full addresses to a logger: use ids, route patterns and counts.
 */
export function createLogger(level = 'info', destination) {
  return pino({ level, base: { service: 'yss-api' } }, destination);
}

/**
 * Describes an error without its message. Database errors can quote the
 * values that caused them, and those can be personal data.
 */
export function describeError(err) {
  return {
    name: err?.name,
    code: err?.code,
    stack: String(err?.stack || '').split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 12),
  };
}
