/** Schools using the system are in Nigeria, so "today" is today in Lagos. */
export const SCHOOL_TIME_ZONE = 'Africa/Lagos';

/** Today's school day as YYYY-MM-DD. */
export function schoolToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/** True only for a date that exists: 2026-02-31 is refused. */
export function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}
