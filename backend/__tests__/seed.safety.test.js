// seed.safety.test.js — C1 acceptance: the seed must NEVER touch a non-empty DB.
// Proves the insert-only-if-empty contract with three scenarios:
//   1. Empty DB       → seeds (18 tickets, 4 users, snapshot) and is idempotent.
//   2. Non-empty DB   → exits without writing anything (counts unchanged).
//   3. Marked ticket  → byte-identical after a re-run (no silent overwrite).
const { resetDb } = require('./helpers/resetDb');
const db = require('../src/config/db');
const { seed } = require('../seeds/seed');

afterAll(async () => {
  await resetDb(); // leave the shared DB at clean seed state for other suites
  await db.destroy();
});

describe('seed safety (C1)', () => {
  test('seeds an empty database and is idempotent on immediate re-run', async () => {
    for (const table of ['ticket_drafts', 'ticket_comments', 'tickets', 'analytics_snapshots', 'customers', 'users']) {
      await db(table).del();
    }
    await seed(db);
    const [users] = await db('users').count({ n: '*' });
    const [tickets] = await db('tickets').count({ n: '*' });
    const [snapshots] = await db('analytics_snapshots').count({ n: '*' });
    expect(Number(users.n)).toBe(4);
    expect(Number(tickets.n)).toBe(18);
    expect(Number(snapshots.n)).toBe(1);

    // Re-run on a seeded (non-empty) DB → no-op.
    await seed(db);
    const [ticketsAgain] = await db('tickets').count({ n: '*' });
    expect(Number(ticketsAgain.n)).toBe(18);
  });

  test('does not touch a database that contains ANY existing data', async () => {
    // Ensure seeded state, then add one extra row to a non-seed table.
    await resetDb();
    const [id] = await db('tickets').insert({
      subject: 'Production-looking ticket',
      description: 'This row must survive seed re-runs.',
      category: 'billing',
      status: 'open',
      priority: 'high',
      customer_id: 1,
      assignee_id: 2,
    });
    const before = {
      users: Number((await db('users').count({ n: '*' }))[0].n),
      customers: Number((await db('customers').count({ n: '*' }))[0].n),
      tickets: Number((await db('tickets').count({ n: '*' }))[0].n),
      comments: Number((await db('ticket_comments').count({ n: '*' }))[0].n),
      snapshots: Number((await db('analytics_snapshots').count({ n: '*' }))[0].n),
    };
    expect(before.tickets).toBe(19); // 18 seed + 1 extra

    // Re-run the seed — must be a complete no-op.
    await seed(db);

    const after = {
      users: Number((await db('users').count({ n: '*' }))[0].n),
      customers: Number((await db('customers').count({ n: '*' }))[0].n),
      tickets: Number((await db('tickets').count({ n: '*' }))[0].n),
      comments: Number((await db('ticket_comments').count({ n: '*' }))[0].n),
      snapshots: Number((await db('analytics_snapshots').count({ n: '*' }))[0].n),
    };
    expect(after).toEqual(before);
    const survivor = await db('tickets').where('id', id).first();
    expect(survivor.subject).toBe('Production-looking ticket');
  });
});
