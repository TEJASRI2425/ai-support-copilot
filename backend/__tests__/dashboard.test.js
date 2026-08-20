// dashboard.test.js — Phase 4 analytics aggregates + CSV import.
process.env.NODE_ENV = 'test';
require('dotenv').config();

const request = require('supertest');
const createApp = require('../src/server');
const db = require('../src/config/db');
const importService = require('../src/services/import.service');

const app = createApp();

let adminCookie;
let engineerCookie;

async function login(email) {
  const res = await request(app).post('/api/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email, password: 'Copilot#2026' });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

beforeAll(async () => {
  const { resetDb } = require('./helpers/resetDb');
  await resetDb(); // full reset: other suites may have created tickets
  adminCookie = await login('priya.raman@copilot.example');
  engineerCookie = await login('marcus.chen@copilot.example');
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/analytics/dashboard', () => {
  // Snapshot counters are global; isolate this suite by clearing all rows it can read.
  const isolate = async () => {
    await db('analytics_snapshots').del();
  };
  beforeAll(isolate);
  afterAll(async () => {
    await db('analytics_snapshots').del();
  });

  it('requires admin (engineer → 403)', async () => {
    const res = await request(app).get('/api/analytics/dashboard')
      .set('Cookie', engineerCookie);
    expect(res.status).toBe(403);
  });

  it('returns aggregates with seeded values', async () => {
    const res = await request(app).get('/api/analytics/dashboard')
      .set('Cookie', adminCookie);
    expect(res.status).toBe(200);
    expect(res.body.ai_drafts).toMatchObject({
      generated: 0, approved: 0, edited: 0, rejected: 0,
    });
    expect(res.body.ai_drafts.approval_rate).toBe(null);
    expect(res.body.ticket_counts).toEqual({ total: 18, open: 7, pending: 6, resolved: 5 });
    const cats = res.body.ticket_volume_by_category;
    expect(Array.isArray(cats)).toBe(true);
    const billing = cats.find((c) => c.category === 'billing');
    expect(billing.count).toBe(3);
    expect(res.body.avg_resolution_hours).toBeGreaterThan(0);
  });

  it('computes approval rate from snapshot counters', async () => {
    // Simulate: 2 approved, 1 edited, 1 rejected → 75%
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
    await db('analytics_snapshots').insert({
      snapshot_date: db.raw('CURDATE()'),
      ai_drafts_generated: 4,
      ai_drafts_approved: 2,
      ai_drafts_edited: 1,
      ai_drafts_rejected: 1,
    });
    const res = await request(app).get('/api/analytics/dashboard')
      .set('Cookie', adminCookie);
    expect(res.status).toBe(200);
    expect(res.body.ai_drafts.approval_rate).toBe(75);
  });

  it('approval rate null when nothing decided', async () => {
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
    await db('analytics_snapshots').insert({
      snapshot_date: db.raw('CURDATE()'),
      ai_drafts_generated: 2,
    });
    const res = await request(app).get('/api/analytics/dashboard')
      .set('Cookie', adminCookie);
    expect(res.body.ai_drafts.approval_rate).toBe(null);
  });

  afterAll(async () => {
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  });
});

describe('POST /api/tickets/import', () => {
  const VALID_CSV = [
    'subject,description,customer_email,customer_name,category,status,priority,external_source,external_id,created_at,resolved_at',
    '"Historical billing issue","Charged twice in June","old.customer@example.com","Old Customer","billing","resolved","high","zendesk","ZD-9001","2026-07-01 10:00:00","2026-07-02 12:00:00"',
    '"Second old ticket","Account locked","old.customer@example.com","Old Customer","account","open","normal","zendesk","ZD-9002","2026-07-05 09:30:00",',
  ].join('\n');

  const cleanup = async () => {
    await db('tickets').where('external_source', 'zendesk').where('external_id', 'like', 'ZD-9%').del();
    await db('customers').where('email', 'old.customer@example.com').del();
    await db('analytics_snapshots').where('snapshot_date', db.raw('CURDATE()')).del();
  };
  beforeEach(cleanup);
  afterEach(cleanup);

  it('requires admin (engineer → 403)', async () => {
    const res = await request(app).post('/api/tickets/import')
      .set('Cookie', engineerCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from(VALID_CSV), 'tickets.csv');
    expect(res.status).toBe(403);
  });

  it('imports valid rows and upserts customers', async () => {
    const res = await request(app).post('/api/tickets/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from(VALID_CSV), 'tickets.csv');
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(2);
    expect(res.body.skipped).toHaveLength(0);

    const [customer] = await db('customers').where('email', 'old.customer@example.com');
    expect(customer).toBeDefined();

    const imported = await db('tickets').where('external_source', 'zendesk')
      .where('external_id', 'like', 'ZD-9%');
    expect(imported).toHaveLength(2);
    expect(imported[0].category).toBe('billing');
    expect(imported[0].status).toBe('resolved');
    expect(imported[0].resolved_at).toBeTruthy();
  });

  it('re-running the same CSV skips duplicate external ids', async () => {
    await request(app).post('/api/tickets/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from(VALID_CSV), 'tickets.csv');
    const res = await request(app).post('/api/tickets/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from(VALID_CSV), 'tickets.csv');
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(0);
    expect(res.body.skipped.length).toBe(2);
    expect(res.body.skipped[0].reason).toMatch(/Duplicate|already exists|UNIQUE/i);
  });

  it('skips invalid rows with reasons but imports valid ones', async () => {
    const csv = [
      'subject,description,customer_email,category,status,priority',
      '"Good row","fine","ok@example.com","billing","open","normal"',
      '"Bad category","fine","ok@example.com","sales","open","normal"',
      '"Bad email","fine","not-an-email","billing","open","normal"',
      '"Missing subject","","ok@example.com","billing","open","normal"',
    ].join('\n');
    const res = await request(app).post('/api/tickets/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from(csv), 'tickets.csv');
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(1);
    expect(res.body.skipped).toHaveLength(3);
    const reasons = res.body.skipped.map((s) => s.reason).join('; ');
    expect(reasons).toMatch(/category/);
    expect(reasons).toMatch(/email/);
    expect(reasons).toMatch(/description/);
  });

  it('rejects CSV missing required headers (400)', async () => {
    const res = await request(app).post('/api/tickets/import')
      .set('Cookie', adminCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .attach('file', Buffer.from('a,b,c\n1,2,3'), 'bad.csv');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/subject/);
  });

  it('service-level: quoted fields with commas parse correctly', () => {
    const rows = importService.parseCsv('"a,b","c\nd","e"');
    expect(rows).toEqual([['a,b', 'c\nd', 'e']]);
  });
});
