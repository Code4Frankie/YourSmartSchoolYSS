import { call } from '../api.js';
import { confirm, field, form, h, heading, pager, say, setUnsaved, showTime, tag, uniqueId } from '../ui.js';

const AUDIENCES = { everyone: 'Everyone', parents: 'All parents', teachers: 'Teachers' };

/** Announcements as they are read. `actions` adds buttons for an admin. */
export function announcementList(items, { level = 'h2', actions = () => null } = {}) {
  if (items.length === 0) return h('p', { class: 'empty' }, 'No announcements yet.');
  return items.map((a) => h('article', { class: 'panel', 'aria-label': a.title },
    h(level, {}, a.title),
    h('p', { class: 'hint' }, showTime(a.at)),
    h('p', { class: 'typed' }, a.text),
    actions(a)));
}

/** Titles only, for the side of a first page. */
export const newsLines = (items) => (items.length === 0
  ? h('p', { class: 'empty' }, 'No announcements yet.')
  : [h('ul', { class: 'lines' }, items.map((a) => h('li', {}, h('strong', {}, a.title), h('span', {}, showTime(a.at))))),
    h('p', {}, h('a', { href: '#/announcements' }, 'All announcements'))]);

export async function announcementsView({ session, query, refresh }) {
  const admin = session.user.role === 'school_admin';
  const load = () => call('GET', '/school/announcements', { query: { page: Number(query.get('page')) || 1, limit: 10 } });
  const [result, { classes }] = await Promise.all([
    load(),
    admin ? call('GET', '/school/classes') : { classes: [] },
  ]);
  const takeDown = (a) => async () => {
    if (!(await confirm({ title: 'Take this down?', text: `"${a.title}" will no longer be shown. It cannot be put back.`, yes: 'Take down' }))) return;
    try {
      await call('POST', `/school/announcements/${a.id}/take-down`);
      say('Announcement taken down.');
      // Only the list, so a message being written is not lost.
      showList(await load());
      list.focus();
    } catch (err) {
      say(err.message, 'bad');
    }
  };
  const actions = (a) => admin && h('div', { class: 'actions' },
    tag(a.class ? `Parents of ${a.class}` : AUDIENCES[a.audience]),
    a.takenDown ? tag('Taken down', 'warn') : h('button', { type: 'button', 'aria-label': `Take down ${a.title}`, onclick: takeDown(a) }, 'Take down'));
  const list = h('div', { tabindex: '-1' });
  const showList = ({ announcements }) => list.replaceChildren(...[announcementList(announcements, { actions })].flat());
  showList(result);
  return [
    heading('Announcements'),
    admin && newAnnouncement(classes, refresh),
    list,
    result.total > 0 && pager(result, (page) => `#/announcements?page=${page}`),
  ];
}

function newAnnouncement(classes, refresh) {
  const id = uniqueId('text');
  const text = h('textarea', { id, name: 'text', 'aria-describedby': `${id}-hint`, rows: '5', maxlength: '2000', oninput: () => setUnsaved(text, true) });
  return h('section', { class: 'panel' },
    h('h2', {}, 'Write an announcement'),
    form({
      label: 'Post',
      busy: 'Posting…',
      submit: async (values) => {
        if (!values.title.trim() || !values.text.trim()) throw new Error('Please enter a title and a message.');
        const [audience, classId] = values.to.split(':');
        await call('POST', '/school/announcements', {
          body: { title: values.title.trim(), text: values.text.trim(), audience, ...(classId && { classId }) },
        });
        say('Announcement posted.');
        await refresh();
      },
    },
    field('For', 'to', {
      value: 'everyone',
      options: [...Object.entries(AUDIENCES), ...classes.map((c) => [`parents:${c.id}`, `Parents of ${c.label}`])],
    }),
    field('Title', 'title', { maxlength: '120', oninput: (e) => setUnsaved(e.target, true) }),
    h('div', { class: 'field' },
      h('label', { for: id }, 'Message'),
      h('p', { class: 'hint', id: `${id}-hint` }, "Do not write about one child here. Everyone you choose can read it."),
      text)));
}
