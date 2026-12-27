import Joi from 'joi';
import { id, shortText } from './common.js';

export const createClassBody = Joi.object({
  name: shortText(60).required(),
  level: Joi.string().valid('nursery', 'primary', 'jss', 'ss').required(),
});

export const assignTeacherBody = Joi.object({
  teacherId: id().allow(null).required(),
});
