// auth.middleware.js — session extraction, role guards, CSRF check.
//
// Session rides an httpOnly SameSite=Lax cookie. Because browsers auto-send
// cookies on cross-site *top-level navigations* (Lax), mutating verbs get a
// CSRF check: requests must carry the X-Requested-With header, which plain
// HTML forms/other sites cannot set. Same-origin fetch() adds it explicitly.

function extractSession(req) {
  const token = (req.cookies && req.cookies.session) || null;
  if (!token) return null;
  const auth = require('../services/auth.service');
  const claims = auth.verifySession(token);
  if (!claims) return null;
  return { id: claims.sub, role: claims.role, name: claims.name };
}

// Populates req.user when a valid session exists; never rejects.
function attachUser(req, res, next) {
  req.user = extractSession(req);
  next();
}

// Rejects 401 when no session.
function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required', code: 'unauthenticated' });
  }
  next();
}

// Rejects 403 when the session role is not allowed.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required', code: 'unauthenticated' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions', code: 'forbidden' });
    }
    next();
  };
}

// CSRF guard for cookie-authenticated mutations.
function requireCsrfHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') === 'XMLHttpRequest') return next();
  return res.status(403).json({ error: 'Missing CSRF header', code: 'csrf' });
}

module.exports = { attachUser, requireAuth, requireRole, requireCsrfHeader, extractSession };
