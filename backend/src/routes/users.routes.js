// users.routes.js — user management (admin only) + self lookup.
const express = require('express');
const userService = require('../services/users.service');
const { requireAuth, requireRole } = require('../middleware/auth.middleware');
const { badRequest, forbidden } = require('../middleware/error');
const { isNonEmptyString } = require('../middleware/validate');
const { ROLES } = require('../constants');

const router = express.Router();

// GET /api/users — admin only (directory listing).
router.get('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    res.json({ data: await userService.listUsers({ role: req.query.role }) });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/me — any authenticated user (self).
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    res.json(await userService.getUserById(req.user.id));
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:id — admin only.
router.get('/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    res.json(await userService.getUserById(id));
  } catch (err) {
    next(err);
  }
});

// POST /api/users — admin only.
router.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const missing = [];
    if (!isNonEmptyString(body.name)) missing.push('name');
    if (!isNonEmptyString(body.email)) missing.push('email');
    if (typeof body.password !== 'string' || body.password.length < 8) {
      missing.push('password (min 8 chars)');
    }
    if (missing.length > 0) {
      throw badRequest(`Missing or invalid required field(s): ${missing.join(', ')}`);
    }
    if (body.role !== undefined && !ROLES.includes(body.role)) {
      throw badRequest(`role must be one of: ${ROLES.join(', ')}`);
    }
    const user = await userService.createUser({
      name: body.name,
      email: body.email,
      role: body.role,
      password: body.password,
    });
    res.status(201).json(user);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/:id — admin only. Guards: cannot change own role (self-demote lockout).
router.patch('/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    const body = req.body || {};

    if (body.role !== undefined && body.role !== 'admin' && id === req.user.id) {
      throw forbidden('You cannot change your own role');
    }
    if (body.email !== undefined) throw badRequest('email cannot be changed');

    const allowed = ['name', 'role', 'password'];
    const patch = {};
    for (const key of allowed) {
      if (body[key] !== undefined) patch[key] = body[key];
    }

    const user = await userService.updateUser(id, patch);
    res.json(user);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
