/**
 * Catches anything thrown or rejected in a route handler (via
 * express-async-errors) and returns a safe, generic response — never a
 * stack trace or raw database error to the client.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // A malformed ObjectId in a URL (e.g. /students/not-an-id) is a client
  // mistake, not a server fault — answer it the same as "not found".
  if (err.name === 'CastError') {
    return res.status(404).json({ error: 'Not found.' });
  }
  // Mongoose schema validation failures (e.g. bad enum value).
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: 'Invalid request.' });
  }

  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

module.exports = errorHandler;
