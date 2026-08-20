# AI Support Copilot — schema.md

## Tables

### users
| column         | type            | notes                              |
|----------------|-----------------|------------------------------------|
| id             | int unsigned AI | PK                                 |
| name           | varchar(120)    |                                    |
| email          | varchar(190)    | UNIQUE                             |
| role           | enum            | `support_engineer` \| `admin`      |
| password_hash  | varchar(100)    | NULL — bcrypt cost 12 (Phase 2)    |
| created_at / updated_at | datetime |                        |

### customers
| column    | type            | notes          |
|-----------|-----------------|----------------|
| id        | int unsigned AI | PK             |
| name      | varchar(120)    |                |
| email     | varchar(190)    | UNIQUE         |
| company   | varchar(120)    | NULL           |
| created_at / updated_at | datetime |     |

### tickets
| column           | type            | notes                                       |
|------------------|-----------------|---------------------------------------------|
| id               | int unsigned AI | PK                                          |
| subject          | varchar(200)    |                                             |
| description      | text            |                                             |
| category         | enum            | billing, technical, account, subscription, refund, other |
| status           | enum            | open, pending, resolved                     |
| priority         | enum            | low, normal, high, urgent                   |
| external_source  | varchar(32)     | NULL — e.g. `zendesk` (Phase 5 readiness)   |
| external_id      | varchar(64)     | NULL — e.g. Zendesk ticket id; UNIQUE(external_source, external_id) |
| customer_id      | int unsigned    | FK → customers.id, RESTRICT                 |
| assignee_id      | int unsigned    | NULL, FK → users.id, SET NULL               |
| resolved_at      | datetime        | NULL, set when status → resolved            |
| created_at / updated_at | datetime |                                    |

Indexes: `idx_tickets_status`, `idx_tickets_category`, `idx_tickets_customer`,
`idx_tickets_assignee`, unique composite `uq_tickets_external(source,id)`.
MySQL note: multiple NULLs allowed in a UNIQUE index — multiple un-synced tickets are fine.

### ticket_comments
| column     | type            | notes                       |
|------------|-----------------|-----------------------------|
| id         | int unsigned AI | PK                          |
| ticket_id  | int unsigned    | FK → tickets.id ON DELETE CASCADE |
| author_id  | int unsigned    | FK → users.id, RESTRICT     |
| body       | text            |                             |
| visibility | enum            | `public` \| `internal`      |
| created_at / updated_at | datetime |                   |

### analytics_snapshots
| column                | type        | notes                                   |
|-----------------------|-------------|-----------------------------------------|
| id                    | int unsigned AI | PK                                  |
| snapshot_date         | date        | UNIQUE — one row per day               |
| tickets_created       | int         | default 0                              |
| tickets_resolved      | int         | default 0                              |
| ai_drafts_generated   | int         | default 0 (Phase 3 populates)          |
| ai_drafts_approved    | int         | default 0                              |
| ai_drafts_edited      | int         | default 0                              |
| ai_drafts_rejected    | int         | default 0                              |
| created_at / updated_at | datetime  |                                        |

## Relationships
```
customers 1 ──< tickets >── 0..1 users (assignee)
tickets   1 ──< ticket_comments >── 1 users (author)
analytics_snapshots — standalone daily rollup
```

## API endpoints (foundation)
| Method | Path                          | Purpose                              |
|--------|-------------------------------|--------------------------------------|
| GET    | /api/health                   | liveness + db check                  |
| GET    | /api/meta                     | enums + counts (drives UI filters)   |
| GET    | /api/users                    | list (filter by role)                |
| GET    | /api/users/:id                | detail                               |
| GET    | /api/customers                | list                                 |
| GET    | /api/customers/:id            | detail                               |
| GET    | /api/tickets                  | list + filters(status, category, assignee_id, customer_id, q) + pagination |
| GET    | /api/tickets/:id              | detail incl. comments (with author)  |
| POST   | /api/tickets                  | create (validates FKs/enums)         |
| PATCH  | /api/tickets/:id              | update status/priority/assignee (sets resolved_at) |
| POST   | /api/tickets/:id/comments     | add comment                          |
| GET    | /api/analytics/snapshots/latest | latest daily snapshot              |

## API endpoints (Phase 2 auth)

| Method | Path                          | Auth                                 |
| ------ | ----------------------------- | ------------------------------------ |
| POST   | /api/auth/login               | public, rate-limited, JWT cookie     |
| POST   | /api/auth/logout              | auth                                 |
| GET    | /api/auth/me                  | auth                                 |

## API endpoints (Phase 3 AI drafting)

| Method | Path                              | Auth                 |
| ------ | --------------------------------- | -------------------- |
| POST   | /api/tickets/:id/drafts           | auth — generate      |
| GET    | /api/tickets/:id/drafts           | auth — list          |
| POST   | /api/drafts/:draftId/approve      | auth — as-is or edited |
| POST   | /api/drafts/:draftId/reject       | auth — with reason   |
| POST   | /api/drafts/:draftId/send         | auth — explicit only |

## API endpoints (Phase 4 UI + analytics + import)

| Method | Path                          | Auth                              |
| ------ | ----------------------------- | --------------------------------- |
| GET    | /api/analytics/dashboard      | admin — approval rate, category volume, avg resolution, ticket counts |
| POST   | /api/tickets/import           | admin — multipart CSV ≤5 MB, row-level skips with reasons |
