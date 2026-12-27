import { Class, Student, User } from '../models/index.js';
import { schoolToday } from '../utils/dates.js';
import { describeDay } from './yearService.js';

/** Totals for the school admin's first screen. */
export async function getDashboard(school) {
  const schoolId = school._id;
  const [students, teachers, classes, today] = await Promise.all([
    Student.countDocuments({ schoolId, status: 'active' }),
    User.countDocuments({ schoolId, role: 'teacher', status: 'active' }),
    Class.countDocuments({ schoolId }),
    describeDay(schoolId, schoolToday()),
  ]);
  return {
    school: { id: String(schoolId), name: school.name, slug: school.slug, status: school.status },
    stats: { students, teachers, classes },
    today,
  };
}
