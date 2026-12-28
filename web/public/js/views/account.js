import { callPublic, changePassword, signIn, signOut } from '../api.js';
import { forgetRequest, lastSchool, readRequest, readSession, rememberSchool } from '../session.js';
import { clearLists, clearWaiting, listWaiting } from '../store.js';
import { TWO_STEP } from '../roles.js';
import { brandName, clearUnsaved, confirm, field, form, h, hasUnsaved, heading, maker, say } from '../ui.js';
import { startLoading, stopLoading } from '../loading.js';
import { isInstalled } from './welcome.js';

/** Forgets the code of a school's request once that school signs in here: the next person may be someone else. */
async function forgetAnswered(slug) {
  const reference = readRequest();
  if (!reference) return;
  try {
    if ((await callPublic('POST', '/signups/status', { body: { reference } })).slug === slug) forgetRequest();
  } catch (err) {
    if (err.status === 404) forgetRequest(); // it ran out
  }
}

/** School and email, or email alone for the platform team. */
function whoFields() {
  const platform = h('input', { type: 'checkbox', id: 'platform', onchange: () => { school.hidden = platform.checked; } });
  const school = field('School short name', 'schoolSlug', {
    value: lastSchool(), hint: 'Your school gave you this, for example lafia-academy.',
    autocapitalize: 'none', spellcheck: 'false', autocomplete: 'organization',
  });
  return {
    school,
    email: field('Email', 'email', { type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' }),
    platform: h('div', { class: 'check' }, platform, h('label', { for: 'platform' }, 'I manage the YourSmartSchool platform')),
    read({ schoolSlug, email }) {
      const slug = platform.checked ? '' : schoolSlug.trim().toLowerCase();
      if (!platform.checked && !slug) throw new Error('Please enter your school short name.');
      if (!email.trim()) throw new Error('Please enter your email.');
      return { email: email.trim(), ...(slug && { schoolSlug: slug }) };
    },
  };
}

const ASK_OFFICE = 'Ask your school office to reset it. On the platform team, ask a super admin.';

export function signInView({ go, refresh }) {
  const promise = (text) => h('li', {}, text);
  const who = whoFields();
  const first = h('div', {}, who.school, who.email, field('Password', 'password', { type: 'password', autocomplete: 'current-password' }), who.platform);
  const second = h('div', { hidden: true },
    h('p', {}, 'Your password is right. Now open your authenticator app and type the code for YSS.'),
    field('Code from your app', 'code', {
      hint: 'Six digits. No phone? Use one of your backup codes.', autocomplete: 'one-time-code', autocapitalize: 'none', spellcheck: 'false', maxlength: '14',
    }),
    h('p', {}, h('button', { type: 'button', class: 'plain', onclick: refresh }, 'Start again')));
  const forgotten = h('p', { class: 'hint' }, `Forgotten your password? ${ASK_OFFICE}`);
  // This also wakes a server that was asleep, while the person is typing.
  callPublic('GET', '/support').then(({ email }) => {
    if (email) forgotten.replaceChildren(h('a', { href: '#/forgotten' }, 'Forgotten your password?'));
  }, () => {});
  return h('div', { class: 'sign-in' }, h('div', { class: 'welcome' },
    h('img', { src: '/icons/logo.svg', alt: '', width: '112', height: '112' }),
    h('p', { class: 'welcome-name' }, brandName()),
    h('p', {}, 'One place for the whole school.'),
    h('ul', {},
      promise('Registers, results and report cards'),
      promise('Fees, invoices and receipts'),
      promise('Parents who always know how their child is doing'))),
  h('div', { class: 'narrow' },
    h('p', { class: 'brand' }, h('img', { src: '/icons/logo.svg', alt: '', width: '96', height: '96' }), brandName()),
    heading('Sign in'),
    form({
      label: 'Sign in',
      busy: 'Signing in…',
      submit: async (values) => {
        const { password } = values;
        const code = second.hidden ? '' : values.code.replace(/\s/g, '');
        const { email, schoolSlug: slug } = who.read(values);
        if (!password) throw new Error('Please enter your password.');
        if (!second.hidden && !code) throw new Error('Please enter the code.');
        await clearLists();
        startLoading('Signing you in…', { after: 300 }); // a server that was asleep can take a minute
        let done;
        try {
          done = await signIn({ email, password, schoolSlug: slug, code });
        } catch (err) {
          stopLoading();
          throw err;
        }
        if (!done) {
          stopLoading();
          first.hidden = true;
          second.hidden = false;
          second.querySelector('input').focus();
          return;
        }
        if (slug) {
          rememberSchool(slug);
          forgetAnswered(slug);
        }
        startLoading(slug ? 'Welcome. Opening your school…' : 'Welcome. Opening your schools…', { atLeast: 1200 });
        go('#/');
      },
    }, first, second),
    forgotten,
    h('p', {}, 'Is your school not here yet? ', h('a', { href: '#/join' }, 'Add your school')),
    !isInstalled() && h('p', {}, h('a', { href: '#/' }, 'What is YourSmartSchool?')),
    maker()));
}

export function forgottenView() {
  const who = whoFields();
  const page = h('div', { class: 'narrow' },
    heading('Forgotten your password?'),
    h('p', {}, 'We send a link to your email. With it you choose a new password.'),
    form({
      label: 'Send the link',
      busy: 'Sending…',
      submit: async (values) => {
        await callPublic('POST', '/auth/forgotten', { body: who.read(values) });
        page.replaceChildren(heading('Look in your email'),
          h('p', {}, 'If there is an account with that email, a link is on its way. It works once, for an hour.'),
          h('p', {}, `Nothing after a few minutes? Look in your spam folder. ${ASK_OFFICE}`),
          back());
        page.querySelector('h1').focus();
      },
    }, who.school, who.email, who.platform), back());
  return page;
}
const back = () => h('p', {}, h('a', { href: '#/sign-in' }, 'Back to sign in'));

let linkCode = null;
/** Where the link from the email leads. The code is taken out of the address, so the browser's history does not keep it. */
export function resetView({ query, go }) {
  if (query.get('code')) {
    linkCode = query.get('code');
    history.replaceState(null, '', '#/reset');
    // Leaving the page forgets it, so the next person at this device cannot use it.
    const mine = linkCode;
    window.addEventListener('hashchange', () => { if (linkCode === mine) linkCode = null; }, { once: true });
  }
  if (!linkCode) return h('div', { class: 'narrow' }, heading('Open the link again'), h('p', {}, 'Please open the link in the email once more, or ', h('a', { href: '#/forgotten' }, 'ask for a new one'), '.'));
  return h('div', { class: 'narrow' },
    heading('Choose a new password'),
    form({
      label: 'Save password',
      submit: async ({ newPassword, again }) => {
        checkNew(newPassword, again);
        await callPublic('POST', '/auth/reset', { body: { token: linkCode, newPassword } });
        linkCode = null;
        say('Your password has been changed. Sign in with the new one.');
        go('#/sign-in');
      },
    }, newFields()),
    h('p', {}, 'Does the link not work any more? ', h('a', { href: '#/forgotten' }, 'Ask for a new one')));
}

function checkNew(newPassword, again) {
  if (newPassword.length < 10) throw new Error('Your new password needs at least 10 characters.');
  if (newPassword !== again) throw new Error('The two new passwords are not the same.');
}
const newFields = () => [
  field('New password', 'newPassword', {
    type: 'password', autocomplete: 'new-password', hint: 'At least 10 characters. Three or four unrelated words work well.',
  }),
  field('New password again', 'again', { type: 'password', autocomplete: 'new-password' }),
];

export function passwordView({ go, session }) {
  const forced = session.user.mustChangePassword;
  return h('div', { class: 'narrow' },
    heading(forced ? 'Choose your own password' : 'Change password'),
    h('p', {}, forced
      ? 'Someone else set the password you just used. Please choose one only you know.'
      : 'This signs you out on every other device.'),
    form({
      label: 'Save password',
      cancel: forced ? undefined : '#/account',
      submit: async ({ currentPassword, newPassword, again }) => {
        checkNew(newPassword, again);
        await changePassword(currentPassword, newPassword);
        say('Your password has been changed.');
        go('#/');
      },
    },
    field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' }),
    newFields()),
    forced && h('p', {}, h('button', { type: 'button', onclick: () => leave(go) }, 'Sign out')));
}

/** Signs out and removes everything about this person from the device. */
export async function leave(go, { everywhere = false } = {}) {
  if (hasUnsaved() && !(await confirm({
    title: 'Sign out without saving?', text: 'What is on this page has not been saved.', yes: 'Sign out', no: 'Stay here',
  }))) return;
  const userId = readSession()?.user.id;
  const waiting = userId ? await listWaiting(userId) : [];
  if (waiting.length > 0 && !(await confirm({
    title: 'Registers have not been sent',
    text: `${waiting.length === 1 ? 'One register is' : `${waiting.length} registers are`} saved only on this device. If you sign out now, they are lost.`,
    yes: 'Sign out and lose them',
    no: 'Stay signed in',
  }))) return;
  try {
    const reached = await signOut({ everywhere });
    await clearLists();
    if (userId) await clearWaiting(userId);
    clearUnsaved();
    say(reached ? 'You are signed out.' : 'Signed out on this device.');
    go('#/sign-in');
  } catch (err) {
    say(err.message, 'bad');
  }
}

export function accountView({ go, session }) {
  const { user, school } = session;
  return [
    heading('Your account'),
    h('dl', {},
      user.name && [h('dt', {}, 'Name'), h('dd', {}, user.name)],
      h('dt', {}, 'Email'), h('dd', {}, user.email),
      school && [h('dt', {}, 'School'), h('dd', {}, school.name)],
      TWO_STEP.includes(user.role) && [h('dt', {}, 'Two-step sign-in'), h('dd', {}, user.twoStep ? 'On' : 'Off')]),
    h('div', { class: 'actions stack' },
      h('a', { class: 'button', href: '#/password' }, 'Change password'),
      TWO_STEP.includes(user.role) && h('a', { class: 'button', href: '#/two-step' }, 'Two-step sign-in'),
      h('button', { type: 'button', onclick: () => leave(go) }, 'Sign out'),
      h('button', { type: 'button', onclick: () => leave(go, { everywhere: true }) }, 'Sign out on all devices')),
  ];
}
