import Joi from 'joi';
import { id, plainText, shortText } from './common.js';

const term = Joi.number().integer().valid(1, 2, 3);
const key = { classId: id().required(), subjectId: id().required(), term: term.required() };

export const subjectBody = Joi.object({ name: shortText(60).required() });

export const classSubjectsBody = Joi.object({
  subjects: Joi.array().max(40).unique('subjectId').items(Joi.object({
    subjectId: id().lowercase().required(),
    teacherId: id().lowercase().allow(null).required(),
  })).required(),
});

export const gradingBody = Joi.object({
  parts: Joi.array().min(1).max(6).items(Joi.object({
    name: shortText(30).required(), max: Joi.number().integer().min(1).max(100).required(),
  })).required(),
  grades: Joi.array().min(2).max(12).items(Joi.object({
    from: Joi.number().integer().min(0).max(100).required(),
    grade: shortText(4).required(),
    remark: shortText(30).required(),
  })).required(),
  showPosition: Joi.boolean().strict().required(),
});

export const termQuery = Joi.object({ term: term.required() });
export const sheetQuery = Joi.object(key);

export const saveSheetBody = Joi.object({
  ...key,
  revision: Joi.number().integer().min(0).required(),
  scores: Joi.array().min(1).max(500).unique('studentId').items(Joi.object({
    studentId: id().lowercase().required(),
    // Whole or half marks. null is "not entered".
    values: Joi.array().min(1).max(6).items(Joi.number().strict().min(0).max(100).multiple(0.5).allow(null)).required(),
  })).required(),
});

export const lockBody = Joi.object({
  classId: id().required(), subjectId: id(), term: term.required(), yearId: id(), locked: Joi.boolean().strict().required(),
});

export const reportsQuery = Joi.object({ classId: id().required(), term: term.required(), yearId: id() });
export const remarkBody = Joi.object({
  studentId: id().required(), term: term.required(), remark: plainText(300).allow('').required(),
});
