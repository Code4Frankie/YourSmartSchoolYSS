import Joi from 'joi';
import { anyDate, id } from './common.js';

const yearName = Joi.string().trim().pattern(/^20\d{2}\/20\d{2}$/).custom((value, helpers) => {
  const [from, to] = value.split('/').map(Number);
  return to === from + 1 ? value : helpers.error('year.name');
});

const terms = Joi.array().length(3).items(Joi.object({
  startsOn: anyDate().required(),
  endsOn: anyDate().required(),
}));

export const createYearBody = Joi.object({ name: yearName.required(), terms: terms.required() });
export const updateTermsBody = Joi.object({ terms: terms.required() });

export const startYearBody = Joi.object({
  classes: Joi.array().max(300).unique('classId').items(Joi.object({
    classId: id().lowercase().required(),
    then: Joi.string().valid('move', 'stay', 'graduate').required(),
    toClassId: id().lowercase().when('then', { is: 'move', then: Joi.required(), otherwise: Joi.forbidden() }),
  })).default([]),
  staying: Joi.array().max(5000).unique().items(id().lowercase()).default([]),
});
