import { AcademicYear, Class, Enrolment, ParentLink, Student, User } from '../models/index.js';
import { conflict, isDuplicateKey } from '../utils/errors.js';
import { hashTemporary, temporaryPassword } from '../utils/passwords.js';
import { describeProblems } from '../validators/common.js';
import { MOST_ROWS, parentRow, studentRow, teacherRow } from '../validators/data.validator.js';
import { withAudit } from './auditService.js';
import { waitTurn } from './yearService.js';

/**
 * Brings in rows from a spreadsheet. The web app reads the file and sends the
 * rows. Everything is checked first, and it is saved all together or not at
 * all. Problems name the row and what is wrong, never what was typed.
 */
const collect = () => {
  const problems = [];
  return { problems, note: (row, message) => problems.push({ row, message }) };
};

/** Checks each row by itself. Answers the good ones, with their row number. */
function checkRows(rows, schema, note) {
  return rows.flatMap((row, i) => {
    const { value, error } = schema.validate(row, { abortEarly: false });
    if (!error) return [{ ...value, row: i + 1 }];
    note(i + 1, describeProblems(error.details));
    return [];
  });
}

function noteRepeats(rows, keyOf, note, message) {
  const seen = new Set();
  for (const row of rows) {
    const key = keyOf(row);
    if (seen.has(key)) note(row.row, message);
    seen.add(key);
  }
}

const inOrder = (problems) => problems.sort((a, b) => a.row - b.row);

async function saveOnce(work) {
  try {
    return await work();
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('Something in this file was added by someone else just now. Check the file again.');
    throw err;
  }
}

export async function importStudents(context, schoolId, { rows, save }) {
  const { problems, note } = collect();
  const good = checkRows(rows, studentRow, note);
  noteRepeats(good, (r) => r.admissionNo, note, 'This admission number is in the file twice.');

  const classes = await Class.find({ schoolId });
  const classOf = new Map(classes.map((c) => [c.label.toLowerCase(), c._id]));
  const repeated = new Set(classes.map((c) => c.label.toLowerCase()).filter((label, i, all) => all.indexOf(label) !== i));
  const known = new Set(await Student.distinct('admissionNo', { schoolId, admissionNo: { $in: good.map((r) => r.admissionNo) } }));
  for (const row of good) {
    if (known.has(row.admissionNo)) note(row.row, 'A student with this admission number already exists.');
    if (row.class && !classOf.has(row.class.toLowerCase())) note(row.row, 'This class does not exist. Add it under Classes, or check the spelling.');
    else if (row.class && repeated.has(row.class.toLowerCase())) note(row.row, 'Two of your classes have this name. Rename one under Classes first.');
  }
  if (problems.length > 0 || !save) return { count: rows.length, problems: inOrder(problems), saved: false };

  await saveOnce(() => withAudit(context, async (session, audit) => {
    await waitTurn(schoolId, session); // so a year cannot start halfway
    const year = await AcademicYear.findOne({ schoolId, status: 'current' }).select('_id').session(session).lean();
    const isTest = context.isTest;
    // `row` and `class` are not in the model, so they are left out by itself.
    const students = await Student.insertMany(good.map((r) => ({
      ...r, schoolId, classId: r.class ? classOf.get(r.class.toLowerCase()) : null, isTest,
    })), { session });
    const placed = students.filter((s) => s.classId);
    if (year && placed.length > 0) {
      await Enrolment.insertMany(
        placed.map((s) => ({ schoolId, yearId: year._id, studentId: s._id, classId: s.classId, isTest })), { session },
      );
    }
    await audit({ action: 'students.imported', entity: 'School', entityId: schoolId, count: students.length });
  }));
  return { count: rows.length, problems: [], saved: true };
}

const withPasswords = (people) => people.map(({ name, email }) => ({ name, email, temporaryPassword: temporaryPassword() }));
const hashAll = (accounts) => Promise.all(accounts.map((a) => hashTemporary(a.temporaryPassword)));

/** New accounts with temporary passwords, which are answered once and never kept. */
async function makeAccounts(schoolId, role, people, isTest) {
  const accounts = withPasswords(people);
  const hashes = await hashAll(accounts);
  const users = accounts.map(({ name, email }, i) => ({
    schoolId, name, email, role, passwordHash: hashes[i], mustChangePassword: true, isTest,
  }));
  return { accounts, users };
}

const accountsByEmail = async (schoolId, rows) => new Map(
  (await User.find({ schoolId, email: { $in: rows.map((r) => r.email) } }).select('name email role').lean()).map((u) => [u.email, u]),
);

export async function importTeachers(context, schoolId, { rows, save }) {
  const { problems, note } = collect();
  const good = checkRows(rows, teacherRow, note);
  noteRepeats(good, (r) => r.email, note, 'This email is in the file twice.');
  const known = await accountsByEmail(schoolId, good);
  for (const row of good) if (known.has(row.email)) note(row.row, 'Someone in your school already uses this email.');
  if (problems.length > 0 || !save) return { count: rows.length, problems: inOrder(problems), saved: false };

  const { accounts, users } = await makeAccounts(schoolId, 'teacher', good, context.isTest);
  await saveOnce(() => withAudit(context, async (session, audit) => {
    await User.insertMany(users, { session });
    await audit({ action: 'teachers.imported', entity: 'School', entityId: schoolId, count: users.length });
  }));
  return { count: rows.length, problems: [], saved: true, accounts };
}

/**
 * One row for each parent and child. The same email on several rows is one
 * parent. The answer lists every parent with the children they would see, so
 * a wrong admission number can be noticed. Parents who already have an account
 * have an id there, and are linked only when the admin has said yes to exactly
 * those (`linkExisting`).
 */
export async function importParents(context, schoolId, { rows, save, linkExisting }) {
  const { problems, note } = collect();
  const good = checkRows(rows, parentRow, note);
  noteRepeats(good, (r) => `${r.admissionNo}\n${r.email}`, note, 'This parent and student are in the file twice.');

  const [students, known] = await Promise.all([
    Student.find({ schoolId, admissionNo: { $in: good.map((r) => r.admissionNo) } }).select('firstName lastName admissionNo').lean(),
    accountsByEmail(schoolId, good),
  ]);
  const studentOf = new Map(students.map((s) => [s.admissionNo, s]));
  const links = await ParentLink.find({ schoolId, parentId: { $in: [...known.values()].map((u) => u._id) } }).lean();
  const linked = new Set(links.map((l) => `${l.parentId} ${l.studentId}`));
  const nameOf = new Map();
  for (const row of good) {
    const student = studentOf.get(row.admissionNo);
    const account = known.get(row.email);
    if (!student) note(row.row, 'No student has this admission number.');
    if (account && account.role !== 'parent') note(row.row, 'Someone on your staff uses this email. A parent account needs a different one.');
    else if (account && student && linked.has(`${account._id} ${student._id}`)) note(row.row, 'This parent is already linked to this student.');
    const name = nameOf.get(row.email) ?? row.name;
    if (name.toLowerCase() !== row.name.toLowerCase()) note(row.row, 'This email has a different name on another row.');
    nameOf.set(row.email, name);
  }
  const rowsOf = Map.groupBy(good, (r) => r.email);
  const parents = problems.length > 0 ? [] : [...nameOf].map(([email, name]) => {
    const account = known.get(email);
    return {
      ...(account && { id: String(account._id), differentName: account.name.toLowerCase() !== name.toLowerCase() }),
      name: account?.name ?? name,
      email,
      children: rowsOf.get(email).map((r) => studentOf.get(r.admissionNo))
        .map(({ firstName, lastName, admissionNo }) => ({ firstName, lastName, admissionNo })),
    };
  });
  const existing = parents.filter((p) => p.id);
  const agreed = existing.length === linkExisting.length && existing.every((e) => linkExisting.includes(e.id));
  if (problems.length > 0 || !save || !agreed) {
    return { count: rows.length, problems: inOrder(problems), parents, saved: false };
  }

  const fresh = [...nameOf].filter(([email]) => !known.has(email)).map(([email, name]) => ({ name, email }));
  const { accounts, users } = await makeAccounts(schoolId, 'parent', fresh, context.isTest);
  await saveOnce(() => withAudit(context, async (session, audit) => {
    const made = users.length > 0 ? await User.insertMany(users, { session }) : [];
    const idOf = new Map([...known.values(), ...made].map((u) => [u.email, u._id]));
    await ParentLink.insertMany(good.map((r) => ({
      schoolId, parentId: idOf.get(r.email), studentId: studentOf.get(r.admissionNo)._id, isTest: context.isTest,
    })), { session });
    await audit({ action: 'parents.imported', entity: 'School', entityId: schoolId, count: good.length });
  }));
  return { count: rows.length, problems: [], saved: true, accounts };
}

const A_DAY_MS = 24 * 60 * 60_000;

/**
 * New temporary passwords for people added in the last day who have never
 * signed in, for when the answer with the first ones was lost. At most 500,
 * newest first. With `save` false it only counts them.
 */
export async function renewPasswords(context, schoolId, { role, save }) {
  const waiting = {
    schoolId, role, status: 'active', lastSignInAt: null, mustChangePassword: true, createdAt: { $gte: new Date(Date.now() - A_DAY_MS) },
  };
  const people = await User.find(waiting).sort({ createdAt: -1, _id: -1 }).limit(MOST_ROWS).select('name email').lean();
  if (!save || people.length === 0) return { count: people.length, saved: false };

  const accounts = withPasswords(people);
  const hashes = await hashAll(accounts);
  await withAudit(context, async (session, audit) => {
    const { matchedCount } = await User.bulkWrite(people.map(({ _id }, i) => ({
      updateOne: { filter: { ...waiting, _id }, update: { $set: { passwordHash: hashes[i], failedLogins: 0, lockedUntil: null } } },
    })), { session });
    if (matchedCount !== people.length) throw conflict('Someone signed in just now. Please try again.');
    await audit({ action: `${role}s.passwords_renewed`, entity: 'School', entityId: schoolId, count: people.length });
  });
  return { count: people.length, saved: true, accounts };
}
