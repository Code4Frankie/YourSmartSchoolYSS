import { icon } from './icons.js';

/**
 * Builds page parts. Text always goes in as text, never as HTML, so nothing
 * a person typed can become part of the page's code.
 */
export function h(tag, attributes, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'value' && tag === 'input') element.defaultValue = value; // so typing can be told apart later
    else if (['value', 'checked', 'disabled'].includes(name)) element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

/** Tells the person something, on screen and to a screen reader. With `keep`, it stays until closed. */
export function say(message, kind = 'good', { keep = false } = {}) {
  const box = document.getElementById('status');
  const close = keep && h('button', { type: 'button', class: 'plain', onclick: () => box.replaceChildren() }, 'Close');
  box.replaceChildren(h('p', { class: `toast ${kind}` }, message, ' ', close));
  clearTimeout(say.timer);
  if (!keep) say.timer = setTimeout(() => box.replaceChildren(), 6000);
}

export const heading = (text, ...actions) => h('div', { class: 'heading' },
  h('h1', { tabindex: '-1' }, text), actions.length > 0 && h('div', { class: 'actions' }, actions));

/** A heading with someone's name, kept out of the browser's history. */
export function nameHeading(name, title) {
  const element = heading(name);
  element.firstChild.dataset.title = title;
  return element;
}

/**
 * Parts of the page with typing that is not saved yet. A part that is no
 * longer on the page does not count, so a slow save cannot affect the next one.
 */
const unsaved = new Set();
export const setUnsaved = (part, value) => { unsaved[value ? 'add' : 'delete'](part); };
export const clearUnsaved = () => unsaved.clear();
export const hasUnsaved = () => [...unsaved].some((part) => part.isConnected);

let nextId = 0;
export const uniqueId = (name) => `${name}-${nextId += 1}`;

/** A password box with an eye that shows what was typed, and hides it again. */
function withEye(input) {
  const words = h('span', { class: 'hidden-text' });
  const eye = h('button', { type: 'button', class: 'eye', onclick: () => set(input.type === 'password') }, words);
  const set = (shown) => {
    input.type = shown ? 'text' : 'password';
    words.textContent = shown ? 'Hide password' : 'Show password';
    eye.replaceChildren(icon(shown ? 'hide' : 'eye'), words);
  };
  input.hidePassword = () => set(false);
  set(false);
  return h('div', { class: 'secret' }, input, eye);
}

/** A labelled input. `options` makes it a list to choose from. */
export function field(label, name, { hint, options, ...attributes } = {}) {
  const id = uniqueId(name);
  const hintId = hint && `${id}-hint`;
  const shared = { id, name, 'aria-describedby': hintId, ...attributes };
  const input = options
    ? h('select', { ...shared, value: undefined }, options.map(([value, text]) => (
      h('option', { value, selected: value === attributes.value }, text))))
    : h('input', { type: 'text', autocomplete: 'off', ...(attributes.type === 'password' && { autocapitalize: 'none', spellcheck: 'false' }), ...shared });
  return h('div', { class: 'field' },
    h('label', { for: id }, label), hint && h('p', { class: 'hint', id: hintId }, hint), attributes.type === 'password' ? withEye(input) : input);
}

/**
 * A form that shows problems at the top, moves there, and cannot be sent
 * twice by tapping twice.
 */
export function form({ submit, label, busy = 'Saving…', cancel }, ...fields) {
  const problem = h('div', { class: 'problem', role: 'alert', tabindex: '-1', hidden: true });
  const button = h('button', { class: 'primary', type: 'submit' }, label);
  const element = h('form', {
    novalidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      if (button.disabled) return;
      problem.hidden = true;
      for (const input of element.elements) input.hidePassword?.();
      button.disabled = true;
      button.textContent = busy;
      try {
        await submit(Object.fromEntries(new FormData(element)));
      } catch (err) {
        problem.textContent = err.message;
        problem.hidden = false;
        problem.focus();
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    },
  }, problem, fields, h('div', { class: 'actions' }, button, cancel && h('a', { class: 'button', href: cancel }, 'Cancel')));
  return element;
}

/** The short name with the full one under it. */
export const brandName = () => h('span', { class: 'brand-name' }, h('strong', {}, 'YSS'), ' ', h('span', {}, 'YourSmartSchool'));

/** Who makes YSS. Never on a school's own papers. */
export const maker = () => h('p', { class: 'maker no-print' }, 'YSS is a product of ',
  h('a', { href: 'https://www.frankiecode.org.ng', target: '_blank', rel: 'noopener noreferrer' }, 'Frankiecode Solutions'));

/** Asks before something that matters. Answers true or false. */
export function confirm({ title, text, yes, no = 'Cancel' }) {
  return new Promise((done) => {
    const id = uniqueId('dialog');
    const close = (answer) => { dialog.close(); dialog.remove(); done(answer); };
    const dialog = h('dialog', { 'aria-labelledby': id, oncancel: (e) => { e.preventDefault(); close(false); } },
      h('h2', { id }, title), h('p', {}, text),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'danger', onclick: () => close(true) }, yes),
        h('button', { type: 'button', onclick: () => close(false) }, no)));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Shows a new password once, until the person says they have it. */
export function showPassword({ name, email, password }) {
  return new Promise((done) => {
    const id = uniqueId('dialog');
    const close = () => { dialog.close(); dialog.remove(); done(); };
    const dialog = h('dialog', { 'aria-labelledby': id, oncancel: (e) => e.preventDefault() },
      h('h2', { id }, 'Temporary password'),
      h('p', {}, `For ${name || email}. Write it down or read it out now. It will not be shown again.`),
      h('p', { class: 'password' }, password),
      h('p', { class: 'hint' }, 'They will choose their own password the first time they sign in.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: close }, 'I have written it down')));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** A table on a wide screen, and one card for each row on a phone. */
export function table(caption, columns, rows, empty = 'Nothing here yet.') {
  if (rows.length === 0) return h('p', { class: 'empty' }, empty);
  return h('table', { class: columns.length > 3 && 'full' },
    h('caption', { class: 'hidden-text' }, caption),
    h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell, i) => h('td', { 'data-label': columns[i] }, cell))))));
}

/** Previous and next links for a long list. */
export function pager({ page, limit, total }, linkTo) {
  const last = Math.max(1, Math.ceil(total / limit));
  if (last === 1) return h('p', { class: 'hint' }, `${total} in total`);
  return h('nav', { class: 'pager', 'aria-label': 'Pages' },
    page > 1 && h('a', { class: 'button', href: linkTo(page - 1) }, 'Previous'),
    h('span', {}, `Page ${page} of ${last} (${total} in total)`),
    page < last && h('a', { class: 'button', href: linkTo(page + 1) }, 'Next'));
}

/** How much of a whole, as a bar with the same thing in words under it. */
export function bar(part, whole, text) {
  const id = uniqueId('bar');
  return h('div', { class: 'bar' }, h('progress', { max: String(whole || 1), value: String(part), 'aria-labelledby': id }), h('p', { id }, text));
}

export const tag = (text, kind = '') => h('span', { class: `tag ${kind}` }, text);

const ZONE = 'Africa/Lagos';
export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
export const showTime = (value) => (value
  ? new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : 'Never');
export const showDate = (day) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date(`${day}T00:00:00Z`));
export const fullName = (person) => `${person.lastName}, ${person.firstName}`;

/** The first letters of a name, for a round picture. */
export const initials = (name) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join('');

/** Leaves out what was not filled in. */
export const filled = (values) => Object.fromEntries(Object.entries(values)
  .map(([name, value]) => [name, value.trim()]).filter(([, value]) => value !== ''));
