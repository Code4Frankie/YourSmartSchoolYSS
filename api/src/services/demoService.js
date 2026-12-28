import { randomBytes } from 'node:crypto';
import { Class, ParentLink, School, Student, User } from '../models/index.js';
import { hashPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { fillDemo } from './demoLife.js';

const SLUG = 'demo-school';
const SCHOOL = 'Mbawuar Sec. Sch.';
const PEOPLE = [
  { name: 'Muemue Vitalis', email: 'admin@demo.test', role: 'school_admin' },
  { name: 'Demo Teacher', email: 'teacher@demo.test', role: 'teacher' },
  { name: 'Demo Parent', email: 'parent@demo.test', role: 'parent' },
];
const PROFILE = { address: '1 Demo Road, Benue State', phone: '', motto: 'Learning together', version: 'demo' };
const CHILDREN = [['Fadoon', 'Ahile'], ['Tobi', 'Demo'], ['Maryam', 'Demo']];

/** Gives a demo school from an older version the names used now. */
async function renameDemo(school) {
  const schoolId = school._id;
  return withAudit({ isTest: true, schoolId }, async (session, audit) => {
    const [[firstName, lastName]] = CHILDREN;
    const student = await Student.updateOne(
      { schoolId, admissionNo: 'DEMO-001', isTest: true, $or: [{ firstName: { $ne: firstName } }, { lastName: { $ne: lastName } }] },
      { firstName, lastName }, { session },
    );
    const { modifiedCount } = await School.updateOne({ _id: schoolId, name: { $ne: SCHOOL } }, { name: SCHOOL }, { session });
    if (!modifiedCount && !student.modifiedCount) return false;
    for (const { name, email } of PEOPLE) await User.updateOne({ schoolId, email, isTest: true }, { name }, { session });
    await audit({ action: 'demo.renamed', entity: 'School', entityId: schoolId, changedFields: ['name'] });
    return true;
  });
}

/**
 * Fills a demo school with invented people, all marked isTest. The password
 * is made up each time and shown once, so no demo server shares one. A demo
 * on your own computer, which is thrown away afterwards, can choose its own.
 */
export async function seedDemo(env, { password = randomBytes(12).toString('base64url') } = {}) {
  if (!env.demoMode) throw new Error('Demo data needs DEMO_MODE=true.');
  const existing = await School.findOne({ slug: SLUG }).select('isTest').lean();
  if (existing) return { created: false, renamed: existing.isTest ? await renameDemo(existing) : false };

  // Protects a live database when this is run from the wrong terminal.
  if (await School.exists({ isTest: { $ne: true } })) {
    throw new Error('This database holds real schools. Demo data belongs in a separate database.');
  }

  const isTest = true;
  const passwordHash = await hashPassword(password);

  const made = await withAudit({ isTest }, async (session, audit) => {
    const save = { session, ordered: true };
    const [school] = await School.create([{ name: SCHOOL, slug: SLUG, isTest, profile: PROFILE }], save);
    const schoolId = school._id;
    const [admin, teacher, parent] = await User.create(PEOPLE.map((p) => ({ ...p, schoolId, passwordHash, isTest })), save);
    const [cls] = await Class.create(
      [{ schoolId, name: 'JSS 2', level: 'jss', classTeacherId: teacher._id, isTest }],
      save,
    );
    const students = await Student.create(CHILDREN.map(([firstName, lastName], i) => ({
      schoolId, admissionNo: `DEMO-00${i + 1}`, firstName, lastName, classId: cls._id, isTest,
    })), save);
    await ParentLink.create(students.slice(0, 2).map((s) => ({ schoolId, parentId: parent._id, studentId: s._id, isTest })), save);
    await audit({ schoolId, action: 'demo.seeded', entity: 'School', entityId: schoolId, count: students.length });
    return { schoolId, admin, teacher, parent };
  });
  try {
    await fillDemo({ ...made, passwordHash });
  } catch (err) {
    throw new Error(`The demo school was only partly made (${err.message}). Empty this demo database, then try again.`, { cause: err });
  }
  return { created: true, slug: SLUG, accounts: PEOPLE.map((p) => p.email), password };
}
