# AI Support Copilot — infrastructure.md

## Services (procmgr-managed background services)
| Name       | Working dir        | Command                                  | Port |
|------------|--------------------|------------------------------------------|------|
| backend    | /workspace/backend | `node src/index.js`                      | 8000 |
| frontend   | /workspace/frontend| `npx serve -s dist -l 3000`              | 3000 |

## Caddy proxies
| Path | Type          | Target port |
|------|---------------|-------------|
| /api | reverse_proxy | 8000        |
| /    | reverse_proxy | 3000        |

## Env keys (backend/.env — backend by add_environment_key rows)
| Key             | Tag / value                          |
|-----------------|--------------------------------------|
| PORT            | static 8000                          |
| NODE_ENV        | app_env                              |
| DB_HOST         | database_host                        |
| DB_PORT         | database_port                        |
| DB_NAME         | database_name                        |
| DB_USER         | database_user                        |
| DB_PASSWORD     | database_password (secret)           |
| TEST_DB_NAME    | static: <db_name>_test               |
| FRONTEND_ORIGIN | static: * (CORS not needed same-origin, kept for dev) |

Frontend needs no env vars (relative /api calls).

## Ports
- 8000 Express API · 3000 built SPA · 3306 MySQL (internal)

## Deploy notes
- Setup script runs `npm ci` (both), builds frontend, migrates + seeds backend (idempotent),
  then procmgr services start.
- Migrations are the ONLY schema path — no raw SQL DDL anywhere else.
