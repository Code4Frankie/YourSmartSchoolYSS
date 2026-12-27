import { randomBytes } from 'node:crypto';
import { Class, ParentLink, School, Student, User } from '../models/index.js';
import { hashPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';
import { fillDemo } from './demoLife.js';

const CHILDREN = [['Adaeze', 'Demo'], ['Tobi', 'Demo'], ['Maryam', 'Demo']];

/**
 * Fills a demo school with invented people, all marked isTest. The password
 * is made up each time and shown once, so no demo server shares one. A demo
 * on your own computer, which is thrown away afterwards, can choose its own.
 */
export async function seedDemo(env, { password = randomBytes(12).toString('base64url') } = {}) {
  if (!env.demoMode) throw new Error('Demo data needs DEMO_MODE=true.');
  if (await School.exists({ slug: 'demo-school' })) return { created: false };

  // Protects a live database when this is run from the wrong terminal.
  if (await School.exists({ isTest: { $ne: true } })) {
    throw new Error('This database holds real schools. Demo data belongs in a separate database.');
  }

  const isTest = true;
  const passwordHash = await hashPassword(password);
  const people = [
    { name: 'Demo Admin', email: 'admin@demo.test', role: 'school_admin' },
    { name: 'Demo Teacher', email: 'teacher@demo.test', role: 'teacher' },
    { name: 'Demo Parent', email: 'parent@demo.test', role: 'parent' },
  ];

  const made = await withAudit({ isTest }, async (session, audit) => {
    const save = { session, ordered: true };
    const [school] = await School.create([{ name: 'Demo School', slug: 'demo-school', isTest }], save);
    const schoolId = school._id;
    const [admin, teacher, parent] = await User.create(people.map((p) => ({ ...p, schoolId, passwordHash, isTest })), save);
    const [cls] = await Class.create(
      [{ schoolId, name: 'Primary 4', level: 'primary', classTeacherId: teacher._id, isTest }],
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
  return { created: true, slug: 'demo-school', accounts: people.map((p) => p.email), password };
}
