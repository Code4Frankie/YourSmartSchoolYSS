import { auditContext } from '../middleware/requestContext.js';
import { getGrading, setGrading } from '../services/gradingService.js';
import * as reportService from '../services/reportService.js';
import * as resultService from '../services/resultService.js';
import * as subjectService from '../services/subjectService.js';
import { idParams } from '../validators/common.js';
import {
  classSubjectsBody, gradingBody, lockBody, remarkBody, reportsQuery, saveSheetBody, sheetQuery, subjectBody, termQuery,
} from '../validators/result.validator.js';

const admin = ['school_admin'];
const staff = ['school_admin', 'teacher'];

export const resultRoutes = [
  {
    method: 'GET',
    path: '/school/subjects',
    roles: admin,
    async handler(req, res) {
      res.json({ subjects: await subjectService.listSubjects(req.user.schoolId) });
    },
  },
  {
    method: 'POST',
    path: '/school/subjects',
    roles: admin,
    validate: { body: subjectBody },
    async handler(req, res) {
      const subject = await subjectService.createSubject(auditContext(req), req.user.schoolId, req.valid.body);
      res.status(201).json({ subject });
    },
  },
  {
    method: 'PATCH',
    path: '/school/subjects/:id',
    roles: admin,
    validate: { params: idParams, body: subjectBody },
    async handler(req, res) {
      const subject = await subjectService.renameSubject(
        auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body,
      );
      res.json({ subject });
    },
  },
  {
    method: 'GET',
    path: '/school/classes/:id/subjects',
    roles: admin,
    validate: { params: idParams },
    async handler(req, res) {
      res.json({ subjects: await subjectService.listClassSubjects(req.user.schoolId, req.valid.params.id) });
    },
  },
  {
    method: 'PUT',
    path: '/school/classes/:id/subjects',
    roles: admin,
    validate: { params: idParams, body: classSubjectsBody },
    async handler(req, res) {
      const subjects = await subjectService.setClassSubjects(
        auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body.subjects,
      );
      res.json({ subjects });
    },
  },
  {
    method: 'GET',
    path: '/school/grading',
    roles: admin,
    async handler(req, res) {
      res.json({ grading: await getGrading(req.user.schoolId) });
    },
  },
  {
    method: 'PUT',
    path: '/school/grading',
    roles: admin,
    validate: { body: gradingBody },
    async handler(req, res) {
      res.json({ grading: await setGrading(auditContext(req), req.user.schoolId, req.valid.body) });
    },
  },
  {
    method: 'GET',
    path: '/school/results',
    roles: staff,
    validate: { query: termQuery },
    async handler(req, res) {
      res.json(await resultService.listSheets(req.user.schoolId, req.user, req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/school/results/sheet',
    roles: staff,
    validate: { query: sheetQuery },
    async handler(req, res) {
      res.json(await resultService.getSheet(req.user.schoolId, req.user, req.valid.query));
    },
  },
  {
    method: 'PUT',
    path: '/school/results/sheet',
    roles: staff,
    validate: { body: saveSheetBody },
    async handler(req, res) {
      res.json(await resultService.saveSheet(auditContext(req), req.user.schoolId, req.user, req.valid.body));
    },
  },
  {
    method: 'PUT',
    path: '/school/results/lock',
    roles: admin,
    validate: { body: lockBody },
    async handler(req, res) {
      res.json(await reportService.setLocked(auditContext(req), req.school._id, req.user, req.valid.body));
    },
  },
  {
    method: 'GET',
    path: '/school/reports',
    roles: staff,
    validate: { query: reportsQuery },
    async handler(req, res) {
      res.json(await reportService.listReports(req.school, req.user, req.valid.query));
    },
  },
  {
    method: 'PUT',
    path: '/school/reports/remark',
    roles: staff,
    validate: { body: remarkBody },
    async handler(req, res) {
      await reportService.setRemark(auditContext(req), req.user.schoolId, req.user, req.valid.body);
      res.status(204).end();
    },
  },
];
