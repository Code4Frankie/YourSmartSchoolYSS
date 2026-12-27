import Joi from 'joi';
import { badRequest, notFound } from '../utils/errors.js';
import { describeProblems } from '../validators/common.js';

const NOTHING = Joi.object({});
const OPTIONS = { abortEarly: false, allowUnknown: false, convert: true };

/**
 * Checks params, query and body (each must be empty unless the route says
 * otherwise), and puts the checked copies on req.valid.
 * Handlers read only req.valid. Unknown fields are refused, and a badly
 * formed id in the address is answered like a record that does not exist.
 */
export function validate({ params = NOTHING, query = NOTHING, body = NOTHING } = {}) {
  return (req, res, next) => {
    req.valid = {};
    for (const [part, schema] of Object.entries({ params, query, body })) {
      const { value, error } = schema.validate(req[part] ?? {}, OPTIONS);
      if (error) {
        const badId = part !== 'body' && error.details.every((d) => d.type === 'id.invalid');
        return next(badId ? notFound() : badRequest(describeProblems(error.details)));
      }
      req.valid[part] = value;
    }
    return next();
  };
}
