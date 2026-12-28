import Joi from 'joi';
import { phone, plainText } from './common.js';

const MOST_LETTERS = 200_000; // about 150 KB, because base64 is a third longer

export const profileBody = Joi.object({
  address: plainText(200).allow('').required(),
  phone: phone().allow('').required(),
  motto: plainText(120).allow('').required(),
});
export const logoBody = Joi.object({ png: Joi.string().base64().max(MOST_LETTERS).required() });
