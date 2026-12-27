import Joi from 'joi';
import { email, id, newPassword, plainText, shortText, slug } from './common.js';

// Names the platform needs for its own web addresses.
const RESERVED_SLUGS = ['www', 'api', 'app', 'admin', 'platform', 'mail', 'support', 'status', 'help'];

export const schoolSlug = () => slug().invalid(...RESERVED_SLUGS);

export const createSchoolBody = Joi.object({
  name: shortText(120).min(2).required(),
  slug: schoolSlug().required(),
  adminEmail: email().required(),
  adminPassword: newPassword(), // left out: a temporary one is made up and shown once
});

export const schoolStatusBody = Joi.object({
  status: Joi.string().valid('trial', 'active', 'suspended', 'archived').required(),
});

export const schoolAdminParams = Joi.object({ id: id().required(), adminId: id().required() });

export const listSchoolsQuery = Joi.object({
  search: plainText(80).allow(''),
  status: Joi.string().valid('trial', 'active', 'suspended', 'archived'),
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});
