import Joi from 'joi';
import { email, newPassword, slug } from './common.js';

const typedPassword = () => Joi.string().min(1).max(200);

export const loginBody = Joi.object({
  email: email().required(),
  password: typedPassword().required(),
  schoolSlug: slug(), // left out by platform admins
});

export const renewBody = Joi.object({
  renewalToken: Joi.string().pattern(/^[0-9a-f]{24}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/).required(),
  nextSecret: Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required(),
});

export const logoutBody = Joi.object({ everywhere: Joi.boolean().strict().default(false) });

export const changePasswordBody = Joi.object({
  currentPassword: typedPassword().required(),
  newPassword: newPassword().required(),
});
