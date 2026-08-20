// global-setup.js — migrate + reset the database before the test suite runs.
// Uses the TEST-ONLY reset helper (truncate + seed) so suites start from the
// canonical seed state. seed.js itself is insert-only-if-empty.
require('dotenv').config();
const path = require('path');
const db = require('../src/config/db');
const { resetDb } = require('./helpers/resetDb');

module.exports = async function globalSetup() {
  const { execSync } = require('child_process');
  execSync('npx knex migrate:latest --env test', { cwd: path.resolve(__dirname, '..'), stdio: 'inherit' });
  await resetDb();
  await db.destroy();
};
