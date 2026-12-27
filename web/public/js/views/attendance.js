import { discardRegister, loadClasses, loadRegister, saveRegister } from '../registers.js';
import { listWaiting, readWaiting } from '../store.js';
import { field, form, fullName, h, heading, say, showDate, tag, today, uniqueId } from '../ui.js';

const MARKS = [['present', 'Present'], ['absent', 'Absent'], ['late', 'Late'], ['excused', 'Excused']];

const describe = (record) => (record ? `${record.status}${record.note ? `, note: ${record.note}` : ''}` : 'not marked');

export async function classesForAttendance({ session }) {
  const userId = session.user.id;
  const { classes, fromDevice } = await loadClasses(userId);
  const waiting = await listWaiting(userId);
  const nameOf = new Map(classes.map((c) => [c.id, c.name]));
  return [
    heading('Attendance'),
    fromDevice && h('p', { class: 'notice' }, 'No connection. You can still take registers for classes you have opened on this device before.'),
    waiting.length > 0 && h('section', { class: 'notice', 'aria-label': 'Registers on this device' },
      h('h2', {}, 'Not sent yet'),
      h('ul', {}, waiting.map((w) => h('li', {},
        h('a', { href: `#/attendance/${w.classId}/${w.date}` }, `${nameOf.get(w.classId) ?? 'A class'}, ${showDate(w.date)}`),
        ' ', w.problem ? tag('Needs you to look', 'bad') : tag('Waiting for a connection', 'warn'))))),
    classes.length === 0
      ? h('p', { class: 'empty' }, session.user.role === 'teacher'
        ? 'You have no class yet. Ask your school office to make you a class teacher.'
        : 'There are no classes yet. Add one under Classes.')
      : h('ul', { class: 'cards' }, classes.map((c) => h('li', {}, h('a', { href: `#/attendance/${c.id}/${today()}` },
        h('strong', {}, c.name), h('span', {}, "Take today's register"))))),
  ];
}

export async function registerView({ session, params: [classId, date], go, refresh }) {
  const userId = session.user.id;
  let register;
  try {
    register = await loadRegister(userId, classId, date);
  } catch (err) {
    if (err.status !== 404 || !(await readWaiting(userId, classId, date))) throw err;
    return [
      heading('This register cannot be sent'),
      h('p', {}, `Your register for ${showDate(date)} is still on this device, but the class is no longer yours. Tell your school office, so they can take the register or give you the class back.`),
      h('p', {}, h('button', {
        type: 'button', onclick: async () => { await discardRegister(userId, classId, date); go('#/attendance'); },
      }, 'Remove from this device')),
    ];
  }
  const { students, saved, savedIsKnown, waiting, fromDevice } = register;
  const theirs = new Map(saved.records.map((r) => [r.studentId, r]));
  const mine = new Map((waiting?.records ?? []).map((r) => [r.studentId, r]));
  const conflict = waiting?.problem?.code === 'REGISTER_CHANGED';

  const rows = students.map((student) => {
    const start = mine.get(student.id) ?? theirs.get(student.id) ?? {};
    const name = uniqueId('mark');
    const noteId = uniqueId('note');
    const note = h('input', { type: 'text', id: noteId, maxlength: '255', value: start.note ?? '', autocomplete: 'off' });
    const noteBox = h('div', { class: 'note', hidden: !start.note }, h('label', { for: noteId }, 'Note (no health details)'), note);
    const element = h('fieldset', { class: 'student' },
      h('legend', {}, fullName(student), ' ', h('span', { class: 'hint' }, student.admissionNo)),
      h('div', { class: 'marks' }, MARKS.map(([value, text]) => {
        const id = uniqueId('choice');
        return [
          h('input', { type: 'radio', id, name, value, checked: start.status === value, onchange: count }),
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
    h('p', {}, showDate(date)),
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
  if (rows.length === 0) return [...page, h('p', { class: 'empty' }, 'There are no active students in this class.')];

  count();
  return [
    ...page,
    h('button', {
      type: 'button',
      onclick: () => { rows.filter((r) => !r.mark()).forEach((r) => r.set('present')); count(); },
    }, 'Mark the rest present'),
    form({ label: 'Save register', submit: save }, rows.map((r) => r.element), totals),
  ];
}
