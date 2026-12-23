const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const log = require('./lib/log');
const { HttpError } = require('./lib/http');

module.exports = function createApp({ authLimit = 20 } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());

  // A browser's origin never ends with a slash, so drop one if the setting has it.
  const origins = [process.env.FRONTEND_URL, process.env.CLIENT_URL].filter(Boolean).map((url) => url.replace(/\/+$/, ''));
  if (process.env.NODE_ENV !== 'production') origins.push('http://localhost:8080', 'http://localhost:5173');
  // Unknown origins simply get no CORS headers, so the browser blocks them.
  app.use(cors({ origin: origins }));

  app.use((req, res, next) => {
    req.id = crypto.randomUUID();
    const start = Date.now();
    res.on('finish', () =>
      log('info', 'request', { id: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start }),
    );
    next();
  });

  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false }));
  // The signature is over the exact bytes, so this route reads the body before the JSON parser.
  app.post('/api/v1/payments/webhook', express.raw({ type: 'application/json', limit: '100kb' }), require('./routes/webhook'));
  // Only this one request carries a photo, so only it may be large.
  app.post('/api/v1/garages/:garageId/jobs/:jobId/extras', express.json({ limit: '400kb' }));
  app.use(express.json({ limit: '20kb' }));

  app.get('/health', (req, res) => {
    const up = mongoose.connection.readyState === 1;
    res.status(up ? 200 : 503).json({ ok: up });
  });

  app.use('/api/v1/auth', require('./routes/auth')({ authLimit }));
  app.use('/api/v1/garages/:garageId/jobs', require('./routes/desk'));
  app.use('/api/v1/garages', require('./routes/garages'));
  app.use('/api/v1/jobs', require('./routes/jobs'));
  app.use('/api/v1/vehicles', require('./routes/vehicles'));
  app.use('/api/v1/admin', require('./routes/admin'));

  app.use((req, res) => res.status(404).json({ message: 'We couldn’t find that. Refresh the page and try again.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
    if (err.code === 11000) return res.status(409).json({ message: 'That has already been added.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'The request could not be read. Refresh the page and try again.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'That is too large to send. Use a smaller photo or less text.' });
    log('error', 'unhandled', { id: req.id, error: err.stack });
    res.status(500).json({ message: 'Something broke on our side. Wait a minute and try again.' });
  });

  return app;
};
