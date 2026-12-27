import Joi from 'joi';
import { isRealDate, schoolToday } from '../utils/dates.js';

/** Plain words for each kind of problem. Never quotes what was typed. */
const PROBLEMS = {
  'any.required': 'is required',
  'any.only': 'is not one of the allowed choices',
  'string.empty': 'is required',
  'string.email': 'must be a valid email address',
  'string.min': 'is too short',
  'string.max': 'is too long',
  'string.maxBytes': 'is too long',
  'string.pattern.base': 'is not in the right format',
  'object.min': 'is empty',
  'array.min': 'needs at least one entry',
  'array.max': 'has too many entries',
  'array.unique': 'lists the same one twice',
  'array.length': 'must have three entries',
  'year.name': 'must be two years in a row, such as 2026/2027',
  'number.min': 'is too small',
  'number.max': 'is too large',
  'id.invalid': 'is not valid',
  'date.real': 'must be a real date, written like 2026-10-12',
  'date.future': 'cannot be in the future',
};

export function describeProblems(details) {
  const lines = details.slice(0, 3).map((d) => {
    // The name of an unknown field was typed by the caller, so it is not repeated.
    if (d.type === 'object.unknown') return 'the request has a field we do not accept';
    const label = d.path.length > 0 ? d.path.filter((p) => typeof p === 'string').join(' ') : 'the request';
    return `${label} ${PROBLEMS[d.type] || 'is not valid'}`;
  });
  return `Please check: ${[...new Set(lines)].join('; ')}.`;
}

export const id = () => Joi.string().custom((value, helpers) => (
  /^[0-9a-fA-F]{24}$/.test(value) ? value : helpers.error('id.invalid')
));

const realDate = (value, helpers) => (isRealDate(value) ? value : helpers.error('date.real'));
const notFuture = (value, helpers) => (value <= schoolToday() ? value : helpers.error('date.future'));

/** YYYY-MM-DD, and a day that exists. */
export const anyDate = () => Joi.string().custom(realDate);

/** YYYY-MM-DD, real, and not after today in Nigeria. */
export const pastDate = () => Joi.string().custom(realDate).custom(notFuture);

export const email = () => Joi.string().trim().lowercase().max(254).email({ tlds: { allow: false } });

// bcrypt ignores everything after 72 bytes, so longer passwords are refused.
export const newPassword = () => Joi.string().min(10).custom((value, helpers) => (
  Buffer.byteLength(value) <= 72 ? value : helpers.error('string.maxBytes')
));

/** Typed text without invisible control characters. */
export const plainText = (max) => Joi.string().trim().max(max).pattern(/^\P{Cc}*$/u);
export const shortText = (max = 80) => plainText(max).min(1);
export const phone = () => Joi.string().trim().pattern(/^\+?[0-9][0-9 ()-]{6,19}$/);
export const slug = () => Joi.string().trim().lowercase().min(2).max(40).pattern(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const idParams = Joi.object({ id: id().required() });
