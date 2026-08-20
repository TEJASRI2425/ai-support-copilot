# Task: auth-roles

## Goal
Phase 2 of AI Support Copilot per PRD: email/password login for support_engineer and
admin roles, hashed passwords, JWT httpOnly-cookie sessions, protected ticket data,
role-based access (admin: analytics + user management; engineer: only tickets assigned
to them or unassigned), and a minimal frontend login + role-aware shell.
Out of scope: AI drafting, full UI polish, password reset flows, password change.

## Auth design
- Hashing: **bcrypt (Node `bcryptjs`)**, cost 12. Rationale: purpose-built for passwords,
  salted per-user, brute-force-slow by design, the industry default for credential
  storage; chosen over SHA-* (too fast — GPU-crackable) and argon2 (equally fine but
  adds a native-build dependency for no practical gain at this scale).
- Sessions: **JWT (HS256) in an httpOnly, SameSite=Lax cookie**. httpOnly keeps the
  token out of reach of injected scripts; SameSite=Lax blocks cross-site POST replay;
  cookie transport means the frontend never touches the token (no XSS token theft).
- CSRF: because auth rides a cookie, mutating routes require the **X-Requested-With**
  header (fetch sets it; cross-site forms can't). Double-submit token alternative
  documented but header check is sufficient for this phase.
- Login rate limiting: in-memory limiter (5 failed logins per email+IP pair / 15 min
  window) to slow credential stuffing. Pragmatic for a single-instance deployment.

## Files to create
- backend/src/services/auth.service.js — login, session user, logout
- backend/src/middleware/auth.middleware.js — requireAuth, requireRole, CSRF check
- backend/src/routes/auth.routes.js — POST /api/auth/login, /logout, GET /me
- backend/src/routes/admin.routes.js — user management (admin only)
- backend/migrations/20260820_000002_add_password_hash.js
- backend/__tests__/auth.test.js — access matrix
- frontend/src/Login.jsx, frontend/src/contexts/AuthContext.jsx

## Files to modify
- backend/src/services/users.service.js — create/update user with hash, never return hash
- backend/src/routes/users.routes.js — admin-only management endpoints
- backend/src/routes/tickets.routes.js — attach auth context, scope enforcement in service
- backend/src/services/tickets.service.js — engineer scoping (assignee = me or NULL)
- backend/src/routes/analytics.routes.js — admin-only
- backend/src/routes/meta.routes.js — public (no counts of nothing sensitive)
- backend/src/server.js — auth router mount, limiter
- frontend/src/App.jsx — login gate, role-aware nav
- seeds/seed.js — password_hash for the 4 seeded users

## API changes
| Method | Path                        | Access                          |
|--------|-----------------------------|---------------------------------|
| POST   | /api/auth/login             | public                          |
| POST   | /api/auth/logout            | authenticated                   |
| GET    | /api/auth/me                | authenticated                   |
| GET    | /api/tickets, /:id          | auth (engineer-scoped list)     |
| POST   | /api/tickets                | auth (any role)                 |
| PATCH  | /api/tickets/:id            | auth (engineer: own/unassigned; admin: any) |
| POST   | /api/tickets/:id/comments   | auth (same scoping as PATCH)    |
| GET    | /api/users                  | admin only                      |
| GET    | /api/users/:id              | admin only                      |
| POST   | /api/users                  | admin only                      |
| PATCH  | /api/users/:id              | admin only                      |
| GET    | /api/analytics/snapshots*   | admin only                      |
| GET    | /api/customers              | auth (any role, read)           |
| GET    | /api/health, /api/meta      | public                          |

## Access matrix (tests must cover every cell)
| Endpoint                    | anon  | engineer            | admin |
|-----------------------------|-------|---------------------|-------|
| GET /api/health             | 200   | 200                 | 200   |
| GET /api/meta               | 200   |  bcrypt cost 12.
- Login sets httpOnly SameSite=Lax cookie `session` with signed JWT
  `{ sub: userId, role, iat, exp: 12h }`.
- GET /api/auth/me returns `{ id, name, email, role }` from the token (no DB hit).
- Wrong password → 401 generic message ("Invalid email or password") — no user enumeration.
- Unknown email → 401 same message.
- Rate limiter: 6th failed attempt within window → 429 with Retry-After.
- JWT_SECRET env key registered (is_secret), resolved at deploy; 32+ random chars.
- No plaintext password ever logged or returned; users service strips password_hash.

### Ticket access control
- Engineer GET /api/tickets → only tickets with assignee_id = me OR assignee_id IS NULL.
- Engineer GET /api/tickets/:id → 404 if not visible (not 403 — don't leak existence).
- Engineer PATCH /:id → 404 if not visible; allowed fields: status/priority/assignee_id(→self only? see rules).
- Engineer cannot assign tickets to others (PATCH assignee_id other than self → 403).
- Admin: all tickets visible/editable.
- POST /api/tickets: any authenticated user (creates open/unassigned by default).

### User management (admin only)
- GET /api/users → list without password_hash
- POST /api/users → create with hashed password (validate email unique → 409)
- PATCH /api/users/:id → update name/role; changing role requires admin; cannot demote self (403)
- Cannot delete users (out of scope) — tickets reference them (FK RESTRICT).

### Analytics
- GET /api/analytics/snapshots/latest and /api/analytics/snapshots → admin only (401 anon, 403 engineer).

## Tests
- New: backend/__tests__/auth.test.js — the full access matrix + login flows + rate limit
- Update: existing suites run with a seeded admin/engineer token helper.
