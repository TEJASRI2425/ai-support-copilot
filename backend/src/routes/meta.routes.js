// meta.routes.js — thin: enums come from constants, counts from the service.
const express = require('express');
const metaService = require('../services/meta.service');
const {
  ROLES, TICKET_CATEGORIES, TICKET_STATUSES, TICKET_PRIORITIES, COMMENT_VISIBILITIES,
} = require('../constants');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const counts = await metaService.getMeta();
    res.json({
      enums: {
        roles: ROLES,
        ticket_categories: TICKET_CATEGORIES,
        ticket_statuses: TICKET_STATUSES,
        ticket_priorities: TICKET_PRIORITIES,
        comment_visibilities: COMMENT_VISIBILITIES,
      },
      counts,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
