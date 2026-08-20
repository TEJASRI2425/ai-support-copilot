# AI Support Copilot — architecture.md

## Directory structure
```
/workspace
├── backend/                     # Node.js + Express API
│   ├── package.json
│   ├── jest.config.js
│   ├── knexfile.js              # env-driven (dev / test / production)
│   ├── migrations/              # Knex schema migrations (timestamped)
│   │   └── 20260820_*.js        # 20260820_000001_create_core_tables.js
│   ├── seeds/                   # idempotent seed data
│   │   └── seed.js
│   └── src/
│       ├── server.js            # express app factory (exported for tests)
│       ├── index.js             # entrypoint: start HTTP listener
│       ├── config/
│       │   └── db.js            # singleton Knex instance
│       ├── middleware/
│       │   ├── error.js         # centralized error → JSON mapping
│       │   └── validate.js      # tiny body-validation helpers
│       ├── routes/              # thin controllers: parse → service → respond
│       │   ├── index.js         # mounts /health, /meta, /users, ...
│       │   ├── health.routes.js
│       │   ├── meta.routes.js
│       │   ├── users.routes.js
│       │   ├── customers.routes.js
│       │   ├── tickets.routes.js
│       │   └── analytics.routes.js
│       └── services/            # ALL data access lives here
│           ├── users.service.js
│           ├── customers.service.js
│           ├── tickets.service.js
│           └── analytics.service.js
└── frontend/                    # React 18 + Vite 5 SPA
    ├── package.json
    ├── vite.config.js           # dev proxy /api → :8000; build → dist/
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx              # health banner + ticket table skeleton
        ├── api.js               # fetch wrapper (relative /api URLs)
        └── styles.css
```

## Data flow
```
Browser → Caddy (:443 preview) → /api/* → Express :8000 → route (thin) → service → Knex → MySQL
                              └─ /*     → serve dist/ :3000 (built SPA)
```

## Routing (Caddy)
| Path | Target           | Notes                          |
|------|------------------|--------------------------------|
| /api | 127.0.0.1:8000   | Express API (backend service)  |
| /    | 127.0.0.1:3000   | `serve frontend/dist` (SPA)    |

## Why a service layer
Routes own HTTP concerns (status codes, query parsing); services own business rules and
queries. When Phase 3 adds AI drafting, the copilot service reuses the same ticket
services and only *adds* analytics writes — no controller-level SQL ever exists.
