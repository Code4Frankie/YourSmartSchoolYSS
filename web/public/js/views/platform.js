import { call } from '../api.js';
import { icon } from '../icons.js';
import { confirm, field, filled, form, h, heading, pager, say, showPassword, showTime, table, tag } from '../ui.js';
import { accountActions, accountState } from './school.js';

const STATUSES = [['trial', 'Trial'], ['active', 'Active'], ['suspended', 'Suspended'], ['archived', 'Archived']];
const KIND = { trial: 'warn', active: 'good', suspended: 'bad', archived: '' };
const state = (school) => tag(Object.fromEntries(STATUSES)[school.status], KIND[school.status]);

export async function schoolsView({ query, go }) {
  const filters = { search: query.get('search') ?? '', status: query.get('status') ?? '' };
  const result = await call('GET', '/platform/schools', { query: { ...filters, page: Number(query.get('page')) || 1, limit: 25 } });
  const { counts } = result;
  const link = (changes) => `#/schools?${new URLSearchParams({ ...filters, ...changes })}`;
  return [
    heading('Schools'),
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
    h('section', { class: 'panel' },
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

export async function schoolView({ params: [id], refresh }) {
  const [{ school }, { admins }] = await Promise.all([
    call('GET', `/platform/schools/${id}`), call('GET', `/platform/schools/${id}/admins`),
  ]);
  return [
    heading(school.name),
    h('p', {}, `Short name: ${school.slug} `, state(school)),
    h('section', { class: 'panel' },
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
    table('Admins', ['Email', 'Account', 'Last sign-in', 'Actions'], admins.map((a) => [
      a.email, accountState(a), showTime(a.lastSignInAt), accountActions(a, `/platform/schools/${id}/admins/${a.id}`, refresh),
    ])),
  ];
}
