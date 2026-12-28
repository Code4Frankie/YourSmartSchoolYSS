import { API } from './config.js';
import { clearSession, exclusively, readSession, writeSession } from './session.js';

const TIMEOUT_MS = 25_000;
let access = null; // { token, goodUntil, userId }
let renewing = null;
let signedOut = () => {};

/** Called when the session has ended and the person must sign in again. */
export const onSignedOut = (callback) => { signedOut = callback; };

export class ApiError extends Error {
  constructor(status, errorCode, message) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}
export class OfflineError extends Error {
  constructor() {
    super('No connection. Check your internet and try again.');
  }
}

async function send(method, path, { body, query, token, school } = {}) {
  const url = new URL(API + path);
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, value);
  }
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (school) headers['X-School-Slug'] = school;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  let data = null;
  try {
    response = await fetch(url, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (response.status !== 204) data = await response.json();
  } catch {
    // No answer, a cut-off answer, or something in between that is not the API.
    throw new OfflineError();
  }
  if (!response.ok) {
    // A server that is starting up or overloaded is treated like no connection.
    if (response.status >= 502 && response.status <= 504) throw new OfflineError();
    throw new ApiError(response.status, data?.errorCode, data?.message || 'Something went wrong. Please try again.');
  }
  return data;
}

/** The address of a support chat. The API sends the person on to WhatsApp. */
export const supportChat = (number) => `${API}/support/${number}/chat`;

/** For the few requests anyone may make, without signing in. */
export const callPublic = (method, path, { body } = {}) => send(method, path, { body });

/** Saves the answer from signing in, renewing or changing a password. */
function keep(answer, known) {
  access = { token: answer.token, goodUntil: Date.now() + (answer.expiresInMinutes - 1) * 60_000, userId: (answer.user ?? known.user).id };
  writeSession({
    renewalToken: answer.renewalToken,
    sessionEndsAt: answer.sessionEndsAt,
    user: answer.user ?? known.user,
    school: answer.user ? answer.school : known.school,
  });
}

const makeSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/**
 * Gets a new access token. The next secret is saved before asking, so if the
 * answer is lost the very same question is asked again. Renewals must go one
 * at a time, across tabs too, or the API takes one of them for a thief.
 */
function renew() {
  renewing ??= exclusively(async () => {
    for (let tries = 0; ; tries += 1) {
      const session = readSession();
      if (!session) throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');
      if (!session.nextSecret) {
        session.nextSecret = makeSecret();
        writeSession(session);
      }
      try {
        const answer = await send('POST', '/auth/renew', {
          body: { renewalToken: session.renewalToken, nextSecret: session.nextSecret },
        });
        keep(answer);
        return;
      } catch (err) {
        if (err.status === 409 && tries < 3) continue;
        if (err.status !== 400 && err.status !== 401) throw err;
        clearSession();
        throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Please sign in again to continue.');
      }
    }
  }).finally(() => { renewing = null; });
  return renewing;
}

export const signedInAs = () => readSession()?.user.id;

/**
 * Calls the API as `as`, or as whoever is signed in now. If someone else has
 * signed in on this device before it is sent, it is not sent at all.
 */
export async function call(method, path, { as = signedInAs(), ...options } = {}) {
  const attempt = async () => {
    const session = readSession();
    if (as && session && session.user.id !== as) {
      throw new ApiError(401, 'SOMEONE_ELSE', 'Someone else has signed in on this device.');
    }
    if (!session || access?.userId !== session.user.id) throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');
    return send(method, path, { ...options, school: session.school?.slug, token: access.token });
  };
  try {
    if (!access || access.goodUntil < Date.now() || access.userId !== signedInAs()) await renew();
    try {
      return await attempt();
    } catch (err) {
      if (err.errorCode !== 'SIGN_IN_REQUIRED') throw err;
      await renew();
      return await attempt();
    }
  } catch (err) {
    if (err.errorCode === 'SIGN_IN_REQUIRED') {
      access = null;
      clearSession();
      signedOut();
    }
    throw err;
  }
}

/** Answers false when a code from the person's app is needed as well. */
export async function signIn({ email, password, schoolSlug, code }) {
  const answer = await send('POST', '/auth/login', { body: { email, password, ...(schoolSlug && { schoolSlug }), ...(code && { code }) } });
  if (answer.needsCode) return false;
  await exclusively(async () => {
    clearSession(); // and what was kept of the last school
    keep(answer);
  });
  return true;
}

/**
 * Remembers a change to the account or school, unless someone else has
 * signed in since. Answers whether it did.
 */
export const updateSession = (as, { user, school }) => exclusively(async () => {
  const known = readSession();
  if (!known || known.user.id !== as) return false;
  writeSession({ ...known, user: { ...known.user, ...user }, school: known.school && { ...known.school, ...school } });
  return true;
});

export async function changePassword(currentPassword, newPassword) {
  const answer = await call('POST', '/auth/password', { body: { currentPassword, newPassword } });
  await exclusively(async () => {
    const known = readSession();
    keep(answer, { ...known, user: { ...known.user, mustChangePassword: false } });
  });
}

/** Signs out here even when the server cannot be reached. */
export async function signOut({ everywhere = false } = {}) {
  let reached = true;
  try {
    await call('POST', '/auth/logout', { body: { everywhere } });
  } catch (err) {
    // Never say other devices are signed out unless the API said so.
    if (everywhere) throw err;
    reached = err.errorCode === 'SIGN_IN_REQUIRED';
  }
  access = null;
  await exclusively(async () => clearSession());
  return reached;
}
