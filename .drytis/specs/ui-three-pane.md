# Task: ui-three-pane

## Goal
Phase 4 per PRD: production-quality three-pane support workspace + admin analytics
dashboard + admin CSV import of historical tickets. UI/UX phase — NO new backend
business logic; only read endpoints + one import service (pure backend data plumbing,
reusing existing services).

## PRD design requirements
1. Three-pane layout: ticket queue (left) → customer context + ticket history (middle) →
   AI draft panel with approve/edit/reject/send controls (right)
2. Clean, minimal, Linear/Intercom-style aesthetic (generous whitespace, light borders,
   pill statuses, restrained color, Inter-ish type) — explicitly NOT dense like Zendesk
3. Analytics dashboard (admin-only): approval rate, ticket volume by category,
   average resolution time — pulled from analytics_snapshots + tickets
4. CSV import for historical tickets (admin-only)

## UI structure (new components)
```
frontend/src/
├── WorkspaceLayout.jsx   three-pane grid + responsive breakpoints
├── TicketQueue.jsx       left pane: search, status filter chips, ticket list
├── TicketDetail.jsx      middle pane: customer context card + conversation history
├── DraftWorkspace.jsx    right pane: replaces DraftPanel — generate/approve/edit/reject/send
├── Analytics.jsx         admin dashboard (charts via inline SVG, no chart lib)
├── CsvImport.jsx         admin CSV upload with preview + result summary
└── App.jsx               shell: login → tabs (Workspace / Analytics / Import) by role
```

## Backend additions (thin, reuse services)
- GET /api/analytics/dashboard — admin only. Aggregates: ai_draft approval rate
  (approved+approved_with_edit+rejected as decided; approved = approved + approved_with_edit),
  ticket volume by category (all-time), avg resolution time (avg resolved_at - created_at
  on resolved tickets, in hours), counters. Reads via analytics.service +
  tickets.service — NO new business logic, aggregation queries live in analytics.service.
- POST /api/tickets/import (multipart csv) — admin only. Parses header row
  (subject, description, category, status, priority, customer_email, customer_name,
  external_source, external_id, created_at, resolved_at), upserts customers by email,
  inserts tickets with external_source/external_id, validates enums, returns
  {imported, skipped:[{row, reason}]}. Reuses customers.service / tickets.service.
- GET /api/analytics/dashboard is data-only — charts render client-side.

## Acceptance criteria
- [ ] Three panes render: queue (left), context+history (middle), draft controls (right)
- [ ] Selecting a queue item populates middle + right panes (right pane shows draft state)
- [ ] Draft controls: Generate → Approve as-is / Approve with edit (textarea) / Reject
      (reason) / Send — same API calls as Phase 3, zero backend behavior change
- [ ] Comments visible in middle pane; new sent drafts append to history without reload
- [ ] Analytics tab visible to admin ONLY (engineer sees Workspace only)
- [ ] Approval rate card: correct % from analytics_snapshots ai_drafts_* counters
- [ ] Category volume: 6 bars matching seeded data + any imported
- [ ] Avg resolution time computed from resolved tickets (hours, 1 decimal)
- [ ] CSV import: valid rows import; invalid rows skipped with reasons; customer
      upserted by email; external ids preserved; duplicate external ids skipped
- [ ] Non-admin POST /api/tickets/import → 403
- [ ] All existing 124 tests still green + new tests for dashboard endpoint + import
- [ ] Jest tests: dashboard math, import happy path, import rejects bad rows, 403s
- [ ] Aesthetic: Linear/Intercom-minimal — verified visually by tester
- [ ] No new dev-process or env changes; service layer purity maintained

## Out of scope
Backend logic changes, Zendesk sync, streaming drafts, keyboard shortcuts, i18n.
