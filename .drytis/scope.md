# AI Support Copilot — scope.md

## Phase 1 (this build) — IN SCOPE
- [x] Project structure: React (Vite) frontend, Node/Express backend, MySQL
- [x] DB schema via Knex migrations: users, customers, tickets, ticket_comments, analytics_snapshots
- [x] Service-layer pattern for ticket/user/customer/analytics data access (routes stay thin)
- [x] REST API skeleton: health, meta, users, customers, tickets (list/detail/create/update/comment), analytics latest
- [x] Seed data: 1 admin + 3 support engineers, 6 customers, 18 tickets across all 6 categories × 3 statuses, sample comments, 1 analytics snapshot
- [x] Frontend skeleton: health banner + seeded ticket table (read-only)
- [x] Jest + Supertest suite (service + API integration)
- [x] Production background services + setup script

## Phase 1 — OUT OF SCOPE (explicitly deferred)
- AI drafting / LLM integration (Phase 3; analytics_snapshots counters stay 0)
- Auth, login, roles enforcement (Phase 2)
- Full UI: ticket detail pages, editors, dashboards (later phases)
- Zendesk sync (Phase 5; only the external_source/external_id columns exist now)

## Phase 2 — auth & roles (published by teammate; verified green in this session)
- [x] email/password login, bcrypt cost 12, JWT httpOnly cookie sessions
- [x] requireAuth/requireRole middleware, X-Requested-With CSRF check on mutations
- [x] Engineers see assigned/unassigned tickets only; admin sees all + user mgmt + analytics
- [x] 89/89 tests green, cred.json maintained

## Phase 3 — ai drafting (current build)
- [x→] POST/GET drafts endpoints, draft.service.js, llm.provider.js
- [ ] pending-draft lifecycle with explicit approval; never auto-send
- [ ] approve as-is vs with-edit distinction logged to analytics_snapshots
- [ ] malformed LLM output handled gracefully (502, nothing persisted)
- [ ] minimal frontend draft panel (full three-pane UI in Phase 4)


## Phase 2 — Authentication & Roles (COMPLETE)
- [x] Email/password login for support_engineer + admin roles
- [x] bcrypt (cost 12) password hashing; timing-safe login (dummy-hash compare)
- [x] JWT httpOnly Secure SameSite=Lax cookie sessions + CSRF header check on mutations
- [x] Protected ticket data: engineers see only tickets assigned to them or unassigned
- [x] Admin-only analytics + user management (create/update users, change roles)
- [x] Login page + role-aware minimal UI
- [x] Access-matrix test coverage (anon/engineer/admin × every endpoint) — 89/89 green
- [x] Login rate limiting (5 fails / 15 min per email+IP, trust proxy=1)

## Phase 2 — deferred hardening (tracked, not blocking)
- Password reset/change flows, email verification
- Move SEED_PASSWORD to env-key before any production-adjacent use
- Redis-backed limiter if we scale beyond one instance
