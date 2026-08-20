// server.js — app factory. Exported so tests import the app without binding a port.
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const routes = require('./routes');
const { errorMiddleware } = require('./middleware/errorMiddleware');
const { attachUser, requireCsrfHeader } = require('./middleware/auth.middleware');

// Same-origin via Caddy in production; allow the dev origin during vite dev server.
const allowedOrigin = process.env.CORS_ORIGIN || null;

function createApp() {
  const app = express();
  // Behind exactly one proxy hop (Caddy): trust its X-Forwarded-* headers so
  // req.ip is the real client IP — trusting MORE hops would let clients spoof
  // XFF to rotate login-rate-limit buckets.
  app.set('trust proxy', 1);
  if (allowedOrigin) {
    app.use(cors({ origin: allowedOrigin, credentials: true }));
  } else {
    app.use(cors()); // same-origin deploy; cookie auth unaffected by CORS reads
  }
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use(attachUser);
  app.use('/api', requireCsrfHeader, routes);

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found', code: 'not_found' });
  });

  app.use(errorMiddleware);
  return app;
}

module.exports = createApp;
