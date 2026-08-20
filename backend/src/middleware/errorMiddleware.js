// Centralized error middleware: maps AppError → JSON; hides unknown errors.
function errorMiddleware(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err && err.isAppError) {
    return res.status(err.statusCode).json({ error: err.message, code: err.code });
  }
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(400).json({ error: 'Invalid JSON body', code: 'bad_request' });
  }
  console.error('[unhandled]', err);
  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = { errorMiddleware };
