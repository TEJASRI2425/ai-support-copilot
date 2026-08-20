# Volume corruption incident + C2 verification (2026-08-20)

## What happened
ext4 metadata corruption on /workspace (nvme0n1) — dmesg: bad block-bitmap checksums,
"deleted inode referenced" errors, block groups 18/19/48/49/65 inconsistent.
Progressive damage across the session:
1. Phase 4 publish: `.git/` index + objects, `.drytis/specs/ai-drafting.md` (git_manager rebuilt .git from origin)
2. ~12:05: `backend/.env` inode unreadable → backend crash-loop on JWT_SECRET guard → procmgr STOPPED → preview 502
3. ~12:26: `frontend/src/contexts/`, `.drytis/notes/`, `frontend/src/Login.jsx` corrupted

## Recovery pattern that works (from inside the container)
Corrupt entries are UNDELETABLE ("Structure needs cleaning"). Workaround per incident:
rename the parent aside (e.g. `backend` → `backend.bad`), recreate the dir, restore
contents from git HEAD (`git checkout --`), restart container so the backend
re-materializes `.env` from env_keys. node_modules can be salvaged by moving it back.

## C2 verification state (12:39)
- No new ext4 errors since boot 12:25 (dmesg last-error timestamp 1787228717)
- `git status` clean vs HEAD 36f6b77; `git fsck` clean; HEAD == origin/main (all code pushed)
- MySQL CHECK TABLE: all 6 tables OK (users 4, tickets 18 — seed state)
- Env keys intact in backend (14 keys) — `.env` regenerated cleanly

## Residual risk
Block bitmaps remain inconsistent; in-container fsck impossible (needs unmounted volume).
DEVELOPER MODE only — never deploy this project to production until the platform runs
an offline fsck or rebuilds the container on fresh storage. Quarantined dirs (undeletable,
untracked): backend.bad/ (contains corrupt .env inode), frontend/src/contexts.bad,
.drytis/notes.bad, .gitbroken/ (corrupt objects), backend/migrations.corrupt/,
/workspace/notes.bad (readable stray copy of a test file — harmless).

Current data-loss exposure is LOW despite the disk: code 100% in git (origin),
env backend-managed, DB contains only seed data.