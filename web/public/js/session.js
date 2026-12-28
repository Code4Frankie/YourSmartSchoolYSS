/**
 * Who is signed in on this device. The access token stays in memory. The
 * renewal token is kept on the device, so a teacher can open the app
 * without a connection, and it stops working when the session ends.
 */
const KEY = 'yss.session';
const SCHOOL_KEY = 'yss.lastSchool';
const PROFILE_KEY = 'yss.profile';

export function readSession() {
  try {
    const session = JSON.parse(localStorage.getItem(KEY));
    if (!session?.renewalToken) return null;
    return new Date(session.sessionEndsAt) > new Date() ? session : null;
  } catch {
    return null;
  }
}

/** True when a session was saved here but has run out. */
export const hasExpiredSession = () => localStorage.getItem(KEY) !== null && readSession() === null;

export const writeSession = (session) => localStorage.setItem(KEY, JSON.stringify(session));
export const clearSession = () => {
  localStorage.removeItem(KEY);
  localStorage.removeItem(PROFILE_KEY);
};

/** The school's logo, address and motto, kept so that papers and the header are ready at once. */
export function readProfile(userId) {
  try {
    const kept = JSON.parse(localStorage.getItem(PROFILE_KEY));
    return kept?.userId === userId ? kept.profile : null;
  } catch {
    return null;
  }
}
export const writeProfile = (userId, profile) => localStorage.setItem(PROFILE_KEY, JSON.stringify({ userId, profile }));

export const lastSchool = () => localStorage.getItem(SCHOOL_KEY) || '';
export const rememberSchool = (slug) => localStorage.setItem(SCHOOL_KEY, slug);

/** The code for a request to join sent from this device. */
const REQUEST_KEY = 'yss.request';
export const readRequest = () => localStorage.getItem(REQUEST_KEY);
export const saveRequest = (reference) => localStorage.setItem(REQUEST_KEY, reference);
export const forgetRequest = () => localStorage.removeItem(REQUEST_KEY);

/** Runs `work` in one tab at a time. */
export const exclusively = (work) => (navigator.locks ? navigator.locks.request('yss-session', work) : work());

/** Calls back when another tab signs out or signs in as someone else. */
export function onOtherTab(callback) {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    const before = event.oldValue && JSON.parse(event.oldValue)?.user?.id;
    const after = event.newValue && JSON.parse(event.newValue)?.user?.id;
    if (before !== after) callback();
  });
}
