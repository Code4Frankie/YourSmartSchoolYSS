import { auditContext } from '../middleware/requestContext.js';
import * as feeService from '../services/feeService.js';
import * as invoiceService from '../services/invoiceService.js';
import { idParams } from '../validators/common.js';
import {
  cancelInvoiceBody, cancelPaymentBody, feesBody, feesQuery, linesBody, listInvoicesQuery, makeInvoicesBody, paymentBody,
} from '../validators/fee.validator.js';

const admin = ['school_admin'];
const family = ['school_admin', 'parent'];

export const feeRoutes = [
  {
    method: 'GET',
    path: '/school/fees',
    roles: admin,
    validate: { query: feesQuery },
    async handler(req, res) {
      res.json(await feeService.listFees(req.school._id, req.valid.query));
    },
  },
  {
    method: 'PUT',
    path: '/school/fees',
    roles: admin,
    validate: { body: feesBody },
    async handler(req, res) {
      await feeService.setFees(auditContext(req), req.school._id, req.user, req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'POST',
    path: '/school/invoices',
    roles: admin,
    validate: { body: makeInvoicesBody },
    async handler(req, res) {
      res.status(201).json(await feeService.makeInvoices(auditContext(req), req.school._id, req.valid.body));
    },
  },
  {
    method: 'GET',
    path: '/school/invoices',
    roles: admin,
    validate: { query: listInvoicesQuery },
    async handler(req, res) {
      res.json(await invoiceService.listInvoices(req.school._id, req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/school/students/:id/invoices',
    roles: family,
    validate: { params: idParams },
    async handler(req, res) {
      res.json({ invoices: await invoiceService.listStudentInvoices(req.school._id, req.user, req.valid.params.id) });
    },
  },
  {
    method: 'GET',
    path: '/school/invoices/:id',
    roles: family,
    validate: { params: idParams },
    async handler(req, res) {
      res.json({ invoice: await invoiceService.getInvoice(req.school, req.user, req.valid.params.id) });
    },
  },
  {
    method: 'PUT',
    path: '/school/invoices/:id/lines',
    roles: admin,
    validate: { params: idParams, body: linesBody },
    async handler(req, res) {
      await invoiceService.changeLines(auditContext(req), req.school._id, req.user, req.valid.params.id, req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'POST',
    path: '/school/invoices/:id/cancel',
    roles: admin,
    validate: { params: idParams, body: cancelInvoiceBody },
    async handler(req, res) {
      await invoiceService.cancelInvoice(auditContext(req), req.school._id, req.user, req.valid.params.id, req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'POST',
    path: '/school/invoices/:id/payments',
    roles: admin,
    validate: { params: idParams, body: paymentBody },
    async handler(req, res) {
      res.status(201).json({
        payment: await invoiceService.recordPayment(auditContext(req), req.school._id, req.user, req.valid.params.id, req.valid.body),
      });
    },
  },
  {
    method: 'POST',
    path: '/school/payments/:id/cancel',
    roles: admin,
    validate: { params: idParams, body: cancelPaymentBody },
    async handler(req, res) {
      await invoiceService.cancelPayment(auditContext(req), req.school._id, req.user, req.valid.params.id, req.valid.body);
      res.status(204).end();
    },
  },
];
