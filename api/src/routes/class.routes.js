import { auditContext } from '../middleware/requestContext.js';
import * as classService from '../services/classService.js';
import { assignTeacherBody, createClassBody } from '../validators/class.validator.js';
import { idParams } from '../validators/common.js';

export const classRoutes = [
  {
    method: 'POST',
    path: '/school/classes',
    roles: ['school_admin'],
    validate: { body: createClassBody },
    async handler(req, res) {
      const cls = await classService.createClass(auditContext(req), req.user.schoolId, req.valid.body);
      res.status(201).json({ class: cls });
    },
  },
  {
    method: 'GET',
    path: '/school/classes',
    roles: ['school_admin', 'teacher'],
    async handler(req, res) {
      res.json({ classes: await classService.listClasses(req.user.schoolId, req.user) });
    },
  },
  {
    method: 'GET',
    path: '/school/classes/:id/students',
    roles: ['school_admin', 'teacher'],
    validate: { params: idParams },
    async handler(req, res) {
      res.json(await classService.listClassStudents(req.user.schoolId, req.user, req.valid.params.id));
    },
  },
  {
    method: 'PATCH',
    path: '/school/classes/:id/teacher',
    roles: ['school_admin'],
    validate: { params: idParams, body: assignTeacherBody },
    async handler(req, res) {
      const cls = await classService.assignClassTeacher(
        auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body.teacherId,
      );
      res.json({ class: cls });
    },
  },
];
