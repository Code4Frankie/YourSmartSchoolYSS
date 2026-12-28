import { ApiError, OfflineError, onSignedOut } from './api.js';
import { icon } from './icons.js';
import { shownLongEnough, startLoading, stopLoading } from './loading.js';
import { onWaitingChange, sendWaiting } from './registers.js';
import { ROLE_NAMES } from './roles.js';
import { clearSession, hasExpiredSession, onOtherTab, readSession } from './session.js';
import { clearLists, listWaiting } from './store.js';
import { brandName, clearUnsaved, confirm, h, hasUnsaved, heading, initials, maker, say, showTime } from './ui.js';
import { schoolMark } from './letterhead.js';
import { accountView, forgottenView, leave, passwordView, resetView, signInView } from './views/account.js';
import { announcementsView } from './views/announcements.js';
import { classesForAttendance, registerView } from './views/attendance.js';
import { dataView, importView } from './views/data.js';
import { detailsView } from './views/details.js';
import { childReportView, childView, parentHome } from './views/family.js';
import { classFeesView, feesView, invoicesView, invoiceView, receiptView } from './views/fees.js';
import { joinView } from './views/join.js';
import { parentsView } from './views/parents.js';
import { requestsView, schoolsView, schoolView } from './views/platform.js';
import { reportsView, resultsView, sheetView } from './views/results.js';
import { classesView, classView, homeView, studentsView, studentView, teachersView } from './views/school.js';
import { alertsView, auditView } from './views/security.js';
import { markingView, subjectsView, subjectView } from './views/subjects.js';
import { teamView } from './views/team.js';
import { twoStepView } from './views/two-step.js';
import { isInstalled, playOpening, welcomeView } from './views/welcome.js';
import { startYearView, yearsView, yearView } from './views/years.js';

const ADMIN = ['school_admin'];
const STAFF = ['school_admin', 'teacher'];
const SUPER = ['platform_admin'];
const PLATFORM = ['platform_admin', 'platform_schools', 'platform_support'];
const PARENT = ['parent'];
const ANYONE = [...PLATFORM, 'school_admin', 'teacher', 'parent'];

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
  [/^\/data$/, dataView, ADMIN],
  [/^\/data\/(students|teachers|parents)$/, importView, ADMIN],
  [/^\/fees$/, feesView, ADMIN],
  [/^\/fees\/([0-9a-f]{24})\/([123])$/, classFeesView, ADMIN],
  [/^\/invoices$/, invoicesView, ADMIN],
  [/^\/invoices\/([0-9a-f]{24})$/, invoiceView, [...ADMIN, ...PARENT]],
  [/^\/invoices\/([0-9a-f]{24})\/receipts\/([0-9a-f]{24})$/, receiptView, [...ADMIN, ...PARENT]],
  [/^\/parents$/, parentsView, ADMIN],
  [/^\/child\/([0-9a-f]{24})$/, childView, PARENT],
  [/^\/child\/([0-9a-f]{24})\/report\/([0-9a-f]{24})\/([123])$/, childReportView, PARENT],
  [/^\/announcements$/, announcementsView, [...STAFF, ...PARENT]],
  [/^\/teachers$/, teachersView, ADMIN],
  [/^\/attendance$/, classesForAttendance, STAFF],
  [/^\/attendance\/([0-9a-f]{24})\/(\d{4}-\d{2}-\d{2})$/, registerView, STAFF],
  [/^\/schools$/, schoolsView, PLATFORM],
  [/^\/schools\/([0-9a-f]{24})$/, schoolView, PLATFORM],
  [/^\/requests$/, requestsView, PLATFORM],
  [/^\/team$/, teamView, SUPER],
  [/^\/audit$/, auditView, [...ADMIN, ...SUPER]],
  [/^\/alerts$/, alertsView, [...ADMIN, ...SUPER]],
  [/^\/school$/, detailsView, ADMIN],
  [/^\/two-step$/, twoStepView, [...PLATFORM, ...ADMIN]],
  [/^\/account$/, accountView, ANYONE],
  [/^\/password$/, passwordView, ANYONE],
  [/^\/more$/, moreView, ANYONE],
];
const HOME = { school_admin: homeView, teacher: homeView, parent: parentHome };
for (const role of PLATFORM) HOME[role] = schoolsView;

/**
 * Menu entries, as address, name and icon. A phone shows the first four at the
 * bottom and the rest under More. A computer shows all of them at the side,
 * under the headings in SIDE.
 */
const HOME_LINK = ['#/', 'Home', 'home'];
const NEWS = ['#/announcements', 'Announcements', 'announcements'];
const ACCOUNT = ['#/account', 'Your account', 'account'];
const AUDIT = ['#/audit', 'Audit log', 'audit'];
const SCHOOLS = [['#/', 'Schools', 'schools'], ['#/requests', 'Requests', 'join']];
const MENU = {
  school_admin: [HOME_LINK, ['#/students', 'Students', 'students'], ['#/classes', 'Classes', 'classes'], ['#/attendance', 'Attendance', 'attendance'],
    ['#/results', 'Results', 'results'], ['#/fees', 'Fees', 'fees'], ['#/subjects', 'Subjects', 'subjects'], ['#/teachers', 'Teachers', 'teachers'],
    ['#/parents', 'Parents', 'parents'], NEWS, ['#/years', 'School year', 'years'], ['#/school', 'School details', 'schools'], ['#/data', 'Import and export', 'data'],
    ['#/alerts', 'Security alerts', 'alerts'], AUDIT, ACCOUNT],
  teacher: [['#/', 'Attendance', 'attendance'], ['#/results', 'Results', 'results'], NEWS, ACCOUNT],
  platform_admin: [...SCHOOLS, ['#/team', 'Team', 'parents'], ['#/alerts', 'Alerts', 'alerts'], AUDIT, ACCOUNT],
  platform_schools: [...SCHOOLS, ACCOUNT],
  platform_support: [...SCHOOLS, ACCOUNT],
  parent: [HOME_LINK, NEWS, ACCOUNT],
};
const SIDE = {
  school_admin: [
    ['', ['#/']], ['People', ['#/students', '#/teachers', '#/parents']], ['Teaching', ['#/classes', '#/subjects', '#/attendance', '#/results']],
    ['Office', ['#/fees', '#/announcements', '#/years', '#/school', '#/data']], ['Safety', ['#/alerts', '#/audit', '#/account']],
  ],
};
const ON_PHONE = 4;

function moreView({ session }) {
  return [heading('More'), h('ul', { class: 'cards wide' },
    MENU[session.user.role].slice(ON_PHONE).map(([href, text, picture]) => h('li', {}, h('a', { href, class: 'with-icon' }, icon(picture), h('strong', {}, text)))))];
}

const isHere = (role, path, href) => (href === '#/'
  ? path === '/' || (PLATFORM.includes(role) && path.startsWith('/schools')) || path.startsWith('/child/')
    || (role === 'teacher' && path.startsWith('/attendance')) || (role === 'parent' && path.startsWith('/invoices'))
  : path.startsWith(href.slice(1)) || (href === '#/fees' && path.startsWith('/invoices'))
    || (href === '#/results' && path.startsWith('/reports')) || (href === '#/subjects' && path === '/marking'));

/** Two menus are made, and the screen's width decides which one is there. */
function menus(session, path) {
  const { role } = session.user;
  const entries = MENU[role];
  const link = ([href, text, picture]) => h('a', { href, 'aria-current': isHere(role, path, href) ? 'page' : undefined }, icon(picture), h('span', {}, text));
  const groups = SIDE[role] ?? [['', entries.map(([href]) => href)]];
  return [
    h('nav', { class: 'menu', 'aria-label': 'Main' },
      entries.slice(0, ON_PHONE).map(link), entries.length > ON_PHONE && link(['#/more', 'More', 'audit'])),
    h('nav', { class: 'side', 'aria-label': 'Main' },
      h('p', { class: 'brand' }, h('img', { src: '/icons/icon.svg', alt: '', width: '40', height: '40' }), brandName()),
      groups.map(([title, addresses]) => [
        title && h('p', { class: 'side-title' }, title),
        h('ul', {}, addresses.map((href) => h('li', {}, link(entries.find(([to]) => to === href))))),
      ])),
  ];
}

const top = (session) => h('header', {},
  h('a', { href: '#/', class: 'brand' }, session.school ? schoolMark(session.school.name) : h('img', { src: '/icons/icon.svg', alt: '', width: '32', height: '32' }), session.school?.name ?? 'YSS'),
  waitingNote,
  h('div', { class: 'who' },
    h('span', { class: 'round', 'aria-hidden': 'true' }, initials(session.user.name || session.user.email)),
    h('span', {}, h('strong', {}, session.user.name || session.user.email), h('span', {}, ROLE_NAMES[session.user.role])),
    h('button', { type: 'button', onclick: () => leave(go) }, 'Sign out')));

const app = document.getElementById('app');
let shown = 0;
let shownHash = null;

const go = (hash) => {
  if (location.hash === hash || (hash === '#/' && location.hash === '')) return show();
  location.hash = hash;
  return undefined;
};

/** Someone whose session ended wants to sign in, not to read about the app. */
const askToSignIn = () => { if (['', '#/'].includes(location.hash)) history.replaceState(null, '', '#/sign-in'); };

/** Draws the page for the current address. */
async function show({ keepPlace = false } = {}) {
  const turn = shown += 1;
  const session = readSession();
  if (session && location.hash === '#/sign-in') history.replaceState(null, '', '#/');
  const [path, search = ''] = (location.hash.slice(1) || '/').split('?');
  const context = { session, query: new URLSearchParams(search), params: [], go, refresh: () => show({ keepPlace: true }) };

  let view = path === '/' && !isInstalled() ? welcomeView : signInView;
  if (!session && path === '/join') view = joinView;
  if (!session && path === '/forgotten') view = forgottenView;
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

  if (path === '/reset') view = resetView; // the link may be opened on a device where someone is signed in

  let content;
  if (!keepPlace) startLoading('Loading…', { after: 250 });
  try {
    content = view ? await view(context) : [heading('Page not found'), h('p', {}, h('a', { href: '#/' }, 'Go to the first page'))];
  } catch (err) {
    if (err.errorCode === 'SIGN_IN_REQUIRED') { // the sign-in page is on its way
      if (turn === shown) stopLoading();
      return;
    }
    if (err.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      content = [passwordView({ ...context, session: { ...session, user: { ...session.user, mustChangePassword: true } } })];
    } else {
      if (!(err instanceof ApiError || err instanceof OfflineError)) console.error(err);
      content = [heading(err instanceof OfflineError ? 'No connection' : 'We could not open this page'),
        h('p', {}, err instanceof ApiError || err instanceof OfflineError ? err.message : 'Something went wrong. Please try again.'),
        h('button', { type: 'button', onclick: () => show() }, 'Try again')];
    }
  }
  if (turn === shown) await shownLongEnough();
  if (turn !== shown) return; // the person has already moved on
  stopLoading();

  clearUnsaved();
  const main = h('main', { id: 'main', tabindex: '-1' }, content);
  if (!main.querySelector('.maker')) main.append(maker());
  const inside = session && !session.user.mustChangePassword && view !== resetView;
  app.replaceChildren(...(inside
    ? [top(session), ...menus(session, path), main]
    : [main]));
  app.className = inside ? 'inside' : 'outside';
  document.title = `${main.querySelector('h1')?.dataset.title ?? main.querySelector('h1')?.textContent} | YSS`;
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
    if (newer && byLink) return location.reload();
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

/**
 * The app opens from its saved copy, so it also works offline. Once a newer
 * version has been fetched, the next link to another page opens it. Never
 * sooner: a reload could lose typing, or an answer that is still on its way.
 */
let newer = false;
let byLink = false;
function keepUpToDate() {
  const worker = navigator.serviceWorker;
  let known = Boolean(worker.controller); // the very first time there is nothing old to replace
  worker.addEventListener('controllerchange', () => {
    newer = known;
    known = true;
  });
  document.addEventListener('click', (event) => { byLink = Boolean(event.target.closest?.('a[href^="#/"]')); }, true);
  worker.register('/sw.js').catch(() => {});
}

async function start() {
  if (hasExpiredSession()) {
    clearSession();
    askToSignIn();
  }
  if (!readSession()) await clearLists();
  onSignedOut(async () => {
    await clearLists();
    say('Please sign in again.', 'warn');
    askToSignIn();
    await show();
  });
  window.addEventListener('beforeunload', (event) => { if (hasUnsaved()) event.preventDefault(); });
  onOtherTab(() => {
    if (!readSession()) askToSignIn();
    location.reload();
  });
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
    askToSignIn();
    await clearLists();
    await show();
  }, 60_000);

  await countWaiting();
  await show();
  if (document.querySelector('.landing')) playOpening(app);
  await sendIfWaiting();
  if ('serviceWorker' in navigator) keepUpToDate();
}

start();
