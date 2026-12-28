import { call } from '../api.js';
import { icon } from '../icons.js';
import { showMoney } from '../money.js';
import {
  bar, confirm, field, filled, form, fullName, h, heading, nameHeading, pager, say, showDate, showPassword, showTime, table, tag, today,
} from '../ui.js';
import { newsLines } from './announcements.js';
import { studentInvoices } from './fees.js';
import { studentFamily } from './parents.js';
import { classSubjects } from './subjects.js';
import { termName } from './years.js';

const LEVELS = [['nursery', 'Nursery'], ['primary', 'Primary'], ['jss', 'Junior secondary (JSS)'], ['ss', 'Senior secondary (SS)']];
const levelName = Object.fromEntries(LEVELS);
const STATUSES = [['active', 'Active'], ['graduated', 'Graduated'], ['transferred', 'Transferred'], ['suspended', 'Suspended'], ['archived', 'Archived']];
const statusName = Object.fromEntries(STATUSES);

const loadClasses = async () => (await call('GET', '/school/classes')).classes;
const classOptions = (classes, first) => [['', first], ...classes.map((c) => [c.id, c.label])];

/** What a new school does first, in order. It goes away when all five are done. */
function firstSteps(stats, setup) {
  const steps = [
    [setup.year, '#/years', 'Set up your school year', 'Add the year with its three terms, then press Start.'],
    [stats.teachers > 0, '#/teachers', 'Add your teachers', 'Each one gets a temporary password to hand over.'],
    [stats.classes > 0, '#/classes', 'Add your classes', 'Then choose the class teacher for each.'],
    [stats.students > 0, '#/data/students', 'Add your students', 'Bring them in from Excel, or add them one by one under Students.'],
    [setup.register, '#/attendance', 'Take the first register', 'The class teacher does this on a phone, or you can.'],
  ];
  const later = [[setup.subjects, '#/subjects', 'Subjects and results'], [setup.fees, '#/fees', 'Fees'], [setup.parents, '#/data/parents', 'Parents']];
  const done = steps.filter(([isDone]) => isDone).length;
  if (done === steps.length) return null;
  const next = steps.find(([isDone]) => !isDone);
  return h('section', { class: 'panel guide', 'aria-labelledby': 'guide-title' },
    h('h2', { id: 'guide-title' }, 'First steps for your school'),
    bar(done, steps.length, `${done} of ${steps.length} done`),
    h('ol', {}, steps.map((step) => {
      const [isDone, href, title, text] = step;
      return h('li', { class: isDone ? 'done' : step === next && 'next' },
        h('div', {}, h('a', { href }, title), isDone ? tag('Done', 'good') : h('span', {}, text)));
    })),
    h('p', { class: 'hint' }, 'When you are ready: ', later.map(([isDone, href, text], i) => [i > 0 && ', ', h('a', { href }, text), isDone && ' (done)']), '.'));
}

export async function homeView({ session }) {
  if (session.user.role === 'teacher') return (await import('./attendance.js')).classesForAttendance({ session });
  const [{ stats, setup, today: day, classes, fees }, { total: open }, { announcements }] = await Promise.all([
    call('GET', '/school/dashboard'), call('GET', '/school/alerts', { query: { status: 'open', limit: 1 } }),
    call('GET', '/school/announcements', { query: { limit: 3 } }),
  ]);
  const number = (value, label, href, picture) => h('li', {}, h('a', { href }, icon(picture), h('strong', {}, String(value)), h('span', {}, label)));
  const taken = classes.filter((c) => c.marked > 0);
  const add = (list, name) => list.reduce((sum, c) => sum + c[name], 0);
  const isSchoolDay = day.state === 'open' && stats.students > 0;
  const guide = firstSteps(stats, setup);
  return [
    h('div', { class: 'hero' },
      heading(session.user.name ? `Welcome, ${session.user.name}` : 'Welcome'),
      h('p', {}, `${showDate(today())}. ${day.year ? `${day.term ? `${termName(day.term)}, ` : 'Not in term. '}${day.year}` : ''}`)),
    guide,
    !day.year && !guide && h('p', { class: 'notice' }, h('a', { href: '#/years' }, 'Set up your school year and its terms')),
    open > 0 && h('p', { class: 'notice bad' }, h('a', { href: '#/alerts' }, open === 1 ? 'There is 1 security alert to look at' : `There are ${open} security alerts to look at`)),
    h('ul', { class: 'cards numbers' },
      number(stats.students, 'active students', '#/students', 'students'),
      number(stats.classes, 'classes', '#/classes', 'classes'),
      number(stats.teachers, 'teachers', '#/teachers', 'teachers')),
    stats.classes > 0 && h('div', { class: 'columns' },
      h('section', { class: 'panel' },
        h('h2', {}, "Today's attendance"),
        isSchoolDay ? [
          taken.length > 0 && bar(add(taken, 'here'), add(taken, 'marked'), `${add(taken, 'here')} of ${add(taken, 'marked')} students are here`),
          h('p', { class: 'hint' }, `${taken.length} of ${stats.classes} registers taken.`),
          table("Today's attendance", ['Class', 'Students', 'Here today'], classes.map((c) => [
            h('a', { href: `#/attendance/${c.id}/${today()}` }, c.name), String(c.students),
            c.marked > 0 ? `${c.here} of ${c.marked}` : tag('Not taken', 'warn'),
          ])),
        ] : h('p', { class: 'empty' }, stats.students > 0 ? 'The school is on a break today.' : 'Add your students to take registers.')),
      h('div', {},
        h('section', { class: 'panel' },
          h('h2', {}, fees ? `Fees, ${termName(fees.term)}` : 'Fees'),
          fees ? [
            bar(fees.paid, fees.total, `${showMoney(fees.paid)} received of ${showMoney(fees.total)}`),
            h('p', { class: 'hint' }, `${showMoney(fees.total - fees.paid)} still owed.`),
            h('p', {}, h('a', { href: `#/invoices?term=${fees.term}&state=owing` }, 'See who still owes')),
          ] : h('p', {}, h('a', { href: '#/fees' }, 'Set fees and make invoices'))),
        h('section', { class: 'panel' },
          h('h2', {}, 'Shortcuts'),
          h('div', { class: 'actions' },
            h('a', { class: 'button', href: '#/students/new' }, 'Add a student'),
            h('a', { class: 'button', href: '#/announcements' }, 'Write an announcement'),
            h('a', { class: 'button', href: '#/data' }, 'Import a list'))),
        h('section', { class: 'panel' },
          h('h2', {}, 'Latest announcements'),
          newsLines(announcements)))),
  ];
}

// Kept here and not in the address, because addresses stay in the browser's
// history and a search is usually a child's name.
let lastSearch = { userId: null, text: '' };

export async function studentsView({ session, query, go }) {
  const userId = session.user.id;
  const search = lastSearch.userId === userId ? lastSearch.text : '';
  const filters = { classId: query.get('classId') ?? '', status: query.get('status') ?? 'active' };
  const page = Number(query.get('page')) || 1;
  const [classes, result] = await Promise.all([
    loadClasses(), call('GET', '/school/students', { query: { ...filters, search, page, limit: 25 } }),
  ]);
  const nameOf = new Map(classes.map((c) => [c.id, c.label]));
  const link = (changes) => `#/students?${new URLSearchParams({ ...filters, ...changes })}`;
  return [
    heading('Students', h('a', { class: 'button primary', href: '#/students/new' }, 'Add student')),
    form({
      label: 'Search',
      busy: 'Searching…',
      submit: ({ search: text, ...values }) => {
        lastSearch = { userId, text: text.trim() };
        return go(link({ ...values, page: 1 }));
      },
    },
      h('div', { class: 'filters' },
        field('Name or admission number', 'search', { type: 'search', value: search, maxlength: '80' }),
        field('Class', 'classId', { value: filters.classId, options: classOptions(classes, 'All classes') }),
        field('Status', 'status', { value: filters.status, options: [['', 'All'], ...STATUSES] }))),
    table('Students', ['Name', 'Admission number', 'Class', 'Status'], result.students.map((s) => [
      h('a', { href: `#/students/${s.id}` }, fullName(s)), s.admissionNo, nameOf.get(s.classId) ?? 'No class', statusName[s.status],
    ]), 'No students match.'),
    pager(result, (next) => link({ page: next })),
  ];
}

export async function studentView({ params: [id], go }) {
  const isNew = id === 'new';
  const [classes, { student, history }] = await Promise.all([
    loadClasses(), isNew ? { student: {}, history: [] } : call('GET', `/school/students/${id}`),
  ]);
  const birth = student.dateOfBirth?.slice(0, 10) ?? '';
  return [
    isNew ? heading('Add student') : nameHeading(fullName(student), 'Student'),
    form({
      label: isNew ? 'Add student' : 'Save changes',
      cancel: '#/students',
      submit: async (values) => {
        const body = filled(values);
        if (isNew) await call('POST', '/school/students', { body });
        else {
          if (!body.classId) body.classId = null;
          const before = {
            ...student, dateOfBirth: birth, classId: student.classId ?? null,
          };
          for (const name of Object.keys(body)) if (body[name] === before[name]) delete body[name];
          const emptied = ['firstName', 'lastName', 'dateOfBirth', 'guardianName', 'guardianPhone', 'gender']
            .filter((name) => before[name] && !values[name].trim());
          if (emptied.length > 0) throw new Error('A detail that is already filled in cannot be left empty. Please correct it instead.');
          if (Object.keys(body).length === 0) throw new Error('Nothing has been changed.');
          await call('PATCH', `/school/students/${id}`, { body });
        }
        say(isNew ? 'Student added.' : 'Changes saved.');
        go('#/students');
      },
    },
    isNew
      ? field('Admission number', 'admissionNo', { maxlength: '40', hint: 'This cannot be changed later.' })
      : h('p', {}, `Admission number: ${student.admissionNo}`),
    field('First name', 'firstName', { value: student.firstName ?? '', maxlength: '80' }),
    field('Last name', 'lastName', { value: student.lastName ?? '', maxlength: '80' }),
    field('Class', 'classId', { value: student.classId ?? '', options: classOptions(classes, 'No class yet') }),
    field('Date of birth (optional)', 'dateOfBirth', { type: 'date', value: birth, max: today() }),
    field('Gender (optional)', 'gender', { value: student.gender ?? '', options: [['', 'Not given'], ['female', 'Female'], ['male', 'Male']] }),
    field("Parent or guardian's name (optional)", 'guardianName', { value: student.guardianName ?? '', maxlength: '120' }),
    field("Parent or guardian's phone (optional)", 'guardianPhone', { type: 'tel', value: student.guardianPhone ?? '', maxlength: '20' }),
    !isNew && field('Status', 'status', { value: student.status, options: STATUSES, hint: 'If a student comes back, check their class too.' })),
    history.length > 0 && h('section', {},
      h('h2', {}, 'Classes by year'),
      h('ul', {}, history.map((e) => h('li', {}, `${e.year}: ${e.class}`)))),
    !isNew && await studentInvoices(id),
    !isNew && await studentFamily(student),
  ];
}

export async function classesView({ refresh }) {
  const [classes, { teachers }] = await Promise.all([loadClasses(), call('GET', '/school/users/teachers')]);
  const active = teachers.filter((t) => t.status === 'active');
  const choose = (cls) => h('select', {
    'aria-label': `Class teacher for ${cls.label}`,
    onchange: async (event) => {
      try {
        await call('PATCH', `/school/classes/${cls.id}/teacher`, { body: { teacherId: event.target.value || null } });
        say(`Class teacher for ${cls.label} saved.`);
      } catch (err) {
        say(err.message, 'bad');
        await refresh();
      }
    },
  }, h('option', { value: '' }, 'No class teacher'), active.map((t) => (
    h('option', { value: t.id, selected: t.id === cls.classTeacherId }, t.name))));
  return [
    heading('Classes'),
    table('Classes', ['Class', 'Level', 'Class teacher', 'Register'], classes.map((c) => [
      h('a', { href: `#/classes/${c.id}`, 'aria-label': `Change ${c.label}` }, h('strong', {}, c.label)), levelName[c.level], choose(c), h('a', { href: `#/attendance/${c.id}/${today()}` }, "Today's register"),
    ])),
    h('section', { class: 'panel' },
      h('h2', {}, 'Add a class'),
      form({
        label: 'Add class',
        submit: async (values) => {
          await call('POST', '/school/classes', { body: filled(values) });
          say('Class added.');
          await refresh();
        },
      },
      field('Name', 'name', { hint: 'For example Primary 4 or JSS 2.', maxlength: '60' }),
      field('Section (optional)', 'section', { hint: 'Only if there is more than one, for example A or Gold.', maxlength: '20' }),
      field('Level', 'level', { options: LEVELS, value: 'primary' }))),
  ];
}

export async function classView({ params: [id], go }) {
  const cls = (await loadClasses()).find((c) => c.id === id);
  if (!cls) return [heading('Class'), h('p', {}, 'We could not find that class.')];
  return [
    heading(cls.label),
    form({
      label: 'Save changes',
      cancel: '#/classes',
      submit: async ({ name, section, level }) => {
        if (!name.trim()) throw new Error('Please enter a name.');
        await call('PATCH', `/school/classes/${id}`, { body: { name: name.trim(), section: section.trim(), level } });
        say('Class saved.');
        go('#/classes');
      },
    },
    field('Name', 'name', { value: cls.name, maxlength: '60' }),
    field('Section (optional)', 'section', { value: cls.section, maxlength: '20', hint: 'For example A or Gold.' }),
    field('Level', 'level', { options: LEVELS, value: cls.level })),
    await classSubjects(cls),
  ];
}

/** Buttons to reset a password and to suspend, for teachers and school admins. */
export function accountActions(person, base, refresh) {
  const suspended = person.status === 'suspended';
  const act = (work) => async () => {
    try {
      await work();
      await refresh();
    } catch (err) {
      say(err.message, 'bad');
    }
  };
  const who = person.name || person.email;
  return h('div', { class: 'actions' },
    h('button', {
      type: 'button',
      'aria-label': `Reset password for ${who}`,
      onclick: act(async () => {
        if (!(await confirm({
          title: 'Reset this password?', text: `${who} will be signed out everywhere and will need the new password. Make sure it is really them asking.`, yes: 'Reset password',
        }))) return;
        const { temporaryPassword } = await call('POST', `${base}/reset-password`);
        await showPassword({ ...person, password: temporaryPassword });
      }),
    }, 'Reset password'),
    person.twoStep && h('button', {
      type: 'button',
      'aria-label': `Turn off two-step sign-in for ${who}`,
      onclick: act(async () => {
        if (!(await confirm({
          title: 'Turn off two-step sign-in?', text: `Only do this if ${who} has lost their phone and their backup codes. Call them on a number you already have, to be sure it is them.`, yes: 'Turn off',
        }))) return;
        await call('POST', `${base}/two-step/off`);
        say('Two-step sign-in is off. They can sign in with their password and set it up again.');
      }),
    }, 'Turn off two-step'),
    h('button', {
      type: 'button',
      'aria-label': `${suspended ? 'Reactivate' : 'Suspend'} ${who}`,
      onclick: act(async () => {
        if (!suspended && !(await confirm({
          title: 'Suspend this account?', text: `${who} will be signed out now and cannot sign in until you reactivate the account.`, yes: 'Suspend',
        }))) return;
        await call('PATCH', `${base}/status`, { body: { status: suspended ? 'active' : 'suspended' } });
        say(suspended ? 'Account reactivated.' : 'Account suspended.');
      }),
    }, suspended ? 'Reactivate' : 'Suspend'));
}

export const accountState = (person) => {
  if (person.status === 'suspended') return tag('Suspended', 'bad');
  return person.mustChangePassword ? tag('Has a temporary password', 'warn') : tag('Active', 'good');
};

export async function teachersView({ refresh }) {
  const { teachers } = await call('GET', '/school/users/teachers');
  return [
    heading('Teachers'),
    table('Teachers', ['Name', 'Email', 'Account', 'Last sign-in', 'Actions'], teachers.map((t) => [
      h('strong', {}, t.name), t.email, accountState(t), showTime(t.lastSignInAt), accountActions(t, `/school/users/${t.id}`, refresh),
    ])),
    h('section', { class: 'panel' },
      h('h2', {}, 'Add a teacher'),
      form({
        label: 'Add teacher',
        submit: async (values) => {
          const { teacher, temporaryPassword } = await call('POST', '/school/users/teachers', { body: filled(values) });
          await showPassword({ ...teacher, password: temporaryPassword });
          await refresh();
        },
      },
      field('Full name', 'name', { maxlength: '120' }),
      field('Email', 'email', { type: 'email', autocapitalize: 'none', hint: 'They sign in with this.' }))),
  ];
}
