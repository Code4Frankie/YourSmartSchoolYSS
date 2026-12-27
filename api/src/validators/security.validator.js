import Joi from 'joi';
import { id, pastDate } from './common.js';

const paging = {
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50),
};

export const listAuditQuery = Joi.object({
  action: Joi.string().max(60).pattern(/^[a-z_]+\.[a-z_]+$/),
  actorId: id(),
  entityId: id(),
  from: pastDate(),
  to: pastDate(),
  ...paging,
});

export const listAlertsQuery = Joi.object({ status: Joi.string().valid('open', 'seen'), ...paging });
