import { randomUUID } from 'node:crypto';
import { AuditEntry, Invoice, Payment } from '../../src/models/index.js';
import { schoolToday } from '../../src/utils/dates.js';
import { startTestApp } from '../helpers/testApp.js';

let t, lafia, jos, p4, p5, ada, bola, mum;
const TODAY = schoolToday();
const Y = Number(TODAY.slice(0, 4));
const terms = [[`${Y - 1}-09-10`, `${Y - 1}-12-15`], [`${Y}-01-01`, `${Y}-12-30`], [`${Y}-12-31`, `${Y}-12-31`]]
  .map(([startsOn, endsOn]) => ({ startsOn, endsOn }));
const N = 100; // one naira in kobo
const FEES = [{ name: 'Tuition', amount: 50_000 * N }, { name: 'Books', amount: 7_500 * N }];

const get = (as, path, query) => t.call('GET', path, { ...as, query });
const post = (as, path, body) => t.call('POST', path, { ...as, body });
const put = (as, path, body) => t.call('PUT', path, { ...as, body });
const setFees = (as, body) => put(as, '/school/fees', { classId: p4.id, term: 2, items: FEES, ...body });
const make = (as, body) => post(as, '/school/invoices', { classId: p4.id, term: 2, ...body });
const pay = (as, invoice, body) => post(as, `/school/invoices/${invoice.id}/payments`, {
  amount: 10_000 * N, method: 'cash', paidOn: TODAY, key: randomUUID(), ...body,
});
const open = async (as, invoice) => (await get(as, `/school/invoices/${invoice.id}`)).body.invoice;
const invoiceOf = async (student, term = 2) => (
  (await get(lafia.as, `/school/students/${student.id}/invoices`)).body.invoices.find((i) => i.term === term)
);

beforeAll(async () => {
  t = await startTestApp();
  const platform = await t.createPlatformAdmin();
  lafia = await t.createSchool(platform, 'Lafia Academy', 'lafia');
  jos = await t.createSchool(platform, 'Jos International', 'jos');
  p4 = await t.createClass(lafia.as, 'Primary 4');
  p5 = await t.createClass(lafia.as, 'Primary 5');
  ada = await t.createStudent(lafia.as, { admissionNo: '1', firstName: 'Ada', lastName: 'A', classId: p4.id });
  bola = await t.createStudent(lafia.as, { admissionNo: '2', firstName: 'Bola', lastName: 'B', classId: p4.id });
  mum = await t.createParent(lafia.as, 1, ada);
  for (const { as } of [lafia, jos]) {
    const { year } = (await post(as, '/school/years', { name: `${Y - 1}/${Y}`, terms })).body;
    await post(as, `/school/years/${year.id}/start`, {});
  }
});
afterAll(() => t?.stop());

describe('Fees and invoices', () => {
  test('need fees first, and refuse part kobo or silly amounts', async () => {
    expect((await make(lafia.as)).status).toBe(400);
    for (const amount of [0, -5, 10.5, '500', 1e12]) {
      expect((await setFees(lafia.as, { items: [{ name: 'X', amount }] })).status).toBe(400);
    }
    expect((await setFees(jos.as)).status).toBe(404);
    expect((await make(jos.as)).status).toBe(404);
    expect((await setFees(lafia.as)).status).toBe(204);
  });

  test('each student gets one, even when asked twice at once', async () => {
    const answers = await Promise.all([make(lafia.as), make(lafia.as)]);
    expect(answers.map((r) => r.body.created).sort()).toEqual([0, 2]);
    const { invoices } = (await get(lafia.as, '/school/invoices', { classId: p4.id })).body;
    expect(invoices.map((i) => [i.number, i.student.firstName, i.total, i.paid])).toEqual([
      [1, 'Ada', 57_500 * N, 0], [2, 'Bola', 57_500 * N, 0],
    ]);
  });

  test('new fees change only new invoices, and a mover is not billed twice', async () => {
    await setFees(lafia.as, { items: [{ name: 'Tuition', amount: 60_000 * N }] });
    const { classes } = (await get(lafia.as, '/school/fees', { term: 2 })).body;
    expect(classes.find((c) => c.id === p4.id).changes).toMatchObject([{ items: FEES }]);
    const chidi = await t.createStudent(lafia.as, { admissionNo: '3', firstName: 'Chidi', lastName: 'C', classId: p4.id });
    expect((await make(lafia.as)).body.created).toBe(1);
    expect((await invoiceOf(chidi)).total).toBe(60_000 * N);
    expect((await invoiceOf(ada)).total).toBe(57_500 * N);

    await t.call('PATCH', `/school/students/${chidi.id}`, { ...lafia.as, body: { classId: p5.id } });
    await setFees(lafia.as, { classId: p5.id });
    expect((await make(lafia.as, { classId: p5.id })).body.created).toBe(0);
  });

  test('a discount or an extra changes one invoice, and the old total is kept', async () => {
    const { id, revision } = await open(lafia.as, await invoiceOf(bola));
    const change = (lines, rev = revision) => put(lafia.as, `/school/invoices/${id}/lines`, { lines, revision: rev });
    expect((await change([...FEES, { name: 'Discount', amount: -60_000 * N }])).status).toBe(400);
    expect((await change([...FEES, { name: 'Staff discount', amount: -7_500 * N }])).status).toBe(204);
    expect((await change(FEES)).body.errorCode).toBe('INVOICE_CHANGED');
    const now = await open(lafia.as, { id });
    expect(now).toMatchObject({ total: 50_000 * N, changes: [{ total: 57_500 * N, lines: FEES, by: null }] });
  });
});

describe('Payments', () => {
  test('add up, give receipts in order, and never go over the total', async () => {
    const invoice = await invoiceOf(ada);
    const first = await pay(lafia.as, invoice);
    expect([first.status, first.body.payment.receiptNo]).toEqual([201, 1]);
    expect((await pay(lafia.as, invoice, { amount: 47_501 * N })).body.errorCode).toBe('TOO_MUCH');
    const both = await Promise.all([pay(lafia.as, invoice, { amount: 30_000 * N }), pay(lafia.as, invoice, { amount: 30_000 * N })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await open(lafia.as, invoice)).paid).toBe(40_000 * N);
    const listed = async (state) => (await get(lafia.as, '/school/invoices', { state })).body.invoices.map((i) => i.student.firstName);
    expect(await listed('owing')).toEqual(['Ada', 'Bola', 'Chidi']);
    await pay(lafia.as, invoice, { amount: 17_500 * N });
    expect(await listed('paid')).toEqual(['Ada']);
    const { classes, paid } = (await get(lafia.as, '/school/fees', { term: 2 })).body;
    expect(paid).toBe(57_500 * N);
    expect(classes.find((c) => c.id === p4.id)).toMatchObject({ paid: 57_500 * N, withoutInvoice: 0 });
  });

  test('the same payment sent twice is recorded once', async () => {
    const invoice = await invoiceOf(bola);
    const key = randomUUID();
    const answers = await Promise.all([pay(lafia.as, invoice, { key }), pay(lafia.as, invoice, { key })]);
    const again = await pay(lafia.as, invoice, { key });
    expect(again.status).toBe(201);
    for (const { status, body } of answers) {
      expect([201, 409]).toContain(status);
      if (status === 201) expect(body).toEqual(again.body);
    }
    expect((await open(lafia.as, invoice)).paid).toBe(10_000 * N);
    expect((await pay(lafia.as, invoice, { key, amount: 5 })).status).toBe(409);
    expect((await pay(lafia.as, invoice, { key, method: 'transfer' })).body.errorCode).toBe('PAYMENT_EXISTS');
    expect((await pay(lafia.as, await invoiceOf(ada), { key })).status).toBe(409);
  });

  test('a mistake is cancelled once, stays on record, and frees the balance', async () => {
    const invoice = await invoiceOf(bola);
    const { payments: [payment] } = await open(lafia.as, invoice);
    const cancel = (as, body = { reason: 'wrong_amount' }) => post(as, `/school/payments/${payment.id}/cancel`, body);
    expect((await cancel(jos.as)).status).toBe(404);
    expect((await cancel(lafia.as, { reason: 'because' })).status).toBe(400);
    const stop = await post(lafia.as, `/school/invoices/${invoice.id}/cancel`, { reason: 'mistake' });
    expect(stop.body.message).toMatch(/Money has been paid/);
    const answers = await Promise.all([cancel(lafia.as), cancel(lafia.as)]);
    expect(answers.map((r) => r.status).sort()).toEqual([204, 400]);
    const now = await open(lafia.as, invoice);
    expect(now.paid).toBe(0);
    expect(now.payments).toMatchObject([{ id: payment.id, cancelled: { reason: 'wrong_amount' } }]);
  });

  test('an invoice with nothing paid can be cancelled and made again', async () => {
    const invoice = await invoiceOf(bola);
    const stop = (as) => post(as, `/school/invoices/${invoice.id}/cancel`, { reason: 'mistake' });
    expect((await stop(jos.as)).status).toBe(404);
    expect((await stop(lafia.as)).status).toBe(204);
    expect((await open(lafia.as, invoice)).cancellation).toMatchObject({ reason: 'mistake' });
    expect((await pay(lafia.as, invoice)).body.errorCode).toBe('INVOICE_CANCELLED');
    expect((await make(lafia.as)).body.created).toBe(1);
    expect((await invoiceOf(bola)).number).toBeGreaterThan(invoice.number);
  });

  test('refuses a future date, an unknown way to pay, and details we never keep', async () => {
    const invoice = await invoiceOf(bola);
    expect((await pay(lafia.as, invoice, { paidOn: `${Y + 1}-12-31` })).status).toBe(400);
    expect((await pay(lafia.as, invoice, { paidOn: '1990-01-01' })).status).toBe(400);
    expect((await pay(lafia.as, invoice, { method: 'card_online' })).status).toBe(400);
    expect((await pay(lafia.as, invoice, { cardNumber: '5061000000000000' })).status).toBe(400);
  });

  test('what each invoice says is paid equals its payments', async () => {
    for (const invoice of await Invoice.find().lean()) {
      const payments = await Payment.find({ invoiceId: invoice._id, cancelled: null }).lean();
      expect(payments.reduce((sum, p) => sum + p.amount, 0)).toBe(invoice.paid);
      expect(invoice.lines.reduce((sum, l) => sum + l.amount, 0)).toBe(invoice.total);
    }
  });
});

describe('Who may look', () => {
  test("a parent sees their own child's invoices, without staff names", async () => {
    const { invoices } = (await get(mum.as, `/school/students/${ada.id}/invoices`)).body;
    expect(invoices).toMatchObject([{ total: 57_500 * N, paid: 57_500 * N }]);
    const invoice = await open(mum.as, invoices[0]);
    expect(invoice.payments).toHaveLength(3);
    expect(invoice.payments[0].recordedAt).toBeTruthy();
    expect(JSON.stringify(invoice)).not.toMatch(/"by"/);
  });

  test('a parent still sees an invoice that was cancelled', async () => {
    const child = await t.createStudent(lafia.as, { admissionNo: '9', firstName: 'Zed', classId: p5.id });
    await post(lafia.as, `/school/students/${child.id}/parents`, { parentId: mum.id });
    await make(lafia.as, { classId: p5.id });
    const invoice = await invoiceOf(child);
    await post(lafia.as, `/school/invoices/${invoice.id}/cancel`, { reason: 'free_place' });
    expect(await open(mum.as, invoice)).toMatchObject({ cancelled: true, cancellation: { reason: 'free_place' } });
  });

  test("another child's and another school's look like none", async () => {
    const nothing = (await get(mum.as, `/school/invoices/${'a'.repeat(24)}`)).body;
    const { id } = await invoiceOf(bola);
    const res = await get(mum.as, `/school/invoices/${id}`);
    expect([res.status, res.body]).toEqual([404, nothing]);
    expect((await get(mum.as, `/school/students/${bola.id}/invoices`)).status).toBe(404);
    expect((await get(jos.as, `/school/invoices/${id}`)).status).toBe(404);
    expect((await get(jos.as, `/school/students/${ada.id}/invoices`)).status).toBe(404);
    expect((await get(jos.as, '/school/invoices')).body.total).toBe(0);
    expect((await get(jos.as, '/school/fees', { term: 2 })).body.total).toBe(0);
  });
});

test('every change is in the audit trail, without names or amounts', async () => {
  const entries = await AuditEntry.find({ action: /^(fees|invoice|invoices|payment)\./ }).lean();
  expect(new Set(entries.map((e) => e.action))).toEqual(new Set([
    'fees.updated', 'invoices.created', 'invoice.updated', 'invoice.cancelled', 'payment.recorded', 'payment.cancelled',
  ]));
  expect(JSON.stringify(entries)).not.toMatch(/Tuition|Ada|5750000/);
});
