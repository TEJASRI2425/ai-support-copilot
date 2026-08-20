// health.routes.js — thin: service probe → response.
const express = require('express');
const healthService = require('../services/health.service');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const database = await healthService.checkDatabase();
    res.json({ status: 'ok', database, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
