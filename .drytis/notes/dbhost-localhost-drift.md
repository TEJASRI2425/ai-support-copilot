# Infra quirk: DB_HOST materializes as `localhost` (platform resolver)

`get_project_details.database` reports host `127.0.0.1`, but the materialized
`/workspace/backend/.env` gets `DB_HOST=localhost` — written by the platform on
every container start (verified: survives restarts, rewrites itself). We must
not hand-edit env files, and swapping the `database_host` tag for a static
literal would be worse (won't travel across environments).

Both values are loopback to the same MariaDB socket; Knex connects through
either; `/api/health` returns `database: connected`. infra_verifier flags this
as drift in every audit — treat as accepted cosmetic drift, not a defect.
Phase 2 audit (2026-08-20) confirmed all other 9 keys materialize correctly.
