// global-teardown.js — restore the shared DB to seed state after the suite
// (single provisioned database; tests truncate+reseed in setup).
const path = require('path');
const { execSync } = require('child_process');

module.exports = async function globalTeardown() {
  const cwd = path.resolve(__dirname, '..');
  try {
    execSync('npx knex seed:run --env test', { cwd, stdio: 'ignore' });
  } catch (err) {
    console.error('[teardown] reseed failed:', err.message);
  }
};
