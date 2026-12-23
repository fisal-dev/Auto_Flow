require('dotenv').config();
const mongoose = require('mongoose');
const createApp = require('./app');
const log = require('./lib/log');
const demo = require('./lib/demo');

const uri = process.env.MONGODB_URI;
if (!uri) {
  log('error', 'MONGODB_URI is not set');
  process.exit(1);
}

mongoose
  .connect(uri)
  .then(() => {
    const port = process.env.PORT || 3000;
    createApp().listen(port, () => log('info', 'listening', { port }));
    // Keeps the sample garages present, and resets the demo once a day.
    const resetDemo = () => demo.ensure().catch((err) => log('error', 'demo reset failed', { error: err.message }));
    resetDemo();
    setInterval(resetDemo, 60 * 60 * 1000).unref();
  })
  .catch((err) => {
    log('error', 'database connection failed', { error: err.message });
    process.exit(1);
  });
