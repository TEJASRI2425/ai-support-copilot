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

beforeAll(async () => {
  // Reset DB to seed state so suites don't pollute each other (shared database).
  const { execSync } = require('child_process');
  execSync('npx knex seed:run --env test', { cwd: __dirname + '/..', stdio: 'ignore' });
});

describe('tickets.service (admin context)', () => {
  const ADMIN = { id: 1, role: 'admin', name: 'Priya Raman' };
  const ENGINEER = { id: 2, role: 'support_engineer', name: 'Marcus Chen' };

  it('lists tickets with working filters', async () => {
    const open = await ticketsService.listTickets({ status: 'open' }, {}, ADMIN);
    expect(open.pagination.total).toBe(7);
    expect(open.data.every((t) => t.status === 'open')).toBe(true);

    const billing = await ticketsService.listTickets({ category: 'billing' }, {}, ADMIN);
    expect(billing.pagination.total).toBe(3);
    expect(billing.data.every((t) => t.category === 'billing')).toBe(true);

    const assigned = await ticketsService.listTickets({ assignee_id: 2 }, {}, ADMIN);
    expect(assigned.pagination.total).toBe(6);

    const byCustomer = await ticketsService.listTickets({ customer_id: 1 }, {}, ADMIN);
    expect(byCustomer.pagination.total).toBe(3);
  });

  it('scopes engineer listings to own + unassigned only', async () => {
    const scoped = await ticketsService.listTickets({}, {}, ENGINEER);
    expect(scoped.pagination.total).toBe(8); // 6 assigned to Marcus + 2 unassigned
    for (const t of scoped.data) {
      expect([2, null]).toContain(t.assignee_id);
    }
  });

  it('hides invisible tickets from engineers with 404', async () => {
    // ticket 5 is assigned to engineer 4
    await expect(ticketsService.getTicketById(5, ENGINEER))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('paginates correctly', async () => {
    const page2 = await ticketsService.listTickets({}, { page: 2, per_page: 7 }, ADMIN);
    expect(page2.data).toHaveLength(7);
    expect(page2.pagination).toEqual({ page: 2, per_page: 7, total: 18, total_pages: 3 });
  });

  it('throws 400 AppError on invalid filter enum', async () => {
    await expect(ticketsService.listTickets({ status: 'closed' }, {}, ADMIN))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('sets and clears resolved_at across status transitions', async () => {
    const created = await ticketsService.createTicket({
      subject: 'svc transition test', description: 'x', customer_id: 1, category: 'other',
    }, ADMIN);
    const id = created.id;

    const resolved = await ticketsService.updateTicket(id, { status: 'resolved' }, ADMIN);
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolved_at).toBeTruthy();

    const reopened = await ticketsService.updateTicket(id, { status: 'open' }, ADMIN);
    expect(reopened.status).toBe('open');
    expect(reopened.resolved_at).toBe(null);

    // cleanup so other suites see seed state
    await db('tickets').where('id', id).del();
  });

  it('rejects engineer reassigning a ticket to another engineer', async () => {
    await expect(ticketsService.updateTicket(1, { assignee_id: 3 }, ENGINEER))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects engineer creating a ticket assigned to someone else', async () => {
    await expect(ticketsService.createTicket({
      subject: 'assigned away', description: 'x', customer_id: 1,
      category: 'other', assignee_id: 3,
    }, ENGINEER)).rejects.toMatchObject({ statusCode: 403 });
    // …but self-assign on create is allowed
    const created = await ticketsService.createTicket({
      subject: 'self assigned', description: 'x', customer_id: 1,
      category: 'other', assignee_id: 2,
    }, ENGINEER);
    expect(created.assignee_id).toBe(2);
    await db('tickets').where('id', created.id).del(); // cleanup
  });

  it('validates FK existence on create', async () => {
    await expect(ticketsService.createTicket({
      subject: 'x', description: 'y', customer_id: 999, category: 'other',
    }, ADMIN)).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('customer_id 999') });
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
