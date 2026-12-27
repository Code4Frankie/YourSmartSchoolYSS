/** An error that is safe to show to the person using the app. */
export class AppError extends Error {
  constructor(status, errorCode, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

export const badRequest = (message, code = 'INVALID_REQUEST') => new AppError(400, code, message);
export const notFound = (message = 'We could not find that.') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (message) => new AppError(409, 'ALREADY_EXISTS', message);
export const forbidden = () => new AppError(403, 'NOT_ALLOWED', 'You do not have permission to do that.');
export const signInRequired = () => new AppError(401, 'SIGN_IN_REQUIRED', 'Please sign in to continue.');

export const isDuplicateKey = (err) => err?.code === 11000;
