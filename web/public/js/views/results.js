import { call } from '../api.js';
import { letterhead } from '../letterhead.js';
import {
  confirm, field, form, fullName, h, heading, say, setUnsaved, table, tag, today, uniqueId,
} from '../ui.js';
import { termName } from './years.js';

export const TERM_CHOICES = [1, 2, 3].map((n) => [String(n), termName(n)]);

/** The term asked for, or the one today is in. */
export function chooseTerm(years, asked) {
  if (['1', '2', '3'].includes(asked)) return Number(asked);
  const current = years.find((y) => y.status === 'current');
  return Math.max(1, current?.terms.filter((t) => t.startsOn <= today()).length ?? 1);
}

export async function resultsView({ session, query, go, refresh }) {
  const admin = session.user.role === 'school_admin';
  const [{ years }, { classes }] = await Promise.all([call('GET', '/school/years'), call('GET', '/school/classes')]);
  if (!years.some((y) => y.status === 'current')) {
    return [heading('Results'), h('p', {}, admin
      ? ['Results belong to a term. ', h('a', { href: '#/years' }, 'Set up and start your school year'), ' first.']
      : 'Your school has not set up its school year yet. Please ask your school office.')];
  }
  const term = chooseTerm(years, query.get('term'));
  const { sheets, year } = await call('GET', '/school/results', { query: { term } });

  const setLock = (locked, body, what, included) => async () => {
    const missing = included.reduce((sum, s) => sum + Math.max(0, s.students - s.complete), 0);
    if (locked && missing > 0 && !(await confirm({
      title: 'Some scores are missing',
      text: `${missing === 1 ? '1 score is' : `${missing} scores are`} not complete in ${what}. A subject without a full score is left out of that student's average.`,
      yes: 'Lock anyway',
    }))) return;
    if (!locked && !(await confirm({ title: 'Unlock these results?', text: `Teachers will be able to change ${what} again.`, yes: 'Unlock' }))) return;
    try {
      await call('PUT', '/school/results/lock', { body: { ...body, term, locked } });
      say(locked ? `${what} locked.` : `${what} unlocked.`);
      await refresh();
    } catch (err) {
      say(err.message, 'bad');
    }
  };

  const sections = [...new Set([...classes.map((c) => c.id), ...sheets.map((s) => s.classId)])].map((classId) => {
    const own = sheets.filter((s) => s.classId === classId);
    const name = classes.find((c) => c.id === classId)?.label ?? own[0].class;
    const allLocked = own.length > 0 && own.every((s) => s.locked);
    return h('section', { class: 'panel', 'aria-label': name },
      h('h2', {}, name),
      table(`Subjects in ${name}`, ['Subject', 'Complete', 'State', ...(admin ? ['Actions'] : [])], own.map((s) => [
        h('a', { href: `#/results/${classId}/${s.subjectId}/${term}`, 'aria-label': `${s.subject}, ${name}` }, s.subject),
        `${s.complete} of ${s.students}`,
        s.locked ? tag('Locked', 'good') : tag('Open'),
        ...(admin ? [h('button', {
          type: 'button', 'aria-label': `${s.locked ? 'Unlock' : 'Lock'} ${s.subject}, ${name}`,
          onclick: setLock(!s.locked, { classId, subjectId: s.subjectId }, `${s.subject}, ${name}`, [s]),
        }, s.locked ? 'Unlock' : 'Lock')] : []),
      ]), admin
        ? h('span', {}, 'No subjects yet. ', h('a', { href: `#/classes/${classId}` }, `Choose subjects for ${name}`))
        : 'You do not teach a subject in this class.'),
      h('div', { class: 'actions' },
        classes.some((c) => c.id === classId) && h('a', { class: 'button', href: `#/reports/${classId}/${term}`, 'aria-label': `Report cards, ${name}` }, 'Report cards'),
        admin && own.length > 0 && h('button', {
          type: 'button', 'aria-label': `${allLocked ? 'Unlock' : 'Lock'} all subjects, ${name}`,
          onclick: setLock(!allLocked, { classId }, `All results for ${name}`, own),
        }, allLocked ? 'Unlock all' : 'Lock all')));
  });

  return [
    heading('Results'),
    h('p', {}, year),
    field('Term', 'term', { value: String(term), options: TERM_CHOICES, onchange: (e) => go(`#/results?term=${e.target.value}`) }),
    sections.length > 0 ? h('div', { class: 'grid' }, sections) : h('p', { class: 'empty' }, admin
      ? 'There are no classes yet.' : 'You do not teach any subject yet. Ask your school office to add you.'),
  ];
}

const showScore = (value) => (value === null ? '' : String(value));

export async function sheetView({ params: [classId, subjectId, term], go }) {
  const key = { classId, subjectId, term: Number(term) };
  const sheet = await call('GET', '/school/results/sheet', { query: key });
  const title = [heading(`${sheet.subject.name}, ${sheet.class.name}`), h('p', {}, `${termName(sheet.term)}, ${sheet.year}`)];
  if (sheet.students.length === 0) return [...title, h('p', { class: 'empty' }, 'There are no active students in this class.')];
  if (sheet.locked) {
    return [...title,
      h('p', { class: 'notice' }, 'These results are locked. A school admin can unlock them.'),
      table('Scores', ['Student', ...sheet.parts.map((p) => p.name), 'Total', 'Grade'], sheet.students.map((s) => [
        fullName(s), ...s.values.map(showScore), showScore(s.total), s.grade ?? '',
      ]))];
  }

  const rows = sheet.students.map((student) => {
    const total = h('output', {});
    const inputs = sheet.parts.map((part, i) => {
      const id = uniqueId('score');
      const input = h('input', {
        id, type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '5', value: showScore(student.values[i]),
        oninput: () => { setUnsaved(input, true); add(); },
      });
      return { part, input, element: h('div', {}, h('label', { for: id }, `${part.name} (${part.max})`), input) };
    });
    const read = () => inputs.map(({ part, input }) => {
      const text = input.value.trim().replace(',', '.');
      if (text === '') return null;
      const value = Number(text);
      return /^\d+(\.[05])?$/.test(text) && value <= part.max ? value : NaN;
    });
    function add() {
      const values = read();
      inputs.forEach(({ input }, i) => { input.setAttribute('aria-invalid', String(Number.isNaN(values[i]))); });
      const done = values.every((v) => v !== null && !Number.isNaN(v));
      total.textContent = done ? `Total ${values.reduce((sum, v) => sum + v, 0)}` : '';
    }
    add();
    return {
      student,
      read,
      inputs,
      element: h('fieldset', { class: 'student scores' },
        h('legend', {}, fullName(student), ' ', h('span', { class: 'hint' }, student.admissionNo)),
        h('div', { class: 'score-row' }, inputs.map((i) => i.element), total)),
    };
  });

  return [...title,
    h('p', { class: 'hint' }, 'Leave a score empty if it is not ready. Empty is not the same as 0. You can use half marks, such as 12.5.'),
    form({
      label: 'Save scores',
      cancel: '#/results',
      submit: async () => {
        for (const row of rows) {
          const wrong = row.read().findIndex(Number.isNaN);
          if (wrong !== -1) {
            throw new Error(`Check ${sheet.parts[wrong].name} for ${fullName(row.student)}. It must be a number from 0 to ${sheet.parts[wrong].max}.`);
          }
        }
        const page = window.location.hash;
        const scores = rows.map((r) => ({ studentId: r.student.id, values: r.read() }));
        const typed = rows.map((row) => row.inputs.map(({ input }) => input.value));
        const { revision } = await call('PUT', '/school/results/sheet', { body: { ...key, revision: sheet.revision, scores } });
        say('Scores saved.');
        if (window.location.hash !== page) return;
        sheet.revision = revision;
        // Anything typed while this was being sent still counts as not saved.
        rows.forEach((row, r) => row.inputs.forEach(({ input }, i) => {
          if (input.value === typed[r][i]) setUnsaved(input, false);
        }));
        go(`#/results?term=${term}`);
      },
    }, rows.map((r) => r.element)),
  ];
}

const attendanceLine = ({ present, days }) => (days > 0 ? `${present} of ${days} days` : 'No registers');

export function reportCard(report, card, remarks) {
  const { student } = card;
  const name = fullName(student);
  return h('article', { class: 'report', 'aria-label': `Report card for ${name}` },
    letterhead(report.school.name),
    h('p', {}, `${termName(report.term)}, ${report.year.name}`, ' ', !report.final && tag('Draft', 'warn')),
    h('dl', {},
      h('dt', {}, 'Name'), h('dd', {}, name),
      h('dt', {}, 'Admission number'), h('dd', {}, student.admissionNo),
      h('dt', {}, 'Class'), h('dd', {}, report.class.name),
      h('dt', {}, 'Attendance'), h('dd', {}, attendanceLine(card.attendance)),
      h('dt', {}, 'Average'), h('dd', {}, card.average === null ? 'Not ready' : `${card.average}%`),
      card.position && [h('dt', {}, 'Position'), h('dd', {}, `${card.position} of ${card.classSize}`)]),
    h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': `Results for ${name}` },
      h('table', { class: 'plain-table' },
        h('caption', { class: 'hidden-text' }, 'Results'),
        h('thead', {}, h('tr', {}, ['Subject', ...report.parts.map((p) => `${p.name} (${p.max})`), 'Total', 'Grade', 'Remark']
          .map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, card.results.map((r) => h('tr', {},
          h('th', { scope: 'row' }, r.subject),
          r.values.map((v) => h('td', {}, showScore(v))),
          h('td', {}, showScore(r.total)), h('td', {}, r.grade ?? ''), h('td', {}, r.remark ?? '')))))),
    card.results.length === 0 && h('p', { class: 'empty' }, 'No scores yet.'),
    h('p', {}, h('strong', {}, "Class teacher's remark: "), h('span', { class: 'remark-teacher' }, card.remarks.teacher)),
    h('p', {}, h('strong', {}, "Head's remark: "), h('span', { class: 'remark-head' }, card.remarks.head)),
    remarks);
}

export async function reportsView({ session, params: [classId, term], query, go, refresh }) {
  const admin = session.user.role === 'school_admin';
  const mine = admin ? 'head' : 'teacher';
  const yearId = query.get('year') ?? '';
  const [report, { years }] = await Promise.all([
    call('GET', '/school/reports', { query: { classId, term, yearId } }), call('GET', '/school/years'),
  ]);
  const link = (changes) => {
    const next = { term, year: report.year.id, ...changes };
    return `#/reports/${classId}/${next.term}?year=${next.year}`;
  };

  // The list shows the new choice only once the page has really changed.
  const choose = (list, before, address) => {
    const next = address(list.value);
    list.value = before;
    go(next);
  };

  const lockOld = async () => {
    if (!(await confirm({
      title: 'Lock these results?', text: `${report.year.name} is closed, so they can never be unlocked or changed again.`, yes: 'Lock for good',
    }))) return;
    try {
      await call('PUT', '/school/results/lock', { body: { classId, term: Number(term), yearId: report.year.id, locked: true } });
      say('Results locked.');
      await refresh();
    } catch (err) {
      say(err.message, 'bad');
    }
  };

  const remarkForm = (card) => {
    const id = uniqueId('remark');
    const input = h('textarea', { id, maxlength: '300', rows: '2', oninput: () => setUnsaved(input, true) });
    input.value = card.remarks[mine];
    const button = h('button', {
      type: 'button',
      'aria-label': `Save remark for ${fullName(card.student)}`,
      onclick: async () => {
        button.disabled = true;
        try {
          const remark = input.value.trim();
          await call('PUT', '/school/reports/remark', { body: { studentId: card.student.id, term: Number(term), remark } });
          input.closest('.report').querySelector(`.remark-${mine}`).textContent = remark;
          if (input.value.trim() === remark) setUnsaved(input, false);
          say('Remark saved.');
        } catch (err) {
          say(err.message, 'bad');
        } finally {
          button.disabled = false;
        }
      },
    }, 'Save remark');
    return h('div', { class: 'no-print field' }, h('label', { for: id }, `Your remark for ${fullName(card.student)}`), input, button);
  };

  const canRemark = report.year.current && !report.final;
  return [
    h('div', { class: 'no-print' },
      heading(`Report cards, ${report.class.name}`, h('button', { type: 'button', onclick: () => window.print() }, 'Print or save as PDF')),
      h('div', { class: 'filters' },
        admin && field('School year', 'year', {
          value: report.year.id, options: years.filter((y) => y.status !== 'planned').map((y) => [y.id, y.name]),
          onchange: (e) => choose(e.target, report.year.id, (year) => link({ year })),
        }),
        field('Term', 'term', { value: term, options: TERM_CHOICES, onchange: (e) => choose(e.target, term, (next) => link({ term: next })) })),
      !report.final && report.year.current && h('p', { class: 'notice' }, 'These are drafts until a school admin locks every subject.'),
      !report.final && !report.year.current && h('div', { class: 'notice' },
        h('p', {}, 'These results were never locked, so they still say Draft.'),
        report.cards.length > 0 && h('button', { type: 'button', onclick: lockOld }, 'Lock these results')),
      report.leftOut.length > 0 && h('p', { class: 'notice' },
        `Not on these cards: ${report.leftOut.map(fullName).join('; ')}. ${admin
          ? 'Unlock these results and lock them again to include them.' : 'Ask a school admin to unlock and lock these results again.'}`),
      report.cards.length === 0 && h('p', { class: 'empty' }, 'There are no students to show.')),
    report.cards.map((card) => reportCard(report, card, canRemark && remarkForm(card))),
  ];
}
