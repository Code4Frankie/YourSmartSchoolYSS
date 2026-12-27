import { call } from '../api.js';
import { confirm, field, form, fullName, h, heading, pager, say, showPassword, showTime, table, tag } from '../ui.js';
import { accountActions, accountState } from './school.js';

// Kept out of the address, because it is usually someone's name.
let lastSearch = { userId: null, text: '' };

export async function parentsView({ session, query, go, refresh }) {
  const userId = session.user.id;
  const search = lastSearch.userId === userId ? lastSearch.text : '';
  const result = await call('GET', '/school/parents', { query: { search, page: Number(query.get('page')) || 1, limit: 25 } });
  return [
    heading('Parents'),
    h('p', {}, 'To add a parent, open their child under ', h('a', { href: '#/students' }, 'Students'), '.'),
    form({
      label: 'Search',
      busy: 'Searching…',
      submit: ({ search: text }) => {
        lastSearch = { userId, text: text.trim() };
        return go('#/parents');
      },
    }, field('Name or email', 'search', { type: 'search', value: search, maxlength: '80' })),
    table('Parents', ['Name', 'Email', 'Children', 'Account', 'Last sign-in', 'Actions'], result.parents.map((p) => [
      h('strong', {}, p.name), p.email,
      p.children.length > 0
        ? h('div', { class: 'actions' }, p.children.map((c) => h('a', { href: `#/students/${c.id}` }, fullName(c))))
        : tag('No child linked', 'warn'),
      accountState(p), showTime(p.lastSignInAt), accountActions(p, `/school/users/${p.id}`, refresh),
    ]), 'No parents match.'),
    pager(result, (page) => `#/parents?page=${page}`),
  ];
}

/**
 * On a student's page: their parents, and the consent history. Changes here
 * redraw only this part, so typing in the student's own form is not lost.
 */
export async function studentFamily(student) {
  const part = h('div', { tabindex: '-1' });
  const refresh = async () => {
    part.replaceChildren(...await familyParts(student, refresh));
    if (part.isConnected) part.focus();
  };
  await refresh();
  return part;
}

async function familyParts(student, refresh) {
  const { parents, consent } = await call('GET', `/school/students/${student.id}/family`);
  const act = (work) => async () => {
    try {
      await work();
    } catch (err) {
      say(err.message, 'bad');
    }
  };
  const unlink = (parent) => act(async () => {
    if (!(await confirm({
      title: 'Unlink this parent?', text: `${parent.name} will stop seeing ${fullName(student)} straight away. Their account stays.`, yes: 'Unlink',
    }))) return;
    await call('DELETE', `/school/students/${student.id}/parents/${parent.id}`);
    say('Parent unlinked.');
    await refresh();
  });
  const record = (decision, text) => act(async () => {
    if (!(await confirm({ title: 'Record a paper form?', text, yes: 'Record it' }))) return;
    await call('POST', `/school/students/${student.id}/consent`, { body: { decision } });
    say('Consent recorded.');
    await refresh();
  });

  const link = async ({ name, email }) => {
    const details = { name: name.trim(), email: email.trim() };
    if (!details.name || !details.email) throw new Error("Please enter the parent's name and email.");
    const path = `/school/students/${student.id}/parents`;
    try {
      const { parent, temporaryPassword } = await call('POST', path, { body: details });
      await showPassword({ ...parent, password: temporaryPassword });
    } catch (err) {
      if (err.errorCode !== 'PARENT_EXISTS') throw err;
      const { parents: found } = await call('GET', '/school/parents', { query: { search: details.email, limit: 100 } });
      const known = found.find((p) => p.email === details.email.toLowerCase());
      if (!known) throw err;
      if (!(await confirm({
        title: 'Use this account?',
        text: `${known.email} belongs to ${known.name}, who already has an account. They will be able to see ${fullName(student)}'s attendance and report cards.`,
        yes: 'Link this parent',
      }))) return;
      await call('POST', path, { body: { parentId: known.id } });
    }
    say('Parent linked.');
    await refresh();
  };

  return [
    h('section', {},
      h('h2', {}, 'Parent accounts'),
      table('Parent accounts', ['Name', 'Email', 'Account', 'Actions'], parents.map((p) => [
        h('strong', {}, p.name), p.email, accountState(p),
        h('button', { type: 'button', 'aria-label': `Unlink ${p.name}`, onclick: unlink(p) }, 'Unlink'),
      ]), 'No parent is linked yet.')),
    h('section', { class: 'panel' },
      h('h2', {}, 'Link a parent'),
      h('p', { class: 'hint' }, 'They will see attendance and finished report cards for this child. Check that the email is really theirs.'),
      form({ label: 'Link parent', submit: link },
        field("Parent's full name", 'name', { maxlength: '120' }),
        field("Parent's email", 'email', { type: 'email', autocapitalize: 'none', hint: 'They sign in with this.' }))),
    h('section', {},
      h('h2', {}, 'Consent to keep records'),
      consent.length === 0
        ? h('p', { class: 'empty' }, 'Nothing recorded yet. Parents are asked when they sign in.')
        : h('ul', {}, consent.map((c, i) => h('li', {},
          i === 0 && [c.decision === 'given' ? tag('Now', 'good') : tag('Now', 'warn'), ' '],
          `${c.decision === 'given' ? 'Given' : 'Withdrawn'} ${showTime(c.at)}, ${c.how === 'paper' ? `on paper, recorded by ${c.by ?? 'a school admin'}` : `online by ${c.by ?? 'a parent'}`}`))),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: record('given', `Only do this if you hold a form signed by a parent or guardian of ${fullName(student)}.`) }, 'Record a signed form'),
        consent[0]?.decision === 'given' && h('button', {
          type: 'button', onclick: record('withdrawn', `Only do this if a parent or guardian of ${fullName(student)} has asked in writing.`),
        }, 'Record a withdrawal'))),
  ];
}
