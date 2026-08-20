// customers.routes.js — thin: parse → service → respond.
const express = require('express');
const customerService = require('../services/customers.service');
const { badRequest } = require('../middleware/error');

const router = express.Router();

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
