// tickets.api.test.js — API integration tests (supertest) for the foundation.
// NODE_ENV=test so src/config/db.js selects the test env.
process.env.NODE_ENV = 'test';
require('dotenv').config();

const request = require('supertest');
const createApp = require('../src/server');
const db = require('../src/config/db');

const app = createApp();

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/health', () => {
  it('reports ok + database connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });
});

describe('GET /api/meta', () => {
  it('returns enums and seeded counts', async () => {
    const res = await request(app).get('/api/meta');
    expect(res.status).toBe(200);
    expect(res.body.enums.roles).toEqual(['support_engineer', 'admin']);
    expect(res.body.enums.ticket_categories).toEqual(
      ['billing', 'technical', 'account', 'subscription', 'refund', 'other'],
    );
    expect(res.body.enums.ticket_statuses).toEqual(['open', 'pending', 'resolved']);
    expect(res.body.enums.ticket_priorities).toEqual(['low', 'normal', 'high', 'urgent']);
    expect(res.body.counts.users).toBe(4);
    expect(res.body.counts.customers).toBe(6);
    expect(res.body.counts.tickets).toBe(18);
  });
});

describe('GET /api/users', () => {
  it('lists all 4 seeded users', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(4);
    expect(res.body.data.map((u) => u.role)).toContain('admin');
  });

  it('filters by role', async () => {
    const res = await request(app).get('/api/users?role=admin');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('Priya Raman');
  });

  it('rejects an invalid role filter with 400', async () => {
    const res = await request(app).get('/api/users?role=bogus');
    expect(res.status).toBe(400);
  });

  it('404s on missing user', async () => {
    const res = await request(app).get('/api/users/999');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/tickets', () => {
  it('lists all seeded tickets with pagination', async () => {
    const res = await request(app).get('/api/tickets');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(18);
    expect(res.body.pagination).toMatchObject({
      page: 1, per_page: 20, total: 18, total_pages: 1,
    });
  });

  it('paginates with per_page', async () => {
    const res = await request(app).get('/api/tickets?per_page=7&page=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(7);
    expect(res.body.pagination).toMatchObject({
      page: 2, per_page: 7, total: 18, total_pages: 3,
    });
  });

  it('filters by status', async () => {
    const res = await request(app).get('/api/tickets?status=open');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(7);
    for (const t of res.body.data) expect(t.status).toBe('open');
  });

  it('filters by category', async () => {
    const res = await request(app).get('/api/tickets?category=billing');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);
    for (const t of res.body.data) expect(t.category).toBe('billing');
  });

  it('filters by assignee', async () => {
    const res = await request(app).get('/api/tickets?assignee_id=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(6);
    for (const t of res.body.data) expect(t.assignee_id).toBe(2);
  });

  it('filters by customer', async () => {
    const res = await request(app).get('/api/tickets?customer_id=1');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);
    for (const t of res.body.data) expect(t.customer_id).toBe(1);
  });

  it('rejects invalid status filter with 400', async () => {
    const res = await request(app).get('/api/tickets?status=closed');
    expect(res.status).toBe(400);
  });

  it('returns empty page beyond range without error', async () => {
    const res = await request(app).get('/api/tickets?page=99');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
    expect(res.body.pagination.total).toBe(18);
  });

  it('searches by subject keyword', async () => {
    const res = await request(app).get('/api/tickets?q=refund');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3);
  });
});

describe('GET /api/tickets/:id', () => {
  it('returns detail with comments and author names', async () => {
    const res = await request(app).get('/api/tickets/1');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(1);
    expect(Array.isArray(res.body.comments)).toBe(true);
    expect(res.body.comments).toHaveLength(2);
    expect(res.body.comments[0].author_name).toBe('Marcus Chen');
  });

  it('404s on missing ticket', async () => {
    const res = await request(app).get('/api/tickets/9999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Ticket not found');
  });

  it('400s on non-integer id', async () => {
    const res = await request(app).get('/api/tickets/abc');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/tickets', () => {
  it('creates a ticket and returns 201 with detail', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .send({
        subject: 'New billing question',
        description: 'Details here',
        customer_id: 1,
        category: 'billing',
        priority: 'low',
      });
    expect(res.status).toBe(201);
    expect(res.body.subject).toBe('New billing question');
    expect(res.body.status).toBe('open');
    expect(res.body.comments).toEqual([]);
    expect(res.body.customer_name).toBe('Amelia Walsh');
  });

  it('rejects missing fields with 400', async () => {
    const res = await request(app).post('/api/tickets').send({ subject: 'only subject' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/customer_id/);
  });

  it('rejects invalid category with 400', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .send({ subject: 'x', description: 'y', customer_id: 1, category: 'nope' });
    expect(res.status).toBe(400);
  });

  it('rejects nonexistent customer with 400', async () => {
    const res = await request(app)
      .post('/api/tickets')
      .send({ subject: 'x', description: 'y', customer_id: 999 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/customer_id 999 does not exist/);
  });

  it('rejects duplicate external ids with 409', async () => {
    const first = await request(app)
      .post('/api/tickets')
      .send({
        subject: 'ext a', description: 'y', customer_id: 1,
        external_source: 'zendesk', external_id: 'ZD-1001',
      });
    expect(first.status).toBe(201);
    const dup = await request(app)
      .post('/api/tickets')
      .send({
        subject: 'ext b', description: 'y', customer_id: 1,
        external_source: 'zendesk', external_id: 'ZD-1001',
      });
    expect(dup.status).toBe(409);
  });
});

describe('PATCH /api/tickets/:id', () => {
  it('sets resolved_at when transitioning to resolved', async () => {
    const res = await request(app).patch('/api/tickets/1').send({ status: 'resolved' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('resolved');
    expect(res.body.resolved_at).toBeTruthy();
  });

  it('clears resolved_at when reopening', async () => {
    await request(app).patch('/api/tickets/1').send({ status: 'resolved' });
    const reopened = await request(app).patch('/api/tickets/1').send({ status: 'open' });
    expect(reopened.status).toBe(200);
    expect(reopened.body.resolved_at).toBe(null);
  });

  it('rejects invalid status with 400', async () => {
    const res = await request(app).patch('/api/tickets/1').send({ status: 'frozen' });
    expect(res.status).toBe(400);
  });

  it('404s on missing ticket', async () => {
    const res = await request(app).patch('/api/tickets/9999').send({ status: 'open' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/tickets/:id/comments', () => {
  it('adds a comment and returns 201', async () => {
    const res = await request(app)
      .post('/api/tickets/2/comments')
      .send({ body: 'Investigating.', author_id: 2 });
    expect(res.status).toBe(201);
    expect(res.body.body).toBe('Investigating.');
    expect(res.body.visibility).toBe('public');
  });

  it('rejects unknown author with 404', async () => {
    const res = await request(app)
      .post('/api/tickets/2/comments')
      .send({ body: 'x', author_id: 999 });
    expect(res.status).toBe(404);
  });

  it('rejects missing body with 400', async () => {
    const res = await request(app).post('/api/tickets/2/comments').send({});
    expect(res.status).toBe(400);
  });
});

describe('GET /api/analytics/snapshots/latest', () => {
  it('returns the seeded snapshot', async () => {
    const res = await request(app).get('/api/analytics/snapshots/latest');
    expect(res.status).toBe(200);
    expect(res.body.ai_drafts_generated).toBe(0);
    expect(res.body.tickets_created).toBe(4);
    expect(res.body.tickets_resolved).toBe(2);
  });
});

describe('customers endpoints', () => {
  it('lists 6 customers', async () => {
    const res = await request(app).get('/api/customers');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(6);
  });

  it('returns one customer', async () => {
    const res = await request(app).get('/api/customers/1');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Amelia Walsh');
  });

  it('404s on missing customer', async () => {
    const res = await request(app).get('/api/customers/999');
    expect(res.status).toBe(404);
  });
});
