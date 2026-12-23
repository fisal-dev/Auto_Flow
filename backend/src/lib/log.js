module.exports = function log(level, message, fields = {}) {
  if (process.env.NODE_ENV === 'test') return;
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level, message, ...fields })}\n`);
};
