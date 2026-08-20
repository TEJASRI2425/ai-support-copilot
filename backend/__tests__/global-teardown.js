// global-teardown.js — restore the shared DB to seed state after the suite
// (single provisioned database). Uses its OWN knex pool: every test file
// destroys the shared singleton in afterAll, so importing it here yields a
// dead pool ("Unable to acquire a connection").
require('dotenv').config();
const knex = require('knex');
const knexfile = require('../knexfile');
const { seed } = require('../seeds/seed');

// ticket_drafts first (it references tickets+users), then children before parents.
const TABLES = ['ticket_drafts', 'ticket_comments', 'tickets', 'analytics_snapshots', 'customers', 'users'];

module.exports = async function globalTeardown() {
  const db = knex({ ...knexfile[process.env.NODE_ENV === 'test' ? 'test' : 'development'] });
  try {
    for (const table of TABLES) {
      await db(table).del();
    }
    await seed(db);
    console.log('[teardown] DB restored to seed state');
  } catch (err) {
    console.error('[teardown] reset failed:', err.message);
  } finally {
    await db.destroy();
  }
};
