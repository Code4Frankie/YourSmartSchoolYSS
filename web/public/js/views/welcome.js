import { h, maker } from '../ui.js';

/** The app put on a phone's home screen goes straight to signing in. */
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

const NAME = 'YourSmartSchool';
const picture = (name, width, height, alt, kind) => h('div', { class: kind },
  h('img', { src: `/welcome/${name}.webp`, width: String(width), height: String(height), alt }));
const signIn = (text, kind) => h('a', { class: `button ${kind}`, href: '#/sign-in' }, text);
const join = (kind) => h('a', { class: `button ${kind}`, href: '#/join' }, 'Add your school');

/** The page a visitor sees first. It promises only what the app does today. */
export function welcomeView() {
  const more = h('section', { class: 'jobs', id: 'jobs', tabindex: '-1', 'aria-labelledby': 'jobs-title' },
    h('h2', { id: 'jobs-title' }, 'Made for how a school day really goes'),
    h('div', { class: 'job' },
      h('div', {},
        h('h3', {}, 'The register works without a network'),
        h('p', {}, 'Teachers mark the class on their own phone. If the connection drops, the marks stay on the phone and go to the school once it is back and the app is open.'),
        h('p', { class: 'small' }, 'A teacher opens the class once with a connection first.')),
      picture('register', 600, 1231, 'A class register on a phone. Each student has the buttons Present, Absent, Late and Excused.', 'phone')),
    h('div', { class: 'job' },
      h('div', {},
        h('h3', {}, 'Report cards add themselves up'),
        h('p', {}, 'Teachers enter the scores. Totals, grades and positions are worked out for them. Once the school locks the results, parents can open the report card and print it.')),
      picture('report', 1300, 881, 'A report card with test and exam scores, a total, a grade and a remark for each subject.', 'paper')),
    h('div', { class: 'job' },
      h('div', {},
        h('h3', {}, 'The office and parents see the same payments'),
        h('p', {}, 'Make the invoices for a whole class at once. Record each payment, and the parent sees the receipt straight away. The list of who still owes is always ready.')),
      picture('fees', 1280, 800, 'The fees page. It shows what was billed, received and is still owed, for the school and for each class.', 'window')));

  const also = [
    ['Announcements', 'Tell parents, teachers or everyone at once.'],
    ['Parent accounts', 'One sign-in shows all their children at the school.'],
    ['A new school year', 'Move every class up together, and keep the old records.'],
    ['Lists from Excel', 'Bring in students, teachers and parents as a CSV file.'],
  ];
  const safe = [
    ['Each school is separate', 'One school cannot open another school’s records.'],
    ['People see only their part', 'Teachers see their classes. Parents see their own children.'],
    ['Changes leave a trace', 'The school can look up who saved scores or recorded a payment, and when.'],
  ];
  const start = [
    ['Send the form', 'Your school’s name, your own name, phone and email, and a password you choose.'],
    ['We check and call', 'We look at every school ourselves, so nobody can open one in your name.'],
    ['Sign in and set up', 'Five first steps take you from the school year to the first register.'],
  ];
  const list = (items) => h('ul', {}, items.map(([title, text]) => h('li', {}, h('h3', {}, title), h('p', {}, text))));

  return h('div', { class: 'landing' },
    h('div', { class: 'first' },
      h('div', { class: 'bar-top' },
        h('p', { class: 'name' }, h('img', { src: '/icons/icon.svg', alt: '', width: '44', height: '44' }), NAME),
        signIn('Sign in', 'clear')),
      h('div', { class: 'intro' },
        h('div', {},
          h('h1', { tabindex: '-1' }, 'Run your whole school from one place'),
          h('p', {}, `${NAME}, or YSS for short, brings registers, results, fees and news for parents together in one simple app for nursery, primary and secondary schools in Nigeria.`),
          h('p', { class: 'free' }, 'Free for now'),
          h('div', { class: 'actions' }, join('gold'),
            h('button', { type: 'button', class: 'clear', onclick: () => { more.scrollIntoView(); more.focus({ preventScroll: true }); } }, 'See what it does'))),
        h('div', { class: 'screens' },
          picture('admin', 1440, 900, 'The school office’s first page on a computer, with today’s attendance and the term’s fees.', 'window'),
          picture('child', 600, 1231, 'What a parent sees on a phone: their child’s attendance and report cards.', 'phone')))),
    more,
    h('section', { class: 'also', 'aria-labelledby': 'also-title' }, h('h2', { id: 'also-title' }, 'And the rest of the office work'), list(also)),
    h('section', { class: 'safe', 'aria-labelledby': 'safe-title' }, h('h2', { id: 'safe-title' }, 'Children’s records, kept with care'), list(safe)),
    h('section', { class: 'start', 'aria-labelledby': 'start-title' }, h('h2', { id: 'start-title' }, 'How your school joins'),
      h('ol', {}, start.map(([title, text]) => h('li', {}, h('h3', {}, title), h('p', {}, text))))),
    h('section', { class: 'last', 'aria-labelledby': 'last-title' },
      h('h2', { id: 'last-title' }, 'YSS is free for now'),
      h('p', {}, 'Ask to add your school today. Teachers and parents get their accounts from their school.'),
      h('div', { class: 'actions' }, join('dark'), signIn('Sign in to your school', 'line'))),
    h('footer', {}, h('p', {}, `${NAME} (YSS)`), h('p', {}, 'The pictures show a demonstration school. Its records are made up.'), maker()));
}

const OPENING = 5000;
const SEEN = 'yss.opened';

/**
 * The logo turns like a coin for five seconds with a welcome, once for each
 * visit. It can be skipped, and does not turn for people who asked their
 * device for less movement.
 */
export async function playOpening(app) {
  if (sessionStorage.getItem(SEEN)) return;
  sessionStorage.setItem(SEEN, '1');
  const face = (side) => h('img', { src: '/icons/logo.svg', alt: '', class: side, width: '180', height: '180' });
  const faces = [face('front'), face('back')];
  let finish;
  const over = new Promise((done) => { finish = done; });
  const skip = h('button', { type: 'button', class: 'clear', onclick: () => finish() }, 'Skip');
  const opening = h('div', { class: 'opening', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Welcome to ${NAME} (YSS)`, tabindex: '-1' },
    h('div', { class: 'coin' }, faces),
    h('p', { class: 'greeting' }, h('span', {}, 'Welcome to'), h('strong', {}, NAME), h('span', {}, 'YSS')),
    skip);
  const onKey = (event) => { if (event.key === 'Escape') finish(); };

  app.inert = true;
  document.body.append(opening);
  document.addEventListener('keydown', onKey);
  opening.focus({ preventScroll: true });
  await Promise.race([Promise.all(faces.map((img) => img.decode())).catch(() => {}), new Promise((r) => { setTimeout(r, 1500); }), over]);
  opening.classList.add('turning');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(finish, still ? 2000 : OPENING);
  await over;

  document.removeEventListener('keydown', onKey);
  app.inert = false;
  app.querySelector('h1')?.focus({ preventScroll: true });
  opening.classList.add('leaving');
  setTimeout(() => opening.remove(), still ? 0 : 400);
}
