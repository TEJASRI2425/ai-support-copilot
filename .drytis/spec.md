# AI Support Copilot — spec.md

## Overview
Support-engineer copilot platform (per PRD "AI Support Copilot"). Phase 1 = foundation only:
project structure, MySQL schema, service-layer data access, seed data, runnable skeleton.

## Tech stack
| Layer    | Choice                                             |
|----------|----------------------------------------------------|
| Frontend | React 18 + Vite 5 (SPA, served by `serve` :3000)   |
| Backend  | Node.js 20 + Express 4 (:8000)                     |
| DB       | MySQL 8 (auto-provisioned), Knex migrations/seeds  |
| Tests    | Jest + Supertest (isolated test DB)                |

## Key decisions
- **Service-layer architecture**: ALL data access lives in `backend/src/services/*.service.js`.
  Routes/controllers only parse input, call a service, and shape the HTTP response.
- **Integration readiness**: `tickets.external_source` + `tickets.external_id` (nullable,
  unique together) so Zendesk etc. can attach later without schema surgery.
- **AI stats groundwork**: `analytics_snapshots` table exists now (ai_drafts_* counters
  stay 0 until Phase 3), so the future copilot can record approval/edit outcomes.
- Frontend calls the API with relative `/api/...` URLs — same-origin via Caddy, no CORS, no hardcoded hosts.

## Out of scope for Phase 1
AI drafting, full UI, auth/login, Zendesk sync, analytics dashboard.
