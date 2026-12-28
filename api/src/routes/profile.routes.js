import { auditContext } from '../middleware/requestContext.js';
import * as profileService from '../services/profileService.js';
import { logoBody, profileBody } from '../validators/profile.validator.js';

const roles = ['school_admin'];

export const profileRoutes = [
  {
    method: 'GET',
    path: '/school/profile',
    roles: ['school_admin', 'teacher', 'parent'],
    async handler(req, res) {
      res.json(await profileService.readProfile(req.user));
    },
  },
  {
    method: 'PUT',
    path: '/school/profile',
    roles,
    validate: { body: profileBody },
    async handler(req, res) {
      res.json(await profileService.saveProfile(auditContext(req), req.user, req.valid.body));
    },
  },
  {
    method: 'PUT',
    path: '/school/logo',
    roles,
    validate: { body: logoBody },
    async handler(req, res) {
      res.json(await profileService.saveLogo(auditContext(req), req.user, Buffer.from(req.valid.body.png, 'base64')));
    },
  },
  {
    method: 'DELETE',
    path: '/school/logo',
    roles,
    async handler(req, res) {
      res.json(await profileService.removeLogo(auditContext(req), req.user));
    },
  },
];
