import { auditContext } from '../middleware/requestContext.js';
import * as studentService from '../services/studentService.js';
import { studentHistory } from '../services/yearService.js';
import { idParams } from '../validators/common.js';
import { createStudentBody, listStudentsQuery, updateStudentBody } from '../validators/student.validator.js';

const roles = ['school_admin'];

export const studentRoutes = [
  {
    method: 'POST',
    path: '/school/students',
    roles,
    validate: { body: createStudentBody },
    async handler(req, res) {
      const student = await studentService.createStudent(auditContext(req), req.user.schoolId, req.valid.body);
      res.status(201).json({ student });
    },
  },
  {
    method: 'GET',
    path: '/school/students',
    roles,
    validate: { query: listStudentsQuery },
    async handler(req, res) {
      res.json(await studentService.listStudents(req.user.schoolId, req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/school/students/:id',
    roles,
    validate: { params: idParams },
    async handler(req, res) {
      const student = await studentService.getStudent(req.user.schoolId, req.valid.params.id);
      res.json({ student, history: await studentHistory(req.user.schoolId, student._id) });
    },
  },
  {
    method: 'PATCH',
    path: '/school/students/:id',
    roles,
    validate: { params: idParams, body: updateStudentBody },
    async handler(req, res) {
      const student = await studentService.updateStudent(
        auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body,
      );
      res.json({ student });
    },
  },
];
