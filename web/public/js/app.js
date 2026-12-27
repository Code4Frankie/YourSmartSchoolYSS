import { ApiError, OfflineError, onSignedOut } from './api.js';
import { onWaitingChange, sendWaiting } from './registers.js';
import { clearSession, hasExpiredSession, onOtherTab, readSession } from './session.js';
import { clearLists, listWaiting } from './store.js';
import { clearUnsaved, confirm, h, hasUnsaved, heading, say, showTime } from './ui.js';
import { accountView, passwordView, signInView } from './views/account.js';
import { announcementsView } from './views/announcements.js';
import { classesForAttendance, registerView } from './views/attendance.js';
import { childReportView, childView, parentHome } from './views/family.js';
import { parentsView } from './views/parents.js';
import { schoolsView, schoolView } from './views/platform.js';
import { reportsView, resultsView, sheetView } from './views/results.js';
import { classesView, classView, homeView, studentsView, studentView, teachersView } from './views/school.js';
import { alertsView, auditView } from './views/security.js';
import { markingView, subjectsView, subjectView } from './views/subjects.js';
import { startYearView, yearsView, yearView } from './views/years.js';

const ADMIN = ['school_admin'];
const STAFF = ['school_admin', 'teacher'];
const PLATFORM = ['platform_admin'];
const PARENT = ['parent'];
const ANYONE = ['platform_admin', 'school_admin', 'teacher', 'parent'];

/**
 * Which screens each role sees. This only keeps the menu tidy: the API
 * decides what anyone may do.
 */
const ROUTES = [
  [/^\/students$/, studentsView, ADMIN],
  [/^\/students\/(new|[0-9a-f]{24})$/, studentView, ADMIN],
  [/^\/classes$/, classesView, ADMIN],
  [/^\/classes\/([0-9a-f]{24})$/, classView, ADMIN],
  [/^\/subjects$/, subjectsView, ADMIN],
  [/^\/subjects\/([0-9a-f]{24})$/, subjectView, ADMIN],
  [/^\/marking$/, markingView, ADMIN],
  [/^\/results$/, resultsView, STAFF],
  [/^\/results\/([0-9a-f]{24})\/([0-9a-f]{24})\/([123])$/, sheetView, STAFF],
  [/^\/reports\/([0-9a-f]{24})\/([123])$/, reportsView, STAFF],
  [/^\/years$/, yearsView, ADMIN],
  [/^\/years\/([0-9a-f]{24})$/, yearView, ADMIN],
  [/^\/years\/([0-9a-f]{24})\/start$/, startYearView, ADMIN],
  [/^\/parents$/, parentsView, ADMIN],
  [/^\/child\/([0-9a-f]{24})$/, childView, PARENT],
  [/^\/child\/([0-9a-f]{24})\/report\/([0-9a-f]{24})\/([123])$/, childReportView, PARENT],
  [/^\/announcements$/, announcementsView, [...STAFF, ...PARENT]],
  [/^\/teachers$/, teachersView, ADMIN],
  [/^\/attendance$/, classesForAttendance, STAFF],
  [/^\/attendance\/([0-9a-f]{24})\/(\d{4}-\d{2}-\d{2})$/, registerView, STAFF],
  [/^\/schools$/, schoolsView, PLATFORM],
  [/^\/schools\/([0-9a-f]{24})$/, schoolView, PLATFORM],
  [/^\/audit$/, auditView, [...ADMIN, ...PLATFORM]],
  [/^\/alerts$/, alertsView, [...ADMIN, ...PLATFORM]],
  [/^\/account$/, accountView, ANYONE],
  [/^\/password$/, passwordView, ANYONE],
  [/^\/more$/, moreView, ANYONE],
];
const HOME = { school_admin: homeView, teacher: homeView, platform_admin: schoolsView, parent: parentHome };

/** Menu entries. On a phone the ones after the fourth move under More. */
const MENU = {
  school_admin: [['#/', 'Home'], ['#/students', 'Students'], ['#/classes', 'Classes'], ['#/attendance', 'Attendance'],
    ['#/results', 'Results'], ['#/subjects', 'Subjects'], ['#/teachers', 'Teachers'], ['#/parents', 'Parents'],
    ['#/announcements', 'Announcements'], ['#/years', 'School year'], ['#/alerts', 'Security alerts'], ['#/audit', 'Audit log'], ['#/account', 'Your account']],
  teacher: [['#/', 'Attendance'], ['#/results', 'Results'], ['#/announcements', 'Announcements'], ['#/account', 'Your account']],
  platform_admin: [['#/', 'Schools'], ['#/alerts', 'Alerts'], ['#/audit', 'Audit log'], ['#/account', 'Your account']],
  parent: [['#/', 'Home'], ['#/announcements', 'Announcements'], ['#/account', 'Your account']],
};
const ON_PHONE = 4;

function moreView({ session }) {
  return [heading('More'), h('ul', { class: 'cards wide' },
    MENU[session.user.role].slice(ON_PHONE).map(([href, text]) => h('li', {}, h('a', { href }, h('strong', {}, text)))))];
}

function menu(role, path) {
  const entries = MENU[role];
  const isHere = (href) => (href === '#/' ? path === '/' || (role === 'platform_admin' && path.startsWith('/schools')) || path.startsWith('/child/')
    : path.startsWith(href.slice(1)));
  const link = (href, text, className) => h('a', { href, class: className, 'aria-current': isHere(href) ? 'page' : undefined }, text);
  return h('nav', { class: 'menu', 'aria-label': 'Main' },
    entries.map(([href, text], i) => link(href, text, i >= ON_PHONE && 'wide-only')),
    entries.length > ON_PHONE && link('#/more', 'More', 'phone-only'));
}

const app = document.getElementById('app');
let shown = 0;
let shownHash = null;

const go = (hash) => {
  if (location.hash === hash || (hash === '#/' && location.hash === '')) return show();
  location.hash = hash;
  return undefined;
};

/** Draws the page for the current address. */
async function show({ keepPlace = false } = {}) {
  const turn = shown += 1;
  const session = readSession();
  const [path, search = ''] = (location.hash.slice(1) || '/').split('?');
  const context = { session, query: new URLSearchParams(search), params: [], go, refresh: () => show({ keepPlace: true }) };

  let view = signInView;
  if (session?.user.mustChangePassword) view = passwordView;
  else if (session) {
    view = path === '/' ? HOME[session.user.role] : null;
    for (const [pattern, candidate, roles] of ROUTES) {
      const match = pattern.exec(path);
      if (match && roles.includes(session.user.role)) {
        view = candidate;
        context.params = match.slice(1);
      }
    }
  }

  let content;
  try {
    content = view ? await view(context) : [heading('Page not found'), h('p', {}, h('a', { href: '#/' }, 'Go to the first page'))];
  } catch (err) {
    if (err.errorCode === 'SIGN_IN_REQUIRED') return; // the sign-in page is on its way
    if (err.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      content = [passwordView({ ...context, session: { ...session, user: { ...session.user, mustChangePassword: true } } })];
    } else {
      if (!(err instanceof ApiError || err instanceof OfflineError)) console.error(err);
      content = [heading(err instanceof OfflineError ? 'No connection' : 'We could not open this page'),
        h('p', {}, err instanceof ApiError || err instanceof OfflineError ? err.message : 'Something went wrong. Please try again.'),
        h('button', { type: 'button', onclick: () => show() }, 'Try again')];
    }
  }
  if (turn !== shown) return; // the person has already moved on

  clearUnsaved();
  const main = h('main', { id: 'main', tabindex: '-1' }, content);
  const inside = session && !session.user.mustChangePassword;
  app.replaceChildren(...(inside
    ? [h('header', {}, h('a', { href: '#/', class: 'brand' }, h('img', { src: '/icons/icon.svg', alt: '', width: '32', height: '32' }), session.school?.name ?? 'YourSmartSchool'), waitingNote),
      menu(session.user.role, path), main]
    : [main]));
  document.title = `${main.querySelector('h1')?.dataset.title ?? main.querySelector('h1')?.textContent} | YourSmartSchool`;
  if (!keepPlace && shownHash !== null) {
    window.scrollTo(0, 0);
    main.querySelector('h1')?.focus();
  }
  shownHash = location.hash;
}

let asking = false;
/** Moves to the new address, but asks first if something is not saved. */
async function onAddress() {
  if (!hasUnsaved()) {
    await show();
    return;
  }
  const next = location.hash;
  history.pushState(null, '', shownHash || '#/');
  if (asking) return;
  asking = true;
  const leaving = await confirm({
    title: 'Leave without saving?', text: 'What you typed on this page has not been saved.', yes: 'Leave', no: 'Stay here',
  });
  asking = false;
  if (!leaving) return;
  clearUnsaved();
  go(next);
}

/** The small note in the header while registers are waiting to be sent. */
const waitingNote = h('a', { href: '#/attendance', class: 'waiting', hidden: true });
async function countWaiting() {
  const user = readSession()?.user;
  const waiting = user ? await listWaiting(user.id) : [];
  waitingNote.hidden = waiting.length === 0;
  waitingNote.textContent = `${waiting.length} not sent`;
}

async function sendIfWaiting() {
  const user = readSession()?.user;
  if (!user || !navigator.onLine) return;
  const before = (await listWaiting(user.id)).filter((w) => !w.problem).length;
  if (before === 0) return;
  await sendWaiting(user.id);
  const left = await listWaiting(user.id);
  if (left.length < before) say('Waiting registers have been sent.');
  if (left.some((w) => w.problem)) say('A register needs you to look at it.', 'bad');
  if (location.hash.startsWith('#/attendance') === false && location.hash !== '#/') return;
  if (!/^#\/attendance\/./.test(location.hash)) await show({ keepPlace: true });
}

async function start() {
  if (hasExpiredSession()) clearSession();
  if (!readSession()) await clearLists();
  onSignedOut(async () => {
    await clearLists();
    say('Please sign in again.', 'warn');
    await show();
  });
  window.addEventListener('beforeunload', (event) => { if (hasUnsaved()) event.preventDefault(); });
  onOtherTab(() => location.reload());
  onWaitingChange(countWaiting);
  window.addEventListener('hashchange', onAddress);
  // The address after # chooses the page, so this link moves there by hand.
  document.querySelector('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    document.getElementById('main')?.focus();
  });
  window.addEventListener('online', sendIfWaiting);
  setInterval(sendIfWaiting, 30_000);
  let warned = null;
  setInterval(async () => {
    const ends = readSession()?.sessionEndsAt;
    if (ends && ends !== warned && new Date(ends) - Date.now() < 10 * 60_000) {
      warned = ends;
      say(`You will be signed out at ${showTime(ends)}. Please save your work and sign in again.`, 'warn', { keep: true });
    }
    if (!hasExpiredSession()) return;
    clearSession();
    await clearLists();
    await show();
  }, 60_000);

  await countWaiting();
  await show();
  await sendIfWaiting();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

start();
