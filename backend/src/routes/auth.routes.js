// auth.routes.js — login / logout / me.
const express = require('express');
const authService = require('../services/auth.service');
const usersService = require('../services/users.service');
const { requireAuth } = require('../middleware/auth.middleware');
const { badRequest } = require('../middleware/error');
const { isNonEmptyString } = require('../middleware/validate');

// In-memory login rate limiter: max 5 failures per email+IP per 15 min window.
// Single-instance deployment → in-memory is adequate; swap for Redis if we scale out.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const attempts = new Map(); // key -> { count, resetAt }

function pruneExpired(now) {
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}

function loginRateLimiter(req, res, next) {
  const email = ((req.body && req.body.email) || '').toLowerCase();
  const key = `${email}|${req.ip}`;
  const now = Date.now();
  pruneExpired(now);
  const entry = attempts.get(key);
  if (entry && entry.count >= MAX_FAILURES) {
    res.set('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
    return res.status(429).json({
      error: 'Too many failed login attempts. Try again later.',
      code: 'rate_limited',
    });
  }
  res.locals.rateKey = key;
  next();
}

function recordFailure(key) {
  if (!key) return;
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

const router = express.Router();

const SESSION_TTL = Number(process.env.SESSION_TTL_SECONDS || 43200);
const cookieOpts = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_TTL * 1000,
};

router.post('/login', loginRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
      throw badRequest('email and password are required');
    }
    const user = await authService.login(email.trim().toLowerCase(), password);
    const token = authService.signSession(user);
    res.cookie('session', token, cookieOpts);
    res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch (err) {
    if (err && err.statusCode === 401) recordFailure(res.locals.rateKey);
    next(err);
  }
});

router.post('/logout', requireAuth, (req, res) => {
  res.clearCookie('session', { ...cookieOpts, maxAge: undefined });
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res, next) => {
  // Fresh profile (incl. email) via the users service — routes never touch the db.
  try {
    const user = await usersService.getUserById(req.user.id);
    res.json(user);
  } catch (err) {
    // Stale token for a deleted/missing user → treat as unauthenticated.
    if (err && err.statusCode === 404) {
      return res.status(401).json({ error: 'Session user no longer exists', code: 'unauthenticated' });
    }
    next(err);
  }
});

module.exports = router;
