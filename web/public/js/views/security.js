import { ROLE_NAMES } from '../roles.js';
import { call } from '../api.js';
import { field, form, h, heading, pager, say, showTime, table, tag, today } from '../ui.js';

const ACTIONS = {
  'auth.signed_in': 'Signed in',
  'auth.sign_in_failed': 'Sign-in failed',
  'auth.account_locked': 'Account locked after wrong passwords',
  'auth.signed_out': 'Signed out',
  'auth.signed_out_everywhere': 'Signed out on all devices',
  'auth.password_changed': 'Password changed',
  'auth.password_change_failed': 'Password change failed',
  'auth.renewal_reused': 'Copied sign-in stopped',
  'auth.code_asked': 'Password right, code asked for',
  'auth.code_failed': 'Wrong sign-in code',
  'auth.link_sent': 'Link for a new password sent by email',
  'auth.password_changed_by_link': 'Password changed with a link from an email',
  'two_step.on': 'Two-step sign-in turned on',
  'two_step.off': 'Two-step sign-in turned off',
  'two_step.removed': 'Two-step sign-in turned off by an admin',
  'school.details_changed': 'School details changed',
  'school.logo_changed': 'School logo changed',
  'school.logo_removed': 'School logo removed',
  'team.added': 'Someone added to the platform team',
  'team.made_super_admin': 'Given the role Super admin',
  'team.made_schools_admin': 'Given the role Schools admin',
  'team.made_support': 'Given the role Support',
  'signup.received': 'A school asked to join',
  'signup.approved': 'School let in',
  'signup.declined': 'School\'s request turned down',
  'user.created': 'Account added',
  'user.password_reset': 'Password reset by an admin',
  'user.suspended': 'Account suspended',
  'user.reactivated': 'Account reactivated',
  'student.created': 'Student added',
  'student.updated': 'Student changed',
  'class.created': 'Class added',
  'class.teacher_changed': 'Class teacher changed',
  'class.updated': 'Class renamed',
  'year.created': 'School year added',
  'year.updated': 'Term dates changed',
  'year.started': 'School year started',
  'attendance.recorded': 'Register saved',
  'subject.created': 'Subject added',
  'subject.updated': 'Subject renamed',
  'class.subjects_changed': 'Class subjects changed',
  'grading.updated': 'Scores and grades changed',
  'results.saved': 'Scores saved',
  'results.locked': 'Results locked',
  'results.unlocked': 'Results unlocked',
  'results.remark_saved': 'Report card remark saved',
  'parent.linked': 'Parent linked to a student',
  'parent.unlinked': 'Parent unlinked from a student',
  'consent.given': 'Consent given',
  'consent.withdrawn': 'Consent withdrawn',
  'announcement.posted': 'Announcement posted',
  'announcement.taken_down': 'Announcement taken down',
  'fees.updated': 'Fees changed',
  'invoices.created': 'Invoices made',
  'invoice.updated': 'Invoice changed',
  'invoice.cancelled': 'Invoice cancelled',
  'payment.recorded': 'Payment recorded',
  'payment.cancelled': 'Payment cancelled',
  'students.imported': 'Students brought in from a file',
  'teachers.imported': 'Teachers brought in from a file',
  'parents.imported': 'Parents brought in from a file',
  'teachers.passwords_renewed': 'New passwords for teachers who had not signed in',
  'parents.passwords_renewed': 'New passwords for parents who had not signed in',
  'students.exported': 'List of students taken out',
  'parents.exported': 'List of parents taken out',
  'teachers.exported': 'List of teachers taken out',
  'results.exported': 'Results taken out',
  'attendance.exported': 'Attendance taken out',
  'invoices.exported': 'List of invoices taken out',
  'payments.exported': 'List of payments taken out',
  'school.created': 'School created',
  'school.trial': 'School set to trial',
  'school.active': 'School set to active',
  'school.suspended': 'School suspended',
  'school.archived': 'School archived',
  'alert.seen': 'Alert marked as seen',
};
const FIELDS = {
  firstName: 'first name', lastName: 'last name', dateOfBirth: 'date of birth', gender: 'gender', classId: 'class',
  guardianName: "guardian's name", guardianPhone: "guardian's phone", status: 'status', classTeacherId: 'class teacher',
  address: 'address', phone: 'phone', motto: 'motto', name: 'name', role: 'role', section: 'section', level: 'level', terms: 'term dates', grading: 'scores and grades', lines: 'fees',
};
const ALERTS = {
  failed_sign_ins: ['Many failed sign-ins from one place', 'Someone may be guessing passwords.'],
  accounts_locked: ['Several accounts locked', 'Ask whether staff are struggling to sign in. If not, someone may be attacking the school.'],
  admin_locked: ['An admin account was locked', 'Call that person on a number you already have.'],
  admin_password_reset: ["The platform reset an admin's password", 'If your school did not ask for this, contact us straight away.'],
  two_step_off: ["The platform turned off an admin's two-step sign-in", 'If your school did not ask for this, contact us straight away.'],
  bulk_export: ['A lot of data was taken out', 'Look in the audit log for who did it, and ask them if you do not know why.'],
  team_changed: ['The platform team changed', 'Someone was added, suspended, or got another role or a new password. If you did not expect it, look in the audit log and suspend the account under Team.'],
  many_signups: ['Many schools are waiting for an answer', 'Look at Requests. If they are not real, set SIGNUPS_OPEN=false for a while.'],
  session_reused: ['A copied sign-in was stopped', 'Ask the person to change their password and check for a lost device.'],
};

function details(entry, inSchool) {
  const parts = [];
  if (entry.entity?.name && entry.entity.id !== entry.actor?.id) parts.push(`About: ${entry.entity.name}`);
  if (entry.changedFields.length > 0) parts.push(`Changed: ${entry.changedFields.map((f) => FIELDS[f] ?? f).join(', ')}`);
  if (['attendance.recorded', 'year.started', 'results.saved'].includes(entry.action)) parts.push(`${entry.count} students`);
  if (['results.locked', 'results.unlocked', 'class.subjects_changed'].includes(entry.action)) parts.push(`${entry.count} subjects`);
  if (entry.action === 'invoices.created') parts.push(`${entry.count} students`);
  if (/(imported|exported)$/.test(entry.action)) parts.push(`${entry.count} rows`);
  if (/passwords_renewed$/.test(entry.action)) parts.push(`${entry.count} people`);
  if (inSchool && entry.entity?.type === 'Invoice') parts.push(h('a', { href: `#/invoices/${entry.entity.id}` }, 'Open invoice'));
  if (inSchool && entry.entity?.type === 'Student') parts.push(h('a', { href: `#/students/${entry.entity.id}` }, 'Open student'));
  return parts.length > 0 ? parts.flatMap((p, i) => (i ? ['. ', p] : [p])) : '';
}

export async function auditView({ session, query, go }) {
  const area = session.school ? 'school' : 'platform';
  const filters = Object.fromEntries(['action', 'from', 'to'].map((name) => [name, query.get(name) ?? '']));
  const result = await call('GET', `/${area}/audit`, { query: { ...filters, page: Number(query.get('page')) || 1, limit: 25 } });
  const link = (changes) => `#/audit?${new URLSearchParams({ ...filters, ...changes })}`;
  return [
    heading('Audit log'),
    h('p', {}, 'Who did what, and when. Entries cannot be changed or removed.'),
    form({ label: 'Show', busy: 'Loading…', submit: (values) => go(link({ ...values, page: 1 })) },
      h('div', { class: 'filters' },
        field('What happened', 'action', { value: filters.action, options: [['', 'Everything'], ...Object.entries(ACTIONS)] }),
        field('From', 'from', { type: 'date', value: filters.from, max: today() }),
        field('To', 'to', { type: 'date', value: filters.to, max: today() }))),
    table('Audit log', ['When', 'Who', 'What', 'Details', 'Place code'], result.entries.map((e) => [
      showTime(e.at),
      e.actor ? `${e.actor.name ?? ROLE_NAMES[e.actor.role] ?? 'Someone'}${e.actor.name ? ` (${ROLE_NAMES[e.actor.role]})` : ''}` : 'Not known',
      ACTIONS[e.action] ?? e.action,
      details(e, area === 'school'),
      e.sourceRef ? h('code', {}, e.sourceRef.slice(0, 6)) : '',
    ]), 'Nothing matches.'),
    pager(result, (page) => link({ page })),
    h('p', { class: 'hint' }, 'The same place code means the same internet connection.'),
  ];
}

export async function alertsView({ session, query, refresh }) {
  const area = session.school ? 'school' : 'platform';
  const result = await call('GET', `/${area}/alerts`, { query: { page: Number(query.get('page')) || 1, limit: 25 } });
  const seen = (id) => async () => {
    try {
      await call('POST', `/${area}/alerts/${id}/seen`);
      await refresh();
    } catch (err) {
      say(err.message, 'bad');
    }
  };
  return [
    heading('Security alerts'),
    result.alerts.length === 0 && h('p', { class: 'empty' }, 'No alerts. That is good news.'),
    h('ul', { class: 'cards wide' }, result.alerts.map((a) => {
      const [title, advice] = ALERTS[a.kind] ?? [a.kind, ''];
      return h('li', { class: 'panel' },
        h('h2', {}, title, ' ', a.status === 'open' ? tag('New', 'bad') : tag('Seen')),
        h('p', {}, `${showTime(a.at)}${a.count > 1 ? `, ${a.count} times` : ''}`),
        h('p', {}, advice),
        a.status === 'open' && h('button', { type: 'button', 'aria-label': `Mark as seen: ${title}`, onclick: seen(a.id) }, 'Mark as seen'));
    })),
    pager(result, (page) => `#/alerts?page=${page}`),
  ];
}
