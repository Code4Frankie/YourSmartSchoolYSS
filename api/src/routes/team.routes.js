import { auditContext } from '../middleware/requestContext.js';
import { accountSummary } from '../services/accountService.js';
import { quietly, raiseAlert } from '../services/alertService.js';
import * as teamService from '../services/teamService.js';
import { idParams } from '../validators/common.js';
import { addMemberBody, changeRoleBody } from '../validators/team.validator.js';
import { accountStatusBody } from '../validators/user.validator.js';

const roles = ['platform_admin'];
/** The other super admins see this, so a change nobody expected is noticed. */
const tellOthers = (req) => quietly(req, raiseAlert(req.log, { kind: 'team_changed', key: req.requestId, sourceRef: req.sourceRef }));

export const teamRoutes = [
  {
    method: 'GET',
    path: '/platform/team',
    roles,
    async handler(req, res) {
      res.json({ team: (await teamService.listTeam()).map(accountSummary) });
    },
  },
  {
    method: 'POST',
    path: '/platform/team',
    roles,
    validate: { body: addMemberBody },
    async handler(req, res) {
      const { member, temporaryPassword } = await teamService.addTeamMember(auditContext(req), req.valid.body);
      await tellOthers(req);
      res.status(201).json({ member: accountSummary(member), temporaryPassword });
    },
  },
  {
    method: 'PATCH',
    path: '/platform/team/:id/role',
    roles,
    validate: { params: idParams, body: changeRoleBody },
    async handler(req, res) {
      const member = await teamService.changeRole(auditContext(req), req.valid.params.id, req.valid.body.role);
      await tellOthers(req);
      res.json({ member: accountSummary(member) });
    },
  },
  {
    method: 'PATCH',
    path: '/platform/team/:id/status',
    roles,
    validate: { params: idParams, body: accountStatusBody },
    async handler(req, res) {
      const user = await teamService.setTeamStatus(auditContext(req), req.valid.params.id, req.valid.body.status);
      await tellOthers(req);
      res.json({ user: accountSummary(user) });
    },
  },
  {
    method: 'POST',
    path: '/platform/team/:id/reset-password',
    roles,
    validate: { params: idParams },
    async handler(req, res) {
      const temporaryPassword = await teamService.resetTeamPassword(auditContext(req), req.valid.params.id);
      await tellOthers(req);
      res.json({ temporaryPassword });
    },
  },
  {
    method: 'POST',
    path: '/platform/team/:id/two-step/off',
    roles,
    validate: { params: idParams },
    async handler(req, res) {
      const user = await teamService.removeTeamTwoStep(auditContext(req), req.valid.params.id);
      await tellOthers(req);
      res.json({ user: accountSummary(user) });
    },
  },
];
