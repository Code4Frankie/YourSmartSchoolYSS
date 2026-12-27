import { callPublic, supportChat } from '../api.js';
import { icon } from '../icons.js';
import { startLoading, stopLoading } from '../loading.js';
import { forgetRequest, readRequest, rememberSchool, saveRequest } from '../session.js';
import { confirm, field, form, h, heading, say } from '../ui.js';
import { isInstalled } from './welcome.js';

const waitFor = async (text, work) => {
  startLoading(text, { after: 300 });
  try {
    return await work();
  } finally {
    stopLoading();
  }
};

/** Ways to ask a person. Added when the API says there are any. */
function support(asked) {
  const box = h('section', { class: 'support', hidden: true, 'aria-labelledby': 'support-title' },
    h('h2', { id: 'support-title' }, 'Need help?'),
    h('p', {}, 'Chat with us on WhatsApp if you need more support, or if something here is not clear. Your first message is written for you.'));
  asked.then(({ chats }) => {
    if (!chats) return;
    box.append(h('div', { class: 'actions' }, Array.from({ length: chats }, (_, i) => h('a', {
      class: 'button chat', href: supportChat(i + 1), target: '_blank', rel: 'noopener noreferrer',
    }, icon('chat'), `Chat with Support ${i + 1}`, h('span', { class: 'hidden-text' }, ' on WhatsApp, opens a new tab')))));
    box.hidden = false;
  });
  return box;
}

/** What a new school can use. The form works without the answer. */
const whatIsOpen = () => callPublic('GET', '/support').catch(() => ({}));

const page = (content, asked = whatIsOpen()) => h('div', { class: 'join' },
  h('p', { class: 'brand' }, h('a', { href: isInstalled() ? '#/sign-in' : '#/' }, h('img', { src: '/icons/icon.svg', alt: '', width: '44', height: '44' }), 'YourSmartSchool'),
    h('a', { class: 'button', href: '#/sign-in' }, 'Sign in')),
  content, support(asked));

const code = (reference) => [
  h('p', {}, 'Your request code. Write it down, so that you can see the answer on any phone or computer:'),
  h('p', { class: 'password' }, reference),
];

function answerView({ status, schoolName, slug }, reference, { refresh }) {
  const again = (text) => h('button', { type: 'button', onclick: async () => {
    if (status === 'pending' && !(await confirm({
      title: 'Did you write down the code?', yes: 'Yes, I have it',
      text: `You need ${reference} to see the answer for ${schoolName}. This device will not remember it any more.`,
    }))) return;
    forgetRequest();
    await refresh();
  } }, text);
  if (status === 'approved') {
    const signIn = () => { rememberSchool(slug); forgetRequest(); };
    return page([heading(`${schoolName} is in`), h('section', { class: 'panel' },
      h('p', {}, 'Your school’s short name is:'), h('p', { class: 'password' }, slug),
      h('p', {}, 'Sign in with this short name, your email, and the password you chose. Your teachers and parents will use the same short name.'),
      h('div', { class: 'actions' }, h('a', { class: 'button primary', href: '#/sign-in', onclick: signIn }, 'Sign in and set up your school'), again('This is not my school')))]);
  }
  if (status === 'declined') {
    return page([heading('We could not add your school'), h('section', { class: 'panel' },
      h('p', {}, `The request for ${schoolName} was not accepted. If you think this is a mistake, you can ask again and check the phone number and email.`),
      h('div', { class: 'actions' }, again('Ask again')))]);
  }
  return page([heading('We have your request'), h('section', { class: 'panel' },
    h('p', {}, `We look at every school ourselves before it opens. We may call you to check that ${schoolName} is really asking.`),
    code(reference),
    h('p', { class: 'hint' }, 'No email is sent. Open this page again to see the answer.'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary', onclick: async () => { await refresh(); if (document.querySelector('.join .password')?.textContent === reference) say('No answer yet.'); } }, 'Look again'),
      again('Ask for another school')))]);
}

let last = {}; // sending the same details again after a lost answer finds the first request

const requestForm = (refresh) => form({
  label: 'Send request',
  busy: 'Sending…',
  submit: async ({ schoolName, contactName, email, phone, password, again }) => {
    if ([schoolName, contactName, email, phone].some((value) => !value.trim())) throw new Error('Please fill in every box.');
    if (password.length < 10) throw new Error('Your password needs at least 10 characters.');
    if (password !== again) throw new Error('The two passwords are not the same.');
    const body = { schoolName, contactName, email, phone, password };
    const details = JSON.stringify(body);
    if (last.details !== details) last = { details, key: crypto.randomUUID() };
    const { reference } = await waitFor('Sending your request…', () => callPublic('POST', '/signups', { body: { ...body, key: last.key } }));
    last = {};
    saveRequest(reference);
    await refresh();
    window.scrollTo(0, 0);
    document.querySelector('h1')?.focus();
  },
},
field('School name', 'schoolName', { maxlength: '120', autocomplete: 'organization' }),
field('Your name', 'contactName', { maxlength: '80', autocomplete: 'name', hint: 'You become the school’s first admin.' }),
field('Your email', 'email', { type: 'email', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', hint: 'You sign in with this.' }),
field('Your phone number', 'phone', { type: 'tel', autocomplete: 'tel', maxlength: '20', hint: 'So that we can call you.' }),
field('Choose a password', 'password', { type: 'password', autocomplete: 'new-password', hint: 'At least 10 characters. Three or four unrelated words work well.' }),
field('The password again', 'again', { type: 'password', autocomplete: 'new-password' }),
h('p', { class: 'hint' }, 'We use these details only to set up your school and to call you about it. The request is removed 30 days after our answer, or after 90 days if there is none. If your school joins, your name, email and password become your account, and we keep your phone number so that we can call you.'));

export async function joinView({ refresh }) {
  const reference = readRequest();
  if (reference) {
    try {
      return [answerView(await callPublic('POST', '/signups/status', { body: { reference } }), reference, { refresh })];
    } catch (err) {
      if (err.status !== 404) throw err;
      forgetRequest(); // it ran out
    }
  }
  const asked = whatIsOpen();
  const panel = h('section', { class: 'panel' }, requestForm(refresh));
  asked.then(({ joining }) => {
    if (joining === false) panel.replaceChildren(h('p', {}, 'We are not taking new schools right now. Please try again later.'));
  });
  return [page([
    heading('Add your school'),
    h('ol', { class: 'steps' },
      h('li', {}, h('strong', {}, 'Tell us about your school'), h('span', {}, 'It takes about two minutes.')),
      h('li', {}, h('strong', {}, 'We check it'), h('span', {}, 'This keeps strangers from opening a school in your name.')),
      h('li', {}, h('strong', {}, 'Sign in and set up'), h('span', {}, 'A short list shows you what to do first.'))),
    h('p', {}, 'YourSmartSchool is free for now.'),
    panel,
    h('details', {}, h('summary', {}, 'I have a request code'),
      form({
        label: 'See the answer',
        busy: 'Looking…',
        submit: async (values) => {
          const typed = values.reference.trim().toLowerCase();
          if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/.test(typed)) throw new Error('The code has four groups of four, such as k7mq-xw3p-9rta-hd4n.');
          await waitFor('Looking…', () => callPublic('POST', '/signups/status', { body: { reference: typed } }));
          saveRequest(typed);
          await refresh();
        },
      }, field('Request code', 'reference', { maxlength: '19', autocapitalize: 'none', spellcheck: 'false', autocomplete: 'off' }))),
  ], asked)];
}
