// auth.service.js — credential verification and session token issuing.
// Data access for the users table stays in users.service; this service owns
// hashing, verification, and JWT signing.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { badRequest, conflict } = require('../middleware/error');

const SESSION_TTL = Number(process.env.SESSION_TTL_SECONDS || 43200); // 12h default
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);

// ---- Password hashing (bcrypt, cost 12) ----
// bcrypt is purpose-built for passwords: per-user salt, deliberately slow
// (cost factor 12 ≈ ~250ms per hash on this hardware) so leaked hashes are
// expensive to brute-force. Fast hashes (SHA-256/MD5) are GPU-crackable;
// argon2 is equally good but adds a native build dependency for no gain here.
async function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

// ---- Login ----
// Generic 401 message for unknown email AND wrong password (no user enumeration).
// Precomputed dummy hash — compared against when the email is unknown so
// response timing can't reveal whether an account exists (~same bcrypt cost).
const DUMMY_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7ZDZQpXk0XgVVUVu3DbLbTqPZC4BzGe';

async function login(email, password) {
  const [user] = await db('users')
    .select('id', 'name', 'email', 'role', 'password_hash')
    .where('email', email)
    .limit(1);
  // Always run bcrypt.compare (real or dummy) → constant-ish time for both branches.
  const ok = await verifyPassword(password, user && user.password_hash ? user.password_hash : DUMMY_HASH);
  if (!user || !user.password_hash || !ok) throw authFail();
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function authFail() {
  // Local require to avoid a cycle with error.js helpers.
  const { AppError } = require('../middleware/error');
  return new AppError(401, 'Invalid email or password', 'invalid_credentials');
}

// ---- Session tokens ----
function signSession(user) {
  const payload = { sub: user.id, role: user.role, name: user.name };
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: SESSION_TTL,
    issuer: 'ai-support-copilot',
  });
}

function verifySession(token) {
  try {
    return jwt.verify(token, process.env.JWT_SECRET, { issuer: 'ai-support-copilot' });
  } catch (_) {
    return null;
  }
}

module.exports = {
  hashPassword, verifyPassword, login, signSession, verifySession,
};
