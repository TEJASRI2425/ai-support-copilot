// health.service.js — DB connectivity probe, kept out of the route per patterns.md.
const db = require('../config/db');

async function checkDatabase() {
  await db.raw('SELECT 1');
  return 'connected';
}

module.exports = { checkDatabase };
