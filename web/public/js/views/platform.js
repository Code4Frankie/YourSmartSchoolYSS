import { call } from '../api.js';
import { icon } from '../icons.js';
import { confirm, field, filled, form, h, heading, pager, say, showPassword, showTime, table, tag } from '../ui.js';
import { accountActions, accountState } from './school.js';

const STATUSES = [['trial', 'Trial'], ['active', 'Active'], ['suspended', 'Suspended'], ['archived', 'Archived']];
const KIND = { trial: 'warn', active: 'good', suspended: 'bad', archived: '' };
const state = (school) => tag(Object.fromEntries(STATUSES)[school.status], KIND[school.status]);

/** Support may look at everything here, and change nothing. The API makes sure of it. */
const mayChange = (session) => session.user.role !== 'platform_support';

export async function schoolsView({ query, go, session }) {
  const filters = { search: query.get('search') ?? '', status: query.get('status') ?? '' };
  const result = await call('GET', '/platform/schools', { query: { ...filters, page: Number(query.get('page')) || 1, limit: 25 } });
  const { counts, waiting } = result;
  const link = (changes) => `#/schools?${new URLSearchParams({ ...filters, ...changes })}`;
  return [
    heading('Schools'),
    session.user.role === 'platform_admin' && !session.user.twoStep && h('p', { class: 'notice' },
      'Your account reaches every school. ', h('a', { href: '#/two-step' }, 'Turn on two-step sign-in'), ' to keep it safe even if someone learns your password.'),
    waiting > 0 && h('p', { class: 'notice' }, h('a', { href: '#/requests' }, waiting === 1 ? '1 school is asking to join' : `${waiting} schools are asking to join`)),
    h('ul', { class: 'cards numbers' }, [['active', 'active'], ['trial', 'on trial'], ['suspended', 'suspended']].map(([status, text]) => h('li', {},
      h('a', { href: `#/schools?status=${status}` }, icon('schools'), h('strong', {}, String(counts[status] ?? 0)), h('span', {}, text))))),
    form({ label: 'Search', busy: 'Searching…', submit: (values) => go(link({ ...values, page: 1 })) },
      h('div', { class: 'filters' },
        field('Name', 'search', { type: 'search', value: filters.search, maxlength: '80' }),
        field('Status', 'status', { value: filters.status, options: [['', 'All'], ...STATUSES] }))),
    table('Schools', ['School', 'Short name', 'Status', 'Added'], result.schools.map((s) => [
      h('a', { href: `#/schools/${s.id}` }, s.name), s.slug, state(s), showTime(s.createdAt),
    ]), 'No schools match.'),
    pager(result, (page) => link({ page })),
    mayChange(session) && h('section', { class: 'panel' },
      h('h2', {}, 'Add a school'),
      form({
        label: 'Add school',
        submit: async (values) => {
          const { school, admin, temporaryPassword } = await call('POST', '/platform/schools', { body: filled(values) });
          await showPassword({ email: admin.email, password: temporaryPassword });
          go(`#/schools/${school.id}`); // it may be on a later page of the list
        },
      },
      field('School name', 'name', { maxlength: '120' }),
      field('Short name', 'slug', { maxlength: '40', autocapitalize: 'none', hint: 'Small letters, numbers and hyphens, for example lafia-academy. Staff type this to sign in.' }),
      field("First admin's email", 'adminEmail', { type: 'email', autocapitalize: 'none' }))),
  ];
}

export async function schoolView({ params: [id], refresh, session }) {
  const [{ school }, { admins }] = await Promise.all([
    call('GET', `/platform/schools/${id}`), call('GET', `/platform/schools/${id}/admins`),
  ]);
  return [
    heading(school.name),
    h('p', {}, `Short name: ${school.slug} `, state(school)),
    school.contact && h('p', {}, `Contact: ${school.contact.name}, ${school.contact.phone}`),
    mayChange(session) && h('section', { class: 'panel' },
      h('h2', {}, 'Status'),
      form({
        label: 'Save status',
        submit: async ({ status }) => {
          const closes = ['suspended', 'archived'].includes(status);
          if (closes && !(await confirm({
            title: 'Close this school?', text: `Everyone at ${school.name} will be signed out now and cannot sign in until you open it again. Nothing is deleted.`, yes: 'Close the school',
          }))) return;
          await call('PATCH', `/platform/schools/${id}/status`, { body: { status } });
          say('Status saved.');
          await refresh();
        },
      }, field('Status', 'status', { value: school.status, options: STATUSES }))),
    h('h2', {}, 'Admins'),
    table('Admins', ['Email', 'Account', 'Last sign-in', mayChange(session) && 'Actions'].filter(Boolean), admins.map((a) => [
      a.email, accountState(a), showTime(a.lastSignInAt), ...(mayChange(session) ? [accountActions(a, `/platform/schools/${id}/admins/${a.id}`, refresh)] : []),
    ])),
  ];
}

const ANSWERS = [['pending', 'Waiting'], ['approved', 'Let in'], ['declined', 'Turned down']];

/** Schools that asked to join. Nobody gets in before the platform's team says yes. */
export async function requestsView({ query, go, refresh, session }) {
  const status = ANSWERS.some(([value]) => value === query.get('status')) ? query.get('status') : 'pending';
  const link = (changes) => `#/requests?${new URLSearchParams({ status, ...changes })}`;
  const result = await call('GET', '/platform/signups', { query: { status, page: Number(query.get('page')) || 1, limit: 20 } });
  const facts = (r) => h('dl', {}, [['Asked by', r.contactName], ['Phone', r.phone], ['Email', r.email], ['Sent', showTime(r.createdAt)], status === 'approved' && ['Short name', r.slug]]
    .filter(Boolean).flatMap(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]));
  const decline = (r) => async () => {
    if (!(await confirm({ title: 'Turn this school down?', text: `${r.schoolName} will see that its request was not accepted. This cannot be undone, but they can ask again.`, yes: 'Turn down' }))) return;
    try {
      await call('POST', `/platform/signups/${r.id}/decline`);
      say('The school was turned down.');
    } catch (err) {
      say(err.message, 'bad');
    }
    await refresh();
  };
  return [
    heading('Schools asking to join'),
    status === 'pending' && result.total > 0 && h('p', {}, !mayChange(session) ? 'A schools admin or super admin lets schools in.' : 'Before you let a school in, call the number and check it another way too, such as the school’s own sign or website. Anyone can fill in the form.'),
    field('Show', 'status', { value: status, options: ANSWERS, onchange: (e) => go(link({ status: e.target.value, page: 1 })) }),
    result.requests.length === 0 && h('p', { class: 'empty' }, status === 'pending' ? 'No school is waiting for an answer.' : 'Nothing here. Answered requests are removed after 30 days.'),
    result.requests.map((r) => h('section', { class: 'panel', 'aria-label': r.schoolName },
      h('h2', {}, r.schoolName),
      r.known && h('p', { class: 'notice' }, 'A school with this name is already here.'),
      r.repeated && h('p', { class: 'notice' }, 'Another request has the same school or email. Call the school on a number you found yourself, and ask which email it used. Let only that one in.'),
      facts(r),
      status === 'pending' && mayChange(session) && [
        form({
          label: 'Let this school in',
          submit: async ({ slug }) => {
            const { school } = await call('POST', `/platform/signups/${r.id}/approve`, { body: { slug: slug.trim().toLowerCase() } });
            say(`${school.name} can now sign in with the short name ${school.slug}. Call them to say so.`, 'good', { keep: true });
            await refresh();
          },
        }, field('Short name', 'slug', { value: r.slug, maxlength: '40', autocapitalize: 'none', hint: 'Everyone at the school types this to sign in. It cannot be changed later.' })),
        h('button', { type: 'button', onclick: decline(r) }, 'Turn down'),
      ])),
    pager(result, (page) => link({ page })),
  ];
}
