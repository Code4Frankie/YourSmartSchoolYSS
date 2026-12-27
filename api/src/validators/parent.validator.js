import Joi from 'joi';
import { AUDIENCES, CONSENT_DECISIONS } from '../models/index.js';
import { email, id, plainText, shortText } from './common.js';

const page = Joi.number().integer().min(1).max(100000).default(1);
const limit = Joi.number().integer().min(1).max(100).default(20);

export const pageQuery = Joi.object({ page, limit });
export const listParentsQuery = Joi.object({ search: plainText(80).allow(''), page, limit });
export const parentParams = Joi.object({ id: id().required(), parentId: id().required() });

/** Someone who already has an account, or the details for a new one. */
export const linkParentBody = Joi.object({
  parentId: id(),
  name: shortText(120).when('parentId', { is: Joi.exist(), then: Joi.forbidden(), otherwise: Joi.required() }),
  email: email().when('parentId', { is: Joi.exist(), then: Joi.forbidden(), otherwise: Joi.required() }),
});

export const consentBody = Joi.object({
  decision: Joi.string().valid(...CONSENT_DECISIONS).required(),
  wording: shortText(40), // the version a parent was shown
});
export const childReportQuery = Joi.object({ yearId: id().required(), term: Joi.number().integer().valid(1, 2, 3).required() });

export const announcementBody = Joi.object({
  title: shortText(120).required(),
  // New lines are welcome here, other control characters are not.
  text: Joi.string().trim().min(1).max(2000).pattern(/^(\P{Cc}|\r?\n)*$/u).required(),
  audience: Joi.string().valid(...AUDIENCES).required(),
  classId: id(),
});
