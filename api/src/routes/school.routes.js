import * as schoolService from '../services/schoolService.js';

export const schoolRoutes = [
  {
    method: 'GET',
    path: '/school/dashboard',
    roles: ['school_admin'],
    async handler(req, res) {
      res.json(await schoolService.getDashboard(req.school));
    },
  },
];
