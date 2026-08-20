// Typed application error. Services throw these; the error middleware maps them to HTTP.
class AppError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || 'app_error';
    this.isAppError = true;
  }
}

const notFound = (what = 'Resource') => new AppError(404, `${what} not found`, 'not_found');
const badRequest = (message) => new AppError(400, message, 'bad_request');
const conflict = (message) => new AppError(409, message, 'conflict');

module.exports = { AppError, notFound, badRequest, conflict };
