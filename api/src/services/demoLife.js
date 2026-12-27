import { randomUUID } from 'node:crypto';
import { Attendance, Class, Invoice, ParentLink, School, SchoolRequest, Student, User } from '../models/index.js';
import { schoolToday } from '../utils/dates.js';
import { postAnnouncement } from './announcementService.js';
import { createClass } from './classService.js';
import { makeInvoices, setFees } from './feeService.js';
import { recordPayment } from './invoiceService.js';
import { setLocked, setRemark } from './reportService.js';
import { saveSheet } from './resultService.js';
import { createSubject, setClassSubjects } from './subjectService.js';
import { createYear, startYear } from './yearService.js';
import { hashReference, PENDING_DAYS } from './signupService.js';

/**
 * Makes the demo school look like one in the middle of a term. Every name is
 * invented. The numbers follow a fixed pattern, so each demo looks the same.
 */
const FIRST = ['Amina', 'Chidi', 'Tunde', 'Ngozi', 'Bala', 'Ifeoma', 'Sade', 'Emeka', 'Halima', 'Kunle', 'Zainab', 'Uche', 'Femi', 'Hauwa', 'Obinna', 'Yetunde'];
const LAST = ['Musa', 'Okafor', 'Adeyemi', 'Bello', 'Eze', 'Ibrahim', 'Balogun', 'Nwosu', 'Danjuma', 'Ojo', 'Abubakar'];
const TEACHERS = ['Grace Danladi', 'Samuel Ogunleye', 'Blessing Nnamdi', 'Yusuf Garba', 'Funmi Alabi'];
const CLASSES = [['JSS 1', 'jss', 'A'], ['JSS 1', 'jss', 'B'], ['JSS 3', 'jss'], ['SS 1', 'ss'], ['SS 2', 'ss'], ['SS 3', 'ss']];
const SUBJECTS = ['English Language', 'Mathematics', 'Agricultural Science', 'Computer Studies', 'Civic Education'];
const IN_A_CLASS = 14;

const DAY_MS = 86_400_000;
const day = (today, move) => new Date(Date.parse(`${today}T12:00:00Z`) + move * DAY_MS).toISOString().slice(0, 10);
const isWeekday = (date) => ![0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
const naira = (amount) => amount * 100;
/** Always the same number from 0 to `top` - 1 for the same place. */
const pick = (top, ...place) => place.reduce((sum, n) => (sum * 31 + n * 17 + 7) % 9973, 11) % top;

function yearAround(today) {
  const terms = [[-125, -35], [-24, 60], [75, 150]].map(([from, to]) => ({ startsOn: day(today, from), endsOn: day(today, to) }));
  const from = Number(terms[0].startsOn.slice(0, 4));
  return { name: `${from}/${from + 1}`, terms };
}

export async function fillDemo({ schoolId, admin, teacher, parent, passwordHash }) {
  const isTest = true;
  const context = { isTest, schoolId };
  const as = { userId: admin._id, role: 'school_admin' };
  const today = schoolToday();

  const teachers = [teacher, ...await User.create(TEACHERS.map((name) => ({
    schoolId, name, email: `${name.split(' ')[0].toLowerCase()}@demo.test`, role: 'teacher', passwordHash, isTest,
  })))];
  for (const [i, [name, level, section = '']] of CLASSES.entries()) {
    await createClass(context, schoolId, { name, level, section, classTeacherId: teachers[1 + (i % TEACHERS.length)]._id });
  }
  const classes = await Class.find({ schoolId }).sort({ name: 1, section: 1 });
  let number = 3;
  for (const [c, cls] of classes.entries()) {
    const missing = IN_A_CLASS - await Student.countDocuments({ schoolId, classId: cls._id });
    await Student.insertMany(Array.from({ length: missing }, (_, i) => ({
      schoolId, classId: cls._id, isTest, admissionNo: `DEMO-${String(number += 1).padStart(3, '0')}`,
      firstName: FIRST[(c * 5 + i * 3) % FIRST.length], lastName: LAST[(c * 7 + i) % LAST.length], gender: i % 2 ? 'male' : 'female',
    })));
  }
  const students = await Student.find({ schoolId }).sort({ admissionNo: 1 }).lean();
  const inClass = (cls) => students.filter((s) => String(s.classId) === cls.id);

  const year = await createYear(context, schoolId, yearAround(today));
  await startYear(context, schoolId, year.id, { classes: [], staying: [] });

  // Registers for the last school days. Two classes have not taken today's.
  const days = Array.from({ length: 21 }, (_, i) => day(today, -i)).filter((d) => isWeekday(d) || d === today);
  const own = classes.find((c) => String(c.classTeacherId) === String(teacher._id));
  await Attendance.insertMany(classes.flatMap((cls, c) => days
    .filter((date) => date !== today || (c > 1 && cls.id !== own.id))
    .flatMap((date, d) => inClass(cls).map((s, i) => ({
      schoolId, studentId: s._id, classId: cls._id, date, recordedBy: cls.classTeacherId, isTest,
      status: { 0: 'absent', 1: 'late', 2: 'excused' }[pick(24, c, d, i)] ?? 'present',
    })))));

  const subjects = [];
  for (const name of SUBJECTS) subjects.push(await createSubject(context, schoolId, { name }));
  for (const [c, cls] of classes.entries()) {
    await setClassSubjects(context, schoolId, cls.id, subjects.map((s, i) => ({
      subjectId: s.id, teacherId: String((i < 2 ? teachers.find((t) => String(t._id) === String(cls.classTeacherId)) : teachers[(c + i) % teachers.length])._id),
    })));
    for (const [s, subject] of subjects.entries()) {
      for (const term of [1, 2]) {
        if (term === 2 && (s + c) % 3 === 0) continue; // not started yet
        const scores = inClass(cls).map((student, i) => ({
          studentId: String(student._id),
          values: [9 + pick(12, c, s, i), 8 + pick(13, s, i, term), term === 1 || s === 1 ? 24 + pick(35, i, c, s) : null],
        }));
        await saveSheet(context, schoolId, as, { classId: cls.id, subjectId: subject.id, term, revision: 0, scores });
      }
    }
  }
  const children = await ParentLink.distinct('studentId', { schoolId, parentId: parent._id });
  for (const studentId of children) {
    await setRemark(context, schoolId, { userId: teacher._id, role: 'teacher' }, { studentId, term: 1, remark: 'Works hard and helps others. Should read more at home.' });
    await setRemark(context, schoolId, as, { studentId, term: 1, remark: 'A good term. Keep it up.' });
  }
  for (const cls of classes) await setLocked(context, schoolId, as, { classId: cls.id, term: 1, locked: true });

  for (const [c, cls] of classes.entries()) {
    const items = [{ name: 'Tuition', amount: naira(45_000 + c * 5_000) }, { name: 'Books', amount: naira(8_500) }, { name: 'PTA levy', amount: naira(2_000) }];
    await setFees(context, schoolId, as, { classId: cls.id, term: 2, items });
    if (c < classes.length - 1 || cls.id === own.id) await makeInvoices(context, schoolId, { classId: cls.id, term: 2 });
  }
  const invoices = await Invoice.find({ schoolId }).sort({ number: 1 }).lean();
  for (const [i, invoice] of invoices.entries()) {
    const share = [1, 0.5, 0, 1, 0.4, 1][pick(6, i, 3)];
    if (share > 0) {
      await recordPayment(context, schoolId, as, String(invoice._id), {
        amount: invoice.total * share, method: ['transfer', 'cash', 'pos'][i % 3], paidOn: day(today, -(i % 15)), key: randomUUID(),
      });
    }
  }

  for (const [title, text, audience] of [
    ['Staff meeting on Friday', 'All teachers please meet in the hall at 2 pm.', 'teachers'],
    ['Open day', 'Parents are welcome to visit classes and talk to teachers. Doors open at 10 am.', 'parents'],
    ['Inter-house sports', 'Sports day is in three weeks. Students should come in their house colours.', 'everyone'],
  ]) await postAnnouncement(context, schoolId, as, { title, text, audience });

  await School.insertMany([['Demo Hill College', 'demo-hill', 'active'], ['Demo Model School', 'demo-model', 'trial'], ['Demo Lake Academy', 'demo-lake', 'suspended']]
    .map(([name, slug, status]) => ({ name, slug, status, isTest })));
  await SchoolRequest.create({
    schoolName: 'Demo River Academy', contactName: 'Demo Applicant', email: 'join@demo.test', phone: '08000000000',
    passwordHash, referenceHash: hashReference(randomUUID()), expiresAt: new Date(Date.now() + PENDING_DAYS * DAY_MS), isTest,
  });
}
