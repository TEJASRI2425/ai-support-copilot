#!/usr/bin/env bash
# AI Support Copilot — container setup. Runs on every deploy/start. Idempotent.
set -euo pipefail

echo "==> backend: install deps"
cd /workspace/backend
npm ci --no-audit --no-fund --silent || npm install --no-audit --no-fund --silent

echo "==> backend: migrate + seed (idempotent)"
npx knex migrate:latest
npx knex seed:run

echo "==> frontend: install deps + build"
cd /workspace/frontend
npm ci --no-audit --no-fund --silent || npm install --no-audit --no-fund --silent
npm run build

echo "==> setup complete"
