// users.routes.js — thin: parse → service → respond.
const express = require('express');
const userService = require('../services/users.service');
const { oneOf, isNonEmptyString } = require('../middleware/validate');
const { badRequest } = require('../middleware/error');
const { ROLES } = require('../constants');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    let role;
    if (req.query.role !== undefined) {
      if (!oneOf(ROLES)(req.query.role)) {
        throw badRequest(`role must be one of: ${ROLES.join(', ')}`);
      }
      role = req.query.role;
    }
    res.json({ data: await userService.listUsers({ role }) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    res.json(await userService.getUserById(id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
