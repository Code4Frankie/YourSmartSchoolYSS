import { call } from '../api.js';
import { letterhead } from '../letterhead.js';
import { readMoney, showMoney, typedMoney } from '../money.js';
import {
  confirm, field, form, fullName, h, heading, pager, say, setUnsaved, showDate, showTime, table, tag, today, uniqueId,
} from '../ui.js';
import { chooseTerm, TERM_CHOICES } from './results.js';
import { termName } from './years.js';

const METHODS = { cash: 'Cash', transfer: 'Bank transfer', pos: 'POS machine', cheque: 'Cheque' };
const REASONS = {
  wrong_amount: 'Wrong amount', wrong_student: 'Wrong student', twice: 'Recorded twice', not_received: 'Money did not arrive', refunded: 'Money was given back',
};
const INVOICE_REASONS = { mistake: 'Made by mistake', left_school: 'Left the school', free_place: 'Does not have to pay' };
const STATES = { all: 'All not cancelled', owing: 'Still owing', paid: 'Paid in full', cancelled: 'Cancelled' };
const number = (kind, value) => `${kind}-${String(value).padStart(5, '0')}`;

function stateTag({ total, paid, cancelled }) {
  if (cancelled) return tag('Cancelled');
  return paid >= total ? tag('Paid in full', 'good') : tag(`${showMoney(total - paid)} left`, 'warn');
}

const act = (work) => async () => {
  try {
    await work();
  } catch (err) {
    say(err.message, 'bad');
  }
};

export async function feesView({ query, go, refresh }) {
  const { years } = await call('GET', '/school/years');
  if (!years.some((y) => y.status === 'current')) {
    return [heading('Fees'), h('p', {}, 'Fees belong to a term. ', h('a', { href: '#/years' }, 'Set up and start your school year'), ' first.')];
  }
  const term = chooseTerm(years, query.get('term'));
  const { year, total, paid, classes } = await call('GET', '/school/fees', { query: { term } });
  const make = (cls) => act(async () => {
    if (!(await confirm({
      title: 'Make invoices?',
      text: `${cls.withoutInvoice === 1 ? '1 student' : `${cls.withoutInvoice} students`} in ${cls.name} will get an invoice for ${showMoney(cls.items.reduce((sum, i) => sum + i.amount, 0))}. Their parents can see it straight away.`,
      yes: 'Make invoices',
    }))) return;
    const { created } = await call('POST', '/school/invoices', { body: { classId: cls.id, term } });
    say(created === 1 ? '1 invoice made.' : `${created} invoices made.`);
    await refresh();
  });
  const box = (value, label) => h('li', {}, h('div', {}, h('strong', {}, showMoney(value)), h('span', {}, label)));
  return [
    heading('Fees', h('a', { class: 'button', href: `#/invoices?term=${term}&state=owing` }, 'Who still owes')),
    h('p', {}, year),
    field('Term', 'term', { value: String(term), options: TERM_CHOICES, onchange: (e) => go(`#/fees?term=${e.target.value}`) }),
    h('ul', { class: 'cards money' }, box(total, 'billed'), box(paid, 'received'), box(total - paid, 'still owed')),
    classes.length === 0 && h('p', { class: 'empty' }, 'There are no classes yet.'),
    h('div', { class: 'grid small' }, classes.map((cls) => h('section', { class: 'panel', 'aria-label': cls.name },
      h('h2', {}, cls.name),
      h('p', {}, cls.items.length === 0 ? 'No fees set for this term.'
        : `${showMoney(cls.items.reduce((sum, i) => sum + i.amount, 0))} each: ${cls.items.map((i) => i.name).join(', ')}.`),
      cls.invoices > 0 && h('p', {}, `${cls.invoices === 1 ? '1 invoice' : `${cls.invoices} invoices`}. ${showMoney(cls.paid)} received of ${showMoney(cls.total)}.`),
      h('div', { class: 'actions' },
        h('a', { class: 'button', href: `#/fees/${cls.id}/${term}`, 'aria-label': `${cls.items.length > 0 ? 'Change' : 'Set'} fees, ${cls.name}` }, cls.items.length > 0 ? 'Change fees' : 'Set fees'),
        cls.items.length > 0 && cls.withoutInvoice > 0 && h('button', {
          type: 'button', class: 'primary', 'aria-label': `Make invoices, ${cls.name}`, onclick: make(cls),
        }, cls.invoices > 0 ? `Make ${cls.withoutInvoice} more` : 'Make invoices'),
        cls.invoices > 0 && h('a', { class: 'button', href: `#/invoices?term=${term}&classId=${cls.id}`, 'aria-label': `Invoices, ${cls.name}` }, 'Invoices'))))),
  ];
}

/** Rows of a name and an amount, with a button for one more. */
function lineRows(lines, { discounts = false } = {}) {
  const total = h('output', {});
  const rows = [];
  const list = h('div', {});
  const read = () => rows.map((r) => ({ name: r.name.value.trim(), text: r.amount.value.trim() })).filter((r) => r.name || r.text)
    .map(({ name, text }) => ({ name, amount: readMoney(text) }));
  const add = () => {
    const sum = read().reduce((all, l) => all + l.amount, 0);
    total.textContent = Number.isNaN(sum) ? '' : `Total ${showMoney(sum)}`;
  };
  const addRow = (line, focus) => {
    const [nameId, amountId] = [uniqueId('name'), uniqueId('amount')];
    const oninput = (e) => { setUnsaved(e.target, true); add(); };
    const row = {
      name: h('input', { id: nameId, type: 'text', autocomplete: 'off', maxlength: '60', value: line?.name ?? '', oninput }),
      amount: h('input', { id: amountId, type: 'text', autocomplete: 'off', maxlength: '16', value: typedMoney(line?.amount), oninput }),
    };
    rows.push(row);
    const n = rows.length;
    list.append(h('div', { class: 'fee-row' },
      h('div', {}, h('label', { for: nameId }, `Fee ${n}`), row.name),
      h('div', {}, h('label', { for: amountId }, `Amount ${n} (₦)`), row.amount)));
    if (focus) row.name.focus();
  };
  lines.forEach((line) => addRow(line));
  if (lines.length === 0) addRow();
  add();
  return {
    element: h('div', {}, list, h('div', { class: 'actions' },
      h('button', { type: 'button', onclick: () => (rows.length < 20 ? addRow(undefined, true) : say('20 lines is the most.', 'bad')) }, 'Add a line'), total)),
    /** The lines as typed, or an error that says which one is wrong. */
    check() {
      const typed = read();
      for (const { name, amount } of typed) {
        if (!name) throw new Error('Each amount needs a name, such as Tuition.');
        if (Number.isNaN(amount) || amount === 0 || (amount < 0 && !discounts)) {
          throw new Error(`Check the amount for ${name}. Write it like 25,000 or 25000.50.`);
        }
      }
      return typed;
    },
  };
}

export async function classFeesView({ params: [classId, termText], go }) {
  const term = Number(termText);
  const { classes, year } = await call('GET', '/school/fees', { query: { term } });
  const cls = classes.find((c) => c.id === classId);
  if (!cls) return [heading('Fees'), h('p', {}, 'We could not find that class.')];
  const rows = lineRows(cls.items);
  return [
    heading(`Fees, ${cls.name}`),
    h('p', {}, `${termName(term)}, ${year}`),
    cls.invoices > 0 && h('p', { class: 'notice' }, 'Invoices already made will not change. Open an invoice to change it.'),
    form({
      label: 'Save fees',
      cancel: `#/fees?term=${term}`,
      submit: async () => {
        await call('PUT', '/school/fees', { body: { classId, term, items: rows.check() } });
        say(`Fees for ${cls.name} saved.`);
        setUnsavedOff(rows.element);
        go(`#/fees?term=${term}`);
      },
    }, h('p', { class: 'hint' }, 'What every student in this class pays. Empty lines are left out.'), rows.element),
    cls.changes.length > 0 && h('section', {},
      h('h2', {}, 'Earlier fees'),
      h('ul', {}, cls.changes.map((c) => h('li', {}, `${listLines(c.items)}. Until ${showTime(c.at)}, changed by ${c.by ?? 'a school admin'}`)))),
  ];
}
const setUnsavedOff = (part) => part.querySelectorAll('input').forEach((input) => setUnsaved(input, false));

// Kept out of the address, because it is usually a child's name.
let lastSearch = { userId: null, text: '' };

export async function invoicesView({ session, query, go }) {
  const userId = session.user.id;
  const search = lastSearch.userId === userId ? lastSearch.text : '';
  const filters = { yearId: query.get('yearId') ?? '', term: query.get('term') ?? '', classId: query.get('classId') ?? '', state: query.get('state') ?? 'all' };
  const [{ classes }, { years }, result] = await Promise.all([
    call('GET', '/school/classes'), call('GET', '/school/years'),
    call('GET', '/school/invoices', { query: { ...filters, search, page: Number(query.get('page')) || 1, limit: 25 } }),
  ]);
  const link = (changes) => `#/invoices?${new URLSearchParams({ ...filters, ...changes })}`;
  return [
    heading('Invoices', h('a', { class: 'button', href: '#/fees' }, 'Fees')),
    form({
      label: 'Show',
      busy: 'Loading…',
      submit: ({ search: text, ...values }) => {
        lastSearch = { userId, text: text.trim() };
        return go(link({ ...values, page: 1 }));
      },
    }, h('div', { class: 'filters' },
      field('Student', 'search', { type: 'search', value: search, maxlength: '80' }),
      field('Class', 'classId', { value: filters.classId, options: [['', 'All classes'], ...classes.map((c) => [c.id, c.label])] }),
      field('State', 'state', { value: filters.state, options: Object.entries(STATES) }),
      field('Term', 'term', { value: filters.term, options: [['', 'All terms'], ...TERM_CHOICES] }),
      field('School year', 'yearId', { value: filters.yearId, options: [['', 'All years'], ...years.filter((y) => y.status !== 'planned').map((y) => [y.id, y.name])] }))),
    table('Invoices', ['Student', 'Invoice', 'Class', 'Term', 'Total', 'State'], result.invoices.map((i) => [
      h('a', { href: `#/invoices/${i.id}`, 'aria-label': `${fullName(i.student)}, invoice ${number('INV', i.number)}` }, fullName(i.student)),
      number('INV', i.number), i.class, `${termName(i.term)}, ${i.year}`, showMoney(i.total), stateTag(i),
    ]), 'No invoices match.'),
    pager(result, (page) => link({ page })),
  ];
}

const listLines = (lines) => lines.map((l) => `${l.name} ${showMoney(l.amount)}`).join(', ');

const facts = (pairs) => h('dl', {}, pairs.map(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]));

const linesTable = (invoice) => h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Fees on this invoice' },
  h('table', { class: 'plain-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Fee'), h('th', { scope: 'col' }, 'Amount'))),
    h('tbody', {},
      invoice.lines.map((l) => h('tr', {}, h('th', { scope: 'row' }, l.name), h('td', {}, showMoney(l.amount)))),
      h('tr', {}, h('th', { scope: 'row' }, 'Total'), h('td', {}, h('strong', {}, showMoney(invoice.total)))),
      h('tr', {}, h('th', { scope: 'row' }, 'Paid'), h('td', {}, showMoney(invoice.paid))),
      h('tr', {}, h('th', { scope: 'row' }, 'Left to pay'), h('td', {}, h('strong', {}, invoice.cancelled ? 'Nothing, cancelled' : showMoney(invoice.total - invoice.paid)))))));

const load = async (id) => (await call('GET', `/school/invoices/${id}`)).invoice;

/** One invoice, for the school and for the student's parents. */
export async function invoiceView({ session, params: [id] }) {
  const admin = session.user.role === 'school_admin';
  const [top, change, bottom] = [h('div', {}), h('div', {}), h('div', {})];
  let current;
  // The form for changing fees is kept while its fees are still the same, so
  // recording a payment does not wipe what is typed there.
  const draw = async () => {
    const before = JSON.stringify(current?.lines);
    const next = await load(id);
    current = Object.assign(current ?? {}, next);
    top.replaceChildren(...topParts(current, admin, refresh));
    if (!admin || current.cancelled) change.replaceChildren();
    else if (JSON.stringify(current.lines) !== before) change.replaceChildren(changeForm(current, refresh));
    bottom.replaceChildren(...bottomParts(current, admin, refresh));
  };
  const refresh = async () => {
    await draw();
    top.querySelector('.payments')?.focus();
  };
  await draw();
  return [top, change, bottom];
}

function topParts(invoice, admin, refresh) {
  const { id } = invoice;
  const name = fullName(invoice.student);
  const back = admin ? [`#/students/${invoice.student.id}`, 'Open student'] : [`#/child/${invoice.student.id}`, `Back to ${invoice.student.firstName}`];
  const by = (person) => (person ? `, by ${person}` : '');
  return [
    h('div', { class: 'no-print' },
      heading(`Invoice ${number('INV', invoice.number)}`, h('button', { type: 'button', onclick: () => window.print() }, 'Print or save as PDF')),
      h('p', {}, h('a', { href: back[0] }, back[1]))),
    invoice.cancelled && h('p', { class: 'notice' },
      `Cancelled ${showTime(invoice.cancellation.at)}${by(invoice.cancellation.by)}: ${INVOICE_REASONS[invoice.cancellation.reason]}.`),
    h('article', { class: 'report', 'aria-label': `Invoice for ${name}` },
      letterhead(invoice.school.name),
      h('p', {}, `Invoice ${number('INV', invoice.number)}`, ' ', stateTag(invoice)),
      facts([['Name', name], ['Admission number', invoice.student.admissionNo], ['Class', invoice.class],
        ['For', `${termName(invoice.term)}, ${invoice.year}`], ['Made', showTime(invoice.at)]]),
      linesTable(invoice)),
    h('section', { class: 'no-print payments', tabindex: '-1', 'aria-label': 'Payments' },
      h('h2', {}, 'Payments'),
      table('Payments', ['Receipt', 'Day paid', 'Recorded', 'Amount', 'How', ...(admin ? ['Actions'] : [])], invoice.payments.map((p) => [
        p.cancelled
          ? h('span', {}, number('RCT', p.receiptNo), ' ', tag(`Cancelled: ${REASONS[p.cancelled.reason]}`, 'bad'), ` ${showTime(p.cancelled.at)}${by(p.cancelled.by)}`)
          : h('a', { href: `#/invoices/${id}/receipts/${p.id}` }, number('RCT', p.receiptNo)),
        showDate(p.paidOn), `${showTime(p.recordedAt)}${by(p.by)}`, showMoney(p.amount), METHODS[p.method],
        ...(admin ? [p.cancelled ? '' : h('button', {
          type: 'button', 'aria-label': `Cancel ${number('RCT', p.receiptNo)}`, onclick: act(() => cancelPayment(p, refresh)),
        }, 'Cancel')] : []),
      ]), 'Nothing has been paid yet.')),
    admin && !invoice.cancelled && invoice.total > invoice.paid && paymentForm(invoice, refresh),
  ].filter(Boolean);
}

function bottomParts(invoice, admin, refresh) {
  const cancelInvoice = act(async () => {
    const reason = await askReason({
      title: 'Cancel this invoice?', text: `${fullName(invoice.student)} will not owe it any more. It stays on record, marked cancelled.`, reasons: INVOICE_REASONS, yes: 'Cancel invoice',
    });
    if (!reason) return;
    await call('POST', `/school/invoices/${invoice.id}/cancel`, { body: { reason } });
    say('Invoice cancelled.');
    await refresh();
  });
  return [
    admin && !invoice.cancelled && invoice.paid === 0 && h('p', { class: 'no-print' },
      h('button', { type: 'button', onclick: cancelInvoice }, 'Cancel this invoice')),
    invoice.changes.length > 0 && h('section', { class: 'no-print' },
      h('h2', {}, 'What this invoice said before'),
      h('ul', {}, invoice.changes.map((c) => h('li', {}, `${showMoney(c.total)} until ${showTime(c.at)}: ${listLines(c.lines)}${c.by ? `. Changed by ${c.by}` : ''}`)))),
  ].filter(Boolean);
}

function paymentForm(invoice, refresh) {
  // Stays the same if this form is sent again after a lost answer.
  const key = crypto.randomUUID();
  const left = invoice.total - invoice.paid;
  return h('section', { class: 'panel no-print' },
    h('h2', {}, 'Record a payment'),
    form({
      label: 'Record payment',
      submit: async ({ amount: text, method, paidOn }) => {
        const amount = readMoney(text);
        if (!(amount > 0)) throw new Error('Check the amount. Write it like 25,000 or 25000.50.');
        if (amount > left) throw new Error(`Only ${showMoney(left)} is left to pay.`);
        if (!paidOn) throw new Error('Please choose the day the money came in.');
        try {
          const { payment } = await call('POST', `/school/invoices/${invoice.id}/payments`, { body: { amount, method, paidOn, key } });
          say(`Payment recorded. Receipt ${number('RCT', payment.receiptNo)}.`);
        } catch (err) {
          if (err.errorCode !== 'PAYMENT_EXISTS') throw err;
          say(err.message, 'warn', { keep: true });
        }
        await refresh();
      },
    },
    field('Amount received (₦)', 'amount', { maxlength: '16', oninput: (e) => setUnsaved(e.target, true), hint: `${showMoney(left)} is left to pay.` }),
    field('How it was paid', 'method', { options: Object.entries(METHODS), value: 'cash' }),
    field('Day it came in', 'paidOn', { type: 'date', value: today(), max: today() })));
}

function changeForm(invoice, refresh) {
  const rows = lineRows(invoice.lines, { discounts: true });
  return h('details', { class: 'panel no-print' },
    h('summary', {}, 'Change this invoice'),
    form({
      label: 'Save changes',
      submit: async () => {
        await call('PUT', `/school/invoices/${invoice.id}/lines`, { body: { lines: rows.check(), revision: invoice.revision } });
        say('Invoice changed.');
        setUnsavedOff(rows.element);
        await refresh();
      },
    }, h('p', { class: 'hint' }, 'For a discount, add a line with a minus, such as -5,000. To remove a line, empty both boxes.'), rows.element));
}

async function cancelPayment(payment, refresh) {
  const reason = await askReason({
    title: 'Cancel this payment?', text: `${showMoney(payment.amount)} will be owed again. The payment stays on record, marked cancelled.`, reasons: REASONS, yes: 'Cancel payment',
  });
  if (!reason) return;
  await call('POST', `/school/payments/${payment.id}/cancel`, { body: { reason } });
  say('Payment cancelled.');
  await refresh();
}

function askReason({ title, text, reasons, yes }) {
  return new Promise((done) => {
    const id = uniqueId('dialog');
    const list = field('Why?', 'reason', { options: Object.entries(reasons) });
    const close = (answer) => { dialog.close(); dialog.remove(); done(answer); };
    const dialog = h('dialog', { 'aria-labelledby': id, oncancel: (e) => { e.preventDefault(); close(null); } },
      h('h2', { id }, title),
      h('p', {}, text),
      list,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'danger', onclick: () => close(list.querySelector('select').value) }, yes),
        h('button', { type: 'button', onclick: () => close(null) }, 'Keep it')));
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function receiptView({ params: [id, paymentId] }) {
  const invoice = await load(id);
  const payment = invoice.payments.find((p) => p.id === paymentId && !p.cancelled);
  if (!payment) return [heading('Receipt'), h('p', {}, 'We could not find that receipt.')];
  const name = fullName(invoice.student);
  return [
    h('div', { class: 'no-print' },
      heading('Receipt', h('button', { type: 'button', onclick: () => window.print() }, 'Print or save as PDF')),
      h('p', {}, h('a', { href: `#/invoices/${id}` }, 'Back to the invoice'))),
    h('article', { class: 'report', 'aria-label': `Receipt for ${name}` },
      letterhead(invoice.school.name),
      h('p', {}, `Receipt ${number('RCT', payment.receiptNo)}`),
      facts([['Received for', name], ['Admission number', invoice.student.admissionNo], ['Class', invoice.class],
        ['Amount', h('strong', {}, showMoney(payment.amount))], ['How', METHODS[payment.method]], ['Day', showDate(payment.paidOn)], ['Recorded', showTime(payment.recordedAt)],
        ['Invoice', `${number('INV', invoice.number)}, ${termName(invoice.term)}, ${invoice.year}`],
        ['Left to pay now', showMoney(invoice.total - invoice.paid)]])),
  ];
}

/** A student's invoices, on the student's page and on the parents' page. */
export async function studentInvoices(studentId) {
  const { invoices } = await call('GET', `/school/students/${studentId}/invoices`);
  return h('section', {},
    h('h2', {}, 'Fees'),
    invoices.length === 0
      ? h('p', { class: 'empty' }, 'No invoices yet.')
      : h('ul', { class: 'cards wide' }, invoices.map((i) => h('li', {}, h('a', { href: `#/invoices/${i.id}` },
        h('strong', {}, `${termName(i.term)}, ${i.year}`), h('span', {}, `${showMoney(i.total)} `, stateTag(i)))))));
}
