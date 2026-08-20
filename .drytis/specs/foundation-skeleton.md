# Task: foundation-skeleton

## Goal
Runnable skeleton of AI Support Copilot: React frontend, Node/Express backend with
service-layer data access, MySQL schema (5 tables), seeded data, passing tests.
NO AI drafting, NO full UI.

## Files to create
- backend: package.json, knexfile.js, jest.config.js, migrations/20260820_000001_create_core_tables.js,
  seeds/seed.js, src/{server.js,index.js,constants.js}, src/config/db.js,
  src/middleware/{error.js,validate.js}, src/routes/*.js, src/services/*.service.js,
  __tests__/{tickets.api.test.js,services.test.js}
- frontend: package.json, vite.config.js, index.html, src/{main.jsx,App.jsx,api.js,styles.css}

## Acceptance criteria
- [ ] `GET /api/health` returns `{ status: 'ok', database: 'connected' }` (200)
- [ ] `GET /api/meta` returns all four enum lists + table counts
- [ ] `GET /api/users` returns 4 seeded users (1 admin, 3 support_engineer)
- [ ] `GET /api/tickets` returns 18 seeded tickets; `?status=`, `?category=`, `?assignee_id=`,
      `?customer_id=` filters work; pagination `{page,per_page,total,total_pages}` correct
- [ ] `GET /api/tickets/:id` includes comments with author name; 404 on missing id
- [ ] `POST /api/tickets` creates a ticket (validates enums + FK existence, rejects bad input 400)
- [ ] `PATCH /api/tickets/:id` updates status; transitioning to `resolved` sets `resolved_at`;
      rejects invalid enum 400
- [ ] `POST /api/tickets/:id/comments` adds comment with valid author
- [ ] `GET /api/analytics/snapshots/latest` returns seeded snapshot
- [ ] tickets table has nullable `external_source` + `external_id` with unique composite index
- [ ] NO knex/db import anywhere under src/routes — service layer only
- [ ] Jest suite green (all endpoint happy + failure paths)
- [ ] Frontend loads at preview URL: health banner + ticket table with 18 rows
- [ ] Background services: backend (node), frontend (serve dist) — no dev commands
- [ ] Schema created ONLY via Knex migration; seeds idempotent

## Tests
- Integration (supertest): every endpoint happy path + representative failures
  (404 ticket, 400 bad enum, 400 bad FK, 409 duplicate email constraint untouched)
- Service unit: list filters, resolved_at transition, pagination math

## Edge cases
- Pagination beyond range → empty data, valid pagination block
- Filter with invalid enum value → 400 (not empty 200)
- external_id uniqueness enforced when both source+id provided
- Missing body fields on POST → 400 with clear message
