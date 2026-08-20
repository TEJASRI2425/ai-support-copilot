// services.test.js — direct service-layer tests (filters, pagination, transitions).
process.env.NODE_ENV = 'test';
require('dotenv').config();

const ticketsService = require('../src/services/tickets.service');
const usersService = require('../src/services/users.service');
const analyticsService = require('../src/services/analytics.service');
const db = require('../src/config/db');

afterAll(async () => {
  await db.destroy();
});

describe('tickets.service', () => {
  it('lists tickets with working filters', async () => {
    const open = await ticketsService.listTickets({ status: 'open' });
    expect(open.pagination.total).toBe(7);
    expect(open.data.every((t) => t.status === 'open')).toBe(true);

    const billing = await ticketsService.listTickets({ category: 'billing' });
    expect(billing.pagination.total).toBe(3);
    expect(billing.data.every((t) => t.category === 'billing')).toBe(true);

    const assigned = await ticketsService.listTickets({ assignee_id: 2 });
    expect(assigned.pagination.total).toBe(6);

    const byCustomer = await ticketsService.listTickets({ customer_id: 1 });
    expect(byCustomer.pagination.total).toBe(3);
  });

  it('paginates correctly', async () => {
    const page2 = await ticketsService.listTickets({}, { page: 2, per_page: 7 });
    expect(page2.data).toHaveLength(7);
    expect(page2.pagination).toEqual({ page: 2, per_page: 7, total: 18, total_pages: 3 });
  });

  it('throws 400 AppError on invalid filter enum', async () => {
    await expect(ticketsService.listTickets({ status: 'closed' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('sets and clears resolved_at across status transitions', async () => {
    const created = await ticketsService.createTicket({
      subject: 'svc transition test', description: 'x', customer_id: 1, category: 'other',
    });
    const id = created.id;

    const resolved = await ticketsService.updateTicket(id, { status: 'resolved' });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolved_at).toBeTruthy();

    const reopened = await ticketsService.updateTicket(id, { status: 'open' });
    expect(reopened.status).toBe('open');
    expect(reopened.resolved_at).toBe(null);

    // cleanup so other suites see seed state
    await db('tickets').where('id', id).del();
  });

  it('validates FK existence on create', async () => {
    await expect(ticketsService.createTicket({
      subject: 'x', description: 'y', customer_id: 999, category: 'other',
    })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('customer_id 999') });
  });
});

describe('users.service', () => {
  it('lists and filters users by role', async () => {
    const all = await usersService.listUsers();
    expect(all).toHaveLength(4);
    const admins = await usersService.listUsers({ role: 'admin' });
    expect(admins).toHaveLength(1);
    expect(admins[0].name).toBe('Priya Raman');
  });

  it('404s on missing user', async () => {
    await expect(usersService.getUserById(999)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('analytics.service', () => {
  it('returns the latest snapshot', async () => {
    const snap = await analyticsService.getLatestSnapshot();
    expect(snap.ai_drafts_generated).toBe(0);
    expect(snap.tickets_created).toBe(4);
  });

  it('upserts deltas via bumpSnapshot (idempotent reseed restores)', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const bumped = await analyticsService.bumpSnapshot(today, { tickets_created: 1 });
    expect(Number(bumped.tickets_created)).toBeGreaterThanOrEqual(1);
    const again = await analyticsService.bumpSnapshot(today, { tickets_created: 1 });
    expect(Number(again.tickets_created)).toBeGreaterThanOrEqual(2);
    // cleanup: today's row would shadow the seeded snapshot in /latest checks
    await db('analytics_snapshots').where('snapshot_date', today).del();
  });
});
