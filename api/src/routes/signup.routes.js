import { auditContext } from '../middleware/requestContext.js';
import { schoolSummary } from '../services/platformService.js';
import { checkWaitingSchools, emailSchoolRequest, quietly } from '../services/alertService.js';
import * as signupService from '../services/signupService.js';
import { idParams } from '../validators/common.js';
import { approveBody, listSignupsQuery, referenceBody, signupBody } from '../validators/signup.validator.js';

const LOOK = ['platform_admin', 'platform_schools', 'platform_support'];
const CHANGE = ['platform_admin', 'platform_schools'];

export const signupRoutes = [
  {
    method: 'POST',
    path: '/signups',
    public: true,
    limitSignups: true,
    validate: { body: signupBody },
    async handler(req, res, env) {
      const reference = await signupService.requestSchool(env, auditContext(req), req.valid.body);
      await quietly(req, checkWaitingSchools(req.log));
      emailSchoolRequest();
      res.status(201).json({ reference });
    },
  },
  {
    method: 'POST',
    path: '/signups/status', // the code goes in the body, so no log or history holds it
    public: true, // a code cannot be guessed, so the general limit is enough
    validate: { body: referenceBody },
    async handler(req, res) {
      res.json(await signupService.readAnswer(req.valid.body.reference));
    },
  },
  {
    method: 'GET',
    path: '/platform/signups',
    roles: LOOK,
    validate: { query: listSignupsQuery },
    async handler(req, res) {
      res.json(await signupService.listRequests(req.valid.query));
    },
  },
  {
    method: 'POST',
    path: '/platform/signups/:id/approve',
    roles: CHANGE,
    validate: { params: idParams, body: approveBody },
    async handler(req, res) {
      const school = await signupService.approveRequest(auditContext(req), req.valid.params.id, req.valid.body);
      res.status(201).json({ school: schoolSummary(school) });
    },
  },
  {
    method: 'POST',
    path: '/platform/signups/:id/decline',
    roles: CHANGE,
    validate: { params: idParams },
    async handler(req, res) {
      await signupService.declineRequest(auditContext(req), req.valid.params.id);
      res.status(204).end();
    },
  },
];
