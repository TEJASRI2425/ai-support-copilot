# AI Support Copilot

An AI-assisted support desk that helps support engineers resolve tickets faster: when an engineer opens a ticket, the copilot generates a **structured draft** — category confirmation, priority suggestion, summary, and a customer-facing reply — which is **never sent without explicit human approval**. Approve-as-is vs. edited approvals are tracked, so approval rate becomes a measurable signal over time.

Built with a React frontend, Node.js/Express backend, MySQL database, and a strict service-layer architecture (no raw SQL scattered in routes/controllers).

![Admin workspace](docs/screenshots/phase4-admin-workspace.png)

## Features

- **Three-pane workspace** (Linear/Intercom-style, minimal): ticket queue → customer context + history → AI draft panel with approve / edit / reject / send controls
- **AI drafting with a human-in-the-loop guarantee** — drafts are stored as *pending* and only reach the customer via an explicit, separate *send* action that the engineer performs
- **Approval analytics** — `approve-as-is` vs `approved-with-edit` are logged separately and rolled up into daily snapshots; an admin dashboard charts approval rate, volume by category, and average resolution time
- **CSV import** of historical tickets (admin-only)
- **Role-based access** — `support_engineer` and `admin`, JWT session cookies, per-email rate limiting on login, CSRF header pairing

## Architecture

```
frontend/                  React 18 + Vite SPA
  src/components/          WorkspaceLayout, TicketQueue, TicketDetail, DraftWorkspace,
                           Analytics (inline SVG charts), CsvImport, Login
  src/contexts/            AuthContext
  src/api.js               fetch wrapper (credentials, CSRF header)

backend/                   Node.js + Express + Knex (MySQL)
  src/services/            ALL data access lives here — one module per domain
                           (tickets, draft, analytics, auth, customers, import, users, …)
  src/routes/              Thin HTTP layer: parse → call service → map typed errors
  src/middleware/          requireAuth / requireRole, error handler, request logging
  src/providers/           (llm.provider.js) — the only module that talks to the LLM gateway
  migrations/              Knex migrations (users, customers, tickets, ticket_comments,
                           ticket_drafts, analytics_snapshots)
  seeds/                   Insert-only-if-empty demo seed (never truncates; safe on data)
```

**Invariants**

- Routes never touch the database directly — every query goes through a service module
- Only the LLM provider module calls the AI gateway; all its output is schema-validated before use (malformed AI output is rejected, never persisted as garbage)
- Draft generation never auto-sends, and *send* never changes ticket status
- Draft generation claims its slot with a fast atomic insert, so no DB row lock is held during the (slow) LLM call

## Data model (core)

| Table | Purpose |
| --- | --- |
| `users` | engineers + admins (bcrypt) |
| `customers` | end customers |
| `tickets` | subject, description, category, status, priority, nullable `external_source`/`external_id` (Zendesk-ready), FKs to customer + assignee |
| `ticket_comments` | conversation history, internal + public |
| `ticket_drafts` | AI drafts: `pending → approved / approved_with_edit / rejected → sent` |
| `analytics_snapshots` | daily counters feeding the dashboard |

## Getting started

Requires Node 18+ and MySQL 5.7+/8.

```bash
# backend
cd backend
npm install
# create .env with the variables from the table below
npm run migrate                 # create tables
npm run seed                    # demo data (only runs if DB is empty)
npm start                       # serves on :8000

# frontend
cd ../frontend
npm install
npm run build
npm start                       # serves dist/ on :3000
```

The seed (only on an empty database) creates 4 users, 6 customers, 18 tickets, and a starter analytics snapshot. Demo logins: `priya.raman@copilot.example` (admin), `marcus.chen@copilot.example` (engineer).

### Environment variables (backend/.env)

| Variable | Purpose |
| --- | --- |
| `PORT` | backend listen port (default `8000`) |
| `NODE_ENV` | `development` / `production` |
| `JWT_SECRET` | session token signing key — required, backend refuses to boot without it |
| `SESSION_TTL_SECONDS` | session lifetime (default 12h) |
| `BCRYPT_ROUNDS` | password hashing cost (default `12`) |
| `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` `DB_PASSWORD` | MySQL connection |
| `OPENAI_API_KEY` `OPENAI_BASE_URL` | OpenAI-compatible LLM gateway credentials |
| `AI_DRAFT_MODEL` | model used for drafting |
| `AI_DRAFT_TIMEOUT_MS` | LLM call timeout |
| `CORS_ORIGIN` | allowed browser origin |

## Testing

```bash
cd backend
npm test          # 146 tests: services, routes/API, auth, draft lifecycle, boot guard, seed safety
```

![Analytics dashboard](docs/screenshots/phase4-analytics.png)

## Project history

| Phase | Scope |
| --- | --- |
| 1 | Foundation: schema, service layer, seed |
| 2 | Auth: JWT cookie sessions, roles, rate limiting, CSRF |
| 3 | AI drafting: LLM integration, draft lifecycle, approval analytics |
| 4 | UI: three-pane workspace, admin analytics, CSV import |
| — | Production-readiness remediation: seed safety, boot ordering, lock-free draft generation, atomic upserts |
