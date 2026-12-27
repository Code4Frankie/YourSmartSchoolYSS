import Joi from 'joi';
import { email, newPassword, phone, shortText } from './common.js';
import { schoolSlug } from './platform.validator.js';

export const signupBody = Joi.object({
  schoolName: shortText(120).min(2).required(),
  contactName: shortText(80).min(2).required(),
  email: email().required(),
  phone: phone().required(),
  password: newPassword().required(),
  key: Joi.string().guid({ version: 'uuidv4' }).required(),
});

export const referenceBody = Joi.object({
  reference: Joi.string().trim().lowercase().pattern(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/).required(),
});

export const listSignupsQuery = Joi.object({
  status: Joi.string().valid('pending', 'approved', 'declined').default('pending'),
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const approveBody = Joi.object({ slug: schoolSlug().required() });
