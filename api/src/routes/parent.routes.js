import { auditContext } from '../middleware/requestContext.js';
import * as announcementService from '../services/announcementService.js';
import * as childService from '../services/childService.js';
import * as parentService from '../services/parentService.js';
import { currentTerm } from '../services/yearService.js';
import { idParams } from '../validators/common.js';
import {
  announcementBody, childReportQuery, consentBody, linkParentBody, listParentsQuery, pageQuery, parentParams,
} from '../validators/parent.validator.js';

const admin = ['school_admin'];
const parent = ['parent'];

export const parentRoutes = [
  {
    method: 'GET',
    path: '/school/parents',
    roles: admin,
    validate: { query: listParentsQuery },
    async handler(req, res) {
      res.json(await parentService.listParents(req.user.schoolId, req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/school/students/:id/family',
    roles: admin,
    validate: { params: idParams },
    async handler(req, res) {
      res.json(await parentService.getFamily(req.user.schoolId, req.valid.params.id));
    },
  },
  {
    method: 'POST',
    path: '/school/students/:id/parents',
    roles: admin,
    validate: { params: idParams, body: linkParentBody },
    async handler(req, res) {
      res.status(201).json(await parentService.linkParent(auditContext(req), req.user.schoolId, req.valid.params.id, req.valid.body));
    },
  },
  {
    method: 'DELETE',
    path: '/school/students/:id/parents/:parentId',
    roles: admin,
    validate: { params: parentParams },
    async handler(req, res) {
      const { id, parentId } = req.valid.params;
      await parentService.unlinkParent(auditContext(req), req.user.schoolId, id, parentId);
      res.status(204).end();
    },
  },
  {
    method: 'POST',
    path: '/school/students/:id/consent',
    roles: ['school_admin', 'parent'],
    validate: { params: idParams, body: consentBody },
    async handler(req, res) {
      await parentService.recordConsent(auditContext(req), req.user.schoolId, req.user, req.valid.params.id, req.valid.body);
      res.status(204).end();
    },
  },
  {
    method: 'GET',
    path: '/school/children',
    roles: parent,
    async handler(req, res) {
      res.json(await parentService.listChildren(req.user.schoolId, req.user));
    },
  },
  {
    method: 'GET',
    path: '/school/children/:id',
    roles: parent,
    validate: { params: idParams },
    async handler(req, res) {
      const term = await currentTerm(req.user.schoolId);
      res.json(await childService.getChild(req.school._id, req.user, req.valid.params.id, term));
    },
  },
  {
    method: 'GET',
    path: '/school/children/:id/report',
    roles: parent,
    validate: { params: idParams, query: childReportQuery },
    async handler(req, res) {
      res.json(await childService.getChildReport(req.school, req.user, req.valid.params.id, req.valid.query));
    },
  },
  {
    method: 'GET',
    path: '/school/announcements',
    roles: ['school_admin', 'teacher', 'parent'],
    validate: { query: pageQuery },
    async handler(req, res) {
      res.json(await announcementService.listAnnouncements(req.user.schoolId, req.user, req.valid.query));
    },
  },
  {
    method: 'POST',
    path: '/school/announcements',
    roles: admin,
    validate: { body: announcementBody },
    async handler(req, res) {
      res.status(201).json(await announcementService.postAnnouncement(
        auditContext(req), req.user.schoolId, req.user, req.valid.body,
      ));
    },
  },
  {
    method: 'POST',
    path: '/school/announcements/:id/take-down',
    roles: admin,
    validate: { params: idParams },
    async handler(req, res) {
      await announcementService.takeDown(auditContext(req), req.user.schoolId, req.valid.params.id);
      res.status(204).end();
    },
  },
];
