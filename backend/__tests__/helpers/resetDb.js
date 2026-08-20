// resetDb.js — TEST-ONLY hard reset to seed state (truncates + reseeds).
// Lives in __tests__/helpers (NOT seeds/ — knex seed:run would execute it).
// Invoked explicitly by global-setup.js / global-teardown.js.
const path = require('path');

const db = require('../../src/config/db');
const { seed } = require('../../seeds/seed');

// ticket_drafts first (it references tickets+users), then children before parents.
const TABLES = ['ticket_drafts', 'ticket_comments', 'tickets', 'analytics_snapshots', 'customers', 'users'];

async function resetDb() {
  for (const table of TABLES) {
    await db(table).del();
  }
  await seed(db);
}

module.exports = { resetDb };
