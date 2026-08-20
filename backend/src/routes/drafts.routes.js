// drafts.routes.js — thin controllers for the AI draft lifecycle.
const express = require('express');
const draftService = require('../services/draft.service');
const { requireAuth, requireRole } = require('../middleware/auth.middleware');
const { badRequest } = require('../middleware/error');
const { isPositiveIntString } = require('../middleware/validate');

const router = express.Router();

// All draft routes require an authenticated engineer/admin.
router.use(requireAuth);

// POST /api/tickets/:id/drafts — generate a pending AI draft
router.post('/:id/drafts', requireRole('support_engineer', 'admin'), async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.id)) throw badRequest('id must be a positive integer');
    const draft = await draftService.generateTicketDraft(
      Number(req.params.id), req.user.id, req.user.role,
    );
    res.status(201).json(draft);
  } catch (err) {
    next(err);
  }
});

// GET /api/tickets/:id/drafts — list drafts for a ticket
router.get('/:id/drafts', async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.id)) throw badRequest('id must be a positive integer');
    const ticketId = Number(req.params.id);

    // Access check mirrors the generate path: engineers only own/unassigned tickets.
    await draftService.assertTicketAccess(req.user.id, req.user.role, ticketId);

    res.json({ data: await draftService.listDrafts(ticketId) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
