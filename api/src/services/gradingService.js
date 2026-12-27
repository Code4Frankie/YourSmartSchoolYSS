import { School, ScoreSheet } from '../models/index.js';
import { badRequest } from '../utils/errors.js';
import { withAudit } from './auditService.js';
import { currentTerm } from './yearService.js';

/** What a school starts with: two tests, an exam, and the WAEC grades. */
export const DEFAULT_GRADING = {
  parts: [{ name: 'First test', max: 20 }, { name: 'Second test', max: 20 }, { name: 'Exam', max: 60 }],
  grades: [
    { from: 75, grade: 'A1', remark: 'Excellent' }, { from: 70, grade: 'B2', remark: 'Very good' },
    { from: 65, grade: 'B3', remark: 'Good' }, { from: 60, grade: 'C4', remark: 'Credit' },
    { from: 55, grade: 'C5', remark: 'Credit' }, { from: 50, grade: 'C6', remark: 'Credit' },
    { from: 45, grade: 'D7', remark: 'Pass' }, { from: 40, grade: 'E8', remark: 'Pass' },
    { from: 0, grade: 'F9', remark: 'Fail' },
  ],
  showPosition: true,
};

export async function getGrading(schoolId, session = null) {
  const { grading } = await School.findById(schoolId).select('grading').session(session).lean();
  return grading ?? DEFAULT_GRADING;
}

/** The marking for one term: what its first scores used, or the settings now. */
export async function termRules(schoolId, yearId, term, session = null) {
  const first = await ScoreSheet.findOne({ schoolId, yearId, term }).select('parts grades').session(session).lean();
  const { parts, grades } = first ?? await getGrading(schoolId, session);
  return { parts, grades };
}

/**
 * Changes how scores are made up. Refused once scores exist for the current
 * term, so one report card never mixes two ways of marking.
 */
export async function setGrading(context, schoolId, grading) {
  if (grading.parts.reduce((sum, p) => sum + p.max, 0) !== 100) throw badRequest('The parts must add up to 100.');
  if (grading.grades.some((g, i) => i > 0 && g.from >= grading.grades[i - 1].from) || grading.grades.at(-1).from !== 0) {
    throw badRequest('List the grades from highest to lowest. The last one must start from 0.');
  }
  return withAudit(context, async (session, audit) => {
    const now = await currentTerm(schoolId, session);
    const old = await getGrading(schoolId, session);
    const text = ({ parts, grades }) => JSON.stringify([
      parts.map((p) => [p.name, p.max]), grades.map((g) => [g.from, g.grade, g.remark]),
    ]);
    if (now && text(old) !== text(grading)
      && await ScoreSheet.exists({ schoolId, yearId: now.yearId, term: now.term }).session(session)) {
      throw badRequest('Scores have already been entered this term. Change this before the next term starts.', 'SCORES_EXIST');
    }
    await School.updateOne({ _id: schoolId }, { $set: { grading } }, { session });
    await audit({ action: 'grading.updated', entity: 'School', entityId: schoolId, changedFields: ['grading'] });
    return grading;
  });
}

/** A student's total and grade. Null until every part is entered. */
export function gradeOf(sheet, values) {
  if (!values || values.some((v) => v === null || v === undefined)) return { total: null, grade: null, remark: null };
  // Halves are allowed, so round away the noise of adding decimals.
  const total = Math.round(values.reduce((sum, v) => sum + v, 0) * 10) / 10;
  const { grade, remark } = sheet.grades.find((g) => total >= g.from);
  return { total, grade, remark };
}
