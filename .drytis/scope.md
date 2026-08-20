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
