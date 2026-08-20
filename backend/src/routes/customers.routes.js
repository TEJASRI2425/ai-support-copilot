// customers.routes.js — authenticated read access (both roles).
const express = require('express');
const customerService = require('../services/customers.service');
const { requireAuth } = require('../middleware/auth.middleware');
const { badRequest } = require('../middleware/error');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    res.json({ data: await customerService.listCustomers() });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('id must be a positive integer');
    res.json(await customerService.getCustomerById(id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
