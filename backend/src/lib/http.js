class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 4 does not catch rejected promises on its own.
const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);

module.exports = { HttpError, handle };
