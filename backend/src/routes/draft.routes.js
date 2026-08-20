// draft.routes.js — draft-level actions: fetch/approve/reject/send by draft id.
const express = require('express');
const draftService = require('../services/draft.service');
const { requireAuth, requireRole } = require('../middleware/auth.middleware');
const { badRequest } = require('../middleware/error');
const { isPositiveIntString } = require('../middleware/validate');

const router = express.Router();

router.use(requireAuth);

// GET /api/drafts/:draftId
router.get('/:draftId', async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.draftId)) throw badRequest('draftId must be a positive integer');
    const draft = await draftService.getDraftById(Number(req.params.draftId));
    await draftService.assertTicketAccess(req.user.id, req.user.role, draft.ticket_id);
    res.json(draft);
  } catch (err) {
    next(err);
  }
});

// POST /api/drafts/:draftId/approve — body: { edited: bool, edited_reply?: string }
router.post('/:draftId/approve', requireRole('support_engineer', 'admin'), async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.draftId)) throw badRequest('draftId must be a positive integer');
    const draftId = Number(req.params.draftId);
    const draft = await draftService.getDraftById(draftId); // for access check
    await draftService.assertTicketAccess(req.user.id, req.user.role, draft.ticket_id);

    const body = req.body || {};
    if (body.edited !== undefined && typeof body.edited !== 'boolean') {
      throw badRequest('edited must be a boolean');
    }

    const updated = await draftService.approveDraft(draftId, req.user.id, {
      edited: body.edited === true,
      edited_reply: body.edited_reply,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// POST /api/drafts/:draftId/reject — body: { reason: string }
router.post('/:draftId/reject', requireRole('support_engineer', 'admin'), async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.draftId)) throw badRequest('draftId must be a positive integer');
    const draftId = Number(req.params.draftId);
    const draft = await draftService.getDraftById(draftId);
    await draftService.assertTicketAccess(req.user.id, req.user.role, draft.ticket_id);

    const updated = await draftService.rejectDraft(draftId, req.user.id, {
      reason: (req.body || {}).reason,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// POST /api/drafts/:draftId/send — explicit engineer action; only approved drafts
router.post('/:draftId/send', requireRole('support_engineer', 'admin'), async (req, res, next) => {
  try {
    if (!isPositiveIntString(req.params.draftId)) throw badRequest('draftId must be a positive integer');
    const draftId = Number(req.params.draftId);
    const draft = await draftService.getDraftById(draftId);
    await draftService.assertTicketAccess(req.user.id, req.user.role, draft.ticket_id);

    const updated = await draftService.sendDraft(draftId, req.user.id);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
