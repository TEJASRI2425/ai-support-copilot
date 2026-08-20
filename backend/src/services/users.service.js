// users.service.js — ALL user data access.
const db = require('../config/db');
const { notFound } = require('../middleware/error');
const { oneOf } = require('../middleware/validate');
const { ROLES } = require('../constants');

async function listUsers({ role } = {}) {
  const query = db('users').select(
    'id', 'name', 'email', 'role', 'created_at', 'updated_at',
  );
  if (role) query.where('role', role);
  return query.orderBy('id');
}

async function getUserById(id) {
  const [user] = await db('users')
    .select('id', 'name', 'email', 'role', 'created_at', 'updated_at')
    .where('id', id);
  if (!user) throw notFound('User');
  return user;
}

async function createUser({ name, email, role }) {
  if (role !== undefined && !oneOf(ROLES)(role)) {
    throw notFound('User'); // unreachable via routes; defensive
  }
  try {
    const [id] = await db('users').insert({ name, email, role: role || 'support_engineer' });
    return getUserById(id);
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const { conflict } = require('../middleware/error');
      throw conflict('A user with that email already exists');
    }
    throw err;
  }
}

module.exports = { listUsers, getUserById, createUser };
