// analytics.routes.js — thin.
const express = require('express');
const analyticsService = require('../services/analytics.service');
const { isPositiveIntString } = require('../middleware/validate');
const { badRequest } = require('../middleware/error');

const router = express.Router();

router.get('/snapshots/latest', async (req, res, next) => {
  try {
    res.json(await analyticsService.getLatestSnapshot());
  } catch (err) {
    next(err);
  }
});

router.get('/snapshots', async (req, res, next) => {
  try {
    if (req.query.limit !== undefined && !isPositiveIntString(req.query.limit)) {
      throw badRequest('limit must be a positive integer');
    }
    res.json({ data: await analyticsService.listSnapshots({ limit: req.query.limit }) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
