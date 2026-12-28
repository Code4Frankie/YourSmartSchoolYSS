import { describeError } from '../config/logger.js';

/**
 * Sends short plain emails. The provider is a setting, so changing it needs
 * no other change. Emails never hold anything about a student.
 */
const NAME = 'YourSmartSchool (YSS)';
const WAIT_MS = 10_000;
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const post = async (url, headers, body) => {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS),
  });
  // The provider's answer may repeat the address, so only its status is logged.
  if (!res.ok) throw Object.assign(new Error('email refused'), { code: res.status });
};

export const outbox = []; // what `test` was asked to send
const PROVIDERS = {
  brevo: ({ emailApiKey, emailFrom }, { to, subject, text }) => post('https://api.brevo.com/v3/smtp/email', { 'api-key': emailApiKey }, {
    sender: { name: NAME, email: emailFrom },
    to: [{ email: to }],
    subject,
    textContent: text,
    htmlContent: text.split('\n\n').map((part) => `<p>${escape(part)}</p>`).join(''),
  }),
  resend: ({ emailApiKey, emailFrom }, { to, subject, text }) => post('https://api.resend.com/emails', { Authorization: `Bearer ${emailApiKey}` }, {
    from: `${NAME} <${emailFrom}>`, to: [to], subject, text,
  }),
  test: async (env, message) => { outbox.push(message); },
};

let settings = null;
let log = null;
/** Set once, when the app starts. */
export function useEmail(env, logger) {
  settings = env.emailProvider ? env : null;
  log = logger;
}
export const emailIsOn = () => settings !== null;
/** An address in the web app. The part after # is never sent to a server. */
export const webAddress = (path) => `${settings.corsOrigins[0]}/#${path}`;

const running = new Set();
/**
 * Does something in the background, so nobody waits for it and the time taken
 * tells nothing. A problem is logged and goes no further.
 */
export function inBackground(work) {
  const job = Promise.resolve().then(work)
    .catch((err) => log?.error({ err: describeError(err) }, 'background work failed'))
    .finally(() => running.delete(job));
  running.add(job);
}
/** For tests, and before the database is closed. */
export const backgroundDone = async () => { while (running.size > 0) await Promise.all(running); };

/** Sends the same email to each address, one by one, so nobody sees the others. */
export async function sendEmail(addresses, { subject, text }) {
  if (!settings) return;
  const results = await Promise.allSettled(addresses.map((to) => PROVIDERS[settings.emailProvider](settings, { to, subject, text: `${text}\n\n${NAME}` })));
  const failed = results.filter((r) => r.status === 'rejected');
  log?.info({ sent: results.length - failed.length, failed: failed.length }, 'email');
  if (failed.length > 0) throw failed[0].reason;
}
