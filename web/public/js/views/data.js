import { call, OfflineError } from '../api.js';
import { decode, download, makeCsv, parseCsv, toRecords } from '../csv.js';
import { confirm, field, form, fullName, h, hasUnsaved, heading, say, setUnsaved, showDate, table, today, uniqueId } from '../ui.js';
import { chooseTerm, TERM_CHOICES } from './results.js';

const MOST_ROWS = 500;
const MOST_BYTES = 2_000_000;
const NUMBER = { name: 'admissionNo', title: 'Admission number', also: ['Admission no', 'Adm no', 'Reg no'], required: true };
const KINDS = {
  students: {
    title: 'Students',
    help: 'Add your classes first. A class must be written as it is under Classes, such as Primary 4 or JSS 2 A.',
    fields: [NUMBER,
      { name: 'lastName', title: 'Last name', also: ['Surname'], required: true },
      { name: 'firstName', title: 'First name', required: true },
      { name: 'class', title: 'Class' },
      { name: 'dateOfBirth', title: 'Date of birth', also: ['DOB', 'Birthday'] },
      { name: 'gender', title: 'Gender', also: ['Sex'] },
      { name: 'guardianName', title: 'Guardian name', also: ['Parent name'] },
      { name: 'guardianPhone', title: 'Guardian phone', also: ['Phone', 'Parent phone'] }],
    sample: ['LA-001', 'Musa', 'Amina', 'Primary 4', '15/01/2016', 'female', 'Ngozi Musa', '08030000000'],
  },
  teachers: {
    title: 'Teachers',
    help: 'Each teacher gets a temporary password to give them.',
    fields: [{ name: 'name', title: 'Name', also: ['Full name', 'Teacher name'], required: true }, { name: 'email', title: 'Email', also: ['Teacher email'], required: true }],
    sample: ['Bisi Ade', 'bisi@example.com'],
  },
  parents: {
    title: 'Parents',
    help: 'Bring in the students first. Use one row for each child. A parent with two children has two rows with the same email.',
    fields: [NUMBER, { name: 'name', title: 'Parent name', also: ['Name', 'Guardian name'], required: true }, { name: 'email', title: 'Parent email', also: ['Email'], required: true }],
    sample: ['LA-001', 'Ngozi Musa', 'ngozi@example.com'],
  },
};

const LISTS = [
  ['students', 'Students', false], ['parents', 'Parents and their children', false], ['teachers', 'Teachers', false],
  ['results', 'Results', true], ['attendance', 'Attendance totals', true], ['invoices', 'Invoices', true], ['payments', 'Payments', true],
];

export async function dataView() {
  const { years } = await call('GET', '/school/years');
  const open = years.filter((y) => y.status !== 'planned');
  return [
    heading('Import and export'),
    h('section', {},
      h('h2', {}, 'Bring in a spreadsheet'),
      h('ul', { class: 'cards wide thirds' }, Object.entries(KINDS).map(([kind, { title }]) => h('li', {},
        h('a', { href: `#/data/${kind}` }, h('strong', {}, title)))))),
    h('section', { class: 'panel' },
      h('h2', {}, 'Take out a list'),
      form({
        label: 'Download',
        busy: 'Preparing…',
        submit: async ({ list, term, yearId }) => {
          const byTerm = LISTS.find(([name]) => name === list)[2];
          if (byTerm && open.length === 0) throw new Error('Set up your school year first.');
          const { columns, rows } = await call('POST', '/school/export', { body: { list, ...(byTerm && { term: Number(term), yearId }) } });
          download(`${list}-${today()}.csv`, makeCsv(columns, rows));
          say(rows.length === 1 ? 'Downloaded 1 row.' : `Downloaded ${rows.length} rows.`);
        },
      },
      h('p', { class: 'hint' }, 'The file holds personal details. Keep it somewhere safe, and delete it when you are done. Each download is in the audit log.'),
      field('List', 'list', { options: LISTS.map(([name, title]) => [name, title]), value: 'students' }),
      open.length > 0 && h('div', { class: 'filters' },
        field('Term', 'term', { options: TERM_CHOICES, value: String(chooseTerm(years)), hint: 'For results, attendance and fees.' }),
        field('School year', 'yearId', { options: open.map((y) => [y.id, y.name]), value: open.find((y) => y.status === 'current')?.id })))),
  ];
}

export function importView({ params: [kind] }) {
  const { title, help, fields, sample } = KINDS[kind];
  const answer = h('div', { 'aria-live': 'polite', tabindex: '-1' });
  const id = uniqueId('file');
  let turn = 0;

  const show = (...parts) => answer.replaceChildren(...parts.flat().filter(Boolean));
  const send = (records, body) => call('POST', `/school/import/${kind}`, { body: { rows: records, ...body } });
  const problem = (err) => show(h('p', { class: 'problem', role: 'alert' }, err.message));

  const check = async (file) => {
    if (hasUnsaved() && !(await confirm({
      title: 'Leave the passwords?', text: 'You have not downloaded the temporary passwords. They cannot be shown again.', yes: 'Leave them', no: 'Stay here',
    }))) {
      input.value = '';
      return undefined;
    }
    const mine = turn += 1;
    if (!file) return show();
    show(h('p', {}, 'Checking…'));
    try {
      if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) throw new Error('This is a workbook. In Excel choose Save As, then "CSV UTF-8", and pick that file here.');
      if (file.size > MOST_BYTES) throw new Error('This file is too large. Split it into files of 500 rows.');
      const read = toRecords(parseCsv(decode(await file.arrayBuffer())), fields);
      if (read.records.length === 0) throw new Error('There are no rows under the column names.');
      if (read.records.length > MOST_ROWS) throw new Error(`This file has ${read.records.length} rows. Split it into files of ${MOST_ROWS} rows.`);
      const result = await send(read.records, { save: false });
      if (mine === turn) showCheck(read, result);
    } catch (err) {
      if (mine === turn) problem(err);
    }
    return undefined;
  };

  // What was understood, so that a date or column read wrongly is noticed.
  const cellOf = (record, { name }) => {
    const text = record[name] ?? '';
    return name === 'dateOfBirth' && text ? showDate(text) : text;
  };
  const preview = (records) => {
    const used = fields.filter((f) => records.some((r) => r[f.name]));
    const some = records.slice(0, 5);
    return [h('h2', {}, records.length > some.length ? `The first ${some.length} rows` : 'What we read'),
      h('p', { class: 'hint' }, 'Check that everything is in the right column.'),
      table('What we read', used.map((f) => f.title), some.map((r) => used.map((f) => cellOf(r, f))))];
  };
  const accountNote = (p) => {
    if (!p.id) return 'New';
    return p.differentName ? 'Already has one. The name in your file is different' : 'Already has one';
  };
  const parentList = (parents) => [h('h2', {}, 'Check who will see which child'),
    h('p', { class: 'hint' }, 'A parent sees the attendance, report cards and fees of the children listed here.'),
    table('Check who will see which child', ['Parent', 'Email', 'Will see', 'Account'], parents.map((p) => [
      p.name, p.email, p.children.map((c) => `${fullName(c)} (${c.admissionNo})`).join('; '), accountNote(p),
    ]))];

  function showCheck({ records, lines, ignored, broken }, { problems, parents = [] }) {
    const existing = parents.filter((p) => p.id);
    const rows = records.length === 1 ? '1 row' : `${records.length} rows`;
    const note = [broken && h('p', { class: 'notice' }, `A value on line ${broken} goes over more than one line. If that is a stray quotation mark, some rows may be missing. Check that the number of rows is right.`), ignored.length > 0 && h('p', { class: 'notice' }, `These columns are not used, and are not sent anywhere: ${ignored.join(', ')}.`)];
    if (problems.length > 0) {
      return show(note, h('p', { class: 'problem' }, `Nothing has been brought in. Correct ${problems.length === 1 ? 'this problem' : `these ${problems.length} problems`} in the file, then choose it again.`),
        table('Problems', ['Line in the file', 'Problem'], problems.map((p) => [String(lines[p.row - 1]), p.message])));
    }
    const save = async (event) => {
      if (existing.length > 0 && !(await confirm({
        title: 'Link these parents?', text: `${existing.length === 1 ? 'One parent already has' : `${existing.length} parents already have`} an account. They will see the students listed beside their name.`, yes: 'Yes, link them',
      }))) return;
      const button = event.target;
      button.disabled = true;
      setUnsaved(button, true); // leaving now would lose the passwords in the answer
      try {
        const result = await send(records, { save: true, ...(kind === 'parents' && { linkExisting: existing.map((e) => e.id) }) });
        if (!result.saved) showCheck({ records, lines, ignored, broken }, result);
        else showDone(rows, result.accounts ?? []);
      } catch (err) {
        button.disabled = false;
        setUnsaved(button, false);
        if (err instanceof OfflineError) {
          problem(new Error(`The connection dropped, so we cannot tell if this was saved. Look at your list of ${title.toLowerCase()} before you try again.${kind === 'students' ? '' : ' If they are there, use "Lost the passwords?" below.'}`));
        } else say(err.message, 'bad');
        return;
      }
      input.value = '';
      answer.focus();
    };
    return show(note, h('p', {}, h('strong', {}, `${rows} checked, and all are fine.`), ' Nothing has been saved yet.'),
      kind === 'parents' ? parentList(parents) : preview(records),
      h('button', { type: 'button', class: 'primary', onclick: save }, `Bring in ${rows}`));
  }

  function showDone(rows, accounts, text = `Done. ${rows} brought in.`) {
    const done = h('p', { class: 'notice' }, h('strong', {}, text));
    if (accounts.length === 0) return show(done);
    // Leaving now would lose the passwords, so the app asks first.
    const waiting = h('button', {
      type: 'button',
      class: 'primary',
      onclick: () => {
        download(`${kind}-passwords-${today()}.csv`, makeCsv(['Name', 'Email', 'Temporary password'], accounts.map((a) => [a.name, a.email, a.temporaryPassword])));
        setUnsaved(waiting, false);
      },
    }, 'Download the passwords');
    show(done,
      h('p', {}, 'Download the temporary passwords now. They will not be shown again. Give each person only their own, then delete the file. They choose a new password when they first sign in.'),
      waiting);
    setUnsaved(waiting, true);
    return undefined;
  }

  const renew = async (event) => {
    const button = event.currentTarget;
    const role = kind === 'teachers' ? 'teacher' : 'parent';
    button.disabled = true;
    try {
      const { count } = await call('POST', '/school/import/passwords', { body: { role, save: false } });
      if (count === 0) return say('Nobody needs one. For anyone added earlier, use Reset password beside their name.');
      if (hasUnsaved() || !(await confirm({
        title: 'Make new passwords?', text: `${count === 1 ? 'One person' : `${count} people`} added in the last day ${count === 1 ? 'has' : 'have'} not signed in yet. The passwords they were given will stop working.${count === MOST_ROWS ? ' This covers only the newest 500. For the others, use Reset password beside their name.' : ''}`, yes: 'Make new passwords',
      }))) return undefined;
      setUnsaved(button, true);
      const { accounts = [] } = await call('POST', '/school/import/passwords', { body: { role, save: true } });
      showDone('', accounts, 'Done. The new passwords are ready.');
      answer.focus();
    } catch (err) {
      say(err.message, 'bad');
    } finally {
      button.disabled = false;
      setUnsaved(button, false);
    }
    return undefined;
  };

  const input = h('input', { id, type: 'file', accept: '.csv,text/csv', 'aria-describedby': `${id}-hint`, onchange: () => check(input.files[0]) });
  return [
    heading(`Bring in ${title.toLowerCase()}`),
    h('ol', {},
      h('li', {}, h('button', {
        type: 'button', class: 'plain', onclick: () => download(`${kind}-sample.csv`, makeCsv(fields.map((f) => f.title), [sample])),
      }, 'Download a sample file'), ' and open it in Excel or Google Sheets.'),
      h('li', {}, `Replace the example with your own rows. ${help}`),
      h('li', {}, 'Save it as CSV (in Excel, "CSV UTF-8") and choose it here.')),
    h('div', { class: 'field' },
      h('label', { for: id }, 'Your file'),
      h('p', { class: 'hint', id: `${id}-hint` }, `Up to ${MOST_ROWS} rows. It is checked first, and nothing is saved until you say so.`),
      input),
    answer,
    kind !== 'students' && h('details', {},
      h('summary', {}, 'Lost the passwords?'),
      h('p', {}, `Make new ones for ${title.toLowerCase()} added in the last day who have not signed in yet.`),
      h('button', { type: 'button', onclick: renew }, 'Make new passwords')),
    h('p', {}, h('a', { href: '#/data' }, 'Back to import and export')),
  ];
}
