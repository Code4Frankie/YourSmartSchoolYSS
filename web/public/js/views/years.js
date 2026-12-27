import { call } from '../api.js';
import { suggestNext } from '../promotion.js';
import {
  confirm, field, form, fullName, h, heading, say, showDate, tag, today, uniqueId,
} from '../ui.js';

const TERMS = ['First term', 'Second term', 'Third term'];
export const termName = (number) => TERMS[number - 1];
const STATES = { planned: ['Planned', 'warn'], current: ['Current year', 'good'], closed: ['Closed', ''] };

const loadYears = async () => (await call('GET', '/school/years')).years;

const termFields = (terms) => TERMS.map((name, i) => h('fieldset', { class: 'term' },
  h('legend', {}, name),
  field('First day', `start${i}`, { type: 'date', value: terms?.[i].startsOn ?? '' }),
  field('Last day', `end${i}`, { type: 'date', value: terms?.[i].endsOn ?? '' })));

function readTerms(values) {
  return TERMS.map((name, i) => {
    if (!values[`start${i}`] || !values[`end${i}`]) {
      throw new Error(`Please fill in both dates for the ${name.toLowerCase()}. You can change them later.`);
    }
    return { startsOn: values[`start${i}`], endsOn: values[`end${i}`] };
  });
}

/** The year after the newest one, or the one that today falls in. */
function nextName(years) {
  if (years.length > 0) {
    const from = Number(years[0].name.slice(5));
    return `${from}/${from + 1}`;
  }
  const [year, month] = today().split('-').map(Number);
  return month >= 8 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

export async function yearsView({ go }) {
  const years = await loadYears();
  return [
    heading('School year'),
    years.length === 0 && h('p', {}, 'Add your school year and its three terms. Registers can then be taken only on days in term, and results will belong to the right term.'),
    years.map((year) => h('section', { class: 'panel', 'aria-label': year.name },
      h('h2', {}, year.name, ' ', tag(...STATES[year.status])),
      h('ul', {}, year.terms.map((t) => h('li', {}, `${termName(t.number)}: ${showDate(t.startsOn)} to ${showDate(t.endsOn)}`))),
      h('div', { class: 'actions' },
        year.status === 'planned' && h('a', { class: 'button primary', href: `#/years/${year.id}/start` }, `Start ${year.name}`),
        year.status !== 'closed' && h('a', { class: 'button', href: `#/years/${year.id}`, 'aria-label': `Change term dates for ${year.name}` }, 'Change term dates')))),
    h('section', { class: 'panel' },
      h('h2', {}, 'Add a school year'),
      form({
        label: 'Add school year',
        submit: async (values) => {
          const { year } = await call('POST', '/school/years', { body: { name: values.name.trim(), terms: readTerms(values) } });
          say(`${year.name} added. Start it when you are ready.`);
          await go('#/years');
        },
      },
      field('Year', 'name', { value: nextName(years), maxlength: '9', inputmode: 'text', hint: 'For example 2026/2027.' }),
      termFields())),
  ];
}

export async function yearView({ params: [id], go }) {
  const year = (await loadYears()).find((y) => y.id === id);
  if (!year || year.status === 'closed') return [heading('School year'), h('p', {}, 'This school year cannot be changed.')];
  return [
    heading(`Term dates for ${year.name}`),
    form({
      label: 'Save dates',
      cancel: '#/years',
      submit: async (values) => {
        await call('PATCH', `/school/years/${id}`, { body: { terms: readTerms(values) } });
        say('Term dates saved.');
        go('#/years');
      },
    }, termFields(year.terms)),
  ];
}

export async function startYearView({ params: [id], go }) {
  const [years, { classes }, ...lists] = await Promise.all([
    loadYears(), call('GET', '/school/classes'),
    call('GET', '/school/students', { query: { status: 'active', limit: 1 } }),
  ]);
  const year = years.find((y) => y.id === id);
  const current = years.find((y) => y.status === 'current');
  if (year?.status !== 'planned') return [heading('Start a school year'), h('p', {}, 'This school year has already started, or does not exist.')];
  const title = heading(`Start ${year.name}`);

  const send = async (body, question) => {
    if (!(await confirm({ title: `Start ${year.name}?`, yes: `Start ${year.name}`, ...question }))) return;
    const done = await call('POST', `/school/years/${id}/start`, { body });
    say(current ? `${year.name} has started. ${done.moved} moved, ${done.stayed} stayed and ${done.graduated} graduated.` : `${year.name} has started.`);
    go('#/years');
  };

  if (!current) {
    return [title,
      h('p', {}, `This makes ${year.name} the current year for ${lists[0].total} active students. Nobody changes class.`),
      form({ label: `Start ${year.name}`, busy: 'Starting…', cancel: '#/years', submit: () => send({}, { text: 'Registers will then be taken only on days in term.' }) })];
  }
  if (today() <= current.terms[2].endsOn) {
    return [title,
      h('p', {}, `${current.name} runs until ${showDate(current.terms[2].endsOn)}. You can start ${year.name} the day after.`),
      h('p', {}, h('a', { href: `#/years/${current.id}` }, 'It finished early: change its last day'))];
  }

  const results = await Promise.all([1, 2, 3].map((term) => call('GET', '/school/results', { query: { term } })));
  const open = results.flatMap(({ term, sheets }) => (
    [...new Set(sheets.filter((s) => s.started && !s.locked).map((s) => s.class))].map((name) => `${name}, ${termName(term).toLowerCase()}`)));

  const rows = classes.map((cls) => {
    const selectId = uniqueId('next');
    const select = h('select', { id: selectId },
      h('option', { value: '' }, 'Choose'),
      classes.filter((c) => c.id !== cls.id).map((c) => h('option', { value: c.id }, `Move to ${c.label}`)),
      h('option', { value: 'stay' }, 'Stay in this class'),
      h('option', { value: 'graduate' }, 'Leave the school (graduate)'));
    select.value = suggestNext(cls, classes);
    const list = h('div', {}, h('p', { class: 'hint' }, 'Loading…'));
    const boxes = new Map();
    const details = h('details', {
      ontoggle: async () => {
        if (!details.open || boxes.size > 0) return;
        try {
          const { students } = await call('GET', `/school/classes/${cls.id}/students`);
          list.replaceChildren(...(students.length === 0 ? [h('p', { class: 'hint' }, 'No active students.')] : students.map((s) => {
            const boxId = uniqueId('repeat');
            const box = h('input', { type: 'checkbox', id: boxId });
            boxes.set(s.id, box);
            return h('div', { class: 'check' }, box, h('label', { for: boxId }, fullName(s)));
          })));
        } catch (err) {
          list.replaceChildren(h('p', { class: 'hint' }, err.message));
          details.open = false;
        }
      },
    }, h('summary', {}, `Students repeating ${cls.label}`), list);
    return {
      cls,
      select,
      staying: () => [...boxes].filter(([, box]) => box.checked).map(([studentId]) => studentId),
      element: h('section', { class: 'panel', 'aria-label': cls.label },
        h('label', { for: selectId }, `At the end of the year, ${cls.label} will`), select, details),
    };
  });

  return [title,
    h('p', {}, `This closes ${current.name} and moves every class at once. Check each one, and open the list to tick any student who repeats.`),
    open.length > 0 && h('div', { class: 'notice bad' },
      h('p', {}, h('strong', {}, 'These results are not locked. '), `Once ${year.name} starts, their scores can no longer be corrected.`),
      h('ul', {}, open.map((text) => h('li', {}, text))),
      h('p', {}, h('a', { href: '#/results' }, 'Go to Results'))),
    form({
      label: `Start ${year.name}`,
      busy: 'Starting…',
      cancel: '#/years',
      submit: () => {
        const undecided = rows.filter((r) => !r.select.value);
        if (undecided.length > 0) throw new Error(`Choose what happens to ${undecided.map((r) => r.cls.label).join(', ')}.`);
        const plan = rows.map(({ cls, select: { value } }) => (['stay', 'graduate'].includes(value)
          ? { classId: cls.id, then: value } : { classId: cls.id, then: 'move', toClassId: value }));
        const leaving = rows.filter((r) => r.select.value === 'graduate').map((r) => r.cls.label);
        const staying = rows.flatMap((r) => r.staying());
        return send({ classes: plan, staying }, {
          text: `${current.name} will be closed and its registers can no longer be changed. ${
            leaving.length > 0 ? `Students in ${leaving.join(', ')} will leave the school. ` : ''}${
            staying.length === 1 ? '1 student repeats' : `${staying.length} students repeat`}. There is no undo button: mistakes are corrected student by student.`,
        });
      },
    }, rows.map((r) => r.element)),
  ];
}
