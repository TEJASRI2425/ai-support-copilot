// server.js — app factory. Exported so tests import the app without binding a port.
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { errorMiddleware } = require('./middleware/errorMiddleware');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', routes);

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found', code: 'not_found' });
  });

  app.use(errorMiddleware);
  return app;
}

module.exports = createApp;
