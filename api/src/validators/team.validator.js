import Joi from 'joi';
import { PLATFORM_ROLES } from '../models/index.js';
import { email, shortText } from './common.js';

const role = () => Joi.string().valid(...PLATFORM_ROLES).required();

export const addMemberBody = Joi.object({ name: shortText(80).min(2).required(), email: email().required(), role: role() });
export const changeRoleBody = Joi.object({ role: role() });
