import { callPublic, changePassword, signIn, signOut } from '../api.js';
import { forgetRequest, lastSchool, readRequest, readSession, rememberSchool } from '../session.js';
import { clearLists, clearWaiting, listWaiting } from '../store.js';
import { brandName, clearUnsaved, confirm, field, form, h, hasUnsaved, heading, say } from '../ui.js';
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

export function signInView({ go }) {
  const platform = h('input', { type: 'checkbox', id: 'platform', onchange: () => { school.hidden = platform.checked; } });
  const school = field('School short name', 'schoolSlug', {
    value: lastSchool(), hint: 'Your school gave you this, for example lafia-academy.',
    autocapitalize: 'none', spellcheck: 'false', autocomplete: 'organization',
  });
  const promise = (text) => h('li', {}, text);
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
      submit: async ({ email, password, schoolSlug }) => {
        const slug = platform.checked ? '' : schoolSlug.trim().toLowerCase();
        if (!platform.checked && !slug) throw new Error('Please enter your school short name.');
        if (!email.trim() || !password) throw new Error('Please enter your email and password.');
        await clearLists();
        startLoading('Signing you in…', { after: 300 }); // a server that was asleep can take a minute
        try {
          await signIn({ email: email.trim(), password, schoolSlug: slug });
        } catch (err) {
          stopLoading();
          throw err;
        }
        if (slug) {
          rememberSchool(slug);
          forgetAnswered(slug);
        }
        startLoading(slug ? 'Welcome. Opening your school…' : 'Welcome. Opening your schools…', { atLeast: 1200 });
        go('#/');
      },
    },
    school,
    field('Email', 'email', { type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' }),
    field('Password', 'password', { type: 'password', autocomplete: 'current-password' }),
    h('div', { class: 'check' }, platform, h('label', { for: 'platform' }, 'I manage the YourSmartSchool platform'))),
    h('p', { class: 'hint' }, 'Forgotten your password? Ask your school office to reset it. On the platform team, ask a super admin.'),
    h('p', {}, 'Is your school not here yet? ', h('a', { href: '#/join' }, 'Add your school')),
    !isInstalled() && h('p', {}, h('a', { href: '#/' }, 'What is YourSmartSchool?'))));
}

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
        if (newPassword.length < 10) throw new Error('Your new password needs at least 10 characters.');
        if (newPassword !== again) throw new Error('The two new passwords are not the same.');
        await changePassword(currentPassword, newPassword);
        say('Your password has been changed.');
        go('#/');
      },
    },
    field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' }),
    field('New password', 'newPassword', {
      type: 'password', autocomplete: 'new-password', hint: 'At least 10 characters. Three or four unrelated words work well.',
    }),
    field('New password again', 'again', { type: 'password', autocomplete: 'new-password' })),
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
      school && [h('dt', {}, 'School'), h('dd', {}, school.name)]),
    h('div', { class: 'actions stack' },
      h('a', { class: 'button', href: '#/password' }, 'Change password'),
      h('button', { type: 'button', onclick: () => leave(go) }, 'Sign out'),
      h('button', { type: 'button', onclick: () => leave(go, { everywhere: true }) }, 'Sign out on all devices')),
  ];
}
