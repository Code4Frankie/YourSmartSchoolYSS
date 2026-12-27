import Joi from 'joi';
import { email, newPassword, shortText } from './common.js';

export const createTeacherBody = Joi.object({
  name: shortText(120).required(),
  email: email().required(),
  password: newPassword().required(),
});

export const accountStatusBody = Joi.object({
  status: Joi.string().valid('active', 'suspended').required(),
});
