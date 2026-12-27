import { auditContext } from '../middleware/requestContext.js';
import * as attendanceService from '../services/attendanceService.js';
import { listAttendanceQuery, recordAttendanceBody } from '../validators/attendance.validator.js';

const roles = ['school_admin', 'teacher'];

export const attendanceRoutes = [
  {
    method: 'POST',
    path: '/school/attendance',
    roles,
    validate: { body: recordAttendanceBody },
    async handler(req, res) {
      res.status(201).json(await attendanceService.recordAttendance(
        auditContext(req), req.user.schoolId, req.user, req.valid.body,
      ));
    },
  },
  {
    method: 'GET',
    path: '/school/attendance',
    roles,
    validate: { query: listAttendanceQuery },
    async handler(req, res) {
      res.json({
        records: await attendanceService.getClassAttendance(req.user.schoolId, req.user, req.valid.query),
      });
    },
  },
];
