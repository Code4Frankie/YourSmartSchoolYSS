import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { mongoose } from './config/database.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { requestContext } from './middleware/requestContext.js';
import { useEmail } from './services/emailService.js';
import { buildRouter } from './routes/index.js';

// A key that could change how objects behave never belongs in a request.
function refuseUnsafeKeys(key, value) {
  if (key === '__proto__') throw new SyntaxError('unsafe key');
  return value;
}

export function createApp({ env, logger }) {
  const app = express();
  useEmail(env, logger);
  app.set('trust proxy', env.trustProxyHops);
  app.disable('x-powered-by');

  app.use(requestContext(env, logger));
  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins, exposedHeaders: ['X-Request-Id'], maxAge: 600 }));

  app.use('/health', apiLimiter(env));
  // The server is up. Says so plainly when demo mode is on.
  app.get('/health', (req, res) => {
    req.routePattern = '/health';
    res.json({ status: 'ok', demoMode: env.demoMode });
  });
  // The server can also reach its database.
  app.get('/health/ready', (req, res) => {
    req.routePattern = '/health/ready';
    const ready = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });

  app.use('/api/v1', apiLimiter(env), express.json({ limit: '256kb', reviver: refuseUnsafeKeys }), (req, res, next) => {
    // Answers hold personal data, so no browser or proxy may keep them.
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, buildRouter(env));

  app.use((req, res) => res.status(404).json({ errorCode: 'NOT_FOUND', message: 'We could not find that.' }));
  app.use(errorHandler(logger));
  return app;
}
