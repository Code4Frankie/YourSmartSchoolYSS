import Joi from 'joi';
import { email, id, pastDate, shortText } from './common.js';
import { createStudentBody } from './student.validator.js';

export const MOST_ROWS = 500;

// Rows are checked one by one later, so every problem can name its row.
const rows = Joi.array().min(1).max(MOST_ROWS).items(Joi.object().unknown(true)).required();
const save = Joi.boolean().strict().required();
export const importBody = Joi.object({ rows, save });
export const importParentsBody = Joi.object({ rows, save, linkExisting: Joi.array().max(MOST_ROWS).unique().items(id()).default([]) });

export const renewPasswordsBody = Joi.object({ role: Joi.string().valid('teacher', 'parent').required(), save });

export const studentRow = createStudentBody.fork('classId', () => Joi.forbidden()).keys({ class: shortText(90), dateOfBirth: pastDate() });
export const teacherRow = Joi.object({ name: shortText(120).required(), email: email().required() });
export const parentRow = teacherRow.keys({ admissionNo: shortText(40).required() });

const term = Joi.number().integer().valid(1, 2, 3);
export const exportBody = Joi.object({
  list: Joi.string().valid('students', 'parents', 'teachers', 'results', 'attendance', 'invoices', 'payments').required(),
  yearId: id(),
  term: term.when('list', { is: Joi.valid('results', 'attendance', 'invoices', 'payments'), then: Joi.required(), otherwise: Joi.forbidden() }),
});
