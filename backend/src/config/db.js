// Singleton Knex instance. Services import THIS, never construct their own connection.
const knex = require('knex');
const knexfile = require('../../knexfile');

const env = process.env.NODE_ENV === 'test' ? 'test' : (process.env.NODE_ENV || 'development');
const db = knex(knexfile[env]);

module.exports = db;
