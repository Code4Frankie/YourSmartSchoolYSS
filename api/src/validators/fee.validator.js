import Joi from 'joi';
import { CANCEL_REASONS, INVOICE_CANCEL_REASONS, PAYMENT_METHODS } from '../models/index.js';
import { id, pastDate, plainText, shortText } from './common.js';

const term = Joi.number().integer().valid(1, 2, 3);
const MOST = 1_000_000_000; // ten million naira, in kobo
const money = () => Joi.number().strict().integer().min(1).max(MOST);

export const feesQuery = Joi.object({ term: term.required() });
export const feesBody = Joi.object({
  classId: id().required(),
  term: term.required(),
  items: Joi.array().max(20).items(Joi.object({ name: shortText(60).required(), amount: money().required() })).required(),
});
export const makeInvoicesBody = Joi.object({ classId: id().required(), term: term.required() });

export const listInvoicesQuery = Joi.object({
  yearId: id(),
  term,
  classId: id(),
  state: Joi.string().valid('all', 'owing', 'paid', 'cancelled').default('all'),
  search: plainText(80).allow(''),
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const linesBody = Joi.object({
  revision: Joi.number().strict().integer().min(1).required(),
  lines: Joi.array().min(1).max(20).items(Joi.object({
    name: shortText(60).required(),
    amount: Joi.number().strict().integer().min(-MOST).max(MOST).invalid(0).required(),
  })).required(),
});

export const paymentBody = Joi.object({
  amount: money().required(),
  method: Joi.string().valid(...PAYMENT_METHODS).required(),
  paidOn: pastDate().required(),
  key: Joi.string().guid({ version: 'uuidv4' }).required(),
});
export const cancelInvoiceBody = Joi.object({ reason: Joi.string().valid(...INVOICE_CANCEL_REASONS).required() });
export const cancelPaymentBody = Joi.object({ reason: Joi.string().valid(...CANCEL_REASONS).required() });
