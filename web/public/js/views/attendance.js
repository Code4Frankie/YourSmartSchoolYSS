import { call } from '../api.js';
import { discardRegister, keptStudents, loadClasses, loadRegister, saveRegister } from '../registers.js';
import { listWaiting, readWaiting } from '../store.js';
import { clearUnsaved, field, form, fullName, h, heading, say, setUnsaved, showDate, table, tag, today, uniqueId } from '../ui.js';
import { newsLines } from './announcements.js';
import { chooseTerm } from './results.js';
import { termName } from './years.js';

const MARKS = [['present', 'Present'], ['absent', 'Absent'], ['late', 'Late'], ['excused', 'Excused']];

/** Fills a part of the page when it arrives, so a slow network never holds up the register. */
function later(load) {
  const box = h('div', {});
  load().then((parts) => box.replaceChildren(...[parts].flat())).catch(() => {});
  return box;
}

async function subjectsToMark() {
  const term = chooseTerm((await call('GET', '/school/years')).years);
  const { sheets } = await call('GET', '/school/results', { query: { term } });
  return h('section', { class: 'panel' },
    h('h2', {}, `Your subjects, ${termName(term)}`),
    table('Your subjects', ['Subject', 'Class', 'Complete'], sheets.map((s) => [
      h('a', { href: `#/results/${s.classId}/${s.subjectId}/${term}`, 'aria-label': `${s.subject}, ${s.class}` }, s.subject), s.class,
      s.locked ? tag('Locked', 'good') : `${s.complete} of ${s.students}`,
    ]), 'You do not teach a subject yet.'));
}

const latestNews = async () => h('section', { class: 'panel' },
  h('h2', {}, 'Announcements'), newsLines((await call('GET', '/school/announcements', { query: { limit: 3 } })).announcements));

const describe = (record) => (record ? `${record.status}${record.note ? `, note: ${record.note}` : ''}` : 'not marked');

export async function classesForAttendance({ session }) {
  const userId = session.user.id;
  const { classes, fromDevice } = await loadClasses(userId);
  const waiting = await listWaiting(userId);
  const nameOf = new Map(classes.map((c) => [c.id, c.label]));
  const teacher = session.user.role === 'teacher';
  return [
    heading('Attendance'),
    fromDevice && h('p', { class: 'notice' }, 'No connection. You can still take registers for classes you have opened on this device before.'),
    waiting.length > 0 && h('section', { class: 'notice', 'aria-label': 'Registers on this device' },
      h('h2', {}, 'Not sent yet'),
      h('ul', {}, waiting.map((w) => h('li', {},
        h('a', { href: `#/attendance/${w.classId}/${w.date}` }, `${nameOf.get(w.classId) ?? 'A class'}, ${showDate(w.date)}`),
        ' ', w.problem ? tag('Needs you to look', 'bad') : tag('Waiting for a connection', 'warn'))))),
    classes.length === 0
      ? h('p', { class: 'empty' }, teacher
        ? 'You have no class yet. Ask your school office to make you a class teacher.'
        : 'There are no classes yet. Add one under Classes.')
      : h('ul', { class: 'cards' }, classes.map((c) => h('li', {}, h('a', { href: `#/attendance/${c.id}/${today()}` },
        h('strong', {}, c.label), h('span', {}, "Take today's register"))))),
    teacher && !fromDevice && h('div', { class: 'columns' }, later(subjectsToMark), later(latestNews)),
  ];
}

export async function registerView({ session, params: [classId, date], go, refresh }) {
  const userId = session.user.id;
  let register;
  try {
    register = await loadRegister(userId, classId, date);
  } catch (err) {
    const stuck = err.status === 404 && await readWaiting(userId, classId, date);
    if (!stuck) throw err;
    const known = new Map((await keptStudents(userId, classId)).map((s) => [s.id, fullName(s)]));
    return [
      heading('This register cannot be sent'),
      h('p', {}, `Your register for ${showDate(date)} is still on this device, but the class is no longer yours, or the school year is closed. Please give these marks to your school office before you remove it.`),
      table('Your marks', ['Student', 'Mark'], stuck.records.map((r) => [known.get(r.studentId) ?? 'A student no longer in this class', describe(r)])),
      h('p', {}, h('button', {
        type: 'button', onclick: async () => { await discardRegister(userId, classId, date); go('#/attendance'); },
      }, 'Remove from this device')),
    ];
  }
  const { students, saved, savedIsKnown, waiting, fromDevice } = register;
  const theirs = new Map(saved.records.map((r) => [r.studentId, r]));
  const mine = new Map((waiting?.records ?? []).map((r) => [r.studentId, r]));
  const day = saved.day ?? { state: 'open', canSave: true };
  const conflict = waiting?.problem?.code === 'REGISTER_CHANGED';

  const rows = students.map((student) => {
    const start = mine.get(student.id) ?? theirs.get(student.id) ?? {};
    const name = uniqueId('mark');
    const noteId = uniqueId('note');
    const note = h('input', { type: 'text', id: noteId, maxlength: '255', value: start.note ?? '', autocomplete: 'off', oninput: () => setUnsaved(element, true) });
    const noteBox = h('div', { class: 'note', hidden: !start.note }, h('label', { for: noteId }, 'Note (no health details)'), note);
    const element = h('fieldset', { class: 'student' },
      h('legend', {}, fullName(student), ' ', h('span', { class: 'hint' }, student.admissionNo)),
      h('div', { class: 'marks' }, MARKS.map(([value, text]) => {
        const id = uniqueId('choice');
        return [
          h('input', { type: 'radio', id, name, value, checked: start.status === value, onchange: () => { setUnsaved(element, true); count(); } }),
          h('label', { for: id, class: value }, text),
        ];
      }),
      h('button', {
        type: 'button', class: 'plain', 'aria-label': `Note for ${fullName(student)}`,
        onclick: () => { noteBox.hidden = false; note.focus(); },
      }, 'Note')),
      noteBox);
    return {
      student,
      element,
      mark: () => element.querySelector('input[type=radio]:checked')?.value,
      note: () => note.value.trim(),
      set: (value) => { element.querySelector(`input[value=${value}]`).checked = true; },
    };
  });

  const totals = h('p', { class: 'totals', role: 'status' });
  function count() {
    const marks = rows.map((r) => r.mark());
    const parts = MARKS.map(([value, text]) => `${text} ${marks.filter((m) => m === value).length}`);
    const left = marks.filter((m) => !m).length;
    totals.textContent = left > 0 ? `${left} of ${rows.length} still to mark` : parts.join(', ');
  }

  async function save() {
    const unmarked = rows.filter((r) => !r.mark());
    if (unmarked.length > 0) {
      unmarked[0].element.querySelector('input').focus();
      throw new Error(`${unmarked.length === 1 ? 'One student is' : `${unmarked.length} students are`} not marked yet, starting with ${fullName(unmarked[0].student)}.`);
    }
    // Say which register this person has actually been shown. If the school
    // has a different one, the API refuses and we show both. Null means
    // "I expect nothing to be saved".
    const wasShown = savedIsKnown && (!waiting || conflict);
    const lastSeen = wasShown ? saved.version : waiting?.lastSeen ?? null;
    const records = rows.map((r) => ({ studentId: r.student.id, status: r.mark(), ...(r.note() && { note: r.note() }) }));
    const page = window.location.hash;
    // From here on it is kept on the device, whatever happens to this page.
    clearUnsaved();
    const { state } = await saveRegister({ userId, classId, date, records, lastSeen });
    // On a slow connection the teacher may already be marking another register.
    const stillHere = window.location.hash === page;
    if (state === 'problem') {
      if (stillHere) await refresh();
      else say('A register needs you to look at it.', 'bad');
      return;
    }
    say(state === 'sent' ? 'Register saved.' : 'Saved on this device. It will be sent when you have a connection.', state === 'sent' ? 'good' : 'warn');
    if (stillHere) go('#/attendance');
  }

  const differences = conflict
    ? rows.filter((r) => describe(mine.get(r.student.id)) !== describe(theirs.get(r.student.id)))
    : [];
  const discard = async () => { await discardRegister(userId, classId, date); await refresh(); };

  const page = [
    heading(register.class.name),
    h('p', {}, `${showDate(date)}${day.term ? `. ${termName(day.term)}, ${day.year}` : ''}`),
    field('Another day', 'date', {
      type: 'date', value: date, max: today(),
      onchange: (e) => { if (e.target.value && e.target.value <= today()) go(`#/attendance/${classId}/${e.target.value}`); },
    }),
    fromDevice && h('p', { class: 'notice' }, 'No connection. Your marks will be saved on this device and sent later.'),
    waiting && !waiting.problem && h('p', { class: 'notice' }, 'This register is saved on this device and has not been sent yet.'),
    waiting?.problem && h('section', { class: 'notice bad', 'aria-label': 'This register was not saved' },
      h('p', {}, h('strong', {}, waiting.problem.message)),
      conflict && savedIsKnown && differences.length > 0 && [
        h('p', {}, 'Your marks are shown below. The school has these instead:'),
        h('ul', {}, differences.map((r) => h('li', {}, `${fullName(r.student)}: ${describe(theirs.get(r.student.id))}`))),
      ],
      h('p', {}, conflict ? 'Save again to use your marks, or keep the ones the school has.' : 'Check the class list, then save again.'),
      h('button', { type: 'button', onclick: discard }, conflict ? 'Keep what the school has' : 'Remove from this device')),
  ];
  if (day.state === 'past' && day.canSave) {
    page.push(h('p', { class: 'notice' }, 'This day is in an earlier school year and has no register. You can add one, but not change it afterwards.'));
  }
  if (!day.canSave) {
    return [
      ...page,
      h('p', { class: 'notice' }, day.state === 'past'
        ? 'This day is before the current school year. You can look at its register but not change it.'
        : 'This day is not in a school term, so no register is needed.'),
      saved.records.length > 0 && table('Register', ['Student', 'Mark'], students
        .filter((s) => theirs.has(s.id)).map((s) => [fullName(s), describe(theirs.get(s.id))])),
    ];
  }
  if (rows.length === 0) return [...page, h('p', { class: 'empty' }, 'There are no active students in this class.')];

  count();
  return [
    ...page,
    h('button', {
      type: 'button',
      onclick: () => { rows.filter((r) => !r.mark()).forEach((r) => { r.set('present'); setUnsaved(r.element, true); }); count(); },
    }, 'Mark the rest present'),
    form({ label: 'Save register', submit: save }, rows.map((r) => r.element), totals),
  ];
}
