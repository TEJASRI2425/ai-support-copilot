// global-setup.js — migrate + seed the database before the test suite runs.
const path = require('path');
const { execSync } = require('child_process');

module.exports = async function globalSetup() {
  const cwd = path.resolve(__dirname, '..');
  execSync('npx knex migrate:latest --env test', { cwd, stdio: 'inherit' });
  execSync('npx knex seed:run --env test', { cwd, stdio: 'inherit' });
};
