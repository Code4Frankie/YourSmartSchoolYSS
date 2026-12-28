import Joi from 'joi';
import { notFound } from '../utils/errors.js';

const HELLO = 'Hello YourSmartSchool Support, I would like to add my school and I need some help.';

/**
 * Support by WhatsApp. The numbers are settings of the API. The web app only
 * knows how many there are, so no page, file or repository shows them. Anyone
 * who opens a chat does learn the number: WhatsApp needs it.
 */
export const supportRoutes = [
  {
    method: 'GET',
    path: '/support',
    public: true,
    async handler(req, res, env) {
      res.json({ chats: env.supportChats.length, joining: env.signupsOpen, email: Boolean(env.emailProvider) });
    },
  },
  {
    method: 'GET',
    path: '/support/:number/chat',
    public: true,
    validate: { params: Joi.object({ number: Joi.number().integer().min(1).max(4).required() }) },
    async handler(req, res, env) {
      const chat = env.supportChats[req.valid.params.number - 1];
      if (!chat) throw notFound();
      res.redirect(302, `https://wa.me/${chat}?text=${encodeURIComponent(HELLO)}`);
    },
  },
];
