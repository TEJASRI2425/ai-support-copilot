# AI Support Copilot — patterns.md

## Service-layer rules (enforced)
1. **No data access in routes.** Routes import from `src/services/*.service.js` only.
   A route that imports `knex` directly is a review FAIL.
2. Services export plain functions grouped by entity:
   `users.service.js → { listUsers, getUserById, ... }`
3. Services throw typed errors (`AppError`) with `statusCode`; routes never invent codes.
4. All queries use Knex query builder (parameterized) — no string-concatenated SQL.

## Error handling
- `AppError(status, message, code?)` from `middleware/error.js`.
- Unknown errors → 500 `{ error: 'Internal server error' }` (details logged, not leaked).
- 404 for missing ids; 400 for invalid enum/FK input; 409 for duplicate email/external id.

## Validation
- `middleware/validate.js`: `isNonEmptyString`, `oneOf(values)` enum checks, `isPositiveInt`.
- Allowed enums live in `src/constants.js` (single source shared by validation + seeds + tests):
  `ROLES`, `TICKET_CATEGORIES`, `TICKET_STATUSES`, `TICKET_PRIORITIES`, `COMMENT_VISIBILITIES`.

## DB conventions
- Knex migrations in `backend/migrations` (created_at/updated_at on every table).
- Seeds idempotent: `INSERT ... ON DUPLICATE KEY UPDATE` style via truncate-then-insert guard.
- Foreign keys always declared; deletions: tickets cascade on comments only.
- Test DB: `*_test` database dropped + re-migrated + re-seeded in `globalSetup`.

## API conventions
- JSON everywhere; errors: `{ error: string }`.
- List endpoints: `?page=&per_page=` → `{ data: [...], pagination: {page, per_page, total, total_pages} }`
- Detail endpoints include related aggregates (ticket detail includes comments with author names).

## Testing conventions
- `backend/__tests__/*.test.js`: supertest against the real app with the test DB.
- Every API endpoint gets at least one happy-path + one failure-path test.
- Service functions get direct unit-style tests (list filters, resolved_at transition).

## Frontend conventions
- Relative `/api` fetches only (no hardcoded hosts/ports) — same-origin through Caddy.
- Plain CSS (`styles.css`); no UI framework yet — keeps the skeleton light.
