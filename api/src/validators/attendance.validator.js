import Joi from 'joi';
import { id, pastDate, plainText } from './common.js';

export const recordAttendanceBody = Joi.object({
  classId: id().required(),
  date: pastDate().required(),
  records: Joi.array().items(Joi.object({
    studentId: id().lowercase().required(),
    status: Joi.string().valid('present', 'absent', 'late', 'excused').required(),
    note: plainText(255).allow(''),
  })).min(1).max(500).unique('studentId').required(),
});

export const listAttendanceQuery = Joi.object({
  classId: id().required(),
  date: pastDate().required(),
});
