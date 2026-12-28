import { call, updateSession } from '../api.js';
import { field, form, h, heading, say } from '../ui.js';

const SVG = 'http://www.w3.org/2000/svg';
/** Draws a QR code from its rows of ones and zeros. */
function qrCode(rows) {
  const svg = document.createElementNS(SVG, 'svg');
  const side = rows.length + 8;
  for (const [key, value] of [['viewBox', `-4 -4 ${side} ${side}`], ['class', 'qr'], ['role', 'img'], ['aria-label', 'QR code for your authenticator app'], ['shape-rendering', 'crispEdges']]) svg.setAttribute(key, value);
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', rows.flatMap((row, y) => [...row].map((dot, x) => (dot === '1' ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  svg.append(path);
  return svg;
}

const codeField = (label, hint) => field(label, 'code', { hint, inputmode: 'numeric', autocomplete: 'one-time-code', autocapitalize: 'none', maxlength: '14' });
const passwordField = () => field('Your password', 'currentPassword', { type: 'password', autocomplete: 'current-password' });

export function twoStepView({ session, go }) {
  const place = h('div', {});
  const show = (title, ...parts) => {
    place.replaceChildren(heading(title), ...parts);
    place.querySelector('h1').focus();
  };

  const codes = (backupCodes) => show('Keep your backup codes',
    h('p', {}, 'Two-step sign-in is on. Write these codes down and keep them somewhere safe, away from your phone. If you lose your phone, one of them lets you in. Each works once, and they are not shown again.'),
    h('ul', { class: 'codes' }, backupCodes.map((code) => h('li', {}, h('code', {}, code)))),
    h('button', { type: 'button', class: 'primary', onclick: () => go('#/account') }, 'I have written them down'));

  const connect = ({ key, address, picture }) => show('Connect your app',
    h('p', {}, 'In your authenticator app, add an account and scan this:'),
    qrCode(picture),
    h('p', {}, 'On this same phone? ', h('a', { href: address }, 'Open it in your app'), ', or type this key into the app:'),
    h('p', { class: 'password' }, key.match(/.{4}/g).join(' ')),
    form({
      label: 'Turn on',
      busy: 'Checking…',
      submit: async ({ code }) => {
        const { backupCodes } = await call('POST', '/auth/two-step/on', { body: { code: code.replace(/\s/g, '') } });
        await updateSession(session.user.id, { user: { twoStep: true } });
        codes(backupCodes);
      },
    }, codeField('Six-digit code from the app')));

  const off = [
    heading('Two-step sign-in'),
    h('p', {}, 'With this on, signing in asks for your password and then a code from an app on your phone. Someone who finds out your password still cannot get in.'),
    h('p', {}, 'You need an authenticator app, such as Google Authenticator or Microsoft Authenticator. It is free and works without a connection.'),
    form({ label: 'Set it up', busy: 'Checking…', submit: async (body) => connect(await call('POST', '/auth/two-step', { body })) }, passwordField()),
  ];
  const on = [
    heading('Two-step sign-in'),
    h('p', {}, 'It is on. Signing in asks for a code from your app after your password.'),
    h('p', {}, 'New phone, or no backup codes left? Turn it off here, then set it up again.'),
    form({
      label: 'Turn off',
      busy: 'Checking…',
      submit: async ({ currentPassword, code }) => {
        await call('POST', '/auth/two-step/off', { body: { currentPassword, code: code.replace(/\s/g, '') } });
        await updateSession(session.user.id, { user: { twoStep: false } });
        say('Two-step sign-in is off.');
        go('#/account');
      },
    }, passwordField(), codeField('Code from the app, or a backup code')),
  ];
  place.append(...(session.user.twoStep ? on : off));
  return h('div', { class: 'narrow' }, place);
}
