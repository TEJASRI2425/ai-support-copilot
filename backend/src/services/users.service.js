// users.service.js — ALL user data access.
const db = require('../config/db');
const { notFound, badRequest, conflict } = require('../middleware/error');
const { oneOf } = require('../middleware/validate');
const { ROLES } = require('../constants');
const authService = require('./auth.service');

// Public projection — password_hash NEVER leaves this service.
const PUBLIC_COLUMNS = ['id', 'name', 'email', 'role', 'created_at', 'updated_at'];

async function listUsers({ role } = {}) {
  if (role !== undefined && !oneOf(ROLES)(role)) {
    throw badRequest(`role must be one of: ${ROLES.join(', ')}`);
  }
  const query = db('users').select(PUBLIC_COLUMNS);
  if (role) query.where('role', role);
  return query.orderBy('id');
}

async function getUserById(id) {
  const [user] = await db('users').select(PUBLIC_COLUMNS).where('id', id);
  if (!user) throw notFound('User');
  return user;
}

async function createUser({ name, email, role, password }) {
  if (role !== undefined && !oneOf(ROLES)(role)) {
    throw badRequest(`role must be one of: ${ROLES.join(', ')}`);
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw badRequest('password must be a string of at least 8 characters');
  }
  try {
    const [id] = await db('users').insert({
      name,
      email: String(email).trim().toLowerCase(),
      role: role || 'support_engineer',
      password_hash: await authService.hashPassword(password),
    });
    return getUserById(id);
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      throw conflict('A user with that email already exists');
    }
    throw err;
  }
}

async function updateUser(id, patch) {
  const current = await getUserById(id); // 404 if missing
  const next = {};

  if (patch.name !== undefined) next.name = patch.name;
  if (patch.role !== undefined) {
    if (!oneOf(ROLES)(patch.role)) {
      throw badRequest(`role must be one of: ${ROLES.join(', ')}`);
    }
    next.role = patch.role;
  }
  if (patch.password !== undefined) {
    if (typeof patch.password !== 'string' || patch.password.length < 8) {
      throw badRequest('password must be a string of at least 8 characters');
    }
    next.password_hash = await authService.hashPassword(patch.password);
  }

  if (Object.keys(next).length === 0) throw badRequest('Empty update body');

  next.updated_at = db.fn.now();
  await db('users').where('id', id).update(next);
  return getUserById(id);
}

module.exports = { listUsers, getUserById, createUser, updateUser };
