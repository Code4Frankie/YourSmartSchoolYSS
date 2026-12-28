import Joi from 'joi';
import { email, newPassword, slug } from './common.js';

const typedPassword = () => Joi.string().min(1).max(200);

const appCode = () => Joi.string().pattern(/^\d{6}$/);
const backupCode = () => Joi.string().trim().lowercase().pattern(/^[a-z0-9]{4}(-[a-z0-9]{4}){2}$/);

export const loginBody = Joi.object({
  email: email().required(),
  password: typedPassword().required(),
  schoolSlug: slug(), // left out by the platform team
  code: Joi.alternatives(appCode(), backupCode()), // only with two-step sign-in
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

export const forgottenBody = Joi.object({ email: email().required(), schoolSlug: slug() });
export const resetBody = Joi.object({
  token: Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required(),
  newPassword: newPassword().required(),
});

export const prepareBody = Joi.object({ currentPassword: typedPassword().required() });
export const turnOnBody = Joi.object({ code: appCode().required() });
export const turnOffBody = Joi.object({
  currentPassword: typedPassword().required(),
  code: Joi.alternatives(appCode(), backupCode()).required(),
});
