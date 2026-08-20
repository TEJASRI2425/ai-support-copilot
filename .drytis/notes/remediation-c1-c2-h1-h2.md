# Remediation: C1, C2, H1, H2 (2026-08-20)

## Outcome
- **C2 (volume)**: no new ext4 errors since boot; repo byte-identical to HEAD, `git fsck` clean, all 6 tables CHECK OK. Residual: block bitmaps still inconsistent — offline fsck requires platform action. Developer mode only until then. Note saved: `volume-corruption-c2`.
- **C1 (seed)**: `seeds/seed.js` rewritten insert-only-if-empty (any existing users → no-op, NEVER deletes). Test-only reset moved to `__tests__/helpers/resetDb.js` (NOT seeds/ — knex executes everything in that dir). Setup script: `seed:run` REMOVED, migrate-only. Jest global-setup/teardown + in-suite resets now use resetDb. Proven live: `seed:run` on populated DB (19 tickets incl. marker) → nothing deleted.
- **H2 (boot)**: `src/config/bootGuard.js` — waitForEnv() polls up to 30×2s, re-reads .env via dotenv each attempt; `index.js` exits only after budget exhausted. Live restart log: `[boot] environment ready after 2 attempt(s)`.
- **H1 (lock)**: claim-then-fill in `draft.service.js`:
  1. short transaction: DELETE stale `generating` claims (>90s) + INSERT…SELECT WHERE NOT EXISTS claim, commits immediately;
  2. LLM call with ZERO locks/connections held;
  3. fill claimed row + status→pending; LLM failure deletes claim.
  Retries ER_AUTOINC_READ_FAILED ×5 (storage hiccup on this table — volume fallout).
  Migration `20260820_000004_draft_claim_then_fill.js`: AI columns nullable, status enum + 'generating' (knex `.enum().alter()` SILENTLY REVERTS to the original definition — needed explicit raw DDL).

## Bonus fix surfaced by H1 tests
- **M6 (bumpSnapshot race)**: rewritten as `INSERT … ON DUPLICATE KEY UPDATE col=col+?`. GOTCHA: MariaDB applies the update-branch expressions ONLY on conflict — fresh rows insert the delta directly (not 0). Return value re-read after upsert.

## Test count: 134 → 146 (seed.safety 2, bootGuard 4, draft.lock 6)
Full suite 3× consecutive green; live LLM generate verified 201/20s with metrics bump and no status change.
