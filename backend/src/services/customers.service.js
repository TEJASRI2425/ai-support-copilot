// customers.service.js — ALL customer data access.
const db = require('../config/db');
const { notFound } = require('../middleware/error');

async function listCustomers() {
  return db('customers')
    .select('id', 'name', 'email', 'company', 'created_at', 'updated_at')
    .orderBy('id');
}

async function getCustomerById(id) {
  const [customer] = await db('customers')
    .select('id', 'name', 'email', 'company', 'created_at', 'updated_at')
    .where('id', id);
  if (!customer) throw notFound('Customer');
  return customer;
}

async function customerExists(id) {
  const [row] = await db('customers').where('id', id).select('id');
  return Boolean(row);
}

module.exports = { listCustomers, getCustomerById, customerExists };
