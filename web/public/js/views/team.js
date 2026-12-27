import { call } from '../api.js';
import { PLATFORM_ROLES } from '../roles.js';
import { confirm, field, form, h, heading, say, showPassword, showTime } from '../ui.js';
import { accountActions, accountState } from './school.js';

const WHAT = {
  platform_admin: 'Everything, including this team.',
  platform_schools: 'Answers requests, adds and suspends schools, and resets the passwords of school admins. With that, they could get into a school.',
  platform_support: 'Sees the schools and requests, and changes nothing.',
};
const options = Object.entries(PLATFORM_ROLES);
const sure = (role) => role !== 'platform_admin' || confirm({
  title: 'Make this person a super admin?', text: 'They can do everything you can, and can also remove you from the team.', yes: 'Make super admin',
});

/** The people who run the platform. Only super admins come here. */
export async function teamView({ session, refresh }) {
  const { team } = await call('GET', '/platform/team');
  const person = (member) => h('section', { class: 'panel', 'aria-label': member.name || member.email },
    h('h2', {}, member.name || member.email),
    h('p', {}, `${member.name ? `${member.email}. ` : ''}${PLATFORM_ROLES[member.role]} `, accountState(member)),
    h('p', { class: 'hint' }, `Last sign-in: ${member.lastSignInAt ? showTime(member.lastSignInAt) : 'never'}`),
    member.id === session.user.id
      ? h('p', {}, 'This is you. Only another super admin can change your role or suspend you.')
      : [
        form({
          label: 'Save role',
          submit: async ({ role }) => {
            if (role === member.role) return say('Nothing changed.');
            if (!(await sure(role))) return undefined;
            await call('PATCH', `/platform/team/${member.id}/role`, { body: { role } });
            say(`${member.name || member.email} is now ${PLATFORM_ROLES[role]}, and signs in again.`);
            return refresh();
          },
        }, field('Role', 'role', { value: member.role, options })),
        accountActions(member, `/platform/team/${member.id}`, refresh),
      ]);
  return [
    heading('Team'),
    h('p', {}, 'The people who help you run YSS. A school’s own admins are on the page of that school.'),
    h('dl', {}, options.flatMap(([role, name]) => [h('dt', {}, name), h('dd', {}, WHAT[role])])),
    team.map(person),
    h('section', { class: 'panel' },
      h('h2', {}, 'Add someone'),
      form({
        label: 'Add to the team',
        submit: async ({ name, email, role }) => {
          if (!(await sure(role))) return;
          const { member, temporaryPassword } = await call('POST', '/platform/team', { body: { name: name.trim(), email: email.trim(), role } });
          await showPassword({ ...member, password: temporaryPassword });
          await refresh();
        },
      },
      field('Full name', 'name', { maxlength: '80' }),
      field('Email', 'email', { type: 'email', autocapitalize: 'none', hint: 'They sign in with this, and tick “I manage the YourSmartSchool platform”.' }),
      field('Role', 'role', { value: 'platform_support', options }))),
  ];
}
