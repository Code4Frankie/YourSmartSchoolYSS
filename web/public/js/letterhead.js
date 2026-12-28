import { call, signedInAs, updateSession } from './api.js';
import { readProfile, readSession, writeProfile } from './session.js';
import { h, initials } from './ui.js';

/** Keeps the newest answer about the school on this device, if `as` is still the one signed in. */
export async function keepProfile(as, profile) {
  if (await updateSession(as, { school: { profile: profile.version } })) writeProfile(as, profile);
}

let loading = null; // { as, done }
/** What is kept, or null while there is a newer one to fetch. */
function known() {
  const newest = readSession()?.school?.profile ?? null;
  if (newest === null) return {};
  const kept = readProfile(signedInAs());
  return kept?.version === newest ? kept : null;
}

/** Fills `element` with what is known now, and again once something newer has arrived. */
function filledWith(element, draw) {
  const as = signedInAs();
  const profile = known();
  element.replaceChildren(...draw(profile ?? readProfile(as) ?? {}));
  if (!profile) {
    if (loading?.as !== as) {
      const mine = { as, done: call('GET', '/school/profile', { as }).then((answer) => keepProfile(as, answer)) };
      loading = mine;
      mine.done.catch(() => {}).finally(() => { if (loading === mine) loading = null; });
    }
    // Without a connection the older one stays.
    loading.done.then(() => { if (signedInAs() === as) element.replaceChildren(...draw(known() ?? {})); }, () => {});
  }
  return element;
}

/** The logo, or the school's first letters until it has one. */
const mark = (logo, name) => (logo
  ? h('img', { class: 'school-mark', src: `data:image/png;base64,${logo}`, alt: '' })
  : h('span', { class: 'school-mark letters', 'aria-hidden': 'true' }, initials(name)));

export const schoolMark = (name) => filledWith(h('span', { class: 'mark-box' }), ({ logo }) => [mark(logo, name)]);

/** The top of a report card, an invoice or a receipt. */
export const letterhead = (name) => filledWith(h('div', { class: 'letterhead' }), ({ logo, address, phone, motto }) => [
  mark(logo, name),
  h('div', {},
    h('h2', {}, name),
    motto && h('p', { class: 'motto' }, motto),
    (address || phone) && h('p', {}, [address, phone].filter(Boolean).join(' · '))),
]);
