// tickets.routes.js — thin: parse → service → respond. NO direct db access here.
const express = require('express');
const ticketService = require('../services/tickets.service');
const { requireAuth } = require('../middleware/auth.middleware');
const {
  isNonEmptyString, requireEnumFields, isPositiveIntString,
} = require('../middleware/validate');
const { badRequest } = require('../middleware/error');
const {
  TICKET_CATEGORIES, TICKET_STATUSES, TICKET_PRIORITIES, COMMENT_VISIBILITIES,
} = require('../constants');

const router = express.Router();
router.use(requireAuth);

// GET /api/tickets?status=&category=&assignee_id=&customer_id=&q=&page=&per_page=
router.get('/', async (req, res, next) => {
  try {
    const {
      status, category, assignee_id, customer_id, q, page, per_page: perPage,
    } = req.query;

    if (page !== undefined && !isPositiveIntString(page)) {
      throw badRequest('page must be a positive integer');
    }
    if (perPage !== undefined && !isPositiveIntString(perPage)) {
      throw badRequest('per_page must be a positive integer');
    }

    // Engineers may only list within their scope; admin can also filter to others.
    const result = await ticketService.listTickets(
      { status, category, assignee_id, customer_id, q },
      { page, per_page: perPage },
      req.user,
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/tickets
router.post('/', async (req, res, next) => {
  try {
    const body = req.body || {};
    const missing = [];
    if (!isNonEmptyString(body.subject)) missing.push('subject');
    if (!isNonEmptyString(body.description)) missing.push('description');
    if (body.customer_id === undefined || !Number.isInteger(Number(body.customer_id))) {
      missing.push('customer_id (integer)');
    }
    if (missing.length > 0) {
      throw badRequest(`Missing or invalid required field(s): ${missing.join(', ')}`);
    }
    requireEnumFields(body, {
      category: TICKET_CATEGORIES,
      priority: TICKET_PRIORITIES,
    });

    const ticket = await ticketService.createTicket({
      subject: body.subject,
      description: body.description,
      category: body.category,
      priority: body.priority,
      external_source: body.external_source,
      external_id: body.external_id,
      customer_id: Number(body.customer_id),
      assignee_id: body.assignee_id !== undefined ? Number(body.assignee_id) : undefined,
    }, req.user);
    res.status(201).json(ticket);
  } catch (err) {
    next(err);
  }
});

// GET /api/tickets/:id — detail incl. comments
router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    res.json(await ticketService.getTicketDetail(id, req.user));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tickets/:id
router.patch('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');

    const body = req.body || {};
    requireEnumFields(body, {
      status: TICKET_STATUSES,
      category: TICKET_CATEGORIES,
      priority: TICKET_PRIORITIES,
    });
    if (body.assignee_id !== undefined && body.assignee_id !== null
        && !Number.isInteger(Number(body.assignee_id))) {
      throw badRequest('assignee_id must be an integer');
    }
    if (Object.keys(body).length === 0) throw badRequest('Empty update body');

    const allowed = ['status', 'category', 'priority', 'assignee_id'];
    const patch = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        patch[key] = key === 'assignee_id' && body[key] === null ? null : body[key];
      }
    }

    const ticket = await ticketService.updateTicket(id, patch, req.user);
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

// POST /api/tickets/:id/comments
router.post('/:id/comments', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    const body = req.body || {};
    requireStringBody(body);
    if (body.author_id === undefined || !Number.isInteger(Number(body.author_id))) {
      throw badRequest('author_id must be an integer');
    }
    // Comment author defaults to the session user; explicit author must match session
    // (engineers can't forge comments as someone else).
    if (Number(body.author_id) !== req.user.id) {
      throw badRequest('author_id must match the authenticated user');
    }
    requireEnumFields(body, { visibility: COMMENT_VISIBILITIES });

    const comment = await ticketService.addComment(id, {
      author_id: req.user.id,
      body: body.body,
      visibility: body.visibility,
    }, req.user);
    res.status(201).json(comment);
  } catch (err) {
    next(err);
  }
});

function requireStringBody(body) {
  if (!isNonEmptyString(body.body)) {
    throw badRequest('Missing or empty required field: body');
  }
}

module.exports = router;
