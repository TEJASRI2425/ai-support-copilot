// Env-driven Knex config. All values come from process.env — never hardcoded.
require('dotenv').config();

const common = {
  client: 'mysql2',
  connection: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
  },
  migrations: { directory: `${__dirname}/migrations` },
  seeds: { directory: `${__dirname}/seeds` },
  pool: { min: 0, max: 8 },
};

module.exports = {
  development: common,
  production: common,
  // The provisioned MySQL user has privileges on ONE database only, so tests
  // run against the same DB with truncate+reseed isolation (seeds are idempotent).
  test: common,
};
