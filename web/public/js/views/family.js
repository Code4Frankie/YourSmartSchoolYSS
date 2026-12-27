import { call } from '../api.js';
import { confirm, field, fullName, h, heading, initials, nameHeading, say, tag } from '../ui.js';
import { announcementList } from './announcements.js';
import { studentInvoices } from './fees.js';
import { reportCard } from './results.js';
import { termName } from './years.js';

const MARKS = { absent: 'Absent', late: 'Late', excused: 'Excused' };
const showDay = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

/** Fetches the app with the new wording and opens this page again. */
async function openNewVersion() {
  const registration = await navigator.serviceWorker?.getRegistration();
  await registration?.update().catch(() => {});
  const coming = registration?.installing ?? registration?.waiting;
  if (coming) {
    await new Promise((done) => {
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true });
      setTimeout(done, 10_000);
    });
  }
  window.location.reload();
}

/**
 * DRAFT wording, to be approved by a qualified person. When it changes, give
 * it a new version here and in api/src/services/parentService.js.
 */
const WORDING = '2026-12-draft';
const consentText = (school) => `I agree that ${school} may keep my child's details, class, attendance and results, and my contact details, in YourSmartSchool, so that the school can teach my child and keep me informed. I can withdraw this at any time.`;

const decide = (child, decision, refresh) => async () => {
  if (decision === 'withdrawn' && !(await confirm({
    title: 'Withdraw your consent?',
    text: `The school will see that you have withdrawn consent for ${child.firstName}. Nothing is removed by itself, so please also speak to the school.`,
    yes: 'Withdraw',
  }))) return;
  try {
    await call('POST', `/school/students/${child.id}/consent`, {
      body: { decision, ...(decision === 'given' && { wording: WORDING }) },
    });
    say(decision === 'given' ? 'Thank you. Your consent is recorded.' : 'Your consent is withdrawn.');
    await refresh();
  } catch (err) {
    say(err.message, 'bad');
    if (err.errorCode === 'WORDING_CHANGED') await openNewVersion();
  }
};

/** This term's attendance and the newest report card, added when they arrive. */
function childFacts(child) {
  const box = h('div', { class: 'facts' });
  call('GET', `/school/children/${child.id}`).then(({ attendance: a, reports: [report] }) => box.append(
    h('span', {}, a.days > 0 ? `In school ${a.present + a.late} of ${a.days} days this term` : 'No registers this term yet'),
    h('span', {}, report ? `Newest report card: ${termName(report.term)}, ${report.year}` : 'No report card yet'),
  )).catch(() => {});
  return box;
}

export async function parentHome({ session, refresh }) {
  const [{ children }, { announcements }] = await Promise.all([
    call('GET', '/school/children'), call('GET', '/school/announcements', { query: { limit: 3 } }),
  ]);
  const waiting = children.filter((c) => c.consent === null);
  return [
    heading('Your children'),
    h('div', { class: 'grid' }, waiting.map((child) => h('section', { class: 'panel', 'aria-label': `Consent for ${fullName(child)}` },
      h('h2', {}, `Your consent for ${fullName(child)}`),
      h('p', {}, consentText(session.school.name)),
      h('p', { class: 'hint' }, 'If you do not agree, or have a question, please speak to the school.'),
      h('button', { type: 'button', class: 'primary', 'aria-label': `I agree, for ${fullName(child)}`, onclick: decide(child, 'given', refresh) }, 'I agree')))),
    children.length > 0
      ? h('ul', { class: 'cards wide children' }, children.map((c) => h('li', {}, h('a', { href: `#/child/${c.id}`, class: 'child' },
        h('span', { class: 'round', 'aria-hidden': 'true' }, initials(`${c.firstName} ${c.lastName}`)),
        h('div', {}, h('strong', {}, fullName(c)), h('span', {}, c.class ?? 'No class'), childFacts(c))))))
      : h('p', { class: 'empty' }, 'No child is linked to your account yet. Please ask your school office.'),
    h('section', {},
      h('h2', {}, 'Announcements'),
      announcementList(announcements, { level: 'h3' }),
      announcements.length > 0 && h('p', {}, h('a', { href: '#/announcements' }, 'All announcements'))),
  ];
}

export async function childView({ session, params: [id], go, refresh }) {
  const [{ children }, { student, attendance, reports }] = await Promise.all([
    call('GET', '/school/children'), call('GET', `/school/children/${id}`),
  ]);
  const { consent } = children.find((c) => c.id === id) ?? {};
  const number = (value, label) => h('li', {}, h('div', {}, h('strong', {}, String(value)), h('span', {}, label)));
  return [
    nameHeading(fullName(student), 'Your child'),
    children.length > 1 && field('Child', 'child', {
      value: id, options: children.map((c) => [c.id, fullName(c)]), onchange: (e) => go(`#/child/${e.target.value}`),
    }),
    h('p', {}, `${student.class ?? 'No class'}. Admission number: ${student.admissionNo}`),
    h('div', { class: 'columns' }, h('div', {}, h('section', { class: 'panel' },
      h('h2', {}, attendance.term ? `Attendance, ${termName(attendance.term)}` : 'Attendance'),
      attendance.days === 0
        ? h('p', { class: 'empty' }, 'No registers have been taken yet.')
        : [h('ul', { class: 'cards numbers four' },
          number(attendance.present, 'days present'), number(attendance.late, 'days late'),
          number(attendance.absent, 'days absent'), number(attendance.excused, 'days excused')),
        attendance.notPresent.length > 0 && h('ul', {}, attendance.notPresent.map((d) => h('li', {}, `${showDay(d.date)}: ${MARKS[d.status]}`)))]),
    h('section', { class: 'panel' },
      h('h2', {}, 'Report cards'),
      reports.length === 0
        ? h('p', { class: 'empty' }, 'None yet. A report card shows here when the school has finished it.')
        : h('ul', { class: 'cards wide' }, reports.map((r) => h('li', {},
          h('a', { href: `#/child/${id}/report/${r.yearId}/${r.term}` }, h('strong', {}, termName(r.term)), h('span', {}, r.year))))))),
    h('div', {}, h('div', { class: 'panel' }, await studentInvoices(id)),
    consent && h('section', { class: 'panel' },
      h('h2', {}, 'Your consent'),
      h('p', {}, consentText(session.school.name)),
      h('div', { class: 'actions' },
        consent === 'given' ? tag('Given', 'good') : tag('Withdrawn', 'warn'),
        consent === 'given'
          ? h('button', { type: 'button', onclick: decide(student, 'withdrawn', refresh) }, 'Withdraw')
          : h('button', { type: 'button', onclick: decide(student, 'given', refresh) }, 'Give consent again'))))),
  ];
}

export async function childReportView({ params: [id, yearId, term] }) {
  const report = await call('GET', `/school/children/${id}/report`, { query: { yearId, term } });
  return [
    h('div', { class: 'no-print' },
      heading('Report card', h('button', { type: 'button', onclick: () => window.print() }, 'Print or save as PDF')),
      h('p', {}, h('a', { href: `#/child/${id}` }, `Back to ${report.cards[0].student.firstName}`))),
    reportCard(report, report.cards[0]),
  ];
}
