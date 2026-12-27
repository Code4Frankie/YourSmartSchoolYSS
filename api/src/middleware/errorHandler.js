import { describeError } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

const BODY_ERRORS = {
  'entity.parse.failed': [400, 'INVALID_REQUEST', 'We could not read that request.'],
  'entity.too.large': [413, 'TOO_LARGE', 'That request is too large.'],
};

/** Every error leaves here in one shape: { errorCode, message }. */
export function errorHandler(logger) {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof AppError) {
      return res.status(err.status).json({ errorCode: err.errorCode, message: err.message });
    }
    if (BODY_ERRORS[err.type]) {
      const [status, errorCode, message] = BODY_ERRORS[err.type];
      return res.status(status).json({ errorCode, message });
    }
    // Other malformed requests, such as a badly encoded address.
    if (err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ errorCode: 'INVALID_REQUEST', message: 'We could not read that request.' });
    }

    logger.error({ requestId: req.requestId, route: req.routePattern, err: describeError(err) }, 'unexpected error');
    return res.status(500).json({
      errorCode: 'SERVER_ERROR',
      message: 'Something went wrong on our side. Please try again.',
    });
  };
}
