import { call } from '../api.js';
import { clearUnsaved, field, form, h, heading, say, setUnsaved, uniqueId } from '../ui.js';

const loadSubjects = async () => (await call('GET', '/school/subjects')).subjects;

export async function subjectsView({ refresh }) {
  const subjects = await loadSubjects();
  return [
    heading('Subjects', h('a', { class: 'button', href: '#/marking' }, 'Scores and grades')),
    subjects.length > 0
      ? h('ul', { class: 'cards wide' }, subjects.map((s) => h('li', {}, h('a', { href: `#/subjects/${s.id}` }, h('strong', {}, s.name)))))
      : h('p', { class: 'empty' }, 'No subjects yet. Add them here, then choose them for each class under Classes.'),
    h('section', { class: 'panel' },
      h('h2', {}, 'Add a subject'),
      form({
        label: 'Add subject',
        submit: async ({ name }) => {
          if (!name.trim()) throw new Error('Please enter a name.');
          await call('POST', '/school/subjects', { body: { name: name.trim() } });
          say(`${name.trim()} added.`);
          await refresh();
        },
      }, field('Name', 'name', { maxlength: '60', hint: 'For example Mathematics.' }))),
  ];
}

export async function subjectView({ params: [id], go }) {
  const subject = (await loadSubjects()).find((s) => s.id === id);
  if (!subject) return [heading('Subject'), h('p', {}, 'We could not find that subject.')];
  return [heading(subject.name), form({
    label: 'Save name',
    cancel: '#/subjects',
    submit: async ({ name }) => {
      if (!name.trim()) throw new Error('Please enter a name.');
      await call('PATCH', `/school/subjects/${id}`, { body: { name: name.trim() } });
      say('Name saved.');
      go('#/subjects');
    },
  }, field('Name', 'name', { value: subject.name, maxlength: '60', hint: 'The new name also shows on old report cards.' }))];
}

/** Which subjects a class takes, and who teaches each one. */
export async function classSubjects(cls) {
  const [subjects, { subjects: chosen }, { teachers }] = await Promise.all([
    loadSubjects(), call('GET', `/school/classes/${cls.id}/subjects`), call('GET', '/school/users/teachers'),
  ]);
  const teacherOf = new Map(chosen.map((c) => [c.subjectId, c.teacherId ?? '']));
  const active = teachers.filter((t) => t.status === 'active');
  const rows = subjects.map((s) => {
    const id = uniqueId('subject');
    const box = h('input', { type: 'checkbox', id, checked: teacherOf.has(s.id), onchange: () => { select.hidden = !box.checked; } });
    const select = h('select', { 'aria-label': `${s.name} teacher`, hidden: !teacherOf.has(s.id) },
      h('option', { value: '' }, 'No teacher yet'),
      active.map((t) => h('option', { value: t.id, selected: t.id === teacherOf.get(s.id) }, t.name)));
    return { id: s.id, box, select, element: h('div', { class: 'choice' }, h('div', { class: 'check' }, box, h('label', { for: id }, s.name)), select) };
  });
  return h('section', {},
    h('h2', {}, 'Subjects'),
    subjects.length === 0
      ? h('p', {}, h('a', { href: '#/subjects' }, 'Add your subjects first'))
      : form({
        label: 'Save subjects',
        submit: async () => {
          const body = { subjects: rows.filter((r) => r.box.checked).map((r) => ({ subjectId: r.id, teacherId: r.select.value || null })) };
          await call('PUT', `/school/classes/${cls.id}/subjects`, { body });
          say(`Subjects for ${cls.label} saved.`);
        },
      }, h('p', { class: 'hint' }, 'Tick each subject and choose who enters its scores. Scores already entered are kept if you untick one.'),
      rows.map((r) => r.element)));
}

const PARTS = 6;
const GRADES = 12;

export async function markingView({ go }) {
  const { grading } = await call('GET', '/school/grading');
  const cell = (label, value, attributes) => h('input', {
    type: 'text', 'aria-label': label, value: value === undefined ? '' : String(value), autocomplete: 'off', ...attributes,
    oninput: (e) => setUnsaved(e.target, true),
  });
  const number = { inputmode: 'numeric', maxlength: '3' };
  const parts = Array.from({ length: PARTS }, (_, i) => [
    cell(`Part ${i + 1} name`, grading.parts[i]?.name, { maxlength: '30' }), cell(`Part ${i + 1} marks`, grading.parts[i]?.max, number),
  ]);
  const grades = Array.from({ length: GRADES }, (_, i) => [
    cell(`Grade ${i + 1}`, grading.grades[i]?.grade, { maxlength: '4' }),
    cell(`Grade ${i + 1} from`, grading.grades[i]?.from, number),
    cell(`Grade ${i + 1} remark`, grading.grades[i]?.remark, { maxlength: '30' }),
  ]);
  const showId = uniqueId('position');
  const show = h('input', { type: 'checkbox', id: showId, checked: grading.showPosition });

  /** Rows with nothing in them are left out. Half-filled ones are a mistake. */
  const read = (rows, what) => rows.map((row) => row.map((input) => input.value.trim())).filter((row) => row.some(Boolean)).map((row) => {
    if (row.some((value) => !value)) throw new Error(`Fill in every box for each ${what}, or leave the whole line empty.`);
    return row;
  });
  const whole = (text) => {
    if (!/^\d+$/.test(text)) throw new Error('Marks must be whole numbers.');
    return Number(text);
  };
  return [
    heading('Scores and grades'),
    h('p', {}, 'How each subject is marked, for the whole school. This can change until the first scores of a term are entered.'),
    form({
      label: 'Save',
      cancel: '#/subjects',
      submit: async () => {
        const body = {
          parts: read(parts, 'part').map(([name, max]) => ({ name, max: whole(max) })),
          grades: read(grades, 'grade').map(([grade, from, remark]) => ({ grade, from: whole(from), remark })),
          showPosition: show.checked,
        };
        const sum = body.parts.reduce((total, p) => total + p.max, 0);
        if (sum !== 100) throw new Error(`The parts must add up to 100. They add up to ${sum} now.`);
        await call('PUT', '/school/grading', { body });
        clearUnsaved();
        say('Saved.');
        go('#/subjects');
      },
    },
    h('h2', {}, 'Parts of the score'),
    h('p', { class: 'hint' }, 'Name, then marks. Together they must make 100.'),
    parts.map((row) => h('div', { class: 'row two' }, row)),
    h('h2', {}, 'Grades'),
    h('p', { class: 'hint' }, 'Grade, lowest score for it, then remark. Highest first, and the last one from 0.'),
    grades.map((row) => h('div', { class: 'row three' }, row)),
    h('div', { class: 'check' }, show, h('label', { for: showId }, 'Show position in class on report cards'))),
  ];
}
