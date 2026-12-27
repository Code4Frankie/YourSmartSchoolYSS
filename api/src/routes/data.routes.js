import { auditContext } from '../middleware/requestContext.js';
import { checkExports, quietly } from '../services/alertService.js';
import { exportList } from '../services/exportService.js';
import * as importService from '../services/importService.js';
import { exportBody, importBody, importParentsBody, renewPasswordsBody } from '../validators/data.validator.js';

const roles = ['school_admin'];

export const dataRoutes = [
  {
    method: 'POST',
    path: '/school/import/students',
    roles,
    validate: { body: importBody },
    async handler(req, res) {
      res.json(await importService.importStudents(auditContext(req), req.school._id, req.valid.body));
    },
  },
  {
    method: 'POST',
    path: '/school/import/teachers',
    roles,
    validate: { body: importBody },
    async handler(req, res) {
      res.json(await importService.importTeachers(auditContext(req), req.school._id, req.valid.body));
    },
  },
  {
    method: 'POST',
    path: '/school/import/parents',
    roles,
    validate: { body: importParentsBody },
    async handler(req, res) {
      res.json(await importService.importParents(auditContext(req), req.school._id, req.valid.body));
    },
  },
  {
    method: 'POST',
    path: '/school/import/passwords',
    roles,
    validate: { body: renewPasswordsBody },
    async handler(req, res) {
      res.json(await importService.renewPasswords(auditContext(req), req.school._id, req.valid.body));
    },
  },
  {
    method: 'POST',
    path: '/school/export',
    roles,
    validate: { body: exportBody },
    async handler(req, res) {
      const context = auditContext(req);
      const made = await exportList(context, req.school._id, req.valid.body);
      await quietly(req, checkExports(req.log, { ...context, schoolId: req.school._id }));
      res.json(made);
    },
  },
];
