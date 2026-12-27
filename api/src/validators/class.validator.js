import Joi from 'joi';
import { id, pastDate, plainText, shortText } from './common.js';

const name = shortText(60);
const section = plainText(20).allow('');
const level = Joi.string().valid('nursery', 'primary', 'jss', 'ss');

export const createClassBody = Joi.object({
  name: name.required(), section: section.default(''), level: level.required(),
});
export const updateClassBody = Joi.object({ name, section, level }).min(1);

export const classStudentsQuery = Joi.object({ date: pastDate() });

export const assignTeacherBody = Joi.object({
  teacherId: id().allow(null).required(),
});
