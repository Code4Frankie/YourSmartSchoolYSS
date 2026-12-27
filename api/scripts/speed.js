/**
 * Measures how fast the API answers with a lot of invented data: `npm run speed`.
 * It uses a temporary database, so it never touches yours.
 *   SCHOOLS=5 STUDENTS=1000 DAYS=60 AT_ONCE=20 npm run speed
 */
import { randomBytes } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { connectDB, mongoose } from '../src/config/database.js';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { runMigrations } from '../src/migrations/index.js';
import {
  AcademicYear, Attendance, AuditEntry, Class, Enrolment, FeePlan, Invoice, ParentLink, Payment, School, ScoreSheet, Student, Subject, Teaching, User,
} from '../src/models/index.js';
import { hashPassword } from '../src/utils/passwords.js';
import { schoolToday } from '../src/utils/dates.js';

const setting = (name, fallback) => Number(process.env[name] || fallback);
const [SCHOOLS, STUDENTS, DAYS, AT_ONCE] = [setting('SCHOOLS', 5), setting('STUDENTS', 1000), setting('DAYS', 60), setting('AT_ONCE', 20)];
const IN_A_CLASS = 40;
const SUBJECTS = 12;
const isTest = true;
const password = randomBytes(16).toString('hex');
const today = schoolToday();
const day = (move) => new Date(Date.parse(`${today}T12:00:00Z`) + move * 86_400_000).toISOString().slice(0, 10);
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const chunked = async (model, list) => {
  const now = { createdAt: new Date(), updatedAt: new Date() }; // a quick insert does not add these
  for (let i = 0; i < list.length; i += 10_000) await model.insertMany(list.slice(i, i + 10_000).map((r) => ({ ...now, ...r })), { lean: true });
};

async function fill(n, passwordHash) {
  const school = await School.create({ name: `Speed School ${n}`, slug: `speed-${n}`, status: 'active', isTest, counters: { invoice: STUDENTS, receipt: STUDENTS } });
  const schoolId = school._id;
  const from = Number(day(-DAYS - 100).slice(0, 4));
  const terms = [[-DAYS - 100, -DAYS - 10], [-DAYS, 20], [30, 90]].map(([a, b]) => ({ startsOn: day(a), endsOn: day(b) }));
  const year = await AcademicYear.create({ schoolId, name: `${from}/${from + 1}`, terms, status: 'current', isTest });
  const classCount = Math.ceil(STUDENTS / IN_A_CLASS);
  await User.create({ schoolId, email: 'admin@speed.test', name: 'Admin', role: 'school_admin', passwordHash, isTest });
  const teachers = await User.insertMany(times(classCount, (i) => ({ schoolId, email: `t${i}@speed.test`, name: `Teacher ${i}`, role: 'teacher', passwordHash, isTest })));
  const classes = await Class.insertMany(teachers.map((t, i) => ({ schoolId, name: `Primary ${1 + (i % 6)}`, section: `S${i}`, level: 'primary', classTeacherId: t._id, isTest })));
  const students = await Student.insertMany(times(STUDENTS, (i) => ({
    schoolId, classId: classes[i % classCount]._id, admissionNo: `S-${i}`, firstName: `First${i % 97}`, lastName: `Last${i % 89}`, isTest,
  })));
  const parents = await User.insertMany(times(STUDENTS, (i) => ({ schoolId, email: `p${i}@speed.test`, name: `Parent ${i}`, role: 'parent', passwordHash, isTest })));
  await chunked(ParentLink, students.map((s, i) => ({ schoolId, parentId: parents[i]._id, studentId: s._id, isTest })));
  const at = { schoolId, yearId: year._id };
  await chunked(Enrolment, students.map((s) => ({ ...at, studentId: s._id, classId: s.classId, isTest })));
  await chunked(Attendance, students.flatMap((s, i) => times(DAYS, (d) => ({
    schoolId, studentId: s._id, classId: s.classId, date: day(-d), status: (i + d) % 13 ? 'present' : 'absent', recordedBy: teachers[i % classCount]._id, isTest,
  }))));
  const subjects = await Subject.insertMany(times(SUBJECTS, (i) => ({ schoolId, name: `Subject ${i}`, isTest })));
  await chunked(Teaching, classes.flatMap((c, i) => subjects.map((s) => ({ schoolId, classId: c._id, subjectId: s._id, teacherId: teachers[i]._id, isTest }))));
  const { parts, grades } = (await import('../src/services/gradingService.js')).DEFAULT_GRADING;
  await chunked(ScoreSheet, classes.flatMap((c, k) => subjects.map((s, j) => ({
    ...at, term: 2, classId: c._id, subjectId: s._id, parts, grades, revision: 1, isTest,
    scores: students.filter((_, i) => i % classCount === k).map((x, i) => ({ studentId: x._id, values: [10 + (i % 10), 12 + (j % 8), 30 + ((i * j) % 30)] })),
  }))));
  const lines = [{ name: 'Tuition', amount: 5_000_000 }];
  await FeePlan.insertMany(classes.map((c) => ({ ...at, term: 2, classId: c._id, items: lines, isTest })));
  const invoices = await Invoice.insertMany(students.map((s, i) => ({
    ...at, term: 2, classId: s.classId, studentId: s._id, number: i + 1, lines, total: 5_000_000, paid: i % 2 ? 5_000_000 : 0, isTest,
  })));
  await chunked(Payment, invoices.filter((_, i) => i % 2).map((inv, i) => ({
    schoolId, invoiceId: inv._id, receiptNo: i + 1, amount: 5_000_000, method: 'cash', paidOn: today, key: `speed-${i}`, recordedBy: teachers[0]._id, isTest,
  })));
  await chunked(AuditEntry, times(STUDENTS * 10, (i) => ({ schoolId, action: 'attendance.recorded', entity: 'Class', entityId: classes[i % classCount]._id, count: 40, at: new Date(Date.now() - i * 60_000), isTest })));
  return { classId: classes[0].id, subjectId: subjects[0].id, studentId: students[0].id, pupils: students.filter((_, i) => i % classCount === 0).map((s) => s.id) };
}

const replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
let server;
try {
  const env = loadEnv({
    NODE_ENV: 'development', DEMO_MODE: 'true', LOG_LEVEL: 'error', MONGODB_URI: replset.getUri('yss-speed'),
    JWT_SECRET: randomBytes(32).toString('hex'), API_RATE_LIMIT_PER_MINUTE: '1000000',
  });
  await connectDB(env.mongoUri);
  await runMigrations();
  console.log(`Making ${SCHOOLS} schools with ${STUDENTS} students and ${DAYS} days of registers each…`);
  const passwordHash = await hashPassword(password);
  const first = await fill(1, passwordHash);
  for (let n = 2; n <= SCHOOLS; n += 1) await fill(n, passwordHash);
  server = await new Promise((done) => { const s = createApp({ env, logger: createLogger('error') }).listen(0, '127.0.0.1', () => done(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const ask = async (as, method, path, body) => {
    const started = performance.now();
    const res = await fetch(base + path, {
      method, headers: { ...(as && { Authorization: `Bearer ${as}`, 'X-School-Slug': 'speed-1' }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} answered ${res.status} ${text}`);
    return { ms: performance.now() - started, kb: text.length / 1024, text };
  };
  const signIn = (email) => ask(null, 'POST', '/auth/login', { email, password, schoolSlug: 'speed-1' });
  const [admin, teacher, parent] = await Promise.all(['admin', 't0', 'p0'].map(async (name) => JSON.parse((await signIn(`${name}@speed.test`)).text).token));

  const { classId, subjectId, studentId, pupils } = first;
  const register = (i) => ({ classId, date: day(-(i % 50)), records: pupils.map((id) => ({ studentId: id, status: i % 2 ? 'present' : 'late' })) });
  const tests = [
    ['Admin first page', admin, 'GET', '/school/dashboard'],
    ['Students, one page', admin, 'GET', '/school/students?limit=25'],
    ['Search students', admin, 'GET', '/school/students?search=last5&limit=25'],
    ['Open a register', teacher, 'GET', `/school/attendance?classId=${classId}&date=${today}`],
    ['Save a register', teacher, 'POST', '/school/attendance', register, 1],
    ['Results overview', admin, 'GET', '/school/results?term=2'],
    ['Teacher: results', teacher, 'GET', '/school/results?term=2'],
    ['Score sheet', teacher, 'GET', `/school/results/sheet?classId=${classId}&subjectId=${subjectId}&term=2`],
    ['Report cards, one class', admin, 'GET', `/school/reports?classId=${classId}&term=2`],
    ['Fees overview', admin, 'GET', '/school/fees?term=2'],
    ['Who still owes', admin, 'GET', '/school/invoices?term=2&state=owing'],
    ['Parent: a child', parent, 'GET', `/school/children/${studentId}`],
    ['Audit log', admin, 'GET', '/school/audit?limit=25'],
    ['Export all results', admin, 'POST', '/school/export', () => ({ list: 'results', term: 2 }), 1],
    ['Export attendance', admin, 'POST', '/school/export', () => ({ list: 'attendance', term: 2 }), 1],
  ];
  const at = (list, part) => list[Math.min(list.length - 1, Math.floor(list.length * part))];
  const cell = (text, width) => String(text).padStart(width);
  console.log(`\n${'Milliseconds'.padEnd(26)}${cell('middle', 8)}${cell('slow 5%', 9)}${cell(`${AT_ONCE} at once`, 12)}${cell('slow 5%', 9)}${cell('size KB', 9)}`);
  for (const [name, as, method, path, body, most = AT_ONCE] of tests) {
    const measure = async (count, together) => {
      const found = [];
      let next = 0;
      await Promise.all(times(together, async () => { while (next < count) { next += 1; found.push(await ask(as, method, path, body?.(next))); } }));
      return { ms: found.map((f) => f.ms).sort((a, b) => a - b), kb: found[0].kb };
    };
    const alone = await measure(30, 1);
    const busy = most > 1 && await measure(AT_ONCE * 10, AT_ONCE);
    console.log(name.padEnd(26) + cell(at(alone.ms, 0.5).toFixed(0), 8) + cell(at(alone.ms, 0.95).toFixed(0), 9)
      + cell(busy ? at(busy.ms, 0.5).toFixed(0) : '-', 12) + cell(busy ? at(busy.ms, 0.95).toFixed(0) : '-', 9) + cell(alone.kb.toFixed(0), 9));
  }
  const started = performance.now();
  await Promise.all(times(AT_ONCE, () => signIn('admin@speed.test')));
  console.log(`\n${AT_ONCE} people signing in at the same moment: all in after ${((performance.now() - started) / 1000).toFixed(1)} s`);
  const { dataSize, indexSize, storageSize } = await mongoose.connection.db.stats();
  console.log(`Database: ${[dataSize, indexSize, storageSize].map((n) => (n / 1e6).toFixed(0)).join(' MB data, ')} MB on disk (middle number: indexes)`);
  if (process.env.THEN_BACKUP) {
    const { checkBackup, restoreBackup, saveBackup } = await import('../src/utils/backup.js');
    const { statSync } = await import('node:fs');
    const seconds = async (work) => { const s = performance.now(); await work(); return `${((performance.now() - s) / 1000).toFixed(1)} s`; };
    const file = process.env.THEN_BACKUP;
    console.log(`Backup: ${await seconds(() => saveBackup(mongoose.connection, file, password))}, ${(statSync(file).size / 1e6).toFixed(1)} MB`);
    console.log(`Check: ${await seconds(() => checkBackup(file, password))}`);
    console.log(`Restore into a new database: ${await seconds(() => restoreBackup(mongoose.connection.useDb('restored'), file, password))}`);
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  server?.close();
  await mongoose.disconnect();
  await replset.stop();
}
