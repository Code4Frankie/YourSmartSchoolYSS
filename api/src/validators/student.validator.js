import Joi from 'joi';
import { STUDENT_STATUSES } from '../models/index.js';
import { id, pastDate, plainText, shortText } from './common.js';

const details = {
  dateOfBirth: pastDate(),
  gender: Joi.string().valid('male', 'female'),
  classId: id().allow(null),
  guardianName: shortText(120),
  guardianPhone: Joi.string().trim().pattern(/^\+?[0-9][0-9 ()-]{6,19}$/),
};

export const createStudentBody = Joi.object({
  admissionNo: shortText(40).required(),
  firstName: shortText().required(),
  lastName: shortText().required(),
  ...details,
});

export const updateStudentBody = Joi.object({
  firstName: shortText(),
  lastName: shortText(),
  ...details,
  status: Joi.string().valid(...STUDENT_STATUSES),
}).min(1);

export const listStudentsQuery = Joi.object({
  search: plainText(80).allow(''),
  status: Joi.string().valid(...STUDENT_STATUSES),
  classId: id(),
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});
