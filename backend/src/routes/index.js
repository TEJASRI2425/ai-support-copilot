// routes/index.js — mounts all routers under /api.
const express = require('express');

const router = express.Router();

router.use('/health', require('./health.routes'));
router.use('/meta', require('./meta.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./users.routes'));
router.use('/customers', require('./customers.routes'));
router.use('/tickets', require('./tickets.routes'));
router.use('/tickets', require('./drafts.routes')); // POST/GET /:id/drafts
router.use('/tickets', require('./import.routes')); // POST /import (admin)
router.use('/drafts', require('./draft.routes')); // /:draftId/{approve,reject,send}
router.use('/analytics', require('./analytics.routes'));

module.exports = router;
